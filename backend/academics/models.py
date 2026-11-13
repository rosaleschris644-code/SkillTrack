from datetime import timedelta

from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField
from django.contrib.postgres.fields import RangeOperators
from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F
from django.db.models import Q
from django.db.models.functions import Lower
from django.db.models.functions import Trim
from django.utils import timezone


class GradeLevel(models.Model):
    name = models.CharField(max_length=100)
    position = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_grade_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_grade_name_trimmed",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="academics_grade_position_gte_1",
            ),
            models.UniqueConstraint(
                fields=("position",),
                name="academics_grade_position_uniq",
            ),
        ]

    def clean(self):
        super().clean()
        self.name = self.name.strip()
        if not self.name:
            raise ValidationError({"name": "Enter a grade level name."})

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class AcademicYear(models.Model):
    name = models.CharField(max_length=100)
    starts_on = models.DateField()
    ends_on = models.DateField()
    is_active = models.BooleanField(default=False)

    class Meta:
        ordering = ("-starts_on", "-id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_year_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_year_name_trimmed",
            ),
            models.CheckConstraint(
                condition=Q(starts_on__lt=F("ends_on")),
                name="academics_year_start_before_end",
            ),
            ExclusionConstraint(
                name="academics_year_no_overlap",
                expressions=[
                    (
                        models.Func(
                            F("starts_on"),
                            F("ends_on"),
                            models.Value("[]"),
                            function="DATERANGE",
                            output_field=DateRangeField(),
                        ),
                        RangeOperators.OVERLAPS,
                    ),
                ],
            ),
            models.UniqueConstraint(
                fields=("is_active",),
                condition=Q(is_active=True),
                name="academics_one_active_year",
            ),
        ]

    def clean(self):
        super().clean()
        self.name = self.name.strip()
        if not self.name:
            raise ValidationError({"name": "Enter an academic year name."})

        if not self.starts_on or not self.ends_on:
            return

        if self.starts_on >= self.ends_on:
            raise ValidationError(
                {"ends_on": "The end date must be after the start date."}
            )

        overlaps = AcademicYear.objects.filter(
            starts_on__lte=self.ends_on,
            ends_on__gte=self.starts_on,
        )
        if self.pk:
            overlaps = overlaps.exclude(pk=self.pk)
        if overlaps.exists():
            raise ValidationError(
                {"starts_on": "This academic year overlaps another year."}
            )

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class CurriculumFramework(models.Model):
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=150)
    # Descriptive curriculum metadata, deliberately independent of AcademicYear.
    version = models.CharField(max_length=50, blank=True, default="")
    effective_from = models.DateField(null=True, blank=True)
    is_deped_standard = models.BooleanField(default=False)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("name", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("code"),
                name="academics_curriculum_framework_code_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(code=Trim(F("code"))) & ~Q(code=""),
                name="academics_curriculum_framework_code_trimmed",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_curriculum_framework_name_trimmed",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.code = self.code.strip()
        self.name = self.name.strip()
        self.version = self.version.strip()

        if not self.code:
            errors["code"] = "Enter a stable curriculum framework code."
        else:
            duplicates = CurriculumFramework.objects.filter(code__iexact=self.code)
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["code"] = (
                    "A curriculum framework with this code already exists."
                )

        if not self.name:
            errors["name"] = "Enter a curriculum framework name."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.code = self.code.strip()
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Subject(models.Model):
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    parent_subject = models.ForeignKey(
        "self",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="components",
    )

    class Meta:
        ordering = ("name", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_subject_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_subject_name_trimmed",
            ),
            models.CheckConstraint(
                condition=~Q(parent_subject=F("id")),
                name="academics_subject_parent_not_self",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.name = self.name.strip()
        if not self.name:
            errors["name"] = "Enter a subject name."
        else:
            duplicates = Subject.objects.filter(name__iexact=self.name)
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["name"] = "A subject with this name already exists."

        if (
            self.parent_subject_id is not None
            and self.pk is not None
            and self.parent_subject_id == self.pk
        ):
            errors["parent_subject"] = "A subject cannot be its own parent."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class CurriculumSubject(models.Model):
    class CourseType(models.TextChoices):
        CORE = "CORE", "Core"
        ACADEMIC_ELECTIVE = "ACADEMIC_ELECTIVE", "Academic elective"
        TECH_PRO_ELECTIVE = "TECH_PRO_ELECTIVE", "Tech-Pro elective"

    class Track(models.TextChoices):
        ACADEMIC = "ACADEMIC", "Academic"
        TECH_PRO = "TECH_PRO", "Tech-Pro"

    framework = models.ForeignKey(
        CurriculumFramework,
        on_delete=models.PROTECT,
        related_name="curriculum_subjects",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.PROTECT,
        related_name="curriculum_subjects",
    )
    grade_level = models.ForeignKey(
        GradeLevel,
        on_delete=models.PROTECT,
        related_name="curriculum_subjects",
    )
    is_active = models.BooleanField(default=True)
    course_type = models.CharField(
        max_length=30,
        choices=CourseType.choices,
        null=True,
        blank=True,
    )
    track = models.CharField(
        max_length=20,
        choices=Track.choices,
        null=True,
        blank=True,
    )
    cluster = models.CharField(max_length=150, blank=True)

    class Meta:
        verbose_name = "Curriculum subject"
        verbose_name_plural = "Curriculum subjects"
        ordering = (
            "framework__name",
            "framework__id",
            "grade_level__position",
            "grade_level__id",
            "subject__name",
            "subject__id",
            "id",
        )
        constraints = [
            models.UniqueConstraint(
                fields=("framework", "subject", "grade_level"),
                name="academics_curriculum_subject_framework_subject_grade_uniq",
            ),
            models.CheckConstraint(
                # Mirrors clean()'s course_type/track/cluster rules as a
                # database-level backstop for each of the four valid states.
                condition=(
                    Q(
                        course_type__isnull=True,
                        track__isnull=True,
                        cluster="",
                    )
                    | Q(
                        course_type="CORE",
                        track__isnull=True,
                        cluster="",
                    )
                    | (
                        Q(
                            course_type="ACADEMIC_ELECTIVE",
                            track="ACADEMIC",
                        )
                        & Q(course_type__isnull=False)
                        & Q(track__isnull=False)
                        & Q(cluster=Trim(F("cluster")))
                        & ~Q(cluster="")
                    )
                    | (
                        Q(
                            course_type="TECH_PRO_ELECTIVE",
                            track="TECH_PRO",
                        )
                        & Q(course_type__isnull=False)
                        & Q(track__isnull=False)
                        & Q(cluster=Trim(F("cluster")))
                        & ~Q(cluster="")
                    )
                ),
                name="academics_curriculum_subject_metadata_state",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.cluster = self.cluster.strip()

        if self.course_type is None:
            if self.track is not None:
                errors.setdefault("track", []).append(
                    "Leave the track empty when there is no course type."
                )
            if self.cluster:
                errors.setdefault("cluster", []).append(
                    "Leave the cluster empty when there is no course type."
                )
        elif self.course_type == self.CourseType.CORE:
            if self.track is not None:
                errors.setdefault("track", []).append(
                    "Leave the track empty for a core subject."
                )
            if self.cluster:
                errors.setdefault("cluster", []).append(
                    "Leave the cluster empty for a core subject."
                )
        elif self.course_type == self.CourseType.ACADEMIC_ELECTIVE:
            if self.track != self.Track.ACADEMIC:
                errors.setdefault("track", []).append(
                    "An academic elective must use the academic track."
                )
            if not self.cluster:
                errors.setdefault("cluster", []).append(
                    "Enter a cluster for an academic elective."
                )
        elif self.course_type == self.CourseType.TECH_PRO_ELECTIVE:
            if self.track != self.Track.TECH_PRO:
                errors.setdefault("track", []).append(
                    "A Tech-Pro elective must use the Tech-Pro track."
                )
            if not self.cluster:
                errors.setdefault("cluster", []).append(
                    "Enter a cluster for a Tech-Pro elective."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.cluster = self.cluster.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.framework} / {self.subject} / {self.grade_level}"


class Skill(models.Model):
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)
    curriculum_subjects = models.ManyToManyField(
        CurriculumSubject,
        related_name="skills",
        blank=True,
    )

    class Meta:
        ordering = ("name", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_skill_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_skill_name_trimmed",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.name = self.name.strip()
        if not self.name:
            errors["name"] = "Enter a skill name."
        else:
            duplicates = Skill.objects.filter(name__iexact=self.name)
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["name"] = "A skill with this name already exists."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class TeachingClass(models.Model):
    section = models.ForeignKey(
        "Section",
        on_delete=models.PROTECT,
        related_name="teaching_classes",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.PROTECT,
        related_name="teaching_classes",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "Class"
        verbose_name_plural = "Classes"
        ordering = (
            "-section__academic_year__starts_on",
            "-section__academic_year__id",
            "section__grade_level__position",
            "section__grade_level__id",
            "section__name",
            "section__id",
            "subject__name",
            "subject__id",
            "id",
        )
        constraints = [
            models.UniqueConstraint(
                fields=("section", "subject"),
                name="academics_teaching_class_section_subject_uniq",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        original = None

        if self.pk and not self._state.adding:
            original = (
                TeachingClass.objects.filter(pk=self.pk)
                .values("section_id", "subject_id", "is_active")
                .first()
            )

        is_new = self._state.adding or original is None
        identity_changed = not is_new and (
            self.section_id != original["section_id"]
            or self.subject_id != original["subject_id"]
        )
        reactivating = (
            not is_new
            and not original["is_active"]
            and self.is_active
        )
        require_active_parents = is_new or identity_changed or reactivating

        if require_active_parents and self.section_id is not None:
            section_is_valid = Section.objects.filter(
                pk=self.section_id,
                academic_year__is_active=True,
                grade_level__is_active=True,
            ).exists()
            if not section_is_valid:
                errors["section"] = (
                    "Select a section whose academic year and grade level "
                    "are active."
                )

        if require_active_parents and self.subject_id is not None:
            subject_is_active = Subject.objects.filter(
                pk=self.subject_id,
                is_active=True,
            ).exists()
            if not subject_is_active:
                errors.setdefault("subject", []).append(
                    "Select an active subject."
                )

        if self.section_id is not None and self.subject_id is not None:
            duplicates = TeachingClass.objects.filter(
                section_id=self.section_id,
                subject_id=self.subject_id,
            )
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors.setdefault("subject", []).append(
                    "A class for this section and subject already exists."
                )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.section} / {self.subject}"


class TeacherClassAssignment(models.Model):
    class Role(models.TextChoices):
        PRIMARY = "PRIMARY", "Primary Teacher"
        CO_TEACHER = "CO_TEACHER", "Co-teacher"

    teaching_class = models.ForeignKey(
        TeachingClass,
        on_delete=models.PROTECT,
        related_name="teacher_assignments",
    )
    teacher = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="teaching_class_assignments",
    )
    role = models.CharField(max_length=20, choices=Role.choices)
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

    class Meta:
        verbose_name = "Teacher class assignment"
        verbose_name_plural = "Teacher class assignments"
        ordering = (
            "-teaching_class__section__academic_year__starts_on",
            "-teaching_class__section__academic_year__id",
            "teaching_class__section__grade_level__position",
            "teaching_class__section__grade_level__id",
            "teaching_class__section__name",
            "teaching_class__section__id",
            "teaching_class__subject__name",
            "teaching_class__subject__id",
            "-start_date",
            "-role",
            "teacher__last_name",
            "teacher__first_name",
            "teacher__username",
            "id",
        )
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")),
                name="academics_teacher_assignment_end_not_before_start",
            ),
        ]

    @property
    def effective_end_date(self):
        return self.end_date or self.teaching_class.section.academic_year.ends_on

    def status_on(self, reference_date=None):
        reference_date = reference_date or timezone.localdate()
        if reference_date < self.start_date:
            return "UPCOMING"
        if reference_date > self.effective_end_date:
            return "ENDED"
        return "CURRENT"

    @property
    def status(self):
        return self.status_on()

    def teacher_display_name(self):
        name = " ".join(
            part.strip()
            for part in (self.teacher.first_name, self.teacher.last_name)
            if part and part.strip()
        )
        return name or self.teacher.username

    @staticmethod
    def _ranges_overlap(start_a, end_a, start_b, end_b):
        return start_a <= end_b and start_b <= end_a

    @classmethod
    def _covers_period(cls, primary_assignments, start_date, end_date):
        intervals = sorted(
            (assignment.start_date, assignment.effective_end_date)
            for assignment in primary_assignments
            if assignment.start_date <= end_date
            and assignment.effective_end_date >= start_date
        )
        covered_until = None
        for interval_start, interval_end in intervals:
            if covered_until is None:
                if interval_start > start_date:
                    return False
                covered_until = interval_end
            elif interval_start > covered_until + timedelta(days=1):
                return False
            else:
                covered_until = max(covered_until, interval_end)
            if covered_until >= end_date:
                return True
        return False

    @classmethod
    def _co_teachers_are_covered(cls, assignments):
        primary_assignments = [
            assignment
            for assignment in assignments
            if assignment.role == cls.Role.PRIMARY
        ]
        return all(
            cls._covers_period(
                primary_assignments,
                assignment.start_date,
                assignment.effective_end_date,
            )
            for assignment in assignments
            if assignment.role == cls.Role.CO_TEACHER
        )

    @classmethod
    def _assignments_for_class(cls, teaching_class_id, *, exclude_pk=None):
        queryset = cls.objects.select_related(
            "teaching_class__section__academic_year",
        ).filter(teaching_class_id=teaching_class_id)
        if exclude_pk is not None:
            queryset = queryset.exclude(pk=exclude_pk)
        return list(queryset)

    @classmethod
    def _projected_state_errors(cls, assignments, *, changed):
        errors = {}
        primary_assignments = [
            assignment for assignment in assignments
            if assignment.role == cls.Role.PRIMARY
        ]
        for index, assignment in enumerate(primary_assignments):
            if any(
                cls._ranges_overlap(
                    assignment.start_date,
                    assignment.effective_end_date,
                    other.start_date,
                    other.effective_end_date,
                )
                for other in primary_assignments[index + 1:]
            ):
                errors.setdefault("teaching_class", []).append(
                    "A primary teacher assignment already covers this class on the selected dates."
                )
                break
        for index, assignment in enumerate(assignments):
            if any(
                assignment.teacher_id == other.teacher_id
                and cls._ranges_overlap(
                    assignment.start_date,
                    assignment.effective_end_date,
                    other.start_date,
                    other.effective_end_date,
                )
                for other in assignments[index + 1:]
            ):
                errors.setdefault("teacher", []).append(
                    "This teacher already has an overlapping assignment for this class."
                )
                break
        if not cls._co_teachers_are_covered(assignments):
            errors.setdefault("teaching_class", []).append(
                "This change would leave a co-teacher assignment without primary-teacher coverage."
                if changed
                else "Every co-teacher assignment date must be covered by a primary teacher assignment for this class."
            )
        return errors

    def clean(self):
        super().clean()
        errors = {}
        original = None
        if self.pk and not self._state.adding:
            original = TeacherClassAssignment.objects.filter(pk=self.pk).values(
                "teaching_class_id", "teacher_id"
            ).first()

        if self.start_date and self.end_date and self.end_date < self.start_date:
            errors.setdefault("end_date", []).append(
                "The end date must be on or after the start date."
            )

        academic_year = None
        if self.teaching_class_id:
            try:
                academic_year = self.teaching_class.section.academic_year
            except (TeachingClass.DoesNotExist, Section.DoesNotExist, AcademicYear.DoesNotExist):
                academic_year = None
        if academic_year and self.start_date:
            if not academic_year.starts_on <= self.start_date <= academic_year.ends_on:
                errors.setdefault("start_date", []).append(
                    "The start date must be within the class academic year."
                )
        if academic_year and self.end_date:
            if not academic_year.starts_on <= self.end_date <= academic_year.ends_on:
                errors.setdefault("end_date", []).append(
                    "The end date must be within the class academic year."
                )

        identity_changed = original is not None and (
            self.teaching_class_id != original["teaching_class_id"]
            or self.teacher_id != original["teacher_id"]
        )
        is_new = self._state.adding or original is None
        candidate_status = None
        if academic_year and self.start_date:
            candidate_status = self.status_on()
        requires_operational_references = (
            is_new or identity_changed or candidate_status != "ENDED"
        )
        if requires_operational_references:
            user_model = self._meta.get_field("teacher").remote_field.model
            if self.teacher_id and not user_model.objects.filter(
                pk=self.teacher_id,
                is_active=True,
                role=user_model.Role.TEACHER,
            ).exists():
                errors.setdefault("teacher", []).append("Select an active teacher.")
            if self.teaching_class_id and not TeachingClass.objects.filter(
                pk=self.teaching_class_id,
                is_active=True,
                subject__is_active=True,
                section__academic_year__is_active=True,
                section__grade_level__is_active=True,
            ).exists():
                errors.setdefault("teaching_class", []).append(
                    "Select an active class whose subject, academic year, and grade level are active."
                )

        if self.teaching_class_id and self.start_date and academic_year:
            affected_class_ids = {self.teaching_class_id}
            if original is not None:
                affected_class_ids.add(original["teaching_class_id"])
            for class_id in affected_class_ids:
                assignments = self._assignments_for_class(
                    class_id,
                    exclude_pk=self.pk,
                )
                if class_id == self.teaching_class_id:
                    assignments.append(self)
                projected_errors = self._projected_state_errors(
                    assignments,
                    changed=not is_new,
                )
                for field_name, messages in projected_errors.items():
                    errors.setdefault(field_name, []).extend(messages)

        if errors:
            raise ValidationError(errors)

    def _validate_deletion(self):
        assignments = self._assignments_for_class(
            self.teaching_class_id,
            exclude_pk=self.pk,
        )
        errors = self._projected_state_errors(assignments, changed=True)
        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if not getattr(self, "_skip_assignment_validation", False):
            self.full_clean()
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        if not getattr(self, "_skip_assignment_validation", False):
            self._validate_deletion()
        return super().delete(*args, **kwargs)

    def __str__(self):
        return f"{self.teaching_class} — {self.teacher_display_name()} — {self.get_role_display()}"


class Section(models.Model):
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.PROTECT,
        related_name="sections",
    )
    grade_level = models.ForeignKey(
        GradeLevel,
        on_delete=models.PROTECT,
        related_name="sections",
    )
    name = models.CharField(max_length=100)

    class Meta:
        ordering = (
            "-academic_year__starts_on",
            "-academic_year__id",
            "grade_level__position",
            "grade_level__id",
            "name",
            "id",
        )
        constraints = [
            models.UniqueConstraint(
                F("academic_year"),
                F("grade_level"),
                Lower("name"),
                name="academics_section_scope_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_section_name_trimmed",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.name = self.name.strip()
        if not self.name:
            errors["name"] = "Enter a section name."

        original = None
        if (
            self.pk
            and not self._state.adding
            and (
                self.academic_year_id is not None
                or self.grade_level_id is not None
            )
        ):
            original = (
                Section.objects.filter(pk=self.pk)
                .values("academic_year_id", "grade_level_id")
                .first()
            )

        is_new = self._state.adding or original is None

        def require_active_parent(
            *,
            field_name,
            parent_id,
            original_id,
            model,
            message,
        ):
            if parent_id is None:
                return
            if not is_new and parent_id == original_id:
                return

            is_active = (
                model.objects.filter(pk=parent_id)
                .values_list("is_active", flat=True)
                .first()
            )
            if is_active is False:
                errors[field_name] = message

        require_active_parent(
            field_name="academic_year",
            parent_id=self.academic_year_id,
            original_id=(
                original["academic_year_id"] if original else None
            ),
            model=AcademicYear,
            message="Select an active academic year.",
        )
        require_active_parent(
            field_name="grade_level",
            parent_id=self.grade_level_id,
            original_id=original["grade_level_id"] if original else None,
            model=GradeLevel,
            message="Select an active grade level.",
        )

        if (
            self.name
            and self.academic_year_id is not None
            and self.grade_level_id is not None
        ):
            duplicates = Section.objects.filter(
                academic_year_id=self.academic_year_id,
                grade_level_id=self.grade_level_id,
                name__iexact=self.name,
            )
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["name"] = (
                    "A section with this name already exists for the "
                    "selected academic year and grade level."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.academic_year} / {self.grade_level} / {self.name}"


class StudentEnrollment(models.Model):
    class Status(models.TextChoices):
        UPCOMING = "UPCOMING", "Upcoming"
        CURRENT = "CURRENT", "Current"
        ENDED = "ENDED", "Ended"

    student = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="student_enrollments",
    )
    section = models.ForeignKey(
        Section,
        on_delete=models.PROTECT,
        related_name="student_enrollments",
    )
    start_date = models.DateField()
    end_date = models.DateField(null=True, blank=True)

    class Meta:
        verbose_name = "Student enrollment"
        verbose_name_plural = "Student enrollments"
        ordering = (
            "-section__academic_year__starts_on",
            "-section__academic_year__id",
            "section__grade_level__position",
            "section__grade_level__id",
            "section__name",
            "section__id",
            "student__last_name",
            "student__first_name",
            "student__username",
            "-start_date",
            "id",
        )
        constraints = [
            models.CheckConstraint(
                condition=Q(end_date__isnull=True) | Q(end_date__gte=F("start_date")),
                name="academics_student_enrollment_end_not_before_start",
            ),
        ]

    @property
    def effective_end_date(self):
        return self.end_date or self.section.academic_year.ends_on

    def status_on(self, reference_date=None):
        reference_date = reference_date or timezone.localdate()
        if reference_date < self.start_date:
            return self.Status.UPCOMING
        if reference_date > self.effective_end_date:
            return self.Status.ENDED
        return self.Status.CURRENT

    @property
    def status(self):
        return self.status_on()

    def student_display_name(self):
        name = " ".join(
            part.strip()
            for part in (self.student.first_name, self.student.last_name)
            if part and part.strip()
        )
        return name or self.student.username

    def clean(self):
        super().clean()
        errors = {}
        original = None
        if self.pk and not self._state.adding:
            original = type(self).objects.filter(pk=self.pk).values(
                "student_id",
                "section_id",
            ).first()

        is_new = self._state.adding or original is None
        identity_changed = not is_new and (
            self.student_id != original["student_id"]
            or self.section_id != original["section_id"]
        )
        if is_new or identity_changed:
            user_model = self._meta.get_field("student").remote_field.model
            if self.student_id and not user_model.objects.filter(
                pk=self.student_id,
                is_active=True,
                role=user_model.Role.STUDENT,
            ).exists():
                errors.setdefault("student", []).append(
                    "Select an active student."
                )
            if self.section_id and not Section.objects.filter(
                pk=self.section_id,
                academic_year__is_active=True,
                grade_level__is_active=True,
            ).exists():
                errors.setdefault("section", []).append(
                    "Select a section whose academic year and grade level are active."
                )

        section = None
        if self.section_id:
            section = Section.objects.select_related("academic_year").filter(
                pk=self.section_id,
            ).first()
        academic_year = section.academic_year if section else None

        if academic_year and self.start_date:
            if not academic_year.starts_on <= self.start_date <= academic_year.ends_on:
                errors.setdefault("start_date", []).append(
                    "The start date must be within the section academic year."
                )
        if self.start_date and self.end_date and self.end_date < self.start_date:
            errors.setdefault("end_date", []).append(
                "The end date must be on or after the start date."
            )
        if academic_year and self.end_date:
            if not academic_year.starts_on <= self.end_date <= academic_year.ends_on:
                errors.setdefault("end_date", []).append(
                    "The end date must be within the section academic year."
                )

        dates_are_usable = bool(
            academic_year
            and self.start_date
            and academic_year.starts_on <= self.start_date <= academic_year.ends_on
            and (
                self.end_date is None
                or self.start_date <= self.end_date <= academic_year.ends_on
            )
        )
        if self.student_id and dates_are_usable:
            candidate_end = self.end_date or academic_year.ends_on
            overlaps = type(self).objects.filter(
                student_id=self.student_id,
                section__academic_year_id=academic_year.pk,
                start_date__lte=candidate_end,
            ).filter(Q(end_date__isnull=True) | Q(end_date__gte=self.start_date))
            if self.pk:
                overlaps = overlaps.exclude(pk=self.pk)
            if overlaps.exists():
                errors.setdefault("section", []).append(
                    "This student already has an enrollment covering the selected dates in this academic year."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        if not getattr(self, "_skip_enrollment_validation", False):
            self.full_clean()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.section} - {self.student_display_name()}"
