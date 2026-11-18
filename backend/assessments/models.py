from datetime import datetime

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.exceptions import ObjectDoesNotExist
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q
from django.db.models import Sum
from django.utils import timezone
from django.utils.dateparse import parse_datetime


class Assessment(models.Model):
    class AnswerReviewPolicy(models.TextChoices):
        IMMEDIATE = "IMMEDIATE", "Immediate"
        AFTER_CLOSE = "AFTER_CLOSE", "After assessment closes"
        HIDDEN = "HIDDEN", "Hidden"

    answer_review_policy = models.CharField(max_length=16, choices=AnswerReviewPolicy.choices,
                                           default=AnswerReviewPolicy.AFTER_CLOSE)
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        FOR_REVIEW = "FOR_REVIEW", "For review"
        APPROVED = "APPROVED", "Approved"
        PUBLISHED = "PUBLISHED", "Published"
        CLOSED = "CLOSED", "Closed"
        ARCHIVED = "ARCHIVED", "Archived"

    class ResultReleaseMode(models.TextChoices):
        IMMEDIATE = "IMMEDIATE", "Immediate"
        MANUAL = "MANUAL", "Manual"

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="created_assessments",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    instructions = models.TextField(blank=True)
    subject = models.CharField(max_length=100)
    grade_level = models.CharField(max_length=50, blank=True)
    curriculum_subject = models.ForeignKey(
        "academics.CurriculumSubject",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="assessments",
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.DRAFT,
    )
    duration_minutes = models.PositiveIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(600)],
    )
    randomize_delivery_order = models.BooleanField(default=False)
    # Only the owner-scoped, locked policy API may edit this; exclude generic
    # ModelForms (including Django admin) from silently bypassing that boundary.
    track_focus_changes = models.BooleanField(default=False, editable=False)
    result_release_mode = models.CharField(
        max_length=16,
        choices=ResultReleaseMode.choices,
        default=ResultReleaseMode.IMMEDIATE,
    )
    results_released_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-id")
        indexes = [
            models.Index(
                fields=("created_by", "status"),
                name="assess_creator_status_idx",
            ),
            models.Index(
                fields=("status", "-updated_at"),
                name="assess_status_updated_idx",
            ),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(answer_review_policy__in=("IMMEDIATE", "AFTER_CLOSE", "HIDDEN")), name="assessment_review_policy_known"),
            models.CheckConstraint(
                condition=(
                    Q(duration_minutes__isnull=True)
                    | Q(
                        duration_minutes__gte=1,
                        duration_minutes__lte=600,
                    )
                ),
                name="assessment_duration_range",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        result_release_mode="IMMEDIATE",
                        results_released_at__isnull=True,
                    )
                    | Q(
                        result_release_mode="MANUAL",
                        results_released_at__isnull=True,
                    )
                    | Q(
                        result_release_mode="MANUAL",
                        results_released_at__isnull=False,
                        status__in=("CLOSED", "ARCHIVED"),
                    )
                ),
                name="assessment_result_release_state",
            ),
        ]

    def save(self, *args, **kwargs):
        # Existing metadata/admin saves must not overwrite this separately
        # managed policy from a stale model instance. Only an explicit policy
        # update_fields write (under its service lock) changes an existing flag.
        if self.pk is not None and not self._state.adding and kwargs.get("update_fields") is None and not args:
            deferred = self.get_deferred_fields()
            kwargs["update_fields"] = [field.name for field in self._meta.concrete_fields
                                       if not field.primary_key and field.attname not in deferred
                                       and field.name != "track_focus_changes"]
        return super().save(*args, **kwargs)

    def clean(self):
        super().clean()
        release_errors = {}
        if (
            self.result_release_mode == self.ResultReleaseMode.IMMEDIATE
            and self.results_released_at is not None
        ):
            release_errors["results_released_at"] = (
                "Immediate results cannot have a manual release timestamp."
            )
        elif self.results_released_at is not None and self.status not in {
            self.Status.CLOSED,
            self.Status.ARCHIVED,
        }:
            release_errors["results_released_at"] = (
                "Results may be released only after the assessment is closed."
            )
        if release_errors:
            raise ValidationError(release_errors)

        if not self.created_by_id:
            return

        try:
            creator = self.created_by
        except ObjectDoesNotExist:
            return

        user_model = get_user_model()
        allowed_roles = {
            user_model.Role.ADMIN,
            user_model.Role.TEACHER,
        }
        if creator.role not in allowed_roles:
            raise ValidationError(
                {
                    "created_by": (
                        "Assessment creators must be teachers or "
                        "administrators."
                    )
                }
            )

    @property
    def total_points(self):
        return self.questions.aggregate(total=Sum("points"))["total"] or 0

    def __str__(self):
        return f"{self.title} ({self.get_status_display()})"


class AiQuestionBatchApproval(models.Model):
    """Committed operation receipt, not a claim that a Teacher read a draft.

    The original response survives later question edits/deletions so a lost
    response can be retried without recreating content or changing its meaning.
    Only the batch service writes receipts; there is no receipt mutation API.
    """

    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    assessment = models.ForeignKey(Assessment, on_delete=models.CASCADE)
    operation_id = models.UUIDField()
    payload_fingerprint = models.CharField(max_length=64)
    response_snapshot = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("actor", "assessment", "operation_id"),
                name="ai_batch_actor_assess_op_uniq",
            ),
        ]


class Question(models.Model):
    class QuestionType(models.TextChoices):
        MULTIPLE_CHOICE = "MCQ", "Multiple choice"
        TRUE_FALSE = "TRUE_FALSE", "True / False"
        SHORT_ANSWER = "SHORT_ANSWER", "Short answer"
        ENUMERATION = "ENUMERATION", "Enumeration"
        ESSAY = "ESSAY", "Essay"

    assessment = models.ForeignKey(
        Assessment,
        on_delete=models.CASCADE,
        related_name="questions",
    )
    prompt = models.TextField()
    question_type = models.CharField(
        max_length=16,
        choices=QuestionType.choices,
        default=QuestionType.MULTIPLE_CHOICE,
    )
    position = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )
    points = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(100)],
    )
    explanation = models.TextField(blank=True)
    skills = models.ManyToManyField(
        "academics.Skill",
        through="QuestionSkill",
        related_name="questions",
        blank=True,
    )

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("assessment", "position"),
                name="question_assessment_position_uniq",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="question_position_gte_1",
            ),
            models.CheckConstraint(
                condition=Q(points__gte=1),
                name="question_points_gte_1",
            ),
            models.CheckConstraint(
                condition=Q(points__lte=100),
                name="question_points_lte_100",
            ),
            models.CheckConstraint(
                condition=Q(
                    question_type__in=(
                        "MCQ",
                        "TRUE_FALSE",
                        "SHORT_ANSWER",
                        "ENUMERATION",
                        "ESSAY",
                    )
                ),
                name="question_type_valid",
            ),
        ]

    def __str__(self):
        prompt_preview = self.prompt[:60]
        return f"Question {self.position}: {prompt_preview}"


class Choice(models.Model):
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="choices",
    )
    text = models.TextField()
    position = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )
    is_correct = models.BooleanField(default=False)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("question", "position"),
                name="choice_question_position_uniq",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="choice_position_gte_1",
            ),
            models.UniqueConstraint(
                fields=("question",),
                condition=Q(is_correct=True),
                name="choice_one_correct_per_question",
            ),
        ]

    def __str__(self):
        text_preview = self.text[:60]
        return f"Choice {self.position}: {text_preview}"


class QuestionRubricCriterion(models.Model):
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="rubric_criteria",
    )
    position = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    title = models.CharField(max_length=200)
    description = models.TextField()
    max_points = models.PositiveIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(100)],
    )

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("question", "position"),
                name="rubriccriterion_question_position_uniq",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="rubriccriterion_position_gte_1",
            ),
            models.CheckConstraint(
                condition=Q(max_points__gte=1, max_points__lte=100),
                name="rubriccriterion_points_range",
            ),
            models.CheckConstraint(
                condition=~Q(title=""),
                name="rubriccriterion_title_not_empty",
            ),
            models.CheckConstraint(
                condition=~Q(description=""),
                name="rubriccriterion_description_not_empty",
            ),
        ]

    def __str__(self):
        return f"{self.question} - {self.title}"


class AcceptedAnswerGroup(models.Model):
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="accepted_answer_groups",
    )
    position = models.PositiveIntegerField(validators=[MinValueValidator(1)])

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("question", "position"),
                name="acceptedanswergroup_question_position_uniq",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="acceptedanswergroup_position_gte_1",
            ),
        ]


class AcceptedAnswerAlternative(models.Model):
    group = models.ForeignKey(
        AcceptedAnswerGroup,
        on_delete=models.CASCADE,
        related_name="alternatives",
    )
    text = models.TextField()

    class Meta:
        ordering = ("id",)
        constraints = [
            models.CheckConstraint(
                condition=~Q(text=""),
                name="acceptedansweralternative_text_not_empty",
            ),
        ]


class QuestionSkill(models.Model):
    question = models.ForeignKey(
        Question,
        on_delete=models.CASCADE,
        related_name="question_skills",
    )
    skill = models.ForeignKey(
        "academics.Skill",
        on_delete=models.PROTECT,
        related_name="question_links",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("question", "skill"),
                name="questionskill_question_skill_uniq",
            ),
        ]

    def __str__(self):
        return f"{self.question} — {self.skill}"


class QuestionBankItem(models.Model):
    class QuestionType(models.TextChoices):
        MCQ = "MCQ", "Multiple choice"

    class Difficulty(models.TextChoices):
        EASY = "easy", "Easy"
        MEDIUM = "medium", "Medium"
        HARD = "hard", "Hard"

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="question_bank_items",
    )
    curriculum_subject = models.ForeignKey(
        "academics.CurriculumSubject",
        on_delete=models.PROTECT,
        related_name="question_bank_items",
    )
    question_type = models.CharField(
        max_length=16,
        choices=QuestionType.choices,
        default=QuestionType.MCQ,
    )
    difficulty = models.CharField(
        max_length=10,
        choices=Difficulty.choices,
        null=True,
        blank=True,
    )
    prompt = models.TextField()
    explanation = models.TextField(blank=True)
    points = models.PositiveIntegerField(
        default=1,
        validators=[MinValueValidator(1), MaxValueValidator(100)],
    )
    creation_request_id = models.UUIDField()
    skills = models.ManyToManyField(
        "academics.Skill",
        through="QuestionBankItemSkill",
        related_name="question_bank_items",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-updated_at", "-id")
        indexes = [
            models.Index(
                fields=("owner", "-updated_at"),
                name="qbank_owner_updated_idx",
            ),
            models.Index(
                fields=("owner", "curriculum_subject"),
                name="qbank_owner_curric_idx",
            ),
            models.Index(
                fields=("owner", "question_type", "difficulty"),
                name="qbank_owner_type_diff_idx",
            ),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=("owner", "creation_request_id"),
                name="qbank_owner_request_uniq",
            ),
            models.CheckConstraint(
                condition=Q(question_type="MCQ"),
                name="qbank_question_type_valid",
            ),
            models.CheckConstraint(
                condition=(
                    Q(difficulty__isnull=True)
                    | Q(difficulty__in=("easy", "medium", "hard"))
                ),
                name="qbank_difficulty_valid",
            ),
            models.CheckConstraint(
                condition=Q(points__gte=1, points__lte=100),
                name="qbank_points_range",
            ),
        ]

    def clean(self):
        super().clean()
        if not self.owner_id:
            return
        try:
            owner = self.owner
        except ObjectDoesNotExist:
            return
        user_model = get_user_model()
        if owner.role != user_model.Role.TEACHER:
            raise ValidationError(
                {"owner": "Question Bank items must be owned by a teacher."}
            )

    def __str__(self):
        return self.prompt[:60]


class QuestionBankChoice(models.Model):
    bank_item = models.ForeignKey(
        QuestionBankItem,
        on_delete=models.CASCADE,
        related_name="choices",
    )
    text = models.TextField()
    position = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )
    is_correct = models.BooleanField(default=False)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("bank_item", "position"),
                name="qbankchoice_item_position_uniq",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="qbankchoice_position_gte_1",
            ),
            models.UniqueConstraint(
                fields=("bank_item",),
                condition=Q(is_correct=True),
                name="qbankchoice_one_correct_per_item",
            ),
        ]

    def __str__(self):
        return self.text[:60]


class QuestionBankItemSkill(models.Model):
    bank_item = models.ForeignKey(
        QuestionBankItem,
        on_delete=models.CASCADE,
        related_name="skill_links",
    )
    skill = models.ForeignKey(
        "academics.Skill",
        on_delete=models.PROTECT,
        related_name="question_bank_links",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("bank_item", "skill"),
                name="qbankitemskill_item_skill_uniq",
            ),
        ]

    def __str__(self):
        return f"{self.bank_item} — {self.skill}"


class ProvenanceQuerySet(models.QuerySet):
    """Prevent public bulk write paths from bypassing provenance validation.

    Raw SQL, historical migration models and explicitly constructed QuerySets
    remain outside this application-level boundary; these are not DB triggers.
    """

    def update(self, **kwargs):
        if set(kwargs) & self.model.immutable_fields:
            raise ValidationError("Historical assignment provenance is immutable.")
        return super().update(**kwargs)

    def bulk_update(self, objs, fields, batch_size=None):
        if set(fields) & self.model.immutable_fields:
            raise ValidationError("Historical assignment provenance is immutable.")
        return super().bulk_update(objs, fields, batch_size=batch_size)

    def bulk_create(self, objs, **kwargs):
        raise ValidationError("Create assignments through validated individual saves.")


def _validate_immutable_fields(instance):
    if instance.pk is None:
        return
    # Field attnames normalize relation names without fetching related objects.
    attnames = {field.attname for field in instance._meta.concrete_fields
                if field.name in instance.immutable_fields or field.attname in instance.immutable_fields}
    original = type(instance).objects.using(instance._state.db).filter(pk=instance.pk).values(*attnames).first()
    if original is not None:
        errors = {field: "Historical assignment provenance is immutable."
                  for field, value in original.items() if getattr(instance, field) != value}
        if errors:
            raise ValidationError(errors)


class AssessmentClassAssignment(models.Model):
    assessment = models.ForeignKey(Assessment, on_delete=models.PROTECT, related_name="class_assignments")
    teaching_class = models.ForeignKey("academics.TeachingClass", on_delete=models.PROTECT, related_name="assessment_assignments")
    assigned_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="assigned_class_assessments")
    created_at = models.DateTimeField(auto_now_add=True)
    roster_reference_date = models.DateField()
    available_from = models.DateTimeField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    allow_late_submissions = models.BooleanField(default=False)
    academic_year_id_snapshot = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    academic_year_name_snapshot = models.CharField(max_length=200)
    section_id_snapshot = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    section_name_snapshot = models.CharField(max_length=200)
    grade_level_id_snapshot = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    grade_level_name_snapshot = models.CharField(max_length=200)
    subject_id_snapshot = models.PositiveBigIntegerField(validators=[MinValueValidator(1)])
    subject_name_snapshot = models.CharField(max_length=200)

    immutable_fields = {
        "assessment", "assessment_id", "teaching_class", "teaching_class_id", "assigned_by", "assigned_by_id",
        "created_at", "roster_reference_date", "available_from", "due_at", "allow_late_submissions",
        "academic_year_id_snapshot", "academic_year_name_snapshot", "section_id_snapshot", "section_name_snapshot",
        "grade_level_id_snapshot", "grade_level_name_snapshot", "subject_id_snapshot", "subject_name_snapshot",
    }
    objects = ProvenanceQuerySet.as_manager()

    class Meta:
        ordering = ("-created_at", "id")
        base_manager_name = "objects"
        constraints = [
            models.UniqueConstraint(fields=("assessment", "teaching_class"), name="assess_class_context_uniq"),
            models.CheckConstraint(condition=Q(available_from__isnull=True) | Q(due_at__isnull=True)
                                   | Q(available_from__lt=models.F("due_at")), name="assess_class_schedule_order"),
        ]

    def _prepare_snapshot(self):
        if self.pk is not None and type(self).objects.using(self._state.db).filter(pk=self.pk).exists():
            return
        if not self.teaching_class_id:
            return
        from academics.models import TeachingClass
        item = TeachingClass.objects.using(self._state.db).select_related(
            "section__academic_year", "section__grade_level", "subject",
        ).filter(pk=self.teaching_class_id).first()
        if item is None:
            return
        for prefix, record in (("academic_year", item.section.academic_year), ("section", item.section),
                               ("grade_level", item.section.grade_level), ("subject", item.subject)):
            for suffix, value in (("id", record.pk), ("name", record.name)):
                field = f"{prefix}_{suffix}_snapshot"
                supplied = getattr(self, field)
                if supplied is not None and supplied != "" and supplied != value:
                    raise ValidationError({field: "Snapshot must match the authoritative class context."})
                setattr(self, field, value)

    def full_clean(self, *args, **kwargs):
        # DateTimeField.to_python() can attach the default timezone to a naive
        # string. Check the supplied value before that conversion occurs.
        self._validate_schedule()
        self._prepare_snapshot()
        return super().full_clean(*args, **kwargs)

    def _validate_schedule(self):
        errors = {}
        dates = {}
        for field in ("available_from", "due_at"):
            value = getattr(self, field)
            if isinstance(value, str):
                try:
                    value = parse_datetime(value)
                except ValueError:
                    value = None
                if value is None:
                    errors[field] = "Use a timezone-aware datetime."
            if value is not None and (not isinstance(value, datetime) or timezone.is_naive(value)):
                errors[field] = "Use a timezone-aware datetime."
            dates[field] = value
        if dates["available_from"] and dates["due_at"] and not errors and dates["available_from"] >= dates["due_at"]:
            errors["due_at"] = "The deadline must be after the opening time."
        if errors:
            raise ValidationError(errors)

    def clean(self):
        super().clean()
        _validate_immutable_fields(self)
        self._validate_schedule()
        errors = {}
        if self.assigned_by_id and not get_user_model().objects.using(self._state.db).filter(
            pk=self.assigned_by_id, role="TEACHER",
        ).exists():
            errors["assigned_by"] = "Select a Teacher."
        if self.assessment_id and self.assigned_by_id and not Assessment.objects.using(self._state.db).filter(
            pk=self.assessment_id, created_by_id=self.assigned_by_id,
        ).exists():
            errors["assessment"] = "The assigning Teacher must own the assessment."
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.full_clean()
        return super().save(*args, **kwargs)


class StudentAssessmentAssignment(models.Model):
    @property
    def effective_due_at(self):
        from .assignment_overrides import effective_due_at
        return effective_due_at(self)

    due_at_override = models.DateTimeField(null=True, blank=True)
    duration_minutes_override = models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(600)])
    attempt_limit_override = models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(2)])
    assessment = models.ForeignKey(
        Assessment,
        on_delete=models.PROTECT,
        related_name="student_assignments",
    )
    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="assessment_assignments",
    )
    class_assignment = models.ForeignKey(
        AssessmentClassAssignment, on_delete=models.PROTECT, null=True, blank=True,
        related_name="student_assignments",
    )
    available_from = models.DateTimeField(null=True, blank=True)
    due_at = models.DateTimeField(null=True, blank=True)
    allow_late_submissions = models.BooleanField(default=False)
    started_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    assigned_at = models.DateTimeField(auto_now_add=True)
    immutable_fields = {"assessment", "assessment_id", "student", "student_id", "class_assignment", "class_assignment_id"}
    objects = ProvenanceQuerySet.as_manager()

    class Meta:
        base_manager_name = "objects"
        ordering = ("-assigned_at", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("assessment", "student"),
                name="studentassessmentassignment_assessment_student_uniq",
            ),
            models.CheckConstraint(condition=Q(duration_minutes_override__isnull=True) | Q(duration_minutes_override__gte=1, duration_minutes_override__lte=600), name="student_override_duration_range"),
            models.CheckConstraint(condition=Q(attempt_limit_override__isnull=True) | Q(attempt_limit_override__in=(1, 2)), name="student_override_attempt_range"),
            models.CheckConstraint(condition=Q(due_at_override__isnull=True) | Q(available_from__isnull=True) | Q(due_at_override__gt=models.F("available_from")), name="student_override_schedule_order"),
            models.CheckConstraint(
                condition=(
                    Q(available_from__isnull=True)
                    | Q(due_at__isnull=True)
                    | Q(available_from__lt=models.F("due_at"))
                ),
                name="studentassignment_schedule_order",
            ),
            models.CheckConstraint(
                condition=(
                    Q(started_at__isnull=True, expires_at__isnull=True)
                    | Q(
                        started_at__isnull=False,
                        expires_at__isnull=False,
                        started_at__lt=models.F("expires_at"),
                    )
                ),
                name="studentassignment_timing_pair",
            ),
        ]

    def clean(self):
        super().clean()
        self._validate_provenance()
        errors = {}

        # Each reference is checked only when it is set, so a partially filled
        # form does not report a missing assessment as an ineligible student.
        if self.assessment_id and not Assessment.objects.filter(
            pk=self.assessment_id,
            status=Assessment.Status.PUBLISHED,
        ).exists():
            errors.setdefault("assessment", []).append(
                "Select a published assessment."
            )

        if self.student_id:
            user_model = self._meta.get_field("student").remote_field.model
            if not user_model.objects.filter(
                pk=self.student_id,
                is_active=True,
                role=user_model.Role.STUDENT,
            ).exists():
                errors.setdefault("student", []).append(
                    "Select an active student."
                )

        if self.available_from and timezone.is_naive(self.available_from):
            errors.setdefault("available_from", []).append(
                "Use a timezone-aware opening datetime."
            )
        if self.due_at and timezone.is_naive(self.due_at):
            errors.setdefault("due_at", []).append(
                "Use a timezone-aware deadline datetime."
            )
        if (
            self.available_from
            and self.due_at
            and timezone.is_aware(self.available_from)
            and timezone.is_aware(self.due_at)
            and self.available_from >= self.due_at
        ):
            errors.setdefault("due_at", []).append(
                "The deadline must be after the opening time."
            )

        if self.started_at and timezone.is_naive(self.started_at):
            errors.setdefault("started_at", []).append(
                "Use a timezone-aware start datetime."
            )
        if self.expires_at and timezone.is_naive(self.expires_at):
            errors.setdefault("expires_at", []).append(
                "Use a timezone-aware expiry datetime."
            )
        if bool(self.started_at) != bool(self.expires_at):
            missing_field = "expires_at" if self.started_at else "started_at"
            errors.setdefault(missing_field, []).append(
                "Start and expiry times must be provided together."
            )
        elif (
            self.started_at
            and self.expires_at
            and timezone.is_aware(self.started_at)
            and timezone.is_aware(self.expires_at)
            and self.started_at >= self.expires_at
        ):
            errors.setdefault("expires_at", []).append(
                "The expiry time must be after the start time."
            )

        if errors:
            raise ValidationError(errors)

    def _validate_provenance(self):
        _validate_immutable_fields(self)
        if self.class_assignment_id and not AssessmentClassAssignment.objects.using(self._state.db).filter(
            pk=self.class_assignment_id, assessment_id=self.assessment_id,
        ).exists():
            raise ValidationError({"class_assignment": "Select a class context for this assessment."})

    def save(self, *args, **kwargs):
        # Do not full_clean historical recipients: CLOSED assessments and
        # inactive Students must retain normal timer/retake compatibility saves.
        self._validate_provenance()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.student} — {self.assessment}"


class StudentAssessmentAttempt(models.Model):
    class Status(models.TextChoices):
        READY = "READY", "Ready"
        ACTIVE = "ACTIVE", "Active"
        COMPLETED = "COMPLETED", "Completed"
        EXPIRED = "EXPIRED", "Expired"
        CANCELLED = "CANCELLED", "Cancelled"

    assignment = models.ForeignKey(
        StudentAssessmentAssignment,
        on_delete=models.CASCADE,
        related_name="attempts",
    )
    attempt_number = models.PositiveIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(2)],
    )
    status = models.CharField(
        max_length=16,
        choices=Status.choices,
        default=Status.READY,
    )
    started_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    granted_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="granted_assessment_attempts",
        null=True,
        blank=True,
    )
    granted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("assignment_id", "attempt_number", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("assignment", "attempt_number"),
                name="stu_attempt_assign_num_uniq",
            ),
            models.CheckConstraint(
                condition=Q(attempt_number__gte=1, attempt_number__lte=2),
                name="stu_attempt_number_range",
            ),
            models.CheckConstraint(
                condition=(
                    Q(started_at__isnull=True, expires_at__isnull=True)
                    | Q(
                        started_at__isnull=False,
                        expires_at__isnull=False,
                        started_at__lt=models.F("expires_at"),
                    )
                ),
                name="stu_attempt_timing_pair",
            ),
            models.CheckConstraint(
                condition=Q(
                    status__in=(
                        "READY",
                        "ACTIVE",
                        "COMPLETED",
                        "EXPIRED",
                        "CANCELLED",
                    )
                ),
                name="stu_attempt_status_valid",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        if self.started_at and timezone.is_naive(self.started_at):
            errors.setdefault("started_at", []).append(
                "Use a timezone-aware start datetime."
            )
        if self.expires_at and timezone.is_naive(self.expires_at):
            errors.setdefault("expires_at", []).append(
                "Use a timezone-aware expiry datetime."
            )
        if bool(self.started_at) != bool(self.expires_at):
            missing_field = "expires_at" if self.started_at else "started_at"
            errors.setdefault(missing_field, []).append(
                "Start and expiry times must be provided together."
            )
        elif (
            self.started_at
            and self.expires_at
            and timezone.is_aware(self.started_at)
            and timezone.is_aware(self.expires_at)
            and self.started_at >= self.expires_at
        ):
            errors.setdefault("expires_at", []).append(
                "The expiry time must be after the start time."
            )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.assignment} - attempt {self.attempt_number}"


class AssessmentIntegritySignal(models.Model):
    """Imperfect, nonpunitive PAGE_HIDDEN reports; no academic payload."""

    attempt = models.ForeignKey(StudentAssessmentAttempt, on_delete=models.CASCADE,
                                related_name="integrity_signals")
    event_id = models.UUIDField()
    event_type = models.CharField(max_length=16, default="PAGE_HIDDEN", choices=[("PAGE_HIDDEN", "Page hidden")])
    recorded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("recorded_at", "id")
        indexes = [models.Index(fields=("attempt", "recorded_at", "id"), name="integrity_attempt_time_idx")]
        constraints = [
            models.UniqueConstraint(fields=("attempt", "event_id"), name="integrity_attempt_event_uniq"),
            models.CheckConstraint(condition=Q(event_type="PAGE_HIDDEN"), name="integrity_event_type_valid"),
        ]


class StudentAssessmentDraft(models.Model):
    assignment = models.ForeignKey(
        StudentAssessmentAssignment,
        on_delete=models.CASCADE,
        related_name="drafts",
    )
    attempt = models.OneToOneField(
        StudentAssessmentAttempt,
        on_delete=models.CASCADE,
        related_name="draft",
        null=True,
        blank=True,
    )
    revision = models.PositiveBigIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Draft for {self.assignment}"


class StudentAssessmentDraftAnswer(models.Model):
    draft = models.ForeignKey(
        StudentAssessmentDraft,
        on_delete=models.CASCADE,
        related_name="answers",
    )
    question = models.ForeignKey(
        Question,
        on_delete=models.PROTECT,
        related_name="student_draft_answers",
    )
    # Foreign keys cannot ensure the question belongs to the assignment's
    # assessment or that this choice belongs to the question. The draft write
    # service must validate both relationships transactionally.
    selected_choice = models.ForeignKey(
        Choice,
        on_delete=models.PROTECT,
        related_name="student_draft_answers",
        null=True,
        blank=True,
    )
    text_response = models.TextField(null=True, blank=True)
    enumeration_response = models.JSONField(null=True, blank=True)

    class Meta:
        ordering = ("question__position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("draft", "question"),
                name="studentdraftanswer_draft_question_uniq",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        selected_choice__isnull=False,
                        text_response__isnull=True,
                        enumeration_response__isnull=True,
                    )
                    | Q(
                        selected_choice__isnull=True,
                        text_response__isnull=False,
                        enumeration_response__isnull=True,
                    )
                    | Q(
                        selected_choice__isnull=True,
                        text_response__isnull=True,
                        enumeration_response__isnull=False,
                    )
                ),
                name="studentdraftanswer_one_response_kind",
            ),
        ]

    def __str__(self):
        return f"Draft answer for {self.question}"


class Submission(models.Model):
    class Status(models.TextChoices):
        NOT_STARTED = "NOT_STARTED", "Not started"
        IN_PROGRESS = "IN_PROGRESS", "In progress"
        SUBMITTED = "SUBMITTED", "Submitted"
        SCORED = "SCORED", "Scored"
        RESULT_PUBLISHED = "RESULT_PUBLISHED", "Result published"

    assignment = models.ForeignKey(
        StudentAssessmentAssignment,
        on_delete=models.PROTECT,
        related_name="submissions",
    )
    attempt = models.OneToOneField(
        StudentAssessmentAttempt,
        on_delete=models.PROTECT,
        related_name="submission",
        null=True,
        blank=True,
    )
    status = models.CharField(
        max_length=20,
        choices=Status.choices,
        default=Status.NOT_STARTED,
    )
    submitted_at = models.DateTimeField(auto_now_add=True)
    earned_points = models.PositiveIntegerField()
    total_points = models.PositiveIntegerField()

    class Meta:
        ordering = ("-submitted_at", "id")

    def __str__(self):
        return (
            f"{self.assignment} — {self.earned_points}/{self.total_points}"
        )


class StudentAnswer(models.Model):
    submission = models.ForeignKey(
        Submission,
        on_delete=models.CASCADE,
        related_name="answers",
    )
    question = models.ForeignKey(
        Question,
        on_delete=models.PROTECT,
        related_name="student_answers",
    )
    selected_choice = models.ForeignKey(
        Choice,
        on_delete=models.PROTECT,
        related_name="student_answers",
        null=True,
        blank=True,
    )
    text_response = models.TextField(null=True, blank=True)
    enumeration_response = models.JSONField(null=True, blank=True)
    is_correct = models.BooleanField(null=True, blank=True)
    points_awarded = models.PositiveIntegerField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="reviewed_student_answers",
        null=True,
        blank=True,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    teacher_feedback = models.TextField(blank=True, default="")

    class Meta:
        ordering = ("question__position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("submission", "question"),
                name="studentanswer_submission_question_uniq",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        selected_choice__isnull=False,
                        text_response__isnull=True,
                        enumeration_response__isnull=True,
                    )
                    | Q(
                        selected_choice__isnull=True,
                        text_response__isnull=False,
                        enumeration_response__isnull=True,
                    )
                    | Q(
                        selected_choice__isnull=True,
                        text_response__isnull=True,
                        enumeration_response__isnull=False,
                    )
                ),
                name="studentanswer_one_response_kind",
            ),
            models.CheckConstraint(
                condition=(
                    Q(
                        is_correct__isnull=True,
                        points_awarded__isnull=True,
                        reviewed_by__isnull=True,
                        reviewed_at__isnull=True,
                    )
                    | Q(
                        is_correct__isnull=False,
                        points_awarded__isnull=False,
                    )
                    & (
                        Q(
                            reviewed_by__isnull=True,
                            reviewed_at__isnull=True,
                        )
                        | Q(
                            reviewed_by__isnull=False,
                            reviewed_at__isnull=False,
                        )
                    )
                ),
                name="studentanswer_grading_state_valid",
            ),
        ]

    def __str__(self):
        return f"{self.question} — {self.points_awarded}"


class StudentAnswerRubricScore(models.Model):
    answer = models.ForeignKey(
        StudentAnswer,
        on_delete=models.CASCADE,
        related_name="rubric_scores",
    )
    criterion = models.ForeignKey(
        QuestionRubricCriterion,
        on_delete=models.PROTECT,
        related_name="student_scores",
    )
    points_awarded = models.PositiveIntegerField()

    class Meta:
        ordering = ("criterion__position", "id")
        constraints = [
            models.UniqueConstraint(
                fields=("answer", "criterion"),
                name="answerrubricscore_answer_criterion_uniq",
            ),
            models.CheckConstraint(
                condition=Q(points_awarded__gte=0, points_awarded__lte=100),
                name="answerrubricscore_points_range",
            ),
        ]

    def __str__(self):
        return f"{self.answer} - {self.points_awarded}"


class ResultRecommendation(models.Model):
    class Status(models.TextChoices):
        PENDING_TEACHER_REVIEW = "PENDING_TEACHER_REVIEW", "Pending teacher review"
        APPROVED = "APPROVED", "Approved"
        REJECTED = "REJECTED", "Rejected"

    class Source(models.TextChoices):
        GEMINI = "GEMINI", "Gemini"
        GROQ = "GROQ", "Groq"
        CEREBRAS = "CEREBRAS", "Cerebras"
        CLOUDFLARE = "CLOUDFLARE", "Cloudflare"
        RULE_BASED = "RULE_BASED", "Rule-based"

    submission = models.OneToOneField(
        Submission,
        on_delete=models.PROTECT,
        related_name="result_recommendation",
    )
    status = models.CharField(
        max_length=32,
        choices=Status.choices,
        default=Status.PENDING_TEACHER_REVIEW,
    )
    source = models.CharField(max_length=20, choices=Source.choices)
    generated_content = models.JSONField()
    final_content = models.JSONField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="reviewed_recommendations",
        null=True,
        blank=True,
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ("-created_at", "id")
        constraints = [
            # Mirrors clean()'s per-status rules as a database-level backstop:
            # each status may only combine with the reviewer/timestamp/final
            # content shape that status's lifecycle allows.
            models.CheckConstraint(
                condition=(
                    Q(
                        status="PENDING_TEACHER_REVIEW",
                        final_content__isnull=True,
                        reviewed_by__isnull=True,
                        reviewed_at__isnull=True,
                    )
                    | Q(
                        status="APPROVED",
                        final_content__isnull=False,
                        reviewed_by__isnull=False,
                        reviewed_at__isnull=False,
                    )
                    | Q(
                        status="REJECTED",
                        final_content__isnull=True,
                        reviewed_by__isnull=False,
                        reviewed_at__isnull=False,
                    )
                ),
                name="resultrecommendation_lifecycle_invariant",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        if self.status == self.Status.PENDING_TEACHER_REVIEW:
            if self.final_content is not None:
                errors.setdefault("final_content", []).append(
                    "Must be empty while pending review."
                )
            if self.reviewed_by_id:
                errors.setdefault("reviewed_by", []).append(
                    "Must be empty while pending review."
                )
            if self.reviewed_at:
                errors.setdefault("reviewed_at", []).append(
                    "Must be empty while pending review."
                )
        elif self.status == self.Status.APPROVED:
            if self.final_content is None:
                errors.setdefault("final_content", []).append(
                    "Required once approved."
                )
            if not self.reviewed_by_id:
                errors.setdefault("reviewed_by", []).append(
                    "Required once approved."
                )
            if not self.reviewed_at:
                errors.setdefault("reviewed_at", []).append(
                    "Required once approved."
                )
        elif self.status == self.Status.REJECTED:
            if self.final_content is not None:
                errors.setdefault("final_content", []).append(
                    "Must be empty when rejected."
                )
            if not self.reviewed_by_id:
                errors.setdefault("reviewed_by", []).append(
                    "Required once rejected."
                )
            if not self.reviewed_at:
                errors.setdefault("reviewed_at", []).append(
                    "Required once rejected."
                )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.submission} — {self.status}"
