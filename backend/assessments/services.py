from dataclasses import asdict
from .assignment_overrides import effective_due_at, effective_duration_minutes, attempt_limit
from dataclasses import dataclass
from dataclasses import replace
from datetime import datetime
from datetime import timedelta
from hashlib import sha256
from itertools import islice
import json
from uuid import UUID

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import NotSupportedError
from django.db import transaction
from django.db.models import BigIntegerField
from django.db.models import Case
from django.db.models import Count
from django.db.models import Exists
from django.db.models import Expression
from django.db.models import ExpressionWrapper
from django.db.models import F
from django.db.models import FilteredRelation
from django.db.models import Max
from django.db.models import OuterRef
from django.db.models import Prefetch
from django.db.models import Q
from django.db.models import Subquery
from django.db.models import Sum
from django.db.models import Value
from django.db.models import When
from django.db.models.deletion import ProtectedError
from django.db.models.functions import Cast
from django.db.models.functions import Coalesce
from django.db.models.functions import Least
from django.http import Http404
from django.utils import timezone

from academics.models import CurriculumSubject
from academics.models import Skill
from academics.models import AcademicYear, GradeLevel, Section, Subject
from academics.models import StudentEnrollment, TeacherClassAssignment, TeachingClass
from academics.services import _teacher_my_classes_queryset
from academics.services import _require_active_teacher
from parent_portal.models import ParentReportRequest

from .models import Assessment
from .models import AiQuestionBatchApproval
from .models import AssessmentClassAssignment
from .models import AcceptedAnswerAlternative
from .models import AcceptedAnswerGroup
from .models import Choice
from .models import Question
from .models import QuestionRubricCriterion
from .models import QuestionBankChoice
from .models import QuestionBankItem
from .models import QuestionBankItemSkill
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAnswerRubricScore
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission


@dataclass(frozen=True)
class AssessmentStructureError:
    code: str
    message: str
    question_id: int | None = None
    question_position: int | None = None
    choice_id: int | None = None
    choice_position: int | None = None

    def as_dict(self):
        return {
            key: value
            for key, value in asdict(self).items()
            if value is not None
        }


@dataclass(frozen=True)
class AssessmentValidationResult:
    valid: bool
    errors: tuple[AssessmentStructureError, ...]

    def as_dict(self):
        return {
            "valid": self.valid,
            "errors": [error.as_dict() for error in self.errors],
        }


@dataclass(frozen=True)
class QuestionBankAggregatePayload:
    creation_request_id: UUID
    curriculum_subject_id: int
    question_type: str
    difficulty: str | None
    prompt: str
    explanation: str
    points: int
    choices: tuple[tuple[int, str, bool], ...]
    skill_ids: tuple[int, ...]


ASSESSMENT_INVALID_TRANSITION_CODE = "assessment.invalid_transition"
ASSESSMENT_INVALID_TRANSITION_MESSAGE = (
    "This assessment cannot be closed from its current status."
)
ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE = (
    "This assessment cannot be archived from its current status."
)
ASSESSMENT_ARCHIVED_CODE = "assessment.archived"
ASSESSMENT_ARCHIVED_MESSAGE = "Archived assessments are read-only."
RESULT_RELEASE_INVALID_TRANSITION_CODE = (
    "assessment.result_release_invalid_transition"
)
RESULT_RELEASE_INVALID_TRANSITION_MESSAGE = (
    "Results can be released only for a closed assessment configured for "
    "manual release."
)
ASSESSMENT_RESULTS_UNRELEASED_CODE = "assessment.results_unreleased"
ASSESSMENT_RESULTS_UNRELEASED_MESSAGE = (
    "Release results before archiving this assessment."
)
RESULT_NOT_RELEASED_CODE = "result.not_released"
RESULT_NOT_RELEASED_MESSAGE = (
    "Your result has been submitted and is awaiting teacher release."
)
RESULT_GRADING_PENDING_CODE = "result.grading_pending"
RESULT_GRADING_PENDING_MESSAGE = (
    "Your assessment was submitted and is awaiting teacher review."
)
ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE = "assessment.invalid_source"
ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE = (
    "This assessment cannot be duplicated because its reusable content is "
    "no longer valid."
)


def result_visibility_q(assessment_path=""):
    """Return the authoritative ORM condition for result visibility."""
    return Q(
        **{
            f"{assessment_path}result_release_mode": (
                Assessment.ResultReleaseMode.IMMEDIATE
            )
        }
    ) | Q(**{f"{assessment_path}results_released_at__isnull": False})


def assessment_results_are_visible(assessment) -> bool:
    """Whether Student and Parent result-bearing reads may expose results."""
    return (
        assessment.result_release_mode
        == Assessment.ResultReleaseMode.IMMEDIATE
        or assessment.results_released_at is not None
    )


def _identity_fields(question, choice=None):
    fields = {
        "question_id": question.pk,
        "question_position": question.position,
    }
    if choice is not None:
        fields.update(
            {
                "choice_id": choice.pk,
                "choice_position": choice.position,
            }
        )
    return fields


def validate_assessment_structure(assessment) -> AssessmentValidationResult:
    errors = []

    try:
        assessment.full_clean(
            validate_unique=False,
            validate_constraints=False,
        )
    except ValidationError:
        errors.append(
            AssessmentStructureError(
                code="assessment.invalid",
                message=(
                    "Correct the assessment title, subject, or duration."
                ),
            )
        )

    questions = sorted(
        assessment.questions.all(),
        key=lambda question: (question.position, question.pk or 0),
    )
    if not questions:
        errors.append(
            AssessmentStructureError(
                code="assessment.no_questions",
                message="Add at least one question.",
            )
        )

    for expected_position, question in enumerate(questions, start=1):
        identity = _identity_fields(question)
        if question.position != expected_position:
            errors.append(
                AssessmentStructureError(
                    code="question.position_gap",
                    message=(
                        "Question positions must be contiguous and start at 1."
                    ),
                    **identity,
                )
            )
        if not question.prompt.strip():
            errors.append(
                AssessmentStructureError(
                    code="question.invalid_prompt",
                    message=(
                        f"Question {question.position} needs a prompt."
                    ),
                    **identity,
                )
            )
        if not 1 <= question.points <= 100:
            errors.append(
                AssessmentStructureError(
                    code="question.invalid_points",
                    message=(
                        f"Question {question.position} points must be from 1 "
                        "through 100."
                    ),
                    **identity,
                )
            )

        active_skills = [
            skill for skill in question.skills.all() if skill.is_active
        ]
        if not active_skills:
            errors.append(
                AssessmentStructureError(
                    code="question.missing_skill",
                    message="Each question must have at least one active skill.",
                    **identity,
                )
            )
        for skill in question.skills.all():
            if not skill.is_active:
                errors.append(
                    AssessmentStructureError(
                        code="question_skill.inactive",
                        message="A linked Skill is inactive.",
                        **identity,
                    )
                )
            elif (
                assessment.curriculum_subject_id
                and not skill_is_compatible_with_assessment(assessment, skill)
            ):
                errors.append(
                    AssessmentStructureError(
                        code="question_skill.incompatible_curriculum_offering",
                        message=(
                            "A linked Skill is not compatible with this "
                            "assessment's Curriculum Offering."
                        ),
                        **identity,
                    )
                )

        choices = sorted(
            question.choices.all(),
            key=lambda choice: (choice.position, choice.pk or 0),
        )
        rubric = list(question.rubric_criteria.all())
        if question.question_type == Question.QuestionType.ESSAY:
            groups = list(question.accepted_answer_groups.all())
            rubric_valid = bool(rubric) and sum(
                criterion.max_points for criterion in rubric
            ) == question.points
            if choices or groups:
                rubric_valid = False
            for expected_position, criterion in enumerate(rubric, start=1):
                if (
                    criterion.position != expected_position
                    or not criterion.title.strip()
                    or not criterion.description.strip()
                    or criterion.max_points < 1
                    or criterion.max_points > 100
                ):
                    rubric_valid = False
                    break
            if not rubric_valid:
                errors.append(
                    AssessmentStructureError(
                        code="question.invalid_rubric",
                        message=(
                            f"Question {question.position} needs a complete rubric "
                            "whose points equal the question total."
                        ),
                        **identity,
                    )
                )
            continue
        if rubric:
            errors.append(
                AssessmentStructureError(
                    code="question.unexpected_rubric",
                    message=(
                        f"Question {question.position} cannot use an Essay rubric."
                    ),
                    **identity,
                )
            )
        is_text_question = question.question_type in {
            Question.QuestionType.SHORT_ANSWER,
            Question.QuestionType.ENUMERATION,
        }
        if is_text_question:
            groups = list(question.accepted_answer_groups.all())
            if choices:
                errors.append(
                    AssessmentStructureError(
                        code="question.text_response_has_choices",
                        message=(
                            f"Question {question.position} cannot have choices."
                        ),
                        **identity,
                    )
                )
            if (
                question.question_type == Question.QuestionType.SHORT_ANSWER
                and len(groups) != 1
            ) or (
                question.question_type == Question.QuestionType.ENUMERATION
                and not groups
            ):
                errors.append(
                    AssessmentStructureError(
                        code="question.invalid_accepted_answers",
                        message=(
                            f"Question {question.position} needs complete accepted answers."
                        ),
                        **identity,
                    )
                )
            for expected_group_position, group in enumerate(groups, start=1):
                alternatives = list(group.alternatives.all())
                normalized = [
                    normalize_text_answer(alternative.text)
                    for alternative in alternatives
                ]
                if (
                    group.position != expected_group_position
                    or not alternatives
                    or any(not value for value in normalized)
                    or len(set(normalized)) != len(normalized)
                ):
                    errors.append(
                        AssessmentStructureError(
                            code="question.invalid_accepted_answers",
                            message=(
                                f"Question {question.position} needs complete accepted answers."
                            ),
                            **identity,
                        )
                    )
                    break
            continue

        if (
            question.question_type == Question.QuestionType.TRUE_FALSE
            and [
                (choice.position, choice.text)
                for choice in choices
            ]
            != [(1, "True"), (2, "False")]
        ):
            errors.append(
                AssessmentStructureError(
                    code="question.invalid_true_false_choices",
                    message=(
                        f"Question {question.position} must use the fixed "
                        "True and False choices."
                    ),
                    **identity,
                )
            )
        if len(choices) < 2:
            errors.append(
                AssessmentStructureError(
                    code="question.insufficient_choices",
                    message=(
                        f"Question {question.position} must have at least two "
                        "choices."
                    ),
                    **identity,
                )
            )

        for expected_choice_position, choice in enumerate(choices, start=1):
            choice_identity = _identity_fields(question, choice)
            if choice.position != expected_choice_position:
                errors.append(
                    AssessmentStructureError(
                        code="choice.position_gap",
                        message=(
                            f"Choice positions for question {question.position} "
                            "must be contiguous and start at 1."
                        ),
                        **choice_identity,
                    )
                )
            if not choice.text.strip():
                errors.append(
                    AssessmentStructureError(
                        code="choice.invalid_text",
                        message=(
                            f"Choice {choice.position} for question "
                            f"{question.position} needs text."
                        ),
                        **choice_identity,
                    )
                )

        correct_count = sum(choice.is_correct for choice in choices)
        if correct_count == 0:
            errors.append(
                AssessmentStructureError(
                    code="question.missing_correct_choice",
                    message=(
                        f"Question {question.position} needs one correct choice."
                    ),
                    **identity,
                )
            )
        elif correct_count > 1:
            errors.append(
                AssessmentStructureError(
                    code="question.multiple_correct_choices",
                    message=(
                        f"Question {question.position} must have only one "
                        "correct choice."
                    ),
                    **identity,
                )
            )

    return AssessmentValidationResult(
        valid=not errors,
        errors=tuple(errors),
    )


def normalize_text_answer(value):
    """Apply the deliberately narrow, grading-authoritative normalization."""
    return " ".join(value.strip().split()).casefold()


def _duplicate_assessment_title(source_title: str) -> str:
    suffix = " (Copy)"
    max_length = Assessment._meta.get_field("title").max_length
    return f"{source_title[: max_length - len(suffix)]}{suffix}"


def duplicate_assessment(assessment_id, actor) -> Assessment:
    """Copy one owned assessment's valid authoring aggregate into a new draft."""
    user_model = get_user_model()
    if getattr(actor, "role", None) not in {
        user_model.Role.ADMIN,
        user_model.Role.TEACHER,
    }:
        raise PermissionDenied

    allowed_statuses = {
        Assessment.Status.DRAFT,
        Assessment.Status.PUBLISHED,
        Assessment.Status.CLOSED,
        Assessment.Status.ARCHIVED,
    }

    try:
        with transaction.atomic():
            source = (
                Assessment.objects.select_for_update()
                .filter(pk=assessment_id, created_by=actor)
                .first()
            )
            if source is None:
                raise Http404
            if source.status not in allowed_statuses:
                raise ValidationError(
                    ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
                    code=ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                )
            if source.curriculum_subject_id is None:
                raise ValidationError(
                    ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
                    code=ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                )

            offering = (
                CurriculumSubject.objects.select_for_update()
                .filter(pk=source.curriculum_subject_id, is_active=True)
                .first()
            )
            if offering is None:
                raise ValidationError(
                    ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
                    code=ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                )

            questions = list(
                Question.objects.select_for_update()
                .filter(assessment=source)
                .order_by("position", "id")
            )
            question_ids = [question.pk for question in questions]
            list(
                Choice.objects.select_for_update()
                .filter(question_id__in=question_ids)
                .order_by("question_id", "position", "id")
            )
            groups = list(
                AcceptedAnswerGroup.objects.select_for_update()
                .filter(question_id__in=question_ids)
                .order_by("question_id", "position", "id")
            )
            list(
                AcceptedAnswerAlternative.objects.select_for_update()
                .filter(group__in=groups)
                .order_by("group_id", "id")
            )
            list(
                QuestionRubricCriterion.objects.select_for_update()
                .filter(question_id__in=question_ids)
                .order_by("question_id", "position", "id")
            )
            question_skill_links = list(
                QuestionSkill.objects.select_for_update()
                .filter(question_id__in=question_ids)
                .order_by("question_id", "skill_id")
            )
            skill_ids = {link.skill_id for link in question_skill_links}
            if skill_ids:
                list(
                    Skill.objects.select_for_update()
                    .filter(pk__in=skill_ids)
                    .order_by("pk")
                )
                list(
                    Skill.curriculum_subjects.through.objects.select_for_update()
                    .filter(
                        skill_id__in=skill_ids,
                        curriculumsubject_id=offering.pk,
                    )
                    .order_by("skill_id")
                )

            source = (
                Assessment.objects.prefetch_related(
                    "questions__choices",
                    "questions__accepted_answer_groups__alternatives",
                    "questions__rubric_criteria",
                    "questions__skills",
                )
                .filter(pk=source.pk)
                .get()
            )
            validation = validate_assessment_structure(source)
            if not validation.valid:
                raise ValidationError(
                    ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
                    code=ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                )

            duplicate = Assessment(
                created_by=actor,
                title=_duplicate_assessment_title(source.title),
                description=source.description,
                instructions=source.instructions,
                subject=source.subject,
                grade_level=source.grade_level,
                curriculum_subject=offering,
                status=Assessment.Status.DRAFT,
                duration_minutes=source.duration_minutes,
                randomize_delivery_order=source.randomize_delivery_order,
                answer_review_policy=source.answer_review_policy,
                result_release_mode=source.result_release_mode,
                results_released_at=None,
            )
            duplicate.full_clean()
            duplicate.save()

            for source_question in source.questions.all():
                duplicate_question = Question.objects.create(
                    assessment=duplicate,
                    question_type=source_question.question_type,
                    prompt=source_question.prompt,
                    position=source_question.position,
                    points=source_question.points,
                    explanation=source_question.explanation,
                )
                Choice.objects.bulk_create(
                    [
                        Choice(
                            question=duplicate_question,
                            text=source_choice.text,
                            position=source_choice.position,
                            is_correct=source_choice.is_correct,
                        )
                        for source_choice in source_question.choices.all()
                    ]
                )
                for source_group in source_question.accepted_answer_groups.all():
                    duplicate_group = AcceptedAnswerGroup.objects.create(
                        question=duplicate_question,
                        position=source_group.position,
                    )
                    AcceptedAnswerAlternative.objects.bulk_create(
                        AcceptedAnswerAlternative(
                            group=duplicate_group,
                            text=alternative.text,
                        )
                        for alternative in source_group.alternatives.all()
                    )
                QuestionRubricCriterion.objects.bulk_create(
                    QuestionRubricCriterion(
                        question=duplicate_question,
                        position=criterion.position,
                        title=criterion.title,
                        description=criterion.description,
                        max_points=criterion.max_points,
                    )
                    for criterion in source_question.rubric_criteria.all()
                )
                QuestionSkill.objects.bulk_create(
                    [
                        QuestionSkill(
                            question=duplicate_question,
                            skill_id=skill.pk,
                        )
                        for skill in source_question.skills.all()
                    ]
                )

            return duplicate
    except IntegrityError as exc:
        raise ValidationError(
            ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
            code=ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
        ) from exc


def publish_assessment(assessment_id, actor) -> AssessmentValidationResult:
    """Publish an owned draft after re-validating it under a row lock.

    The caller must not pre-fetch the assessment: this reloads and locks the
    row itself so the ownership/status check and the status write cannot be
    separated by a concurrent update.
    """
    user_model = get_user_model()
    allowed_roles = {
        user_model.Role.ADMIN,
        user_model.Role.TEACHER,
    }
    if getattr(actor, "role", None) not in allowed_roles:
        raise PermissionDenied

    with transaction.atomic():
        assessment = (
            Assessment.objects.select_for_update()
            .filter(
                pk=assessment_id,
                created_by=actor,
                status=Assessment.Status.DRAFT,
            )
            .first()
        )
        if assessment is None:
            raise Http404

        assessment = (
            Assessment.objects.prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
                "questions__skills",
            )
            .filter(pk=assessment.pk)
            .get()
        )

        result = validate_assessment_structure(assessment)
        if not result.valid:
            return result

        assessment.status = Assessment.Status.PUBLISHED
        assessment.save(update_fields=["status", "updated_at"])
        from audit_logs.services import record_success
        record_success(actor=actor, action="ASSESSMENT_PUBLISHED", target_type="ASSESSMENT",
                       target_id=assessment.pk, channel="TEACHER_UI")
        return result


def close_assessment(assessment_id, actor) -> Assessment:
    """Close an owned published assessment under an authoritative row lock.

    Repeating the transition for an already-closed assessment is deliberately
    idempotent and does not save the row, so ``updated_at`` remains unchanged.
    """
    user_model = get_user_model()
    allowed_roles = {
        user_model.Role.ADMIN,
        user_model.Role.TEACHER,
    }
    if getattr(actor, "role", None) not in allowed_roles:
        raise PermissionDenied

    with transaction.atomic():
        assessment = (
            Assessment.objects.select_for_update()
            .filter(pk=assessment_id, created_by=actor)
            .first()
        )
        if assessment is None:
            raise Http404

        if assessment.status == Assessment.Status.CLOSED:
            return assessment
        if assessment.status != Assessment.Status.PUBLISHED:
            raise ValidationError(
                ASSESSMENT_INVALID_TRANSITION_MESSAGE,
                code=ASSESSMENT_INVALID_TRANSITION_CODE,
            )

        from notifications.events import closure_candidates, results_available
        newly_stable_candidates = closure_candidates(assessment)

        # Closing is another authoritative reconciliation boundary. Finalize
        # only timed Attempts whose cutoff has already elapsed; active timers,
        # untimed assignments, and never-started work retain the established
        # close behavior. Locks continue in canonical Assessment -> Assignment
        # -> Attempt -> Draft -> Submission order.
        if assessment.duration_minutes is not None or StudentAssessmentAssignment.objects.filter(assessment=assessment, duration_minutes_override__isnull=False).exists():
            closed_at = timezone.now()
            candidates = (
                StudentAssessmentAssignment.objects.select_for_update()
                .select_related("student")
                .filter(
                    assessment=assessment,
                    started_at__isnull=False,
                    expires_at__isnull=False,
                )
                .order_by("id")
            )
            for assignment in candidates:
                attempt = current_assessment_attempt(
                    assignment,
                    for_update=True,
                )
                effective_cutoff = calculate_effective_assignment_cutoff(
                    due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
                    expires_at=attempt.expires_at,
                )
                if (
                    attempt.started_at is not None
                    and effective_cutoff is not None
                    and closed_at >= effective_cutoff
                    and _submission_for_attempt(attempt) is None
                ):
                    finalize_expired_assessment_attempt(
                        assignment.pk,
                        assignment.student,
                    )

        assessment.status = Assessment.Status.CLOSED
        assessment.save(update_fields=["status", "updated_at"])
        results_available(assessment, at=assessment.updated_at, assignment_ids=newly_stable_candidates)
        return assessment


def archive_assessment(assessment_id, actor) -> Assessment:
    """Archive an owned closed assessment under an authoritative row lock.

    An already-archived assessment is returned without saving, preserving its
    historical ``updated_at`` value for safe idempotent retries.
    """
    user_model = get_user_model()
    allowed_roles = {
        user_model.Role.ADMIN,
        user_model.Role.TEACHER,
    }
    if getattr(actor, "role", None) not in allowed_roles:
        raise PermissionDenied

    with transaction.atomic():
        assessment = (
            Assessment.objects.select_for_update()
            .filter(pk=assessment_id, created_by=actor)
            .first()
        )
        if assessment is None:
            raise Http404

        if assessment.status == Assessment.Status.ARCHIVED:
            return assessment
        if assessment.status != Assessment.Status.CLOSED:
            raise ValidationError(
                ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE,
                code=ASSESSMENT_INVALID_TRANSITION_CODE,
            )

        if Submission.objects.filter(
            assignment__assessment=assessment,
            status=Submission.Status.SUBMITTED,
        ).exists():
            raise ValidationError(
                ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE,
                code=ASSESSMENT_INVALID_TRANSITION_CODE,
            )

        if (
            assessment.result_release_mode
            == Assessment.ResultReleaseMode.MANUAL
            and assessment.results_released_at is None
            and Submission.objects.filter(
                assignment__assessment=assessment,
            ).exists()
        ):
            raise ValidationError(
                ASSESSMENT_RESULTS_UNRELEASED_MESSAGE,
                code=ASSESSMENT_RESULTS_UNRELEASED_CODE,
            )

        assessment.status = Assessment.Status.ARCHIVED
        assessment.save(update_fields=["status", "updated_at"])
        return assessment


def release_assessment_results(assessment_id, actor) -> Assessment:
    """Irreversibly release one owned MANUAL assessment's results.

    The Assessment row is the sole release-state owner. Returning an already
    released row without saving makes retries safe and preserves both the
    original release timestamp and ``updated_at``, including after Archive.
    """
    user_model = get_user_model()
    allowed_roles = {
        user_model.Role.ADMIN,
        user_model.Role.TEACHER,
    }
    if getattr(actor, "role", None) not in allowed_roles:
        raise PermissionDenied

    with transaction.atomic():
        assessment = (
            Assessment.objects.select_for_update()
            .filter(pk=assessment_id, created_by=actor)
            .first()
        )
        if assessment is None:
            raise Http404

        if (
            assessment.result_release_mode
            == Assessment.ResultReleaseMode.MANUAL
            and assessment.results_released_at is not None
        ):
            return assessment

        if (
            assessment.result_release_mode
            != Assessment.ResultReleaseMode.MANUAL
            or assessment.status != Assessment.Status.CLOSED
        ):
            raise ValidationError(
                RESULT_RELEASE_INVALID_TRANSITION_MESSAGE,
                code=RESULT_RELEASE_INVALID_TRANSITION_CODE,
            )

        if Submission.objects.filter(
            assignment__assessment=assessment,
            status=Submission.Status.SUBMITTED,
        ).exists():
            raise ValidationError(
                RESULT_RELEASE_INVALID_TRANSITION_MESSAGE,
                code=RESULT_RELEASE_INVALID_TRANSITION_CODE,
            )

        assessment.results_released_at = timezone.now()
        assessment.save(update_fields=["results_released_at", "updated_at"])
        from notifications.events import results_available
        results_available(assessment, at=assessment.results_released_at)
        return assessment


PROFICIENT_THRESHOLD = 80
DEVELOPING_THRESHOLD = 60

# This value and the encoded identity domains are part of the historical
# delivery-order contract. Future algorithms must use a new version rather
# than silently changing the order of existing attempts.
DELIVERY_ORDER_ALGORITHM_VERSION = "skilltrack-delivery-order-v1"


def _positive_delivery_identity(value, *, name):
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise ValueError(f"{name} must be a positive integer.")
    return value


def _delivery_order_rank(*parts):
    payload = "\x1f".join(
        (DELIVERY_ORDER_ALGORITHM_VERSION, *map(str, parts))
    ).encode("ascii")
    return sha256(payload).digest()


def question_delivery_rank(*, attempt_id, question_id):
    """Return the stable v1 presentation rank for one Attempt question."""
    attempt_id = _positive_delivery_identity(attempt_id, name="attempt_id")
    question_id = _positive_delivery_identity(question_id, name="question_id")
    return _delivery_order_rank("question", attempt_id, question_id)


def choice_delivery_rank(*, attempt_id, question_id, choice_id):
    """Return the stable v1 presentation rank for one choice in one question."""
    attempt_id = _positive_delivery_identity(attempt_id, name="attempt_id")
    question_id = _positive_delivery_identity(question_id, name="question_id")
    choice_id = _positive_delivery_identity(choice_id, name="choice_id")
    return _delivery_order_rank("choice", attempt_id, question_id, choice_id)


def deterministic_question_order(question_ids, *, attempt_id):
    """Return all question ids in stable Attempt-specific presentation order."""
    normalized = tuple(
        _positive_delivery_identity(question_id, name="question_id")
        for question_id in question_ids
    )
    return tuple(
        sorted(
            normalized,
            key=lambda question_id: (
                question_delivery_rank(
                    attempt_id=attempt_id,
                    question_id=question_id,
                ),
                question_id,
            ),
        )
    )


def deterministic_choice_order(choice_ids, *, attempt_id, question_id):
    """Return all choice ids in stable per-question presentation order."""
    normalized = tuple(
        _positive_delivery_identity(choice_id, name="choice_id")
        for choice_id in choice_ids
    )
    return tuple(
        sorted(
            normalized,
            key=lambda choice_id: (
                choice_delivery_rank(
                    attempt_id=attempt_id,
                    question_id=question_id,
                    choice_id=choice_id,
                ),
                choice_id,
            ),
        )
    )


@dataclass(frozen=True)
class SkillBreakdownEntry:
    skill_id: int
    skill_name: str
    earned: int
    possible: int
    percentage: int
    level: str

    def as_dict(self):
        return asdict(self)


@dataclass(frozen=True)
class SubmittedAnswer:
    question_id: int
    choice_id: int | None = None
    text_response: str | None = None
    enumeration_response: tuple[str, ...] | None = None


MAX_CONSTRUCTED_RESPONSE_ITEMS = 200


def _read_answer_entry(entry):
    """Validate one strict answer union without coercing identifiers."""
    try:
        question_id = entry["question_id"]
        if isinstance(question_id, bool) or not isinstance(question_id, int) or question_id < 1:
            raise ValueError
        response_keys = set(entry) & {
            "choice_id",
            "text_response",
            "enumeration_response",
        }
        if set(entry) - {"question_id", *response_keys} or len(response_keys) != 1:
            raise ValueError
        if "choice_id" in response_keys:
            choice_id = entry["choice_id"]
            if isinstance(choice_id, bool) or not isinstance(choice_id, int) or choice_id < 1:
                raise ValueError
            return SubmittedAnswer(question_id=question_id, choice_id=choice_id)
        if "text_response" in response_keys:
            value = entry["text_response"]
            if not isinstance(value, str):
                raise ValueError
            return SubmittedAnswer(question_id=question_id, text_response=value)
        values = entry["enumeration_response"]
        if (
            not isinstance(values, list)
            or len(values) > MAX_CONSTRUCTED_RESPONSE_ITEMS
            or any(not isinstance(value, str) for value in values)
        ):
            raise ValueError
        return SubmittedAnswer(
            question_id=question_id,
            enumeration_response=tuple(values),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise ValidationError(
            "Each answer must name a question and provide one valid response.",
            code="answers.malformed_entry",
        ) from exc


def _maximum_enumeration_matches(responses, accepted_groups):
    matches = [
        {
            index
            for index, alternatives in enumerate(accepted_groups)
            if response in alternatives
        }
        for response in responses
    ]
    response_for_group = {}

    def assign(response_index, visited_groups):
        for group_index in matches[response_index]:
            if group_index in visited_groups:
                continue
            visited_groups.add(group_index)
            previous = response_for_group.get(group_index)
            if previous is None or assign(previous, visited_groups):
                response_for_group[group_index] = response_index
                return True
        return False

    return sum(
        assign(response_index, set())
        for response_index in range(len(matches))
    )


def _score_text_response(question, answer):
    if question.question_type == Question.QuestionType.ESSAY:
        if not (answer.text_response or "").strip():
            return False, 0
        return None, None

    groups = [
        {
            normalize_text_answer(alternative.text)
            for alternative in group.alternatives.all()
        }
        for group in question.accepted_answer_groups.all()
    ]
    if question.question_type == Question.QuestionType.SHORT_ANSWER:
        normalized = normalize_text_answer(answer.text_response or "")
        if not normalized:
            return False, 0
        if normalized in groups[0]:
            return True, question.points
        return None, None

    normalized_responses = tuple(
        normalize_text_answer(item)
        for item in (answer.enumeration_response or ())
    )
    has_blank = any(not value for value in normalized_responses)
    responses = tuple(value for value in normalized_responses if value)
    # A repeated normalized response is one academic response, not multiple
    # independently matchable items. Keeping only its first occurrence for
    # matching prevents overlapping historical answer keys from consuming a
    # duplicate twice; the original length still makes the duplicate an
    # unmatched extra and therefore reviewable.
    distinct_responses = tuple(dict.fromkeys(responses))
    matched = _maximum_enumeration_matches(distinct_responses, groups)
    if (
        not has_blank
        and matched == len(groups)
        and len(responses) == len(groups)
    ):
        return True, question.points
    if len(responses) > matched:
        return None, None
    return False, 0


def submit_assessment_answers(assignment_id, student, answers) -> Submission:
    """Score a student's answers for their own assignment, exactly once.

    ``answers`` is an iterable of ``{"question_id": int, "choice_id": int}``
    mappings; turning request JSON into that shape is the API layer's job.

    The caller must not pre-fetch the assignment. A narrow, non-locking lookup
    discovers its assessment, then locks Assessment -> Assignment, matching
    close/unassign ordering so lifecycle changes and submissions serialize
    without a reverse-order deadlock.
    """
    with transaction.atomic():
        discovered = (
            StudentAssessmentAssignment.objects.filter(
                pk=assignment_id,
                student=student,
            )
            .values("assessment_id")
            .first()
        )
        # A missing assignment and someone else's assignment are reported
        # identically, so submitting cannot be used to probe for either.
        if discovered is None:
            raise Http404

        assessment = (
            Assessment.objects.select_for_update()
            .prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
            )
            .filter(
                pk=discovered["assessment_id"],
                status=Assessment.Status.PUBLISHED,
            )
            .first()
        )
        if assessment is None:
            raise Http404

        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(
                pk=assignment_id,
                student=student,
                assessment_id=assessment.pk,
            )
            .first()
        )
        # Either row may disappear between discovery and locking. Preserve the
        # same safe not-found response in that race.
        if assignment is None:
            raise Http404

        attempt = current_assessment_attempt(
            assignment,
            for_update=True,
        )

        # Keep the same Assessment -> Assignment -> Attempt -> Draft order used
        # by draft saves. Holding these locks through final persistence
        # serializes autosave with submission without reversing lock order.
        draft = _draft_for_attempt(attempt, for_update=True)

        if _submission_for_attempt(attempt) is not None:
            raise ValidationError(
                "This assessment has already been submitted.",
                code="submission.already_submitted",
            )

        enforce_assignment_access(assignment)

        questions = {
            question.pk: question for question in assessment.questions.all()
        }
        choices = {
            question.pk: {
                choice.pk: choice for choice in question.choices.all()
            }
            for question in assessment.questions.all()
        }

        submitted = [_read_answer_entry(entry) for entry in answers]

        # Duplicates are rejected first: they make "exactly one answer per
        # question" ambiguous, and would otherwise hide as a valid set.
        seen = set()
        duplicated = set()
        for answer in submitted:
            question_id = answer.question_id
            if question_id in seen:
                duplicated.add(question_id)
            seen.add(question_id)
        if duplicated:
            raise ValidationError(
                "Each question may be answered only once.",
                code="answers.duplicate_questions",
                params={"question_ids": sorted(duplicated)},
            )

        unknown = sorted(seen - questions.keys())
        if unknown:
            raise ValidationError(
                "Some answers do not belong to this assessment.",
                code="answers.unknown_questions",
                params={"question_ids": unknown},
            )

        missing = sorted(questions.keys() - seen)
        missing_objective = [
            question_id
            for question_id in missing
            if questions[question_id].question_type
            in {
                Question.QuestionType.MULTIPLE_CHOICE,
                Question.QuestionType.TRUE_FALSE,
            }
        ]
        if missing_objective:
            raise ValidationError(
                "Answer every question before submitting.",
                code="answers.missing_questions",
                params={"question_ids": missing_objective},
            )
        submitted.extend(
            SubmittedAnswer(question_id=question_id, text_response="")
            if questions[question_id].question_type
            in {Question.QuestionType.SHORT_ANSWER, Question.QuestionType.ESSAY}
            else SubmittedAnswer(question_id=question_id, enumeration_response=())
            for question_id in missing
        )

        mismatched = []
        for answer in submitted:
            question = questions[answer.question_id]
            if question.question_type in {
                Question.QuestionType.MULTIPLE_CHOICE,
                Question.QuestionType.TRUE_FALSE,
            }:
                valid = (
                    answer.choice_id is not None
                    and answer.choice_id in choices[answer.question_id]
                )
            elif question.question_type in {
                Question.QuestionType.SHORT_ANSWER,
                Question.QuestionType.ESSAY,
            }:
                valid = answer.text_response is not None
            else:
                valid = answer.enumeration_response is not None
            if not valid:
                mismatched.append(answer.question_id)
        if mismatched:
            raise ValidationError(
                "Each answer must select a choice from its own question.",
                code="answers.choice_question_mismatch",
                params={"question_ids": mismatched},
            )

        earned_points = 0
        total_points = 0
        scored = []
        has_pending = False
        for answer in submitted:
            question = questions[answer.question_id]
            choice = None
            if answer.choice_id is not None:
                choice = choices[answer.question_id][answer.choice_id]
                is_correct = choice.is_correct
                points_awarded = question.points if is_correct else 0
            else:
                is_correct, points_awarded = _score_text_response(question, answer)
            if points_awarded is not None:
                earned_points += points_awarded
            else:
                has_pending = True
            total_points += question.points
            scored.append((question, choice, answer, is_correct, points_awarded))

        # Re-check immediately before persistence so time spent validating and
        # scoring cannot carry an otherwise valid request past its deadline.
        enforce_assignment_access(assignment)
        submission = Submission.objects.create(
            assignment=assignment,
            attempt=attempt,
            status=(
                Submission.Status.SUBMITTED
                if has_pending
                else Submission.Status.SCORED
            ),
            earned_points=earned_points,
            total_points=total_points,
        )
        # ``submitted_at`` is the authoritative persisted server timestamp.
        # Raising here rolls the insert back if the deadline elapsed in the
        # narrow gap after the pre-persistence check.
        enforce_assignment_access(assignment, at=submission.submitted_at)
        StudentAnswer.objects.bulk_create(
            StudentAnswer(
                submission=submission,
                question=question,
                selected_choice=choice,
                text_response=answer.text_response,
                enumeration_response=(
                    list(answer.enumeration_response)
                    if answer.enumeration_response is not None
                    else None
                ),
                is_correct=is_correct,
                points_awarded=points_awarded,
            )
            for question, choice, answer, is_correct, points_awarded in scored
        )
        if draft is not None:
            # Cascading draft-answer cleanup is part of this atomic submission.
            # A cleanup/database error therefore preserves the complete draft.
            draft.delete()
        attempt.status = StudentAssessmentAttempt.Status.COMPLETED
        attempt.save(update_fields=("status",))
        # Sample authoritative server time once more after every persistence
        # step. Raising here rolls back the submission, its answers, and draft
        # cleanup if the effective cutoff was crossed during those writes.
        enforce_assignment_access(assignment)
        from notifications.events import submission_created
        submission_created(assessment, submission)
        return submission


# Fixed, safe assignment error codes and messages. These are the only text
# that may reach the API for an assignment failure; raw model/field messages,
# database ids, and model names must never be forwarded (see
# _assignment_validation_error and the callers below).
ASSIGNMENT_ALREADY_EXISTS_CODE = "assignment.already_exists"
ASSIGNMENT_ALREADY_EXISTS_MESSAGE = (
    "This student is already assigned to this assessment."
)
ASSIGNMENT_HAS_SUBMISSION_CODE = "assignment.has_submission"
ASSIGNMENT_HAS_SUBMISSION_MESSAGE = (
    "This assignment cannot be removed because the student has already "
    "submitted the assessment."
)
RETAKE_INVALID_TRANSITION_CODE = "assignment.retake_invalid_transition"
RETAKE_INVALID_TRANSITION_MESSAGE = (
    "A retake can be granted only for a published assessment after the "
    "current attempt is completed or expired."
)
ASSESSMENT_NOT_PUBLISHED_CODE = "assessment.not_published"
ASSESSMENT_NOT_PUBLISHED_MESSAGE = "Only published assessments can be assigned."
STUDENT_INELIGIBLE_CODE = "student.ineligible"
STUDENT_INELIGIBLE_MESSAGE = "Select an active student."
ASSIGNMENT_INVALID_CODE = "assignment.invalid"
ASSIGNMENT_INVALID_MESSAGE = "The assignment request could not be completed."
ASSIGNMENT_NOT_OPEN_CODE = "assignment.not_open"
ASSIGNMENT_NOT_OPEN_MESSAGE = "This assessment is not available yet."
ASSIGNMENT_DEADLINE_PASSED_CODE = "assignment.deadline_passed"
ASSIGNMENT_DEADLINE_PASSED_MESSAGE = (
    "The deadline for this assessment has passed."
)
ASSIGNMENT_NOT_STARTED_CODE = "assignment.not_started"
ASSIGNMENT_NOT_STARTED_MESSAGE = "Start this assessment before answering."
ASSIGNMENT_EXPIRED_CODE = "assignment.expired"
ASSIGNMENT_EXPIRED_MESSAGE = "The time limit for this assessment has expired."
ASSIGNMENT_NOT_EXPIRED_CODE = "assignment.not_expired"
ASSIGNMENT_NOT_EXPIRED_MESSAGE = "This timed assessment has not expired yet."
TIMED_ASSESSMENT_REQUIRED_CODE = "assignment.not_timed"
TIMED_ASSESSMENT_REQUIRED_MESSAGE = (
    "This assessment does not require a timed start."
)
TIMING_STATUS_UNTIMED = "UNTIMED"
TIMING_STATUS_NOT_STARTED = "NOT_STARTED"
TIMING_STATUS_ACTIVE = "ACTIVE"
TIMING_STATUS_EXPIRED = "EXPIRED"
TIMING_STATUS_SUBMITTED = "SUBMITTED"


@dataclass(frozen=True)
class StudentAssessmentTimingSnapshot:
    status: str
    availability_code: str | None
    available_from: datetime | None
    due_at: datetime | None
    started_at: datetime | None
    expires_at: datetime | None
    effective_cutoff: datetime | None
    server_now: datetime
    pre_start: dict | None = None
    allow_late_submissions: bool = False


def enforce_assignment_availability(assignment, *, at=None) -> None:
    """Reject an assignment outside its inclusive-open/exclusive-close window."""
    current_time = at or timezone.now()
    if assignment.available_from and current_time < assignment.available_from:
        raise ValidationError(
            ASSIGNMENT_NOT_OPEN_MESSAGE,
            code=ASSIGNMENT_NOT_OPEN_CODE,
        )
    if effective_due_at(assignment) and not assignment.allow_late_submissions and current_time >= effective_due_at(assignment):
        raise ValidationError(
            ASSIGNMENT_DEADLINE_PASSED_MESSAGE,
            code=ASSIGNMENT_DEADLINE_PASSED_CODE,
        )


def calculate_duration_expiry(started_at, duration_minutes):
    """Return the duration-derived expiry for one authoritative start time."""
    if duration_minutes is None:
        return None
    return started_at + timedelta(minutes=duration_minutes)


def calculate_effective_assignment_cutoff(*, due_at=None, expires_at=None, allow_late_submissions=False):
    """Return the earliest configured assignment cutoff, if one exists."""
    cutoffs = [value for value in (None if allow_late_submissions else due_at, expires_at) if value is not None]
    return min(cutoffs) if cutoffs else None


def _initial_attempt_status(assignment, *, at=None):
    """Return attempt 1's compatibility state from authoritative legacy data."""
    current_time = at
    effective_cutoff = calculate_effective_assignment_cutoff(
        due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
        expires_at=assignment.expires_at,
    )
    if (
        current_time is not None
        and effective_cutoff is not None
        and current_time >= effective_cutoff
    ):
        return StudentAssessmentAttempt.Status.EXPIRED
    if assignment.assessment.status in {
        Assessment.Status.CLOSED,
        Assessment.Status.ARCHIVED,
    }:
        return StudentAssessmentAttempt.Status.CANCELLED
    if assignment.started_at is not None:
        return StudentAssessmentAttempt.Status.ACTIVE
    return StudentAssessmentAttempt.Status.READY


def ensure_initial_assessment_attempt(
    assignment,
    *,
    for_update=False,
) -> StudentAssessmentAttempt:
    """Return attempt 1, creating it for a supported legacy assignment path.

    Callers creating or locking assignments already run inside ``atomic()``.
    That keeps assignment creation and this compatibility row indivisible and
    preserves the evolving Assessment -> Assignment -> Attempt lock order.
    """
    queryset = StudentAssessmentAttempt.objects.filter(
        assignment=assignment,
        attempt_number=1,
    )
    if for_update:
        queryset = queryset.select_for_update()
    attempt = queryset.first()
    if attempt is not None:
        return attempt

    return StudentAssessmentAttempt.objects.create(
        assignment=assignment,
        attempt_number=1,
        status=_initial_attempt_status(assignment),
        started_at=assignment.started_at,
        expires_at=assignment.expires_at,
    )


def current_assessment_attempt(
    assignment,
    *,
    for_update=False,
) -> StudentAssessmentAttempt:
    """Return the latest attempt while preserving legacy Attempt 1 creation."""
    ensure_initial_assessment_attempt(assignment, for_update=for_update)
    queryset = StudentAssessmentAttempt.objects.filter(assignment=assignment)
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.order_by("-attempt_number", "-id").first()


def _submission_for_attempt(attempt, *, for_update=False):
    queryset = Submission.objects.filter(attempt=attempt)
    if attempt.attempt_number == 1:
        # Compatibility for test/admin-created legacy rows that have not gone
        # through the 0011 backfill or the supported submission service.
        queryset = Submission.objects.filter(
            Q(attempt=attempt)
            | Q(attempt__isnull=True, assignment=attempt.assignment)
        )
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.order_by("-submitted_at", "-id").first()


def _draft_for_attempt(attempt, *, for_update=False):
    queryset = StudentAssessmentDraft.objects.filter(attempt=attempt)
    if attempt.attempt_number == 1:
        queryset = StudentAssessmentDraft.objects.filter(
            Q(attempt=attempt)
            | Q(attempt__isnull=True, assignment=attempt.assignment)
        )
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.order_by("-updated_at", "-id").first()


def latest_submission_for_assignment(assignment, *, for_update=False):
    """Return the newest submitted attempt for assignment-keyed read APIs."""
    queryset = Submission.objects.filter(assignment=assignment).order_by(
        "-attempt__attempt_number",
        "-submitted_at",
        "-id",
    )
    if for_update:
        # Ordering by nullable legacy attempt linkage uses an OUTER JOIN.
        # PostgreSQL cannot apply FOR UPDATE to that joined nullable side, so
        # discover the exact Submission id first and lock only that row.
        submission_id = queryset.values_list("pk", flat=True).first()
        if submission_id is None:
            return None
        return Submission.objects.select_for_update().filter(
            pk=submission_id,
        ).first()
    return queryset.first()


def _official_attempt_number(submission):
    """Return the compatible attempt number for a valid result candidate."""
    if submission.attempt_id is None:
        return 1
    if submission.attempt.status != StudentAssessmentAttempt.Status.COMPLETED:
        return None
    return submission.attempt.attempt_number


def _is_better_official_result(candidate, current):
    """Compare two valid result candidates without rounded percentages."""
    candidate_fraction = candidate.earned_points * current.total_points
    current_fraction = current.earned_points * candidate.total_points
    if candidate_fraction != current_fraction:
        return candidate_fraction > current_fraction
    if candidate.earned_points != current.earned_points:
        return candidate.earned_points > current.earned_points
    candidate_attempt = _official_attempt_number(candidate)
    current_attempt = _official_attempt_number(current)
    if candidate_attempt != current_attempt:
        return candidate_attempt < current_attempt
    return candidate.pk < current.pk


def official_submission_for_assignment(
    assignment, *, for_update=False, submissions=None,
):
    """Return the deterministic, computed official result for an assignment.

    Invalid historical scores fail closed. Linked submissions participate only
    after their Attempt is COMPLETED; a nullable legacy link uses the existing
    Attempt 1 compatibility rule.
    """
    if submissions is None:
        submissions = list(
            Submission.objects.filter(assignment=assignment)
            .select_related("attempt")
            .order_by("id")
        )
    official = None
    for submission in submissions:
        if submission.assignment_id != assignment.pk:
            continue
        if submission.status not in {
            Submission.Status.SCORED,
            Submission.Status.RESULT_PUBLISHED,
        }:
            continue
        if _official_attempt_number(submission) is None:
            continue
        if (
            submission.total_points <= 0
            or submission.earned_points < 0
            or submission.earned_points > submission.total_points
        ):
            continue
        if official is None or _is_better_official_result(submission, official):
            official = submission
    if official is None or not for_update:
        return official
    return (
        Submission.objects.select_for_update()
        .filter(pk=official.pk)
        .first()
    )


@dataclass(frozen=True)
class AssignmentResultSnapshot:
    """Preloaded read-only context; reporting must not create legacy Attempts."""

    attempt: StudentAssessmentAttempt
    current_submission: Submission | None
    official_submission: Submission | None


def official_result_is_stable(assignment, *, at=None, snapshot=None):
    """Whether no newer actionable attempt can still change the result."""
    official = (
        snapshot.official_submission if snapshot is not None
        else official_submission_for_assignment(assignment)
    )
    if official is None:
        return False
    current = (
        snapshot.attempt if snapshot is not None
        else current_assessment_attempt(assignment)
    )
    current_submission = (
        snapshot.current_submission if snapshot is not None
        else _submission_for_attempt(current)
    )
    if (
        current.assignment_id != assignment.pk
        or official.assignment_id != assignment.pk
        or (current_submission is not None
            and current_submission.assignment_id != assignment.pk)
    ):
        return False
    if (
        current_submission is not None
        and current_submission.status == Submission.Status.SUBMITTED
    ):
        return False
    if (
        assignment.assessment.status == Assessment.Status.PUBLISHED
        and current.attempt_number > _official_attempt_number(official)
        and _effective_attempt_status(assignment, current, at=at)
        in {
            StudentAssessmentAttempt.Status.READY,
            StudentAssessmentAttempt.Status.ACTIVE,
        }
    ):
        return False
    return True


def official_result_is_visible(assignment, *, at=None, snapshot=None):
    """Whether Student/new Parent reads may expose the computed result."""
    return (
        assessment_results_are_visible(assignment.assessment)
        and official_result_is_stable(assignment, at=at, snapshot=snapshot)
    )


def current_submission_for_assignment(
    assignment,
    *,
    attempt=None,
    for_update=False,
):
    """Return a submission for one trusted current Attempt.

    Passing the already-resolved Attempt lets a caller keep its submission
    decision and later delivery work on one consistent Attempt snapshot. A
    mismatched Attempt fails closed rather than crossing assignment bounds.
    """
    if attempt is None:
        attempt = current_assessment_attempt(assignment, for_update=for_update)
    elif attempt.assignment_id != assignment.pk:
        return None
    return _submission_for_attempt(attempt, for_update=for_update)


def _mirror_assignment_timing_to_attempt(assignment, attempt):
    """Keep the current attempt synchronized with assignment compatibility fields."""
    update_fields = []
    if attempt.started_at != assignment.started_at:
        attempt.started_at = assignment.started_at
        update_fields.append("started_at")
    if attempt.expires_at != assignment.expires_at:
        attempt.expires_at = assignment.expires_at
        update_fields.append("expires_at")
    if (
        assignment.started_at is not None
        and attempt.status == StudentAssessmentAttempt.Status.READY
    ):
        attempt.status = StudentAssessmentAttempt.Status.ACTIVE
        update_fields.append("status")
    if update_fields:
        attempt.save(update_fields=update_fields)


def enforce_assignment_access(assignment, *, at=None) -> None:
    """Enforce scheduling plus the server-authoritative timed attempt window."""
    current_time = at or timezone.now()
    enforce_assignment_availability(assignment, at=current_time)

    if effective_duration_minutes(assignment) is None:
        return
    if assignment.started_at is None or assignment.expires_at is None:
        raise ValidationError(
            ASSIGNMENT_NOT_STARTED_MESSAGE,
            code=ASSIGNMENT_NOT_STARTED_CODE,
        )

    effective_cutoff = calculate_effective_assignment_cutoff(
        due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
        expires_at=assignment.expires_at,
    )
    if effective_cutoff and current_time >= effective_cutoff:
        raise ValidationError(
            ASSIGNMENT_EXPIRED_MESSAGE,
            code=ASSIGNMENT_EXPIRED_CODE,
        )


def build_student_assessment_timing_snapshot(
    assignment,
    *,
    at=None,
    is_submitted=False,
):
    """Describe one assignment's timing using an authoritative server time."""
    server_now = at or timezone.now()
    effective_cutoff = calculate_effective_assignment_cutoff(
        due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
        expires_at=assignment.expires_at,
    )

    availability_code = None
    if not is_submitted:
        if assignment.available_from and server_now < assignment.available_from:
            availability_code = ASSIGNMENT_NOT_OPEN_CODE
        elif effective_due_at(assignment) and not assignment.allow_late_submissions and server_now >= effective_due_at(assignment):
            availability_code = ASSIGNMENT_DEADLINE_PASSED_CODE

    if is_submitted:
        timing_status = TIMING_STATUS_SUBMITTED
    elif effective_duration_minutes(assignment) is None:
        timing_status = TIMING_STATUS_UNTIMED
    elif assignment.started_at is None:
        if effective_cutoff and server_now >= effective_cutoff:
            timing_status = TIMING_STATUS_EXPIRED
        else:
            timing_status = TIMING_STATUS_NOT_STARTED
    elif effective_cutoff and server_now >= effective_cutoff:
        timing_status = TIMING_STATUS_EXPIRED
    else:
        timing_status = TIMING_STATUS_ACTIVE

    return StudentAssessmentTimingSnapshot(
        status=timing_status,
        availability_code=availability_code,
        available_from=assignment.available_from,
        due_at=effective_due_at(assignment),
        started_at=assignment.started_at,
        expires_at=assignment.expires_at,
        effective_cutoff=effective_cutoff,
        server_now=server_now,
        allow_late_submissions=assignment.allow_late_submissions,
    )


def get_student_assessment_timing_status(assignment_id, student):
    """Return authoritative timing status for one owned student assignment."""
    user_model = get_user_model()
    if getattr(student, "role", None) != user_model.Role.STUDENT:
        raise PermissionDenied

    assignment = (
        StudentAssessmentAssignment.objects.select_related("assessment")
        .filter(pk=assignment_id, student=student)
        .first()
    )
    if assignment is None:
        raise Http404

    attempt = current_assessment_attempt(assignment)
    is_submitted = _submission_for_attempt(attempt) is not None
    if (
        not is_submitted
        and assignment.assessment.status != Assessment.Status.PUBLISHED
    ):
        raise Http404

    snapshot = build_student_assessment_timing_snapshot(
        assignment,
        is_submitted=is_submitted,
    )
    if snapshot.status == TIMING_STATUS_NOT_STARTED and snapshot.availability_code is None:
        assessment = assignment.assessment
        totals = assessment.questions.aggregate(points=Sum("points"))
        return replace(snapshot, pre_start={
            "title": assessment.title, "question_count": assessment.questions.count(),
            "total_points": totals["points"] or 0,
            "duration_minutes": effective_duration_minutes(assignment),
            "attempts_allowed": attempt.attempt_number,
            **({"attempt_limit_override": assignment.attempt_limit_override} if getattr(assignment, "attempt_limit_override", None) is not None else {}),
            "instructions": assessment.instructions,
            "track_focus_changes": assessment.track_focus_changes,
        })
    return snapshot


def start_timed_assessment_assignment(assignment_id, student):
    """Atomically record one server-authoritative start for a timed assignment."""
    user_model = get_user_model()
    if getattr(student, "role", None) != user_model.Role.STUDENT:
        raise PermissionDenied

    with transaction.atomic():
        discovered = (
            StudentAssessmentAssignment.objects.filter(
                pk=assignment_id,
                student=student,
            )
            .values("assessment_id")
            .first()
        )
        if discovered is None:
            raise Http404

        assessment = (
            Assessment.objects.select_for_update()
            .filter(
                pk=discovered["assessment_id"],
                status=Assessment.Status.PUBLISHED,
            )
            .first()
        )
        if assessment is None:
            raise Http404

        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(
                pk=assignment_id,
                student=student,
                assessment=assessment,
            )
            .first()
        )
        if assignment is None:
            raise Http404

        attempt = current_assessment_attempt(
            assignment,
            for_update=True,
        )

        if _submission_for_attempt(attempt) is not None:
            raise ValidationError(
                "This assessment has already been submitted.",
                code="submission.already_submitted",
            )

        if effective_duration_minutes(assignment) is None:
            raise ValidationError(
                TIMED_ASSESSMENT_REQUIRED_MESSAGE,
                code=TIMED_ASSESSMENT_REQUIRED_CODE,
            )

        authoritative_start = timezone.now()
        enforce_assignment_availability(assignment, at=authoritative_start)

        if assignment.started_at is not None:
            _mirror_assignment_timing_to_attempt(assignment, attempt)
            return assignment

        assignment.started_at = authoritative_start
        assignment.expires_at = calculate_duration_expiry(
            authoritative_start,
            effective_duration_minutes(assignment),
        )
        assignment.save(update_fields=("started_at", "expires_at"))
        _mirror_assignment_timing_to_attempt(assignment, attempt)
        return assignment


def finalize_expired_assessment_attempt(assignment_id, student) -> Submission:
    """Finalize one expired timed Attempt from its committed draft snapshot.

    The request carries no answers. Assessment questions and the selected
    choices already committed by autosave are read under the canonical
    Assessment -> Assignment -> Attempt -> Draft lock order. Repeated calls
    return the one existing Submission for the Attempt.
    """
    with transaction.atomic():
        discovered = (
            StudentAssessmentAssignment.objects.filter(
                pk=assignment_id,
                student=student,
            )
            .values("assessment_id")
            .first()
        )
        if discovered is None:
            raise Http404

        assessment = (
            Assessment.objects.select_for_update()
            .prefetch_related(
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
            )
            .filter(pk=discovered["assessment_id"])
            .first()
        )
        if assessment is None:
            raise Http404

        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(
                pk=assignment_id,
                student=student,
                assessment=assessment,
            )
            .first()
        )
        if assignment is None:
            raise Http404

        attempt = current_assessment_attempt(assignment, for_update=True)
        draft = _draft_for_attempt(attempt, for_update=True)

        existing = _submission_for_attempt(attempt)
        if existing is not None:
            return existing

        if assessment.status != Assessment.Status.PUBLISHED:
            raise Http404

        if effective_duration_minutes(assignment) is None:
            raise ValidationError(
                TIMED_ASSESSMENT_REQUIRED_MESSAGE,
                code=TIMED_ASSESSMENT_REQUIRED_CODE,
            )
        if attempt.started_at is None or attempt.expires_at is None:
            raise ValidationError(
                ASSIGNMENT_NOT_STARTED_MESSAGE,
                code=ASSIGNMENT_NOT_STARTED_CODE,
            )

        effective_cutoff = calculate_effective_assignment_cutoff(
            due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
            expires_at=attempt.expires_at,
        )
        if effective_cutoff is None or timezone.now() < effective_cutoff:
            raise ValidationError(
                ASSIGNMENT_NOT_EXPIRED_MESSAGE,
                code=ASSIGNMENT_NOT_EXPIRED_CODE,
            )

        questions = {question.pk: question for question in assessment.questions.all()}
        selections = []
        if draft is not None:
            selections = list(
                # ``selected_choice`` is nullable for constructed-response
                # drafts. Lock only the draft-answer rows so PostgreSQL does
                # not try to lock the nullable side of the OUTER JOIN.
                StudentAssessmentDraftAnswer.objects.select_for_update(of=("self",))
                .select_related("selected_choice")
                .filter(draft=draft)
                .order_by("question_id", "id")
            )

        earned_points = 0
        scored = []
        has_pending = False
        for selection in selections:
            question = questions.get(selection.question_id)
            choice = selection.selected_choice
            if question is None:
                raise ValidationError(
                    "The saved draft cannot be finalized.",
                    code="answers.invalid",
                )
            answer = SubmittedAnswer(
                question_id=selection.question_id,
                choice_id=selection.selected_choice_id,
                text_response=selection.text_response,
                enumeration_response=(
                    tuple(selection.enumeration_response)
                    if selection.enumeration_response is not None
                    else None
                ),
            )
            if choice is not None:
                if choice.question_id != selection.question_id:
                    raise ValidationError(
                        "The saved draft cannot be finalized.",
                        code="answers.invalid",
                    )
                is_correct = choice.is_correct
                points_awarded = question.points if is_correct else 0
            else:
                is_correct, points_awarded = _score_text_response(question, answer)
            if points_awarded is None:
                has_pending = True
            else:
                earned_points += points_awarded
            scored.append((question, choice, answer, is_correct, points_awarded))

        selected_question_ids = {selection.question_id for selection in selections}
        for question in questions.values():
            if question.pk in selected_question_ids or question.question_type not in {
                Question.QuestionType.SHORT_ANSWER,
                Question.QuestionType.ENUMERATION,
                Question.QuestionType.ESSAY,
            }:
                continue
            answer = (
                SubmittedAnswer(question_id=question.pk, text_response="")
                if question.question_type
                in {Question.QuestionType.SHORT_ANSWER, Question.QuestionType.ESSAY}
                else SubmittedAnswer(question_id=question.pk, enumeration_response=())
            )
            scored.append((question, None, answer, False, 0))

        submission = Submission.objects.create(
            assignment=assignment,
            attempt=attempt,
            status=(
                Submission.Status.SUBMITTED
                if has_pending
                else Submission.Status.SCORED
            ),
            earned_points=earned_points,
            total_points=sum(question.points for question in questions.values()),
        )
        StudentAnswer.objects.bulk_create(
            StudentAnswer(
                submission=submission,
                question=question,
                selected_choice=choice,
                text_response=answer.text_response,
                enumeration_response=(
                    list(answer.enumeration_response)
                    if answer.enumeration_response is not None
                    else None
                ),
                is_correct=is_correct,
                points_awarded=points_awarded,
            )
            for question, choice, answer, is_correct, points_awarded in scored
        )
        if draft is not None:
            draft.delete()
        attempt.status = StudentAssessmentAttempt.Status.COMPLETED
        attempt.save(update_fields=("status",))
        from notifications.events import submission_created
        submission_created(assessment, submission)
        return submission


MAX_DRAFT_ANSWERS = 200
MAX_DATABASE_ID = (1 << 63) - 1
DRAFT_VERSION_CONFLICT_CODE = "draft.version_conflict"
DRAFT_VERSION_CONFLICT_MESSAGE = (
    "This draft has changed. Reload it before saving again."
)
DRAFT_INVALID_REVISION_CODE = "draft.invalid_revision"
DRAFT_INVALID_REVISION_MESSAGE = "Use a valid draft revision."
DRAFT_TOO_MANY_ANSWERS_CODE = "draft.too_many_answers"
DRAFT_TOO_MANY_ANSWERS_MESSAGE = (
    f"A draft may contain at most {MAX_DRAFT_ANSWERS} answers."
)
DRAFT_MALFORMED_ANSWER_CODE = "draft.malformed_answer"
DRAFT_MALFORMED_ANSWER_MESSAGE = (
    "Each draft answer must name a question and its selected choice."
)
DRAFT_DUPLICATE_QUESTIONS_CODE = "draft.duplicate_questions"
DRAFT_DUPLICATE_QUESTIONS_MESSAGE = (
    "Each question may appear only once in a draft."
)
DRAFT_UNKNOWN_QUESTIONS_CODE = "draft.unknown_questions"
DRAFT_UNKNOWN_QUESTIONS_MESSAGE = (
    "Some draft answers do not belong to this assessment."
)
DRAFT_CHOICE_QUESTION_MISMATCH_CODE = "draft.choice_question_mismatch"
DRAFT_CHOICE_QUESTION_MISMATCH_MESSAGE = (
    "Each draft answer must select a choice from its own question."
)


@dataclass(frozen=True)
class StudentAssessmentDraftSelection:
    question_id: int
    choice_id: int | None = None
    text_response: str | None = None
    enumeration_response: tuple[str, ...] | None = None

    def as_dict(self):
        payload = {"question_id": self.question_id}
        if self.choice_id is not None:
            payload["choice_id"] = self.choice_id
        elif self.text_response is not None:
            payload["text_response"] = self.text_response
        else:
            payload["enumeration_response"] = list(self.enumeration_response or ())
        return payload


@dataclass(frozen=True)
class StudentAssessmentDraftSnapshot:
    revision: int
    updated_at: datetime | None
    answers: tuple[StudentAssessmentDraftSelection, ...]

    def as_dict(self):
        return {
            "revision": self.revision,
            "updated_at": self.updated_at,
            "answers": [answer.as_dict() for answer in self.answers],
        }


def _empty_student_draft_snapshot():
    return StudentAssessmentDraftSnapshot(
        revision=0,
        updated_at=None,
        answers=(),
    )


def _parse_draft_resource_id(value):
    if (
        isinstance(value, bool)
        or isinstance(value, float)
        or not isinstance(value, (int, str))
    ):
        raise ValueError
    parsed = int(value)
    if parsed <= 0 or parsed > MAX_DATABASE_ID:
        raise ValueError
    return parsed


def _read_draft_answer_entry(entry):
    try:
        question_id = _parse_draft_resource_id(entry["question_id"])
        allowed = {"question_id", "choice_id", "text_response", "enumeration_response"}
        response_keys = set(entry) - {"question_id"}
        if set(entry) - allowed or len(response_keys) != 1:
            raise ValueError
        if "choice_id" in response_keys:
            return StudentAssessmentDraftSelection(
                question_id=question_id,
                choice_id=_parse_draft_resource_id(entry["choice_id"]),
            )
        if "text_response" in response_keys:
            value = entry["text_response"]
            if not isinstance(value, str):
                raise ValueError
            return StudentAssessmentDraftSelection(
                question_id=question_id,
                text_response=value,
            )
        values = entry["enumeration_response"]
        if (
            not isinstance(values, list)
            or len(values) > MAX_CONSTRUCTED_RESPONSE_ITEMS
            or any(not isinstance(value, str) for value in values)
        ):
            raise ValueError
        return StudentAssessmentDraftSelection(
            question_id=question_id,
            enumeration_response=tuple(values),
        )
    except (KeyError, TypeError, ValueError) as exc:
        raise ValidationError(
            DRAFT_MALFORMED_ANSWER_MESSAGE,
            code=DRAFT_MALFORMED_ANSWER_CODE,
        ) from exc


def _normalise_draft_answer_entries(answers):
    try:
        bounded_answers = list(islice(iter(answers), MAX_DRAFT_ANSWERS + 1))
    except TypeError as exc:
        raise ValidationError(
            DRAFT_MALFORMED_ANSWER_MESSAGE,
            code=DRAFT_MALFORMED_ANSWER_CODE,
        ) from exc

    if len(bounded_answers) > MAX_DRAFT_ANSWERS:
        raise ValidationError(
            DRAFT_TOO_MANY_ANSWERS_MESSAGE,
            code=DRAFT_TOO_MANY_ANSWERS_CODE,
        )

    submitted = [_read_draft_answer_entry(entry) for entry in bounded_answers]
    seen = set()
    duplicated = set()
    for answer in submitted:
        question_id = answer.question_id
        if question_id in seen:
            duplicated.add(question_id)
        seen.add(question_id)
    if duplicated:
        raise ValidationError(
            DRAFT_DUPLICATE_QUESTIONS_MESSAGE,
            code=DRAFT_DUPLICATE_QUESTIONS_CODE,
            params={"question_ids": sorted(duplicated)},
        )
    return submitted


def _validate_draft_revision(revision):
    if isinstance(revision, bool) or not isinstance(revision, int) or revision < 0:
        raise ValidationError(
            DRAFT_INVALID_REVISION_MESSAGE,
            code=DRAFT_INVALID_REVISION_CODE,
        )


def _lock_student_draft_context(assignment_id, student):
    """Lock Assessment -> Assignment -> Attempt -> Draft for one student."""
    discovered = (
        StudentAssessmentAssignment.objects.filter(
            pk=assignment_id,
            student=student,
        )
        .values("assessment_id")
        .first()
    )
    if discovered is None:
        raise Http404

    assessment = (
        Assessment.objects.select_for_update()
        .filter(
            pk=discovered["assessment_id"],
            status=Assessment.Status.PUBLISHED,
        )
        .first()
    )
    if assessment is None:
        raise Http404

    assignment = (
        StudentAssessmentAssignment.objects.select_for_update()
        .filter(
            pk=assignment_id,
            student=student,
            assessment=assessment,
        )
        .first()
    )
    if assignment is None:
        raise Http404

    attempt = current_assessment_attempt(
        assignment,
        for_update=True,
    )

    draft = _draft_for_attempt(attempt, for_update=True)
    if _submission_for_attempt(attempt) is not None:
        raise ValidationError(
            "This assessment has already been submitted.",
            code="submission.already_submitted",
        )
    enforce_assignment_access(assignment)
    return assessment, assignment, attempt, draft


def _locked_draft_snapshot(draft):
    if draft is None:
        return _empty_student_draft_snapshot()
    answers = tuple(
        StudentAssessmentDraftSelection(
            question_id=answer.question_id,
            choice_id=answer.selected_choice_id,
            text_response=answer.text_response,
            enumeration_response=(
                tuple(answer.enumeration_response)
                if answer.enumeration_response is not None
                else None
            ),
        )
        for answer in StudentAssessmentDraftAnswer.objects.select_for_update()
        .filter(draft=draft)
        .order_by("question_id", "id")
    )
    return StudentAssessmentDraftSnapshot(
        revision=draft.revision,
        updated_at=draft.updated_at,
        answers=answers,
    )


def load_student_assessment_draft(
    assignment_id,
    student,
) -> StudentAssessmentDraftSnapshot:
    """Load a coherent draft snapshot for the owning student."""
    with transaction.atomic():
        _assessment, _assignment, _attempt, draft = _lock_student_draft_context(
            assignment_id,
            student,
        )
        return _locked_draft_snapshot(draft)


def save_student_assessment_draft(
    assignment_id,
    student,
    *,
    revision,
    answers,
) -> StudentAssessmentDraftSnapshot:
    """Atomically replace one student's complete draft-answer snapshot."""
    _validate_draft_revision(revision)
    submitted = _normalise_draft_answer_entries(answers)

    with transaction.atomic():
        assessment, assignment, attempt, draft = _lock_student_draft_context(
            assignment_id,
            student,
        )

        question_ids = {answer.question_id for answer in submitted}
        questions = {
            question.pk: question
            for question in Question.objects.filter(
                assessment=assessment,
                pk__in=question_ids,
            )
        }
        unknown = sorted(question_ids - questions.keys())
        if unknown:
            raise ValidationError(
                DRAFT_UNKNOWN_QUESTIONS_MESSAGE,
                code=DRAFT_UNKNOWN_QUESTIONS_CODE,
                params={"question_ids": unknown},
            )

        choice_ids = {
            answer.choice_id for answer in submitted if answer.choice_id is not None
        }
        choice_questions = dict(
            Choice.objects.filter(pk__in=choice_ids).values_list(
                "pk",
                "question_id",
            )
        )
        mismatched = sorted(
            answer.question_id
            for answer in submitted
            if (
                questions[answer.question_id].question_type
                in {Question.QuestionType.MULTIPLE_CHOICE, Question.QuestionType.TRUE_FALSE}
                and (
                    answer.choice_id is None
                    or choice_questions.get(answer.choice_id) != answer.question_id
                )
            )
            or (
                questions[answer.question_id].question_type
                == Question.QuestionType.SHORT_ANSWER
                and answer.text_response is None
            )
            or (
                questions[answer.question_id].question_type
                == Question.QuestionType.ESSAY
                and answer.text_response is None
            )
            or (
                questions[answer.question_id].question_type
                == Question.QuestionType.ENUMERATION
                and answer.enumeration_response is None
            )
        )
        if mismatched:
            raise ValidationError(
                DRAFT_CHOICE_QUESTION_MISMATCH_MESSAGE,
                code=DRAFT_CHOICE_QUESTION_MISMATCH_CODE,
                params={"question_ids": mismatched},
            )

        requested_answers = tuple(sorted(submitted, key=lambda answer: answer.question_id))
        current = _locked_draft_snapshot(draft)

        if requested_answers == current.answers:
            if revision not in {current.revision, max(0, current.revision - 1)}:
                raise ValidationError(
                    DRAFT_VERSION_CONFLICT_MESSAGE,
                    code=DRAFT_VERSION_CONFLICT_CODE,
                )
            enforce_assignment_access(assignment)
            return current

        if revision != current.revision:
            raise ValidationError(
                DRAFT_VERSION_CONFLICT_MESSAGE,
                code=DRAFT_VERSION_CONFLICT_CODE,
            )

        # Re-check immediately before persistence so validation cannot carry a
        # write past the strict deadline. The Assessment and Assignment locks
        # also serialize this check against the established submit path.
        if _submission_for_attempt(attempt) is not None:
            raise ValidationError(
                "This assessment has already been submitted.",
                code="submission.already_submitted",
            )
        enforce_assignment_access(assignment)

        if draft is None:
            draft = StudentAssessmentDraft.objects.create(
                assignment=assignment,
                attempt=attempt,
                revision=1,
            )
        else:
            if draft.attempt_id is None:
                draft.attempt = attempt
                draft.save(update_fields=("attempt",))
            StudentAssessmentDraftAnswer.objects.filter(draft=draft).delete()
            draft.revision += 1
            draft.save(update_fields=("revision", "updated_at"))

        StudentAssessmentDraftAnswer.objects.bulk_create(
            StudentAssessmentDraftAnswer(
                draft=draft,
                question_id=answer.question_id,
                selected_choice_id=answer.choice_id,
                text_response=answer.text_response,
                enumeration_response=(
                    list(answer.enumeration_response)
                    if answer.enumeration_response is not None
                    else None
                ),
            )
            for answer in requested_answers
        )
        if attempt.status == StudentAssessmentAttempt.Status.READY:
            attempt.status = StudentAssessmentAttempt.Status.ACTIVE
            attempt.save(update_fields=("status",))
        # Match final submission's rollback safeguard: database work may cross
        # a strict deadline after the pre-write check. Raising here keeps the
        # replacement, revision change, and any new draft inside the rollback.
        enforce_assignment_access(assignment)
        return StudentAssessmentDraftSnapshot(
            revision=draft.revision,
            updated_at=draft.updated_at,
            answers=requested_answers,
        )


def _owned_assessment(assessment_id, actor, *, for_update=False):
    queryset = Assessment.objects.filter(pk=assessment_id, created_by=actor)
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.first()


def _effective_attempt_status(assignment, attempt, *, at=None):
    current_time = at or timezone.now()
    effective_cutoff = calculate_effective_assignment_cutoff(
        due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions,
        expires_at=attempt.expires_at,
    )
    if (
        attempt.status
        in {StudentAssessmentAttempt.Status.READY, StudentAssessmentAttempt.Status.ACTIVE}
        and effective_cutoff is not None
        and current_time >= effective_cutoff
    ):
        return StudentAssessmentAttempt.Status.EXPIRED
    return attempt.status


def _prepare_teacher_assignment(assignment, *, at):
    attempt = current_assessment_attempt(assignment)
    status = _effective_attempt_status(assignment, attempt, at=at)
    assignment.current_attempt_number = attempt.attempt_number
    assignment.current_attempt_status = status
    current_submission = _submission_for_attempt(attempt)
    assignment.is_submitted = current_submission is not None
    assignment.has_submission_history = Submission.objects.filter(
        assignment=assignment,
    ).exists()
    assignment.can_grant_retake = bool(
        attempt_limit(assignment) == 2 and
        assignment.assessment.status == Assessment.Status.PUBLISHED
        and attempt.attempt_number == 1
        and status
        in {
            StudentAssessmentAttempt.Status.COMPLETED,
            StudentAssessmentAttempt.Status.EXPIRED,
        }
        and (
            current_submission is None
            or current_submission.status != Submission.Status.SUBMITTED
        )
    )
    return assignment


def list_teacher_assignments(assessment_id, actor):
    """List the assignments a teacher (or admin) has made for their own assessment.

    Ownership is checked against ``created_by`` the same way authoring already
    scopes drafts; nothing here restricts by assessment status, since a
    teacher should still see who was assigned after the assessment changed
    status.
    """
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404

    current_time = timezone.now()
    assignments = StudentAssessmentAssignment.objects.filter(
        assessment=assessment,
    ).select_related("student", "assessment")
    return [
        _prepare_teacher_assignment(assignment, at=current_time)
        for assignment in assignments
    ]


def grant_assessment_retake(
    assessment_id,
    actor,
    assignment_id,
) -> StudentAssessmentAttempt:
    """Grant the sole v1 retake using Assessment -> Assignment -> Attempt locks."""
    with transaction.atomic():
        assessment = _owned_assessment(assessment_id, actor, for_update=True)
        if assessment is None:
            raise Http404

        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(pk=assignment_id, assessment=assessment)
            .first()
        )
        if assignment is None:
            raise Http404

        current = current_assessment_attempt(assignment, for_update=True)
        current_submission = _submission_for_attempt(current, for_update=True)

        if assessment.status != Assessment.Status.PUBLISHED:
            raise ValidationError(
                RETAKE_INVALID_TRANSITION_MESSAGE,
                code=RETAKE_INVALID_TRANSITION_CODE,
            )

        if (
            current_submission is not None
            and current_submission.status == Submission.Status.SUBMITTED
        ):
            raise ValidationError(
                RETAKE_INVALID_TRANSITION_MESSAGE,
                code=RETAKE_INVALID_TRANSITION_CODE,
            )

        # A retry is idempotent only while the just-granted Attempt 2 remains
        # READY. Once it starts or reaches a terminal state, returning it as a
        # fresh grant would hide a conflicting state and violate the bounded
        # READY-only success contract.
        if attempt_limit(assignment) == 1:
            raise ValidationError(RETAKE_INVALID_TRANSITION_MESSAGE, code=RETAKE_INVALID_TRANSITION_CODE)
        if current.attempt_number == 2:
            if (
                current.status == StudentAssessmentAttempt.Status.READY
                and _effective_attempt_status(assignment, current)
                == StudentAssessmentAttempt.Status.READY
            ):
                return current
            raise ValidationError(
                RETAKE_INVALID_TRANSITION_MESSAGE,
                code=RETAKE_INVALID_TRANSITION_CODE,
            )

        effective_status = _effective_attempt_status(
            assignment,
            current,
        )
        if effective_status == StudentAssessmentAttempt.Status.EXPIRED:
            current.status = effective_status
            current.save(update_fields=("status",))

            # A timed Attempt can reach expiry before the Student's browser
            # reconciles it. Finalize that committed draft while the existing
            # Assessment -> Assignment -> Attempt locks are held so granting
            # Attempt 2 cannot strand Attempt 1 without its authoritative
            # timeout Submission. Deadline-only/never-started assignments keep
            # their established retake behavior.
            if (
                effective_duration_minutes(assignment) is not None
                and current.started_at is not None
                and current.expires_at is not None
                and _submission_for_attempt(current) is None
            ):
                finalize_expired_assessment_attempt(
                    assignment.pk,
                    assignment.student,
                )
        if effective_status not in {
            StudentAssessmentAttempt.Status.COMPLETED,
            StudentAssessmentAttempt.Status.EXPIRED,
        }:
            raise ValidationError(
                RETAKE_INVALID_TRANSITION_MESSAGE,
                code=RETAKE_INVALID_TRANSITION_CODE,
            )

        retake = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=2,
            status=StudentAssessmentAttempt.Status.READY,
            granted_by=actor,
        )
        # These fields remain the public one-attempt compatibility mirror.
        # Clearing them makes the existing Start/timing contract describe the
        # newly current Attempt 2 while Attempt 1 retains its own timestamps.
        if assignment.started_at is not None or assignment.expires_at is not None:
            assignment.started_at = None
            assignment.expires_at = None
            assignment.save(update_fields=("started_at", "expires_at"))
        from notifications.events import assignments_created, results_available
        assignments_created(assessment, [(assignment, retake, False)],
                            {assignment.student_id: assignment.student})
        results_available(assessment, at=retake.granted_at,
                          assignment_ids=[assignment.pk], schedule_expiry=True)
        return retake


def list_assignable_assessments(actor):
    """The actor's own published assessments, with how many students are on each.

    Scoped to ``created_by=actor`` the same way every other assessment
    listing in this module is scoped, so an administrator only sees their
    own assessments here, not every creator's. The count is annotated so the
    list stays a single query regardless of how many assessments are
    returned.
    """
    return (
        Assessment.objects.filter(
            created_by=actor,
            status=Assessment.Status.PUBLISHED,
        )
        .annotate(assigned_student_count=Count("student_assignments"))
        .order_by("-updated_at", "-id")
    )


def _assignment_validation_error(exc):
    """Translate a dict-shaped model ValidationError into one fixed safe code.

    ``StudentAssessmentAssignment.clean()`` and ``validate_unique()`` report
    errors per field; only the field name is read here, and only to choose a
    fixed code and fixed message. The model's own message text is never
    forwarded.
    """
    errors = getattr(exc, "message_dict", None) or {}
    if "student" in errors:
        return ValidationError(
            STUDENT_INELIGIBLE_MESSAGE,
            code=STUDENT_INELIGIBLE_CODE,
        )
    if "assessment" in errors:
        return ValidationError(
            ASSESSMENT_NOT_PUBLISHED_MESSAGE,
            code=ASSESSMENT_NOT_PUBLISHED_CODE,
        )
    # Duplicates are classified explicitly by assign_student() before
    # full_clean() ever runs, so an error shaped like neither "student" nor
    # "assessment" is unexpected, not a duplicate; it must never be
    # misclassified as one.
    return ValidationError(
        ASSIGNMENT_INVALID_MESSAGE,
        code=ASSIGNMENT_INVALID_CODE,
    )


def assign_student(
    assessment_id,
    actor,
    student_id,
    *,
    available_from=None,
    due_at=None,
    allow_late_submissions=False,
) -> StudentAssessmentAssignment:
    """Assign one active, eligible student to one of the actor's own assessments.

    The caller must not pre-fetch the assessment or student: both rows are
    locked here so the ownership/eligibility checks and the assignment write
    cannot be separated by a concurrent update. The student id is resolved to
    a real, active, STUDENT-role user before the model is ever touched, so an
    unknown or ineligible id never reaches a Django foreign-key validation
    error; the model's own ``clean()`` stays authoritative for assessment
    status and its other assignment rules.
    """
    user_model = get_user_model()
    with transaction.atomic():
        assessment = _owned_assessment(assessment_id, actor, for_update=True)
        if assessment is None:
            raise Http404

        student = (
            user_model.objects.select_for_update()
            .filter(
                pk=student_id,
                is_active=True,
                role=user_model.Role.STUDENT,
            )
            .first()
        )
        if student is None:
            raise ValidationError(
                STUDENT_INELIGIBLE_MESSAGE,
                code=STUDENT_INELIGIBLE_CODE,
            )

        # Checked explicitly, inside the same transaction as the assessment
        # lock above, so the duplicate case has its own definite code rather
        # than depending on how full_clean()'s validate_unique() shapes its
        # error. The IntegrityError catch around save() below remains as the
        # final database-constraint/race safeguard, not the primary path.
        if StudentAssessmentAssignment.objects.filter(
            assessment=assessment,
            student=student,
        ).exists():
            raise ValidationError(
                ASSIGNMENT_ALREADY_EXISTS_MESSAGE,
                code=ASSIGNMENT_ALREADY_EXISTS_CODE,
            )

        assignment = StudentAssessmentAssignment(
            assessment=assessment,
            student=student,
            available_from=available_from,
            due_at=due_at,
            allow_late_submissions=allow_late_submissions,
        )
        try:
            assignment.full_clean()
        except ValidationError as exc:
            raise _assignment_validation_error(exc) from exc

        try:
            assignment.save()
        except IntegrityError as exc:
            raise ValidationError(
                ASSIGNMENT_ALREADY_EXISTS_MESSAGE,
                code=ASSIGNMENT_ALREADY_EXISTS_CODE,
            ) from exc
        attempt = ensure_initial_assessment_attempt(assignment)
        from notifications.events import assignments_created
        assignments_created(assessment, [(assignment, attempt, True)], {student.pk: student})
        return assignment


class ClassAssignmentError(Exception):
    def __init__(self, code, detail, status=409):
        super().__init__(detail)
        self.code = code
        self.detail = detail
        self.status = status


def _class_assignment_request(classes):
    """The service also validates direct callers, not only the DRF boundary."""
    invalid = ClassAssignmentError("class_assignment.invalid_request", "Provide valid classes and timezone-aware schedules.", 400)
    if not isinstance(classes, list) or not 1 <= len(classes) <= 50:
        raise invalid
    seen = set()
    for item in classes:
        if not isinstance(item, dict) or set(item) - {"teaching_class_id", "available_from", "due_at", "allow_late_submissions"}:
            raise invalid
        pk = item.get("teaching_class_id")
        if type(pk) is not int or not 1 <= pk <= 9007199254740991 or pk in seen:
            raise invalid
        seen.add(pk)
        if type(item.get("allow_late_submissions", False)) is not bool:
            raise ClassAssignmentError("class_assignment.invalid_request", "Provide a valid late submission policy.", 400)
        for key in ("available_from", "due_at"):
            value = item.get(key)
            if value is not None and (not isinstance(value, datetime) or timezone.is_naive(value)):
                raise invalid
        if item.get("available_from") and item.get("due_at") and item["available_from"] >= item["due_at"]:
            raise invalid
    return sorted(seen)


def _class_assignment_roster_rows(section_ids, as_of):
    # Same date/account predicates as the authorized current roster, without
    # pagination or DISTINCT: duplicate enrollment evidence must fail closed.
    return list(StudentEnrollment.objects.filter(
        section_id__in=section_ids, student__role=get_user_model().Role.STUDENT,
        student__is_active=True, start_date__lte=as_of,
        start_date__gte=F("section__academic_year__starts_on"),
    ).annotate(_effective_end=Coalesce("end_date", "section__academic_year__ends_on")).filter(
        Q(_effective_end__gte=as_of), _effective_end__gte=F("start_date"),
        _effective_end__lte=F("section__academic_year__ends_on"),
    ).order_by("student_id", "pk").values_list("pk", "student_id", "section_id"))


@transaction.atomic
def assign_assessment_classes(assessment_id, actor, classes):
    """Atomically capture a complete eligible roster and immutable provenance.

    Assessment -> sorted Classes -> academic parents (NO KEY UPDATE) -> sorted
    Users -> Staffing -> Enrollment. Class/user locks align with academic write
    services. NO KEY UPDATE permits FK key-share checks, avoiding a cycle with
    enrollment writers that lock a User before inserting a Section reference.
    New eligible roster rows observed during locking cause a conflict, never
    silent omission. Additions after the final roster read are later changes,
    not automatic members of this snapshot; no roster synchronization occurs.
    """
    ids = _class_assignment_request(classes)
    if type(assessment_id) is not int or not 1 <= assessment_id <= 9007199254740991:
        raise ClassAssignmentError("class_assignment.invalid_request", "Provide a valid assessment identifier.", 400)
    user_model = get_user_model()
    if not user_model.objects.filter(pk=getattr(actor, "pk", None), role=user_model.Role.TEACHER, is_active=True).exists():
        raise PermissionDenied
    as_of = timezone.localdate()
    conflict = ClassAssignmentError("class_assignment.conflict", "Assignment conflicts with existing records or changed eligibility. Refresh and try again.")
    try:
        with transaction.atomic():
            assessment = _owned_assessment(assessment_id, actor, for_update=True)
            if assessment is None:
                raise Http404
            if assessment.status != Assessment.Status.PUBLISHED:
                raise ClassAssignmentError("class_assignment.assessment_not_published", "Select a published assessment.")
            # No joined FOR UPDATE: academic parents are locked explicitly below.
            locked_classes = list(TeachingClass.objects.select_for_update(no_key=True).filter(pk__in=ids).order_by("pk"))
            if len(locked_classes) != len(ids):
                raise Http404
            metadata = list(TeachingClass.objects.filter(pk__in=ids).select_related("section").order_by("pk"))
            original = {item.pk: (item.section_id, item.subject_id, item.section.academic_year_id, item.section.grade_level_id) for item in metadata}
            for model, keys in (
                (Section, {item.section_id for item in metadata}),
                (AcademicYear, {item.section.academic_year_id for item in metadata}),
                (GradeLevel, {item.section.grade_level_id for item in metadata}),
                (Subject, {item.subject_id for item in metadata}),
            ):
                list(model.objects.select_for_update(no_key=True).filter(pk__in=keys).order_by("pk"))
            authorized = list(_teacher_my_classes_queryset(actor, as_of, current_only=True).filter(pk__in=ids).order_by("pk"))
            if len(authorized) != len(ids):
                raise Http404
            if any(original[item.pk] != (item.section_id, item.subject_id, item.section.academic_year_id, item.section.grade_level_id) for item in authorized):
                raise conflict
            offering = CurriculumSubject.objects.select_for_update(no_key=True).filter(pk=assessment.curriculum_subject_id).first()
            if offering is None or any(offering.subject_id != item.subject_id or offering.grade_level_id != item.section.grade_level_id for item in authorized):
                raise ClassAssignmentError("class_assignment.curriculum_incompatible", "The assessment curriculum must match every selected class.")
            if AssessmentClassAssignment.objects.filter(assessment=assessment, teaching_class_id__in=ids).exists():
                raise conflict
            section_ids = {item.section_id for item in authorized}
            initial_rows = _class_assignment_roster_rows(section_ids, as_of)
            if len(initial_rows) > 2000:
                raise ClassAssignmentError("class_assignment.too_many_recipients", "Assign no more than 2,000 recipients in one operation.", 400)
            student_ids = {row[1] for row in initial_rows}
            users = list(user_model.objects.select_for_update(no_key=True).filter(pk__in=student_ids | {actor.pk}).order_by("pk"))
            teacher = next((item for item in users if item.pk == actor.pk), None)
            if teacher is None or teacher.role != user_model.Role.TEACHER or not teacher.is_active:
                raise PermissionDenied
            list(TeacherClassAssignment.objects.select_for_update().filter(teaching_class_id__in=ids).order_by("pk"))
            list(StudentEnrollment.objects.select_for_update().filter(student_id__in=student_ids).order_by("pk"))
            # Revalidate after waiting for account/enrollment/staffing locks.
            if _teacher_my_classes_queryset(actor, as_of, current_only=True).filter(pk__in=ids).count() != len(ids):
                raise Http404
            final_rows = _class_assignment_roster_rows(section_ids, as_of)
            if final_rows != initial_rows:
                raise conflict
            recipients = {}
            claimed = set()
            for item in authorized:
                members = [row[1] for row in final_rows if row[2] == item.section_id]
                if not members:
                    raise ClassAssignmentError("class_assignment.empty_roster", "Every selected class must have an eligible current roster.")
                if len(set(members)) != len(members) or claimed.intersection(members):
                    raise conflict
                claimed.update(members)
                recipients[item.pk] = members
            if StudentAssessmentAssignment.objects.filter(assessment=assessment, student_id__in=claimed).exists():
                raise conflict
            schedules = {item["teaching_class_id"]: item for item in classes}
            created = []
            notification_sources = []
            for item in authorized:
                schedule = schedules[item.pk]
                context = AssessmentClassAssignment.objects.create(
                    assessment=assessment, teaching_class=item, assigned_by=teacher,
                    roster_reference_date=as_of, available_from=schedule.get("available_from"), due_at=schedule.get("due_at"),
                    allow_late_submissions=schedule.get("allow_late_submissions", False),
                )
                for student_id in recipients[item.pk]:
                    recipient = StudentAssessmentAssignment.objects.create(
                        assessment=assessment, student_id=student_id, class_assignment=context,
                        available_from=context.available_from, due_at=context.due_at,
                        allow_late_submissions=context.allow_late_submissions,
                    )
                    attempt = ensure_initial_assessment_attempt(recipient)
                    notification_sources.append((recipient, attempt, True))
                created.append({"class_assignment_id": context.pk, "teaching_class_id": item.pk,
                                "recipient_count": len(recipients[item.pk]), "available_from": context.available_from, "due_at": context.due_at, "allow_late_submissions": context.allow_late_submissions})
            result = {"assessment_id": assessment.pk, "roster_reference_date": as_of,
                      "class_assignments_created": len(created), "student_assignments_created": len(claimed), "classes": created}
    except (IntegrityError, ValidationError):
        raise conflict from None
    # Outside the academic error translator, but inside the outer transaction:
    # notification failures propagate and roll back all contexts and recipients.
    from notifications.events import assignments_created
    assignments_created(assessment, notification_sources, {user.pk: user for user in users})
    return result


def unassign_student(assessment_id, actor, assignment_id) -> None:
    """Remove one assignment from one of the actor's own assessments.

    The caller must not pre-fetch the assignment: this locks the row itself
    so the ownership check and the delete cannot be separated by a
    concurrent submit landing in between.
    """
    with transaction.atomic():
        assessment = _owned_assessment(assessment_id, actor, for_update=True)
        if assessment is None:
            raise Http404
        if assessment.status != Assessment.Status.PUBLISHED:
            raise ValidationError(
                ASSESSMENT_NOT_PUBLISHED_MESSAGE,
                code=ASSESSMENT_NOT_PUBLISHED_CODE,
            )

        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(pk=assignment_id, assessment=assessment)
            .first()
        )
        if assignment is None:
            raise Http404

        try:
            assignment.delete()
        except ProtectedError as exc:
            raise ValidationError(
                ASSIGNMENT_HAS_SUBMISSION_MESSAGE,
                code=ASSIGNMENT_HAS_SUBMISSION_CODE,
            ) from exc


def list_teacher_results(assessment_id, actor):
    """All submitted attempts for one owned assessment, newest first.

    Ownership is checked the same way ``list_teacher_assignments`` checks it;
    an unowned or nonexistent assessment raises ``Http404`` identically.
    """
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404

    submissions = list(
        Submission.objects.filter(assignment__assessment=assessment)
        .select_related("attempt", "assignment__student", "assignment__assessment")
        .order_by("-submitted_at", "-id")
    )
    official_by_assignment = {}
    for submission in submissions:
        if submission.assignment_id not in official_by_assignment:
            official_by_assignment[submission.assignment_id] = (
                official_submission_for_assignment(submission.assignment)
            )
        submission.attempt_number = _official_attempt_number(submission)
        submission.is_official = (
            official_by_assignment[submission.assignment_id] == submission
        )
    return submissions


def get_teacher_result(assessment_id, assignment_id, actor):
    """One submitted result for one of the actor's own assessments.

    Cross-owner assessments, assignments that belong to a different
    assessment, and assignments with no submission yet all raise ``Http404``
    identically, so none of those cases is distinguishable from outside.
    """
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404

    assignment = StudentAssessmentAssignment.objects.filter(
        pk=assignment_id,
        assessment=assessment,
    ).first()
    if assignment is None:
        raise Http404
    submission = official_submission_for_assignment(assignment)
    if submission is None:
        raise Http404
    return Submission.objects.select_related(
        "assignment__student",
        "assignment__assessment",
    ).get(pk=submission.pk)


def get_teacher_submission_result(assessment_id, submission_id, actor):
    """Return one exact submitted attempt owned by the teacher/admin."""
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404
    submission = (
        Submission.objects.select_related(
            "attempt",
            "assignment__student",
            "assignment__assessment",
        )
        .filter(pk=submission_id, assignment__assessment=assessment)
        .first()
    )
    if submission is None or _official_attempt_number(submission) is None:
        raise Http404
    submission.attempt_number = _official_attempt_number(submission)
    submission.is_official = (
        official_submission_for_assignment(submission.assignment) == submission
    )
    return submission


GRADING_INVALID_TRANSITION_CODE = "grading.invalid_transition"
GRADING_INVALID_TRANSITION_MESSAGE = (
    "This answer is no longer awaiting teacher review."
)


def review_pending_student_answer(
    assessment_id,
    submission_id,
    answer_id,
    actor,
    *,
    accepted=None,
    rubric_scores=None,
    feedback="",
):
    """Atomically finalize one pending constructed response."""
    with transaction.atomic():
        assessment = _owned_assessment(assessment_id, actor, for_update=True)
        if assessment is None:
            raise Http404
        discovered = (
            Submission.objects.filter(
                pk=submission_id,
                assignment__assessment=assessment,
            )
            .values("assignment_id", "attempt_id")
            .first()
        )
        if discovered is None:
            raise Http404
        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .filter(pk=discovered["assignment_id"], assessment=assessment)
            .first()
        )
        if assignment is None:
            raise Http404
        if discovered["attempt_id"] is not None:
            attempt = (
                StudentAssessmentAttempt.objects.select_for_update()
                .filter(
                    pk=discovered["attempt_id"],
                    assignment=assignment,
                )
                .first()
            )
            if attempt is None:
                raise Http404
        submission = (
            Submission.objects.select_for_update()
            .filter(pk=submission_id, assignment=assignment)
            .first()
        )
        if submission is None:
            raise Http404
        answer = (
            StudentAnswer.objects.select_for_update()
            .select_related("question")
            .filter(pk=answer_id, submission=submission)
            .first()
        )
        if answer is None:
            raise Http404

        is_essay = answer.question.question_type == Question.QuestionType.ESSAY
        validated_scores = None
        if is_essay:
            if accepted is not None or not isinstance(rubric_scores, list):
                raise ValidationError(
                    GRADING_INVALID_TRANSITION_MESSAGE,
                    code=GRADING_INVALID_TRANSITION_CODE,
                )
            criteria = list(
                QuestionRubricCriterion.objects.filter(
                    question=answer.question,
                ).order_by("position", "id")
            )
            criteria_by_id = {criterion.pk: criterion for criterion in criteria}
            parsed = {}
            for item in rubric_scores:
                if not isinstance(item, dict) or set(item) != {
                    "criterion_id",
                    "points_awarded",
                }:
                    raise ValidationError(
                        GRADING_INVALID_TRANSITION_MESSAGE,
                        code=GRADING_INVALID_TRANSITION_CODE,
                    )
                criterion_id = item["criterion_id"]
                points = item["points_awarded"]
                if isinstance(criterion_id, bool) or not isinstance(criterion_id, int):
                    raise ValidationError(
                        GRADING_INVALID_TRANSITION_MESSAGE,
                        code=GRADING_INVALID_TRANSITION_CODE,
                    )
                criterion = criteria_by_id.get(criterion_id)
                if (
                    criterion is None
                    or criterion_id in parsed
                    or isinstance(points, bool)
                    or not isinstance(points, int)
                    or points < 0
                    or points > criterion.max_points
                ):
                    raise ValidationError(
                        GRADING_INVALID_TRANSITION_MESSAGE,
                        code=GRADING_INVALID_TRANSITION_CODE,
                    )
                parsed[criterion_id] = points
            if set(parsed) != set(criteria_by_id):
                raise ValidationError(
                    GRADING_INVALID_TRANSITION_MESSAGE,
                    code=GRADING_INVALID_TRANSITION_CODE,
                )
            if not isinstance(feedback, str) or len(feedback) > 5000:
                raise ValidationError(
                    GRADING_INVALID_TRANSITION_MESSAGE,
                    code=GRADING_INVALID_TRANSITION_CODE,
                )
            validated_scores = tuple(
                (criterion, parsed[criterion.pk]) for criterion in criteria
            )
        elif (
            not isinstance(accepted, bool)
            or rubric_scores is not None
            or not isinstance(feedback, str) or len(feedback) > 5000
            or (feedback and answer.question.question_type not in (
                Question.QuestionType.SHORT_ANSWER, Question.QuestionType.ENUMERATION,
            ))
        ):
            raise ValidationError(
                GRADING_INVALID_TRANSITION_MESSAGE,
                code=GRADING_INVALID_TRANSITION_CODE,
            )

        if answer.is_correct is not None:
            if answer.reviewed_by_id is not None:
                if is_essay:
                    persisted = dict(
                        answer.rubric_scores.values_list(
                            "criterion_id",
                            "points_awarded",
                        )
                    )
                    requested = {
                        criterion.pk: points
                        for criterion, points in validated_scores
                    }
                    if persisted == requested and answer.teacher_feedback == feedback:
                        return submission
                elif answer.is_correct is accepted and answer.teacher_feedback == feedback:
                    return submission
            raise ValidationError(
                GRADING_INVALID_TRANSITION_MESSAGE,
                code=GRADING_INVALID_TRANSITION_CODE,
            )
        if assessment.status == Assessment.Status.ARCHIVED:
            raise ValidationError(
                GRADING_INVALID_TRANSITION_MESSAGE,
                code=GRADING_INVALID_TRANSITION_CODE,
            )
        if submission.status != Submission.Status.SUBMITTED:
            raise ValidationError(
                GRADING_INVALID_TRANSITION_MESSAGE,
                code=GRADING_INVALID_TRANSITION_CODE,
            )

        if is_essay:
            StudentAnswerRubricScore.objects.bulk_create(
                StudentAnswerRubricScore(
                    answer=answer,
                    criterion=criterion,
                    points_awarded=points,
                )
                for criterion, points in validated_scores
            )
            answer.points_awarded = sum(points for _criterion, points in validated_scores)
            answer.is_correct = answer.points_awarded == answer.question.points
            answer.teacher_feedback = feedback
        else:
            answer.is_correct = accepted
            answer.points_awarded = answer.question.points if accepted else 0
            answer.teacher_feedback = feedback
        answer.reviewed_by = actor
        answer.reviewed_at = timezone.now()
        answer.save(
            update_fields=(
                "is_correct",
                "points_awarded",
                "reviewed_by",
                "reviewed_at",
                "teacher_feedback",
            )
        )
        if not submission.answers.filter(is_correct__isnull=True).exists():
            submission.earned_points = sum(
                points or 0
                for points in submission.answers.values_list(
                    "points_awarded", flat=True
                )
            )
            submission.status = Submission.Status.SCORED
            submission.save(update_fields=("earned_points", "status"))
            from notifications.events import results_available
            results_available(assessment, at=answer.reviewed_at, assignment_ids=[assignment.pk])
        return submission


def _percentage_for(earned, possible):
    """Percent of the points available for a skill that were earned.

    Python's ``round`` breaks exact .5 ties toward the even integer; the
    breakdown is a coarse indicator, so that bias is accepted rather than
    special-cased, and it is the only rounding used here.
    """
    if not possible:
        return 0
    return round(earned / possible * 100)


def _level_for(percentage):
    if percentage >= PROFICIENT_THRESHOLD:
        return "Proficient"
    if percentage >= DEVELOPING_THRESHOLD:
        return "Developing"
    return "Needs Improvement"


def compute_skill_breakdown(submission, *, questions=None) -> list[SkillBreakdownEntry]:
    """Summarise a scored submission per active skill.

    Computed on demand from the submission's answers and the assessment's
    question/skill tags; nothing here is persisted. A question tagged with
    several skills contributes its full points to each of them, so the
    per-skill totals deliberately do not sum to the submission total.
    """
    awarded_by_question = {
        answer.question_id: answer.points_awarded
        for answer in submission.answers.all()
    }
    if questions is None:
        questions = Question.objects.filter(
            assessment_id=submission.assignment.assessment_id,
        ).prefetch_related("skills")

    totals = {}
    for question in questions:
        if question.assessment_id != submission.assignment.assessment_id:
            continue
        for skill in question.skills.all():
            # Same "active skill" rule as validate_assessment_structure's
            # question.missing_skill check.
            if not skill.is_active:
                continue
            bucket = totals.setdefault(
                skill.pk,
                {"skill_name": skill.name, "earned": 0, "possible": 0},
            )
            bucket["possible"] += question.points
            bucket["earned"] += awarded_by_question.get(question.pk) or 0

    entries = []
    for skill_id, bucket in totals.items():
        percentage = _percentage_for(bucket["earned"], bucket["possible"])
        entries.append(
            SkillBreakdownEntry(
                skill_id=skill_id,
                skill_name=bucket["skill_name"],
                earned=bucket["earned"],
                possible=bucket["possible"],
                percentage=percentage,
                level=_level_for(percentage),
            )
        )
    return sorted(
        entries,
        key=lambda entry: (entry.skill_name, entry.skill_id),
    )


# Fixed, safe recommendation error codes and messages, following the same
# convention as the assignment error codes above: only these codes/messages
# may reach the API for a recommendation failure.
RECOMMENDATION_ALREADY_EXISTS_CODE = "recommendation.already_exists"
RECOMMENDATION_ALREADY_EXISTS_MESSAGE = (
    "A recommendation already exists for this result."
)
RECOMMENDATION_INVALID_TRANSITION_CODE = "recommendation.invalid_transition"
RECOMMENDATION_INVALID_TRANSITION_MESSAGE = (
    "This recommendation has already been reviewed."
)
RECOMMENDATION_CHANGED_CODE = "recommendation.changed"
RECOMMENDATION_CHANGED_MESSAGE = "This recommendation changed while regenerating. Reload it before reviewing."
RECOMMENDATION_REGENERATION_FAILED_CODE = "recommendation.regeneration_failed"
RECOMMENDATION_REGENERATION_FAILED_MESSAGE = "A valid replacement could not be generated. Your current recommendation was kept."


def _locked_owned_assessment_for_recommendation(assessment_id, actor):
    assessment = (
        Assessment.objects.select_for_update()
        .filter(pk=assessment_id, created_by=actor)
        .first()
    )
    if assessment is None:
        raise Http404
    if assessment.status == Assessment.Status.ARCHIVED:
        raise ValidationError(
            ASSESSMENT_ARCHIVED_MESSAGE,
            code=ASSESSMENT_ARCHIVED_CODE,
        )
    return assessment


def _owned_submission_for_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    for_update=False,
):
    """The Submission for one of the actor's owned assessments' assignment.

    Raises ``Http404`` identically for a cross-owner or nonexistent
    assessment, an assignment that belongs to a different assessment, and an
    assignment with no submission yet, so none of those cases is
    distinguishable from outside — the same generic-unavailable contract
    ``get_teacher_result`` already uses.
    """
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404

    assignment = StudentAssessmentAssignment.objects.filter(
        pk=assignment_id,
        assessment=assessment,
    ).first()
    if assignment is None:
        raise Http404
    submission = official_submission_for_assignment(
        assignment,
        for_update=for_update,
    )
    if submission is None:
        raise Http404
    return submission


def _owned_specific_submission_for_recommendation(
    assessment_id,
    submission_id,
    actor,
    *,
    for_update=False,
):
    assessment = _owned_assessment(assessment_id, actor)
    if assessment is None:
        raise Http404
    queryset = Submission.objects.filter(
        pk=submission_id,
        assignment__assessment=assessment,
    ).select_related("attempt", "assignment__assessment")
    if for_update:
        queryset = queryset.select_for_update()
    submission = queryset.first()
    if (
        submission is None
        or _official_attempt_number(submission) is None
        or submission.status
        not in {Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED}
    ):
        raise Http404
    return submission


def generate_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    submission_id=None,
) -> ResultRecommendation:
    """Create one PENDING_TEACHER_REVIEW recommendation for an owned, submitted result.

    The Gemini/rule-based call runs before any transaction is opened, so a
    slow or blocked provider request never holds a database lock. The
    ``ResultRecommendation.submission`` OneToOne constraint is the final
    defense against two concurrent generate requests both creating a row for
    the same submission; the explicit pre-check below only avoids paying for
    a provider call in the common non-racing case.
    """
    # Imported locally to avoid a circular import: recommendations.py reads
    # `_percentage_for`/`compute_skill_breakdown` from this module.
    from .recommendations import generate_recommendation_content

    submission = (
        _owned_specific_submission_for_recommendation(
            assessment_id, submission_id, actor,
        )
        if submission_id is not None
        else _owned_submission_for_recommendation(
            assessment_id, assignment_id, actor,
        )
    )
    if submission.assignment.assessment.status == Assessment.Status.ARCHIVED:
        raise ValidationError(
            ASSESSMENT_ARCHIVED_MESSAGE,
            code=ASSESSMENT_ARCHIVED_CODE,
        )

    if ResultRecommendation.objects.filter(submission=submission).exists():
        raise ValidationError(
            RECOMMENDATION_ALREADY_EXISTS_MESSAGE,
            code=RECOMMENDATION_ALREADY_EXISTS_CODE,
        )

    content, source = generate_recommendation_content(submission)

    try:
        with transaction.atomic():
            assessment = _locked_owned_assessment_for_recommendation(
                assessment_id, actor,
            )
            submission = Submission.objects.select_for_update().filter(
                pk=submission.pk,
                assignment__assessment=assessment,
            ).first()
            if submission is None:
                raise Http404
            recommendation = ResultRecommendation.objects.create(
                submission=submission,
                status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
                source=source,
                generated_content=content,
            )
    except IntegrityError as exc:
        raise ValidationError(
            RECOMMENDATION_ALREADY_EXISTS_MESSAGE,
            code=RECOMMENDATION_ALREADY_EXISTS_CODE,
        ) from exc
    return recommendation


def get_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    submission_id=None,
) -> ResultRecommendation:
    """One owned result's recommendation, in any status, for teacher/admin review."""
    submission = (
        _owned_specific_submission_for_recommendation(
            assessment_id, submission_id, actor,
        )
        if submission_id is not None
        else _owned_submission_for_recommendation(
            assessment_id, assignment_id, actor,
        )
    )
    recommendation = ResultRecommendation.objects.select_related(
        "reviewed_by",
    ).filter(submission=submission).first()
    if recommendation is None:
        raise Http404
    return recommendation


def _locked_pending_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    submission_id=None,
):
    assessment = _locked_owned_assessment_for_recommendation(assessment_id, actor)
    if submission_id is not None:
        submission = (
            # ``attempt`` is nullable for legacy Attempt 1 compatibility, so
            # select_related() uses an OUTER JOIN. PostgreSQL cannot lock the
            # nullable side of that join; only the Submission row is part of
            # this review transaction's lock contract.
            Submission.objects.select_for_update(of=("self",))
            .select_related("attempt")
            .filter(pk=submission_id, assignment__assessment=assessment)
            .first()
        )
        if submission is not None and _official_attempt_number(submission) is None:
            submission = None
    else:
        assignment = StudentAssessmentAssignment.objects.filter(
            pk=assignment_id,
            assessment=assessment,
        ).first()
        if assignment is None:
            raise Http404
        submission = official_submission_for_assignment(
            assignment,
            for_update=True,
        )
    if submission is None:
        raise Http404
    recommendation = (
        ResultRecommendation.objects.select_for_update()
        .filter(submission=submission)
        .first()
    )
    if recommendation is None:
        raise Http404
    if recommendation.status != ResultRecommendation.Status.PENDING_TEACHER_REVIEW:
        # APPROVED and REJECTED are both terminal in v1: neither may be
        # edited, rejected, approved again, or regenerated.
        raise ValidationError(
            RECOMMENDATION_INVALID_TRANSITION_MESSAGE,
            code=RECOMMENDATION_INVALID_TRANSITION_CODE,
        )
    return recommendation


def regenerate_recommendation(
    assessment_id, assignment_id, actor, *, submission_id=None,
) -> ResultRecommendation:
    """Replace an owned pending draft in place, without locking during generation."""
    from .recommendation_content import (
        RecommendationContentError,
        validate_generated_recommendation_content,
        validate_recommendation_content,
    )
    from .recommendations import generate_recommendation_content

    original = get_recommendation(
        assessment_id, assignment_id, actor, submission_id=submission_id,
    )
    submission = original.submission
    if submission.assignment.assessment.status == Assessment.Status.ARCHIVED:
        raise ValidationError(ASSESSMENT_ARCHIVED_MESSAGE, code=ASSESSMENT_ARCHIVED_CODE)
    if original.status != ResultRecommendation.Status.PENDING_TEACHER_REVIEW:
        raise ValidationError(
            RECOMMENDATION_INVALID_TRANSITION_MESSAGE, code=RECOMMENDATION_INVALID_TRANSITION_CODE,
        )

    try:
        content, source = generate_recommendation_content(submission)
        if source not in ResultRecommendation.Source.values:
            raise RecommendationContentError("Unknown recommendation source.")
        validator = (
            validate_recommendation_content if source == ResultRecommendation.Source.RULE_BASED
            else validate_generated_recommendation_content
        )
        content = validator(content)
    except RecommendationContentError as exc:
        raise ValidationError(
            RECOMMENDATION_REGENERATION_FAILED_MESSAGE, code=RECOMMENDATION_REGENERATION_FAILED_CODE,
        ) from exc

    with transaction.atomic():
        current = _locked_pending_recommendation(
            assessment_id, assignment_id, actor, submission_id=submission_id,
        )
        if current.pk != original.pk or current.updated_at != original.updated_at:
            raise ValidationError(RECOMMENDATION_CHANGED_MESSAGE, code=RECOMMENDATION_CHANGED_CODE)
        # The legacy review lock handles attempt eligibility; also recheck the
        # explicitly addressed submission is still scored after the provider call.
        if current.submission.status not in (Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED):
            raise Http404
        current.generated_content = content
        current.source = source
        current.save(update_fields=("generated_content", "source", "updated_at"))
    return current


def approve_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    content=None,
    submission_id=None,
) -> ResultRecommendation:
    """Approve a pending recommendation, optionally with teacher-edited content.

    ``content`` must already be validated by the caller (see
    ``recommendation_content.validate_recommendation_content``) before it
    reaches here. When ``None``, the already-validated ``generated_content``
    is copied into ``final_content`` unchanged.
    """
    with transaction.atomic():
        recommendation = _locked_pending_recommendation(
            assessment_id,
            assignment_id,
            actor,
            submission_id=submission_id,
        )
        recommendation.final_content = (
            content if content is not None else recommendation.generated_content
        )
        recommendation.status = ResultRecommendation.Status.APPROVED
        recommendation.reviewed_by = actor
        recommendation.reviewed_at = timezone.now()
        recommendation.full_clean()
        recommendation.save()
        from audit_logs.services import record_success
        record_success(actor=actor, action="RECOMMENDATION_APPROVED", target_type="RESULT_RECOMMENDATION",
                       target_id=recommendation.pk, channel="TEACHER_UI")
    return recommendation


def reject_recommendation(
    assessment_id,
    assignment_id,
    actor,
    *,
    submission_id=None,
) -> ResultRecommendation:
    """Reject a pending recommendation. ``final_content`` stays null."""
    with transaction.atomic():
        recommendation = _locked_pending_recommendation(
            assessment_id,
            assignment_id,
            actor,
            submission_id=submission_id,
        )
        recommendation.status = ResultRecommendation.Status.REJECTED
        recommendation.reviewed_by = actor
        recommendation.reviewed_at = timezone.now()
        recommendation.full_clean()
        recommendation.save()
    return recommendation


def get_student_recommendation(assignment_id, student) -> ResultRecommendation:
    """The student's own APPROVED recommendation, or ``Http404``.

    Ownership is proven the same way ``StudentDeliveryAPIView`` proves it:
    filtering the assignment by ``student`` first. A missing assignment,
    someone else's assignment, an unsubmitted assignment, a missing
    recommendation, and a PENDING/REJECTED recommendation are all reported
    identically, so a student can never learn which of those is true.
    """
    assignment = StudentAssessmentAssignment.objects.select_related(
        "assessment",
    ).filter(
        pk=assignment_id,
        student=student,
    ).first()
    if assignment is None:
        raise Http404

    if not official_result_is_visible(assignment):
        raise Http404

    submission = official_submission_for_assignment(assignment)
    if submission is None:
        raise Http404

    recommendation = ResultRecommendation.objects.filter(
        submission=submission,
        status=ResultRecommendation.Status.APPROVED,
    ).first()
    if recommendation is None:
        raise Http404
    return recommendation


STUDENT_DASHBOARD_UPCOMING_LIMIT = 5
STUDENT_DASHBOARD_RESULT_LIMIT = 20
STUDENT_DASHBOARD_RECENT_LIMIT = 5
STUDENT_DASHBOARD_SKILL_LIMIT = 20


def _dashboard_valid_submissions():
    return Submission.objects.filter(
        status__in=(Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED),
        total_points__gt=0,
        earned_points__gte=0,
        earned_points__lte=F("total_points"),
    ).filter(
        Q(attempt__isnull=True)
        | Q(attempt__status=StudentAssessmentAttempt.Status.COMPLETED)
    ).annotate(_attempt_number=Coalesce("attempt__attempt_number", Value(1)))


def _dashboard_result_assignments(assignments, at):
    """SQL candidate selection uses the same exact official-score tie breaks.

    Correlated queries run in the database, never as per-assignment requests.
    Cast products to bigint before multiplication to avoid integer overflow.
    """
    attempts = StudentAssessmentAttempt.objects.filter(
        assignment_id=OuterRef("pk"),
    ).order_by("-attempt_number", "-id")
    better = _dashboard_valid_submissions().filter(
        assignment_id=OuterRef("assignment_id"),
    ).annotate(
        _left=ExpressionWrapper(
            Cast("earned_points", BigIntegerField()) * OuterRef("total_points"),
            output_field=BigIntegerField(),
        ),
        _right=ExpressionWrapper(
            Cast("total_points", BigIntegerField()) * OuterRef("earned_points"),
            output_field=BigIntegerField(),
        ),
    ).filter(
        Q(_left__gt=F("_right"))
        | Q(_left=F("_right"), earned_points__gt=OuterRef("earned_points"))
        | Q(_left=F("_right"), earned_points=OuterRef("earned_points"),
            _attempt_number__lt=OuterRef("_attempt_number"))
        | Q(_left=F("_right"), earned_points=OuterRef("earned_points"),
            _attempt_number=OuterRef("_attempt_number"), pk__lt=OuterRef("pk"))
    )
    official = _dashboard_valid_submissions().filter(
        assignment_id=OuterRef("pk"),
    ).annotate(_better=Exists(better)).filter(_better=False).order_by("id")
    assignments = assignments.select_related("assessment").annotate(
        _current_id=Subquery(attempts.values("pk")[:1]),
        _current_number=Coalesce(Subquery(attempts.values("attempt_number")[:1]), Value(1)),
        _current_status=Coalesce(
            Subquery(attempts.values("status")[:1]),
            Case(
                When(assessment__status__in=(Assessment.Status.CLOSED, Assessment.Status.ARCHIVED),
                     then=Value(StudentAssessmentAttempt.Status.CANCELLED)),
                When(started_at__isnull=False, then=Value(StudentAssessmentAttempt.Status.ACTIVE)),
                default=Value(StudentAssessmentAttempt.Status.READY),
            ),
        ),
    ).annotate(
        _started=Case(
            When(_current_id__isnull=True, then=F("started_at")),
            default=Subquery(attempts.values("started_at")[:1]),
        ),
        _expires=Case(
            When(_current_id__isnull=True, then=F("expires_at")),
            default=Subquery(attempts.values("expires_at")[:1]),
        ),
        _official_id=Subquery(official.values("pk")[:1]),
        _official_number=Subquery(official.values("_attempt_number")[:1]),
        _official_at=Subquery(official.values("submitted_at")[:1]),
    )
    current_submission = Submission.objects.filter(
        assignment_id=OuterRef("pk"),
    ).filter(
        Q(attempt_id=OuterRef("_current_id"))
        | Q(attempt__isnull=True, assignment__attempts__attempt_number=1,
            assignment__attempts__pk=OuterRef("_current_id"))
        | Q(attempt__isnull=True, assignment__attempts__isnull=True)
    )
    assignments = assignments.annotate(
        _override_due=Coalesce("due_at_override", "due_at"),
        _override_duration=Coalesce("duration_minutes_override", "assessment__duration_minutes"),
    ).annotate(
        _submitted=Exists(current_submission),
        _pending=Exists(current_submission.filter(status=Submission.Status.SUBMITTED)),
        _cutoff=Case(
            When(allow_late_submissions=True, then=F("_expires")),
            When(_override_due__isnull=True, then=F("_expires")),
            When(_expires__isnull=True, then=F("_override_due")),
            default=Least("_override_due", "_expires"),
        ),
    ).annotate(
        _effective_status=Case(
            When(_current_status__in=(StudentAssessmentAttempt.Status.READY, StudentAssessmentAttempt.Status.ACTIVE),
                 _cutoff__lte=at, then=Value(StudentAssessmentAttempt.Status.EXPIRED)),
            default=F("_current_status"),
        ),
        _reconcile=Case(
            When(_submitted=False, _override_duration__isnull=False,
                 _started__isnull=False, _expires__isnull=False, _cutoff__lte=at,
                 then=Value(True)),
            default=Value(False),
        ),
    ).annotate(
        _stable=Case(
            When(_official_id__isnull=True, then=Value(False)),
            When(_pending=True, then=Value(False)),
            When(assessment__status=Assessment.Status.PUBLISHED,
                 _current_number__gt=F("_official_number"),
                 _effective_status__in=(StudentAssessmentAttempt.Status.READY, StudentAssessmentAttempt.Status.ACTIVE),
                 then=Value(False)),
            default=Value(True),
        ),
    )
    return assignments


def _student_dashboard_assessment_item(assignment, action):
    return {
        "assignment_id": assignment.pk,
        "assessment_id": assignment.assessment_id,
        "assessment_title": assignment.assessment.title,
        "attempt_number": assignment._current_number,
        "action": action,
        "duration_minutes": effective_duration_minutes(assignment),
        "available_from": assignment.available_from,
        "due_at": effective_due_at(assignment),
        "effective_cutoff": assignment._cutoff,
    }


def get_student_dashboard_summary(student) -> dict:
    """Read-only dashboard: latest 20 visible official results, not Attempt history.

    Recent results use the newest five; trend requires two observations and is
    chronological. Skill totals use the same 20-result sample, with each active
    tag receiving full question points, and show the top 20 by possible points.
    No timer start, timeout finalization, or legacy Attempt creation occurs here.
    """
    if getattr(student, "role", None) != get_user_model().Role.STUDENT:
        raise PermissionDenied
    at = timezone.now()
    assignments = _dashboard_result_assignments(
        StudentAssessmentAssignment.objects.filter(student=student), at,
    )
    counts = assignments.aggregate(
        assignments_total=Count("pk"),
        submitted_total=Count("pk", filter=Q(_submitted=True) | Q(_stable=True)),
    )
    counts["not_submitted_total"] = counts["assignments_total"] - counts["submitted_total"]
    open_window = Q(available_from__isnull=True) | Q(available_from__lte=at)
    future_cutoff = Q(_cutoff__isnull=True) | Q(_cutoff__gt=at)
    actionable = assignments.filter(
        assessment__status=Assessment.Status.PUBLISHED,
        _submitted=False,
        _current_status__in=(StudentAssessmentAttempt.Status.READY,
                            StudentAssessmentAttempt.Status.ACTIVE,
                            StudentAssessmentAttempt.Status.EXPIRED),
    ).filter(
        Q(_reconcile=True)
        | (open_window & future_cutoff & Q(_effective_status__in=(
            StudentAssessmentAttempt.Status.READY, StudentAssessmentAttempt.Status.ACTIVE,
        )))
    ).annotate(
        _priority=Case(
            When(_reconcile=True, then=Value(0)),
            When(_started__isnull=False, then=Value(1)),
            default=Value(2),
        ),
    ).order_by("_priority", F("_cutoff").asc(nulls_last=True), "assigned_at", "pk")
    next_assignment = actionable.first()
    next_item = None
    if next_assignment is not None:
        action = (
            "FINALIZE_EXPIRED" if next_assignment._reconcile
            else "CONTINUE" if next_assignment._started is not None
            else "START"
        )
        next_item = _student_dashboard_assessment_item(next_assignment, action)
    upcoming = assignments.filter(
        assessment__status=Assessment.Status.PUBLISHED,
        _submitted=False,
        _current_status=StudentAssessmentAttempt.Status.READY,
        _started__isnull=True,
        available_from__gt=at,
    ).filter(future_cutoff).order_by(
        "available_from", Coalesce("due_at_override", "due_at").asc(nulls_last=True), "pk",
    )[:STUDENT_DASHBOARD_UPCOMING_LIMIT]

    # Visibility filtering precedes the limit. Load only this bounded graph;
    # preloaded snapshots keep the shared privacy helpers non-mutating.
    results = assignments.filter(
        result_visibility_q("assessment__"), _stable=True, _reconcile=False,
    ).order_by("-_official_at", "-_official_id").prefetch_related(
        "attempts",
        Prefetch(
            "submissions",
            queryset=Submission.objects.select_related("attempt").prefetch_related(
                Prefetch("answers", queryset=StudentAnswer.objects.only(
                    "id", "submission_id", "question_id", "points_awarded",
                )),
            ),
        ),
        Prefetch(
            "assessment__questions",
            queryset=Question.objects.only("id", "assessment_id", "points")
            .prefetch_related("skills"),
        ),
    )[:STUDENT_DASHBOARD_RESULT_LIMIT]
    recent = []
    skill_totals = {}
    for assignment in results:
        attempts = list(assignment.attempts.all())
        current = max(attempts, key=lambda item: (item.attempt_number, item.pk)) if attempts else StudentAssessmentAttempt(
            assignment=assignment, attempt_number=1,
            status=_initial_attempt_status(assignment),
            started_at=assignment.started_at, expires_at=assignment.expires_at,
        )
        submissions = list(assignment.submissions.all())
        current_submissions = [item for item in submissions if
            item.attempt_id == current.pk and current.pk is not None
            or (item.attempt_id is None and current.attempt_number == 1)]
        current_submission = max(current_submissions, key=lambda item: (item.submitted_at, item.pk), default=None)
        cutoff = calculate_effective_assignment_cutoff(
            due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions, expires_at=current.expires_at,
        )
        if (
            current_submission is None
            and effective_duration_minutes(assignment) is not None
            and current.started_at is not None
            and current.expires_at is not None
            and cutoff is not None
            and at >= cutoff
        ):
            continue
        official = official_submission_for_assignment(assignment, submissions=submissions)
        snapshot = AssignmentResultSnapshot(current, current_submission, official)
        if not official_result_is_visible(assignment, at=at, snapshot=snapshot):
            continue
        # The SQL candidate and its loaded graph must agree, even if state
        # changed between reads. Never substitute a different result silently.
        if official.pk != assignment._official_id:
            continue
        official.assignment = assignment
        recent.append({
            "submission_id": official.pk,
            "assignment_id": assignment.pk,
            "assessment_id": assignment.assessment_id,
            "assessment_title": assignment.assessment.title,
            "submitted_at": official.submitted_at,
            "earned_points": official.earned_points,
            "total_points": official.total_points,
            "percentage": _percentage_for(official.earned_points, official.total_points),
        })
        for entry in compute_skill_breakdown(
            official, questions=assignment.assessment.questions.all(),
        ):
            bucket = skill_totals.setdefault(entry.skill_id, {
                "skill_id": entry.skill_id, "skill_name": entry.skill_name,
                "earned": 0, "possible": 0,
            })
            bucket["earned"] += entry.earned
            bucket["possible"] += entry.possible
    skills = sorted(skill_totals.values(), key=lambda item: (-item["possible"], item["skill_name"], item["skill_id"]))
    for item in skills:
        item["percentage"] = _percentage_for(item["earned"], item["possible"])
        item["level"] = _level_for(item["percentage"])
    return {
        "server_now": at,
        **counts,
        "next_assessment": next_item,
        "upcoming_assessments": [_student_dashboard_assessment_item(item, "UPCOMING") for item in upcoming],
        "recent_results": recent[:STUDENT_DASHBOARD_RECENT_LIMIT],
        "performance_trend": list(reversed(recent)) if len(recent) >= 2 else [],
        "skill_progress": skills[:STUDENT_DASHBOARD_SKILL_LIMIT],
        "results_sampled": len(recent),
    }


def _teacher_dashboard_analytics(actor):
    """Newest stable official sample; Teacher reads do not require release.

    Filter before limiting and preload the bounded graph. Revalidate the
    official candidate and stability against that graph after the SQL read.
    Reporting never creates Attempts or finalizes expired submissions.
    """
    at = timezone.now()
    assignments = _dashboard_result_assignments(
        StudentAssessmentAssignment.objects.filter(assessment__created_by=actor), at,
    ).annotate(
        # Reject inconsistent historical answer awards for the computed official
        # Submission before sampling. Do not substitute a nonofficial Attempt.
        _invalid_analytics_answer=Exists(StudentAnswer.objects.filter(
            submission_id=OuterRef("_official_id"),
            points_awarded__gt=F("question__points"),
        )),
    ).filter(_stable=True, _reconcile=False, _invalid_analytics_answer=False).order_by(
        "-_official_at", "-_official_id",
    ).prefetch_related(
        "attempts",
        Prefetch("submissions", queryset=Submission.objects.select_related("attempt").prefetch_related(
            Prefetch("answers", queryset=StudentAnswer.objects.only(
                "id", "submission_id", "question_id", "points_awarded",
            )),
        )),
        Prefetch("assessment__questions", queryset=Question.objects.only(
            "id", "assessment_id", "points",
        ).prefetch_related("skills")),
    )[:20]
    observations = []
    skill_totals = {}
    for assignment in assignments:
        attempts = list(assignment.attempts.all())
        current = max(attempts, key=lambda item: (item.attempt_number, item.pk)) if attempts else StudentAssessmentAttempt(
            assignment=assignment, attempt_number=1,
            status=_initial_attempt_status(assignment),
            started_at=assignment.started_at, expires_at=assignment.expires_at,
        )
        submissions = list(assignment.submissions.all())
        current_submission = max((item for item in submissions if
            (current.pk is not None and item.attempt_id == current.pk)
            or (item.attempt_id is None and current.attempt_number == 1)),
            key=lambda item: (item.submitted_at, item.pk), default=None)
        official = official_submission_for_assignment(assignment, submissions=submissions)
        snapshot = AssignmentResultSnapshot(current, current_submission, official)
        if not official_result_is_stable(assignment, at=at, snapshot=snapshot):
            continue
        if official.pk != assignment._official_id:
            continue
        cutoff = calculate_effective_assignment_cutoff(due_at=effective_due_at(assignment), allow_late_submissions=assignment.allow_late_submissions, expires_at=current.expires_at)
        if (current_submission is None and effective_duration_minutes(assignment) is not None
            and current.started_at is not None and current.expires_at is not None
            and cutoff is not None and at >= cutoff):
            continue
        official.assignment = assignment
        breakdown = compute_skill_breakdown(official, questions=assignment.assessment.questions.all())
        # Answers can change between candidate selection and prefetching.
        # Fail closed on the loaded graph without repairing historical scores.
        if any(entry.possible <= 0 or entry.earned < 0 or entry.earned > entry.possible
               or not 0 <= entry.percentage <= 100 for entry in breakdown):
            continue
        observations.append({
            "submission_id": official.pk, "assignment_id": assignment.pk,
            "assessment_id": assignment.assessment_id,
            "assessment_title": assignment.assessment.title,
            "submitted_at": official.submitted_at,
            "percentage": _percentage_for(official.earned_points, official.total_points),
        })
        for entry in breakdown:
            bucket = skill_totals.setdefault(entry.skill_id, {
                "skill_id": entry.skill_id, "skill_name": entry.skill_name, "earned": 0, "possible": 0,
            })
            bucket["earned"] += entry.earned
            bucket["possible"] += entry.possible
    skills = sorted(skill_totals.values(), key=lambda item: (-item["possible"], item["skill_name"], item["skill_id"]))
    for item in skills:
        item["percentage"] = _percentage_for(item["earned"], item["possible"])
        item["level"] = _level_for(item["percentage"])
    activity = Submission.objects.filter(
        assignment__assessment__created_by=actor,
        status__in=(Submission.Status.SUBMITTED, Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED),
    ).order_by("-submitted_at", "-id").values(
        "id", "assignment__assessment_id", "assignment__assessment__title", "submitted_at", "status",
    )[:5]
    return {
        "performance_trend": list(reversed(observations)) if len(observations) >= 2 else [],
        "skill_performance": skills[:20], "results_sampled": len(observations),
        "recent_activity": [{
            "submission_id": item["id"], "assessment_id": item["assignment__assessment_id"],
            "assessment_title": item["assignment__assessment__title"],
            "submitted_at": item["submitted_at"], "status": item["status"],
        } for item in activity],
    }


def _teacher_dashboard_activity_events(actor, submissions):
    """Merge at most ten metadata rows; status is not a transition timestamp.

    Source IDs descend before the event-type rank so each source's top-five
    query preserves the combined ordering. Ties never imply causal order.
    """
    events = [{
        "event_type": "SUBMISSION_RECEIVED", "source_id": item["submission_id"],
        "occurred_at": item["submitted_at"], "assessment_id": item["assessment_id"],
        "assessment_title": item["assessment_title"], "submission_status": item["status"],
    } for item in submissions]
    decisions = ParentReportRequest.objects.filter(
        submission__assignment__assessment__created_by=actor,
        status__in=(ParentReportRequest.Status.APPROVED, ParentReportRequest.Status.REJECTED),
        reviewed_at__isnull=False,
        reviewed_by__isnull=False,
    ).order_by("-reviewed_at", "-id").values(
        "id", "status", "reviewed_at", "submission__assignment__assessment_id",
        "submission__assignment__assessment__title",
    )[:5]
    events.extend({
        "event_type": f"PARENT_REPORT_{item['status']}", "source_id": item["id"],
        "occurred_at": item["reviewed_at"],
        "assessment_id": item["submission__assignment__assessment_id"],
        "assessment_title": item["submission__assignment__assessment__title"],
        "submission_status": None,
    } for item in decisions)
    # Final tie-breaker is descending rank: rejected, approved, received.
    ranks = {"SUBMISSION_RECEIVED": 0, "PARENT_REPORT_APPROVED": 1, "PARENT_REPORT_REJECTED": 2}
    return sorted(events, key=lambda item: (
        item["occurred_at"], item["source_id"], ranks[item["event_type"]],
    ), reverse=True)[:5]


def get_teacher_dashboard_summary(actor, *, include_activity_events=False) -> dict:
    """Owner-scoped operational data for the teacher/admin workspace landing.

    Every value is filtered to the actor's own assessments, the same
    ``created_by=actor`` scoping every other teacher view in this module
    uses. There is no not-found case: a teacher who owns nothing simply
    gets all-zero counts and empty previews.

    Preview queries are deliberately capped. Overall operational counts cover
    the full authorized dataset; analytics use stable official scored results.
    """
    if getattr(actor, "role", None) not in {get_user_model().Role.TEACHER, get_user_model().Role.ADMIN}:
        raise PermissionDenied
    assessments = Assessment.objects.filter(created_by=actor)
    assessment_counts = assessments.aggregate(
        assessments_total=Count("id"),
        assessments_draft=Count(
            "id",
            filter=Q(status=Assessment.Status.DRAFT),
        ),
        assessments_published=Count(
            "id",
            filter=Q(status=Assessment.Status.PUBLISHED),
        ),
    )

    owned_submissions = Submission.objects.filter(
        assignment__assessment__created_by=actor,
    )
    submission_counts = owned_submissions.aggregate(
        # This query also joins ParentReportRequest below. Keep the historical
        # Submission-row total independent of how many parents requested it.
        submissions_total=Count("id", distinct=True),
        responses_needing_review=Count(
            "id",
            filter=Q(
                status=Submission.Status.SUBMITTED,
                assignment__assessment__status__in=(
                    Assessment.Status.PUBLISHED,
                    Assessment.Status.CLOSED,
                ),
            ),
            distinct=True,
        ),
        parent_requests_pending=Count(
            "parent_report_requests",
            filter=Q(parent_report_requests__status="PENDING"),
            distinct=True,
        ),
    )

    grading_attention = list(
        assessments.filter(
            status__in=(Assessment.Status.PUBLISHED, Assessment.Status.CLOSED),
        )
        .annotate(
            responses_needing_review=Count(
                "student_assignments__submissions",
                filter=Q(
                    student_assignments__submissions__status=(
                        Submission.Status.SUBMITTED
                    ),
                ),
                distinct=True,
            ),
        )
        .filter(responses_needing_review__gt=0)
        .order_by("-responses_needing_review", "-updated_at", "-id")
        .values(
            "id",
            "title",
            "status",
            "responses_needing_review",
        )[:5]
    )
    for item in grading_attention:
        item["assessment_id"] = item.pop("id")
        item["assessment_title"] = item.pop("title")
        item["assessment_status"] = item.pop("status")

    submitted_statuses = (
        Submission.Status.SUBMITTED,
        Submission.Status.SCORED,
        Submission.Status.RESULT_PUBLISHED,
    )
    active_assessments = list(
        assessments.filter(status=Assessment.Status.PUBLISHED)
        .annotate(
            assigned_students=Count("student_assignments", distinct=True),
            submitted_students=Count(
                "student_assignments",
                filter=Q(
                    student_assignments__submissions__status__in=(
                        submitted_statuses
                    ),
                ),
                distinct=True,
            ),
            responses_needing_review=Count(
                "student_assignments__submissions",
                filter=Q(
                    student_assignments__submissions__status=(
                        Submission.Status.SUBMITTED
                    ),
                ),
                distinct=True,
            ),
        )
        .order_by("-updated_at", "-id")
        .values(
            "id",
            "title",
            "subject",
            "grade_level",
            "assigned_students",
            "submitted_students",
            "responses_needing_review",
        )[:5]
    )
    for item in active_assessments:
        item["assessment_id"] = item.pop("id")

    summary = {
        **assessment_counts,
        "assignments_total": StudentAssessmentAssignment.objects.filter(
            assessment__created_by=actor,
        ).count(),
        "submissions_total": submission_counts["submissions_total"],
        "recommendations_pending": ResultRecommendation.objects.filter(
            submission__assignment__assessment__created_by=actor,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
        ).count(),
        "responses_needing_review": submission_counts[
            "responses_needing_review"
        ],
        "parent_requests_pending": submission_counts[
            "parent_requests_pending"
        ],
        "grading_attention": grading_attention,
        "active_assessments": active_assessments,
        **_teacher_dashboard_analytics(actor),
    }
    if include_activity_events:
        summary["activity_events"] = _teacher_dashboard_activity_events(actor, summary["recent_activity"])
    return summary


# Fixed, safe AI-draft-approval error codes and messages, following the same
# convention as the assignment/recommendation error codes above: only these
# codes/messages may reach the API for an AI draft approval failure.
AI_DRAFT_INVALID_SKILL_CODE = "ai_draft.invalid_skill"
AI_DRAFT_INVALID_SKILL_MESSAGE = "Select an active skill."
AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE = (
    "Select a Skill linked to this assessment's Curriculum Offering."
)
AI_DRAFT_INCOMPATIBLE_SKILL_CODE = "ai_draft.incompatible_skill"
AI_DRAFT_CONFLICT_CODE = "ai_draft.conflict"
AI_DRAFT_CONFLICT_MESSAGE = "The request conflicts with existing assessment data."


def skill_is_compatible_with_assessment(assessment, skill) -> bool:
    """Return whether an active Skill is valid for the assessment context."""
    offering = assessment.curriculum_subject
    return offering is None or skill.curriculum_subjects.filter(pk=offering.pk).exists()


def approve_ai_question_draft(
    assessment_id,
    actor,
    *,
    prompt,
    points,
    skill_id,
    choices,
    question_data=None,
) -> Question:
    """Persist one Teacher-reviewed AI (or hand-edited) MCQ draft.

    Creates exactly one ``Question``, its ``Choice`` rows (contiguous
    positions starting at 1), and one ``QuestionSkill`` link, atomically.
    ``prompt``/``points``/``skill_id``/``choices`` must already be validated
    by the caller (shape, length, exactly one correct choice, no duplicate
    choices); this function re-validates only what can change between
    generation and approval — the assessment's ownership/DRAFT state and
    the skill's active state — under a row lock.

    The caller must not pre-fetch the assessment: this locks the row itself,
    the same way ``publish_assessment``/``assign_student`` do, so the
    ownership/DRAFT check and the write cannot be separated by a concurrent
    publish, and two concurrent approvals for the same assessment cannot
    race for the same next question position.
    """
    with transaction.atomic():
        assessment = (
            Assessment.objects.select_for_update()
            .filter(
                pk=assessment_id,
                created_by=actor,
                status=Assessment.Status.DRAFT,
            )
            .first()
        )
        if assessment is None:
            raise Http404

        skill = Skill.objects.filter(pk=skill_id, is_active=True).first()
        if skill is None:
            raise ValidationError(
                AI_DRAFT_INVALID_SKILL_MESSAGE,
                code=AI_DRAFT_INVALID_SKILL_CODE,
            )
        if not skill_is_compatible_with_assessment(assessment, skill):
            raise ValidationError(
                AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE,
                code=AI_DRAFT_INCOMPATIBLE_SKILL_CODE,
            )

        next_position = (
            assessment.questions.aggregate(latest=Max("position"))["latest"] or 0
        ) + 1

        if question_data is not None:
            from .document_typed_drafts import insert_typed_question
            try:
                return insert_typed_question(assessment, {
                    "prompt": prompt, "points": points, "skill_id": skill_id,
                    "question_data": question_data,
                }, next_position)
            except IntegrityError as exc:
                raise ValidationError(AI_DRAFT_CONFLICT_MESSAGE, code=AI_DRAFT_CONFLICT_CODE) from exc

        try:
            question = Question.objects.create(
                assessment=assessment,
                prompt=prompt,
                position=next_position,
                points=points,
            )
            Choice.objects.bulk_create(
                Choice(
                    question=question,
                    text=choice["text"],
                    position=choice_position,
                    is_correct=choice["is_correct"],
                )
                for choice_position, choice in enumerate(choices, start=1)
            )
            QuestionSkill.objects.create(question=question, skill=skill)
        except IntegrityError as exc:
            raise ValidationError(
                AI_DRAFT_CONFLICT_MESSAGE,
                code=AI_DRAFT_CONFLICT_CODE,
            ) from exc

    return Question.objects.prefetch_related("choices", "skills").get(pk=question.pk)


class AiQuestionBatchApprovalError(Exception):
    """Fixed public errors only; never serialize persistence exception text."""

    DETAILS = {
        "ai_batch.invalid_request": (400, "Provide one to three valid reviewed question drafts and an operation UUID."),
        "ai_batch.invalid_skill": (400, "Select active Skills compatible with this assessment."),
        "ai_batch.idempotency_conflict": (409, "This operation UUID was already used for different question drafts."),
        "ai_batch.conflict": (409, "The batch conflicts with current assessment data. Refresh and try again."),
    }

    def __init__(self, code):
        self.code = code
        self.status, self.detail = self.DETAILS[code]
        super().__init__(code)


def approve_ai_question_batch(assessment_id, actor, *, operation_id, drafts):
    """Atomically insert an ordered MCQ batch or replay its committed receipt.

    Lock order: Assessment -> Offering -> Skills (PK order) -> Skill links.
    Assessment locking serializes retries, single approval, bank insertion and
    publication. The DB unique key is a second guard, not a preflight-only check.
    All request and dependency validation precedes the first Question insert.
    No provider is called and draft IDs do not constitute proof of human review.
    """
    # Local imports avoid the existing serializers -> services dependency cycle.
    from .serializers import AiQuestionBatchApproveRequestSerializer
    from .serializers import AiQuestionBatchApproveResponseSerializer

    if not getattr(actor, "is_authenticated", False) or not get_user_model().objects.filter(
        pk=actor.pk, role=get_user_model().Role.TEACHER, is_active=True,
    ).exists():
        raise PermissionDenied
    serializer = AiQuestionBatchApproveRequestSerializer(data={
        "operation_id": str(operation_id), "drafts": drafts,
    })
    if not serializer.is_valid():
        raise AiQuestionBatchApprovalError("ai_batch.invalid_request")
    data = serializer.validated_data
    fingerprint = sha256(json.dumps(
        data["drafts"], sort_keys=True, separators=(",", ":"), ensure_ascii=True,
    ).encode("utf-8")).hexdigest()

    try:
        with transaction.atomic():
            # NO KEY UPDATE still serializes authoring/publication services,
            # but permits FK KEY SHARE checks from existing manual authoring.
            # Otherwise an uncommitted manual position insert could wait for
            # this parent while this batch waits for its unique position key.
            assessment = Assessment.objects.select_for_update(no_key=True).filter(
                pk=assessment_id, created_by=actor, status=Assessment.Status.DRAFT,
            ).first()
            if assessment is None:
                raise Http404
            existing = AiQuestionBatchApproval.objects.filter(
                actor=actor, assessment=assessment, operation_id=data["operation_id"],
            ).first()
            if existing is not None:
                if existing.payload_fingerprint != fingerprint:
                    raise AiQuestionBatchApprovalError("ai_batch.idempotency_conflict")
                return existing.response_snapshot, False

            if assessment.curriculum_subject_id is not None:
                # Retained inactive offerings stay editable, as in single approval.
                assessment.curriculum_subject = CurriculumSubject.objects.select_for_update(no_key=True).get(
                    pk=assessment.curriculum_subject_id,
                )
            skill_ids = sorted({item["skill_id"] for item in data["drafts"]})
            skills = list(Skill.objects.select_for_update(no_key=True).filter(pk__in=skill_ids).order_by("pk"))
            if assessment.curriculum_subject_id is not None:
                # At most three relevant links; legacy approvals need no links.
                list(Skill.curriculum_subjects.through.objects.select_for_update().filter(
                    skill_id__in=skill_ids,
                    curriculumsubject_id=assessment.curriculum_subject_id,
                ).order_by("pk"))
            if len(skills) != len(skill_ids) or any(
                not skill.is_active or not skill_is_compatible_with_assessment(assessment, skill)
                for skill in skills
            ):
                raise AiQuestionBatchApprovalError("ai_batch.invalid_skill")

            next_position = (assessment.questions.aggregate(latest=Max("position"))["latest"] or 0) + 1
            questions = []
            for position, item in enumerate(data["drafts"], start=next_position):
                if "question_data" in item:
                    from .document_typed_drafts import insert_typed_question
                    question = insert_typed_question(assessment, item, position)
                    questions.append(question.pk)
                    continue
                question = Question.objects.create(
                    assessment=assessment, prompt=item["prompt"], points=item["points"],
                    position=position,
                )
                Choice.objects.bulk_create([
                    Choice(question=question, position=index, **choice)
                    for index, choice in enumerate(item["choices"], start=1)
                ])
                QuestionSkill.objects.create(question=question, skill_id=item["skill_id"])
                questions.append(question.pk)
            created = list(Question.objects.filter(pk__in=questions).order_by("position", "pk").prefetch_related(
                "choices", "skills", "accepted_answer_groups__alternatives", "rubric_criteria",
            ))
            snapshot = dict(AiQuestionBatchApproveResponseSerializer({
                "operation_id": str(data["operation_id"]), "assessment_id": assessment.pk,
                "questions": created,
            }).data)
            AiQuestionBatchApproval.objects.create(
                actor=actor, assessment=assessment, operation_id=data["operation_id"],
                payload_fingerprint=fingerprint, response_snapshot=snapshot,
            )
            return snapshot, True
    except IntegrityError as exc:
        # Outside atomic: a failed insert cannot leave a broken transaction or
        # a success receipt behind. Normal duplicate calls serialize above.
        raise AiQuestionBatchApprovalError("ai_batch.conflict") from exc


QUESTION_BANK_INVALID_CODE = "question_bank.invalid"
QUESTION_BANK_INVALID_MESSAGE = "The Question Bank item is invalid."
QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE = "question_bank.idempotency_conflict"
QUESTION_BANK_IDEMPOTENCY_CONFLICT_MESSAGE = (
    "This creation request conflicts with an existing Question Bank item."
)
QUESTION_BANK_IMMUTABLE_REQUEST_CODE = "question_bank.immutable_creation_request"
QUESTION_BANK_IMMUTABLE_REQUEST_MESSAGE = (
    "The creation request identifier cannot be changed."
)
QUESTION_BANK_ADD_NOT_DRAFT_CODE = "question_bank.assessment_not_draft"
QUESTION_BANK_ADD_NOT_DRAFT_MESSAGE = (
    "Questions can be added only to draft assessments."
)
QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE = (
    "question_bank.curriculum_mismatch"
)
QUESTION_BANK_ADD_CURRICULUM_MISMATCH_MESSAGE = (
    "This Question Bank item does not match the assessment curriculum."
)
QUESTION_BANK_ADD_INVALID_SOURCE_CODE = "question_bank.invalid_source"
QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE = (
    "This Question Bank item can no longer be added."
)
QUESTION_BANK_ADD_CONFLICT_CODE = "question_bank.add_conflict"
QUESTION_BANK_ADD_CONFLICT_MESSAGE = (
    "The question could not be added because the assessment changed."
)


def _question_bank_validation_error(message=QUESTION_BANK_INVALID_MESSAGE, *, code=None):
    return ValidationError(message, code=code or QUESTION_BANK_INVALID_CODE)


def _question_bank_positive_integer(value):
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise _question_bank_validation_error()
    return value


def _normalize_question_bank_payload(
    *,
    creation_request_id,
    curriculum_subject_id,
    question_type,
    difficulty,
    prompt,
    explanation,
    points,
    choices,
    skill_ids,
):
    try:
        request_id = (
            creation_request_id
            if isinstance(creation_request_id, UUID)
            else UUID(str(creation_request_id))
        )
    except (AttributeError, TypeError, ValueError):
        raise _question_bank_validation_error() from None

    curriculum_id = _question_bank_positive_integer(curriculum_subject_id)
    if question_type != QuestionBankItem.QuestionType.MCQ:
        raise _question_bank_validation_error()
    if difficulty not in {None, *QuestionBankItem.Difficulty.values}:
        raise _question_bank_validation_error()
    if not isinstance(prompt, str) or not prompt.strip():
        raise _question_bank_validation_error()
    if not isinstance(explanation, str):
        raise _question_bank_validation_error()
    normalized_points = _question_bank_positive_integer(points)
    if normalized_points > 100:
        raise _question_bank_validation_error()

    if not isinstance(choices, (list, tuple)) or len(choices) < 2:
        raise _question_bank_validation_error()
    normalized_choices = []
    seen_positions = set()
    correct_count = 0
    for choice in choices:
        if not isinstance(choice, dict) or set(choice) != {
            "text",
            "position",
            "is_correct",
        }:
            raise _question_bank_validation_error()
        text = choice["text"]
        if not isinstance(text, str) or not text.strip():
            raise _question_bank_validation_error()
        position = _question_bank_positive_integer(choice["position"])
        if position in seen_positions:
            raise _question_bank_validation_error()
        is_correct = choice["is_correct"]
        if not isinstance(is_correct, bool):
            raise _question_bank_validation_error()
        seen_positions.add(position)
        correct_count += int(is_correct)
        normalized_choices.append((position, text.strip(), is_correct))
    normalized_choices.sort(key=lambda value: value[0])
    if [value[0] for value in normalized_choices] != list(
        range(1, len(normalized_choices) + 1)
    ):
        raise _question_bank_validation_error()
    if correct_count != 1:
        raise _question_bank_validation_error()

    if not isinstance(skill_ids, (list, tuple)) or not skill_ids:
        raise _question_bank_validation_error()
    normalized_skill_ids = tuple(
        _question_bank_positive_integer(skill_id) for skill_id in skill_ids
    )
    if len(set(normalized_skill_ids)) != len(normalized_skill_ids):
        raise _question_bank_validation_error()

    return QuestionBankAggregatePayload(
        creation_request_id=request_id,
        curriculum_subject_id=curriculum_id,
        question_type=question_type,
        difficulty=difficulty,
        prompt=prompt.strip(),
        explanation=explanation.strip(),
        points=normalized_points,
        choices=tuple(normalized_choices),
        skill_ids=tuple(sorted(normalized_skill_ids)),
    )


def _require_question_bank_teacher(actor):
    user_model = get_user_model()
    if actor is None or actor.role != user_model.Role.TEACHER:
        raise PermissionDenied


def _lock_question_bank_dependencies(payload):
    curriculum_subject = (
        CurriculumSubject.objects.select_for_update()
        .filter(pk=payload.curriculum_subject_id, is_active=True)
        .first()
    )
    if curriculum_subject is None:
        raise _question_bank_validation_error()

    skills = list(
        Skill.objects.select_for_update()
        .filter(pk__in=payload.skill_ids)
        .order_by("pk")
    )
    if tuple(skill.pk for skill in skills) != payload.skill_ids:
        raise _question_bank_validation_error()
    if any(not skill.is_active for skill in skills):
        raise _question_bank_validation_error()
    compatible_ids = set(
        Skill.objects.filter(
            pk__in=payload.skill_ids,
            curriculum_subjects=curriculum_subject,
        ).values_list("pk", flat=True)
    )
    if compatible_ids != set(payload.skill_ids):
        raise _question_bank_validation_error()
    return curriculum_subject, skills


def _question_bank_item_queryset():
    return QuestionBankItem.objects.select_related(
        "owner",
        "curriculum_subject",
    ).prefetch_related("choices", "skills")


def _question_bank_payload_from_item(item):
    return QuestionBankAggregatePayload(
        creation_request_id=item.creation_request_id,
        curriculum_subject_id=item.curriculum_subject_id,
        question_type=item.question_type,
        difficulty=item.difficulty,
        prompt=item.prompt,
        explanation=item.explanation,
        points=item.points,
        choices=tuple(
            (choice.position, choice.text, choice.is_correct)
            for choice in item.choices.all()
        ),
        skill_ids=tuple(sorted(skill.pk for skill in item.skills.all())),
    )


def _resolve_question_bank_creation_retry(item, payload):
    if _question_bank_payload_from_item(item) != payload:
        raise ValidationError(
            QUESTION_BANK_IDEMPOTENCY_CONFLICT_MESSAGE,
            code=QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE,
        )
    return item


def _lock_question_bank_creation_retry(actor, payload):
    existing = (
        _question_bank_item_queryset()
        .select_for_update()
        .filter(
            owner=actor,
            creation_request_id=payload.creation_request_id,
        )
        .first()
    )
    if existing is None:
        return None
    return _resolve_question_bank_creation_retry(existing, payload)


def _create_question_bank_children(item, payload, skills):
    QuestionBankChoice.objects.bulk_create(
        QuestionBankChoice(
            bank_item=item,
            position=position,
            text=text,
            is_correct=is_correct,
        )
        for position, text, is_correct in payload.choices
    )
    QuestionBankItemSkill.objects.bulk_create(
        QuestionBankItemSkill(bank_item=item, skill=skill) for skill in skills
    )


def create_question_bank_item(
    actor,
    *,
    creation_request_id,
    curriculum_subject_id,
    question_type,
    difficulty,
    prompt,
    explanation="",
    points,
    choices,
    skill_ids,
):
    """Create one owned Question Bank aggregate with retry idempotency."""
    _require_question_bank_teacher(actor)
    payload = _normalize_question_bank_payload(
        creation_request_id=creation_request_id,
        curriculum_subject_id=curriculum_subject_id,
        question_type=question_type,
        difficulty=difficulty,
        prompt=prompt,
        explanation=explanation,
        points=points,
        choices=choices,
        skill_ids=skill_ids,
    )

    try:
        with transaction.atomic():
            existing = _lock_question_bank_creation_retry(actor, payload)
            if existing is not None:
                return existing

            curriculum_subject, skills = _lock_question_bank_dependencies(payload)
            item = QuestionBankItem(
                owner=actor,
                curriculum_subject=curriculum_subject,
                question_type=payload.question_type,
                difficulty=payload.difficulty,
                prompt=payload.prompt,
                explanation=payload.explanation,
                points=payload.points,
                creation_request_id=payload.creation_request_id,
            )
            # The aggregate has already been normalized and its dependencies
            # validated. Let the database arbitrate the owner/request UUID race
            # so the IntegrityError recovery below can return the winner.
            item.full_clean(validate_unique=False, validate_constraints=False)
            item.save()
            _create_question_bank_children(item, payload, skills)
            item_id = item.pk
    except IntegrityError:
        existing = _question_bank_item_queryset().filter(
            owner=actor,
            creation_request_id=payload.creation_request_id,
        ).first()
        if existing is None:
            raise
        return _resolve_question_bank_creation_retry(existing, payload)

    return _question_bank_item_queryset().get(pk=item_id)


def save_question_to_bank(
    question_id,
    actor,
    *,
    creation_request_id,
    difficulty=None,
):
    """Snapshot one owned persisted assessment Question into Question Bank.

    The Assessment and Question are locked before their child rows are read so
    the bank aggregate is a coherent copy of ordinary persisted authoring data.
    The existing Question Bank creation service remains the single owner of
    aggregate validation, persistence, and owner/request UUID idempotency.
    """
    _require_question_bank_teacher(actor)
    question_id = _question_bank_positive_integer(question_id)

    with transaction.atomic():
        source = (
            Question.objects.filter(
                pk=question_id,
                assessment__created_by=actor,
            )
            .values("assessment_id")
            .first()
        )
        if source is None:
            raise Http404

        assessment = (
            Assessment.objects.select_for_update()
            .filter(pk=source["assessment_id"], created_by=actor)
            .first()
        )
        if assessment is None:
            raise Http404
        question = (
            Question.objects.select_for_update()
            .filter(pk=question_id, assessment=assessment)
            .first()
        )
        if question is None:
            raise Http404

        if question.question_type != Question.QuestionType.MULTIPLE_CHOICE:
            raise ValidationError(
                QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
            )

        if assessment.curriculum_subject_id is None:
            raise ValidationError(
                QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
            )

        choices = list(
            Choice.objects.select_for_update()
            .filter(question=question)
            .order_by("position", "pk")
        )
        question_skill_links = list(
            QuestionSkill.objects.select_for_update()
            .filter(question=question)
            .order_by("skill_id")
        )
        payload = {
            "creation_request_id": creation_request_id,
            "curriculum_subject_id": assessment.curriculum_subject_id,
            "question_type": QuestionBankItem.QuestionType.MCQ,
            "difficulty": difficulty,
            "prompt": question.prompt,
            "explanation": question.explanation,
            "points": question.points,
            "choices": [
                {
                    "position": choice.position,
                    "text": choice.text,
                    "is_correct": choice.is_correct,
                }
                for choice in choices
            ],
            "skill_ids": [link.skill_id for link in question_skill_links],
        }
        try:
            normalized_payload = _normalize_question_bank_payload(**payload)
            existing = _lock_question_bank_creation_retry(
                actor,
                normalized_payload,
            )
            if existing is not None:
                return existing
            if assessment.status != Assessment.Status.DRAFT:
                raise ValidationError(
                    QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                    code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
                )
            return create_question_bank_item(actor, **payload)
        except ValidationError as exc:
            if exc.code == QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE:
                raise
            raise ValidationError(
                QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
            ) from exc


def update_question_bank_item(
    item_id,
    actor,
    *,
    curriculum_subject_id,
    question_type,
    difficulty,
    prompt,
    explanation="",
    points,
    choices,
    skill_ids,
    creation_request_id=None,
):
    """Atomically replace the editable content of one owned bank aggregate."""
    _require_question_bank_teacher(actor)
    with transaction.atomic():
        item = (
            QuestionBankItem.objects.select_for_update()
            .filter(pk=item_id, owner=actor)
            .first()
        )
        if item is None:
            raise Http404

        if creation_request_id is not None:
            try:
                supplied_request_id = (
                    creation_request_id
                    if isinstance(creation_request_id, UUID)
                    else UUID(str(creation_request_id))
                )
            except (AttributeError, TypeError, ValueError):
                raise _question_bank_validation_error() from None
            if supplied_request_id != item.creation_request_id:
                raise ValidationError(
                    QUESTION_BANK_IMMUTABLE_REQUEST_MESSAGE,
                    code=QUESTION_BANK_IMMUTABLE_REQUEST_CODE,
                )

        payload = _normalize_question_bank_payload(
            creation_request_id=item.creation_request_id,
            curriculum_subject_id=curriculum_subject_id,
            question_type=question_type,
            difficulty=difficulty,
            prompt=prompt,
            explanation=explanation,
            points=points,
            choices=choices,
            skill_ids=skill_ids,
        )
        curriculum_subject, skills = _lock_question_bank_dependencies(payload)

        item.curriculum_subject = curriculum_subject
        item.question_type = payload.question_type
        item.difficulty = payload.difficulty
        item.prompt = payload.prompt
        item.explanation = payload.explanation
        item.points = payload.points
        item.full_clean()
        item.save()
        item.choices.all().delete()
        item.skill_links.all().delete()
        _create_question_bank_children(item, payload, skills)
        item_id = item.pk

    return _question_bank_item_queryset().get(pk=item_id)


def delete_question_bank_item(item_id, actor):
    """Hard-delete one owned bank aggregate after locking its parent row."""
    _require_question_bank_teacher(actor)
    with transaction.atomic():
        item = (
            QuestionBankItem.objects.select_for_update()
            .filter(pk=item_id, owner=actor)
            .first()
        )
        if item is None:
            raise Http404
        item.delete()


def add_question_from_bank(assessment_id, bank_item_id, actor):
    """Copy one owned bank aggregate into one owned draft assessment.

    The destination Assessment is locked before the source bank item. This
    serializes the canonical next position with publish and other service
    mutations, while the bank lock gives the copy a coherent snapshot versus
    bank edit/delete. No provenance relation is retained after the copy.
    """
    _require_question_bank_teacher(actor)

    try:
        with transaction.atomic():
            assessment = (
                Assessment.objects.select_for_update()
                .filter(pk=assessment_id, created_by=actor)
                .first()
            )
            if assessment is None:
                raise Http404
            if assessment.status != Assessment.Status.DRAFT:
                raise ValidationError(
                    QUESTION_BANK_ADD_NOT_DRAFT_MESSAGE,
                    code=QUESTION_BANK_ADD_NOT_DRAFT_CODE,
                )

            item = (
                QuestionBankItem.objects.select_for_update()
                .filter(pk=bank_item_id, owner=actor)
                .first()
            )
            if item is None:
                raise Http404

            if (
                assessment.curriculum_subject_id is None
                or item.curriculum_subject_id
                != assessment.curriculum_subject_id
            ):
                raise ValidationError(
                    QUESTION_BANK_ADD_CURRICULUM_MISMATCH_MESSAGE,
                    code=QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE,
                )

            curriculum_subject = (
                CurriculumSubject.objects.select_for_update()
                .filter(
                    pk=assessment.curriculum_subject_id,
                    is_active=True,
                )
                .first()
            )
            if curriculum_subject is None:
                raise ValidationError(
                    QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                    code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
                )

            choices = list(
                QuestionBankChoice.objects.filter(bank_item=item)
                .order_by("position", "pk")
            )
            choice_positions = [choice.position for choice in choices]
            if (
                item.question_type != QuestionBankItem.QuestionType.MCQ
                or not isinstance(item.prompt, str)
                or not item.prompt.strip()
                or not isinstance(item.explanation, str)
                or not isinstance(item.points, int)
                or isinstance(item.points, bool)
                or not 1 <= item.points <= 100
                or len(choices) < 2
                or choice_positions != list(range(1, len(choices) + 1))
                or sum(choice.is_correct for choice in choices) != 1
                or any(not choice.text.strip() for choice in choices)
            ):
                raise ValidationError(
                    QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                    code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
                )

            skill_ids = tuple(
                QuestionBankItemSkill.objects.filter(bank_item=item)
                .order_by("skill_id")
                .values_list("skill_id", flat=True)
            )
            skills = list(
                Skill.objects.select_for_update()
                .filter(pk__in=skill_ids)
                .order_by("pk")
            )
            compatible_ids = set(
                Skill.objects.filter(
                    pk__in=skill_ids,
                    is_active=True,
                    curriculum_subjects=curriculum_subject,
                ).values_list("pk", flat=True)
            )
            if (
                not skill_ids
                or tuple(skill.pk for skill in skills) != skill_ids
                or compatible_ids != set(skill_ids)
            ):
                raise ValidationError(
                    QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                    code=QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
                )

            next_position = (
                assessment.questions.aggregate(latest=Max("position"))["latest"]
                or 0
            ) + 1
            question = Question.objects.create(
                assessment=assessment,
                prompt=item.prompt,
                explanation=item.explanation,
                points=item.points,
                position=next_position,
            )
            Choice.objects.bulk_create(
                Choice(
                    question=question,
                    text=choice.text,
                    position=choice.position,
                    is_correct=choice.is_correct,
                )
                for choice in choices
            )
            QuestionSkill.objects.bulk_create(
                QuestionSkill(question=question, skill=skill)
                for skill in skills
            )
            copied_question = Question.objects.prefetch_related(
                "choices",
                "skills",
            ).get(pk=question.pk)
    except IntegrityError as exc:
        raise ValidationError(
            QUESTION_BANK_ADD_CONFLICT_MESSAGE,
            code=QUESTION_BANK_ADD_CONFLICT_CODE,
        ) from exc

    return copied_question


CLASS_ANALYTICS_LIMIT = 2000


class ClassAnalyticsError(Exception):
    """Fixed, public reporting errors; never carries database exception text."""

    def __init__(self, code, detail, status):
        self.code, self.detail, self.status = code, detail, status
        super().__init__(code)


def _class_analytics_limit():
    raise ClassAnalyticsError(
        "class_analytics.limit_exceeded",
        "This context exceeds the reporting limit of 2,000 retained recipients.",
        413,
    )


def _owned_class_analytics_contexts(actor, as_of):
    _require_active_teacher(actor)
    authorized = _teacher_my_classes_queryset(actor, as_of, current_only=True)
    return AssessmentClassAssignment.objects.filter(
        assigned_by=actor,
        assessment__created_by=actor,
        assessment__status__in=(
            Assessment.Status.PUBLISHED, Assessment.Status.CLOSED, Assessment.Status.ARCHIVED,
        ),
        teaching_class_id__in=authorized.values("pk"),
    ).select_related("assessment")


def _class_analytics_context_metadata(context):
    return {
        "id": context.pk,
        "assessment": {
            "id": context.assessment_id,
            "title": context.assessment.title,
            "status": context.assessment.status,
        },
        "teaching_class_id": context.teaching_class_id,
        **{
            prefix: {
                "id": getattr(context, f"{prefix}_id_snapshot"),
                "name": getattr(context, f"{prefix}_name_snapshot"),
            }
            for prefix in ("academic_year", "section", "grade_level", "subject")
        },
        "roster_reference_date": context.roster_reference_date,
        "created_at": context.created_at,
    }


def list_teacher_class_analytics_contexts(actor, teaching_class_id, *, page=1, page_size=25):
    """Current class access plus context/assessment ownership; no roster reads."""
    as_of = timezone.localdate()
    contexts = _owned_class_analytics_contexts(actor, as_of)
    if type(teaching_class_id) is not int or not 1 <= teaching_class_id <= 9007199254740991:
        raise Http404
    if not _teacher_my_classes_queryset(actor, as_of, current_only=True).filter(pk=teaching_class_id).exists():
        raise Http404
    contexts = contexts.filter(teaching_class_id=teaching_class_id).order_by("-created_at", "-pk")
    offset = (page - 1) * page_size
    return {
        "as_of": as_of, "page": page, "page_size": page_size, "total": contexts.count(),
        "results": [
            _class_analytics_context_metadata(context)
            for context in contexts[offset:offset + page_size]
        ],
    }


def _class_analytics_result_candidates(recipients, at, total_points, invalid_structure):
    """Shared official selection/integrity rules for one context or a page."""
    candidates = _dashboard_result_assignments(recipients, at)
    answers = StudentAnswer.objects.filter(submission_id=OuterRef("_official_id"))
    awards = answers.order_by().values("submission_id").annotate(total=Sum("points_awarded"))
    official = Submission.objects.filter(pk=OuterRef("_official_id"))
    return candidates.annotate(
        _structure_total=total_points, _structure_invalid=invalid_structure,
        _bad_attempt=Exists(official.filter(attempt__isnull=False).exclude(
            attempt__assignment_id=F("assignment_id"),
        )),
        _bad_award=Exists(answers.filter(
            Q(points_awarded__isnull=True) | Q(points_awarded__lt=0)
            | Q(points_awarded__gt=F("question__points"))
            | ~Q(question__assessment_id=OuterRef("assessment_id")),
        )),
        _awarded_total=Coalesce(Subquery(awards.values("total")[:1]), Value(0)),
        _official_earned=Subquery(official.values("earned_points")[:1]),
        _official_total=Subquery(official.values("total_points")[:1]),
        _ever_submitted=Exists(Submission.objects.filter(
            assignment_id=OuterRef("pk"),
            status__in=(Submission.Status.SUBMITTED, Submission.Status.SCORED, Submission.Status.RESULT_PUBLISHED),
        )),
    ).annotate(_eligible_id=Case(
        When(
            _stable=True, _reconcile=False, _bad_award=False, _bad_attempt=False,
            _structure_invalid=False, _official_total=F("_structure_total"),
            _official_earned=F("_awarded_total"), then=F("_official_id"),
        ),
        default=Value(None), output_field=BigIntegerField(),
    ))


def get_teacher_class_skill_performance(actor, context_id):
    """Full retained cohort, not a sample; SELECT-only, with bounded materialization.

    assigned_recipients counts retained provenance-linked assignments, NOT the
    original roster size or today's enrollment. submitted_recipients counts
    each such assignment once if it has any SUBMITTED/SCORED/RESULT_PUBLISHED
    Submission, including pending grading. eligible_scored_recipients counts
    one stable, valid official result per assignment, excluding pending grading
    and expired attempts awaiting reconciliation. Teacher reads do not require
    Student release. Invalid official data excludes that recipient, never
    promotes a lower, nonofficial retake, repairs data, or initializes Attempts.

    SQL skill sums implement compute_skill_breakdown's active-skill/full-point
    multi-tag semantics without loading every answer or submission. Each
    eligible recipient contributes each tagged question's possible points;
    omitted/blank answers contribute zero earned. The retained recipient cap
    matches the class-assignment workflow's 2,000-row limit. Question and skill
    aggregates are complete, without independent caps or silent truncation.
    """
    as_of, at = timezone.localdate(), timezone.now()
    contexts = _owned_class_analytics_contexts(actor, as_of)
    if type(context_id) is not int or not 1 <= context_id <= 9007199254740991:
        raise Http404
    context = contexts.filter(pk=context_id).first()
    if context is None:
        raise Http404
    recipients = StudentAssessmentAssignment.objects.filter(
        class_assignment_id=context.pk, assessment_id=context.assessment_id,
    )
    # Bound the cohort before any correlated official-result/answer queries.
    recipient_ids_query = recipients.order_by("pk").values_list("pk", flat=True)
    recipient_ids = list(recipient_ids_query[:CLASS_ANALYTICS_LIMIT + 1])
    if len(recipient_ids) > CLASS_ANALYTICS_LIMIT:
        _class_analytics_limit()
    questions = Question.objects.filter(assessment_id=context.assessment_id)
    structure = questions.aggregate(
        total=Sum("points"),
        invalid=Count("pk", filter=Q(points__lt=1) | Q(points__gt=100)),
    )
    candidates = _class_analytics_result_candidates(
        recipients.filter(pk__in=recipient_ids), at,
        Value(structure["total"] or 0), Value(bool(structure["invalid"])),
    )
    snapshot_query = candidates.order_by("pk").values_list("pk", "_ever_submitted", "_eligible_id")
    snapshot = list(snapshot_query[:CLASS_ANALYTICS_LIMIT + 1])
    official_ids = [official_id for _, _, official_id in snapshot if official_id is not None]
    skills = []
    if official_ids:
        skill_possible = (
            QuestionSkill.objects.filter(
                question__assessment_id=context.assessment_id,
                skill_id=OuterRef("skill_id"),
            )
            .order_by().values("skill_id")
            .annotate(points=Sum("question__points"))
        )
        # Group answer contributions together instead of rescanning the cohort
        # for every skill. Filter in the LEFT JOIN's ON clause so missing
        # answers retain their skill, and unrelated submissions never join.
        # The small metadata-only denominator is independent of answer-row
        # multiplication (SUM DISTINCT would undercount equal-point questions).
        # Both aggregates share one PostgreSQL statement snapshot.
        skill_totals = (
            QuestionSkill.objects.filter(
                question__assessment_id=context.assessment_id, skill__is_active=True,
            )
            .annotate(_eligible_answers=FilteredRelation(
                "question__student_answers",
                condition=Q(question__student_answers__submission_id__in=official_ids),
            ))
            .values("skill_id", "skill__name")
            .annotate(
                earned=Coalesce(Sum("_eligible_answers__points_awarded"), Value(0)),
            )
            # Every selected skill has question metadata in this statement.
            # A direct Subquery groups by its correlated skill key, rather
            # than a COALESCE wrapper evaluated for every joined answer row.
            .annotate(points=Subquery(skill_possible.values("points")[:1]))
            .order_by("skill__name", "skill_id")
        )
        for item in skill_totals:
            awarded = item["earned"]
            maximum = item["points"] * len(official_ids)
            if not 0 <= awarded <= maximum:
                raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
            percentage = _percentage_for(awarded, maximum)
            skills.append({
                "skill_id": item["skill_id"], "skill_name": item["skill__name"],
                "earned": awarded, "possible": maximum,
                "percentage": percentage, "level": _level_for(percentage),
            })
    # Recheck membership, official eligibility and authorization after aggregation.
    # This prevents mixing a changed retained cohort with earlier denominators.
    if (
        list(recipient_ids_query[:CLASS_ANALYTICS_LIMIT + 1]) != recipient_ids
        or list(snapshot_query[:CLASS_ANALYTICS_LIMIT + 1]) != snapshot
    ):
        raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
    if not _owned_class_analytics_contexts(actor, timezone.localdate()).filter(pk=context.pk).exists():
        raise Http404
    return {
        "as_of": as_of, "context": _class_analytics_context_metadata(context),
        "assigned_recipients": len(snapshot),
        "submitted_recipients": sum(submitted for _, submitted, _ in snapshot),
        "eligible_scored_recipients": len(official_ids),
        "has_eligible_results": bool(official_ids), "skill_performance": skills,
    }


class _ClassAnalyticsSubmissionIds(Expression):
    """One bound ID-set parameter, never one placeholder per recipient.

    Submission uses BigAutoField. Both supported backends expose the same
    signed 64-bit ID rows; no vendor-specific scoring or ranking is involved.
    """
    def __init__(self, submission_ids):
        super().__init__(output_field=BigIntegerField())
        self.submission_ids = tuple(submission_ids)
        if (len(self.submission_ids) > 50 * CLASS_ANALYTICS_LIMIT
                or any(type(pk) is not int or not 1 <= pk <= 9223372036854775807
                       for pk in self.submission_ids)):
            raise ValueError("Invalid bounded official submission ID set.")

    def as_postgresql(self, compiler, connection):
        return "SELECT unnest(%s::bigint[])", [list(self.submission_ids)]

    def as_sqlite(self, compiler, connection):
        return "SELECT CAST(value AS integer) FROM json_each(%s)", [json.dumps(self.submission_ids)]

    def as_sql(self, compiler, connection):
        raise NotSupportedError("Class analytics supports PostgreSQL and SQLite.")


def get_teacher_class_skill_history(actor, teaching_class_id, skill_id, *, page=1, page_size=25):
    """Retrospective observations, recalculated now, never frozen growth/cohorts.

    Page at most 50 authorized contexts before scoring. Cap each retained
    cohort before eligibility work; at most 100,000 compact recipient tuples
    can be materialized. Selected-skill sums reuse these bounded official IDs
    through one bound ID-set parameter, without embedding live eligibility
    in every answer join or making per-context service calls.
    """
    at, day = timezone.now(), timezone.localdate()
    contexts = _owned_class_analytics_contexts(actor, day)
    if (type(teaching_class_id) is not int or not 1 <= teaching_class_id <= 9007199254740991
            or type(skill_id) is not int or not 1 <= skill_id <= 9007199254740991):
        raise Http404
    if not _teacher_my_classes_queryset(actor, day, current_only=True).filter(pk=teaching_class_id).exists():
        raise Http404
    contexts = contexts.filter(teaching_class_id=teaching_class_id).order_by("created_at", "pk")
    total = contexts.count()
    offset = (page - 1) * page_size
    selected = list(contexts[offset:offset + page_size])
    context_ids = [item.pk for item in selected]
    assessment_ids = [item.assessment_id for item in selected]
    recipients = StudentAssessmentAssignment.objects.filter(
        class_assignment_id__in=context_ids,
        assessment_id=F("class_assignment__assessment_id"),
    )
    membership = recipients.order_by("pk").values_list("pk", "class_assignment_id")
    counts = dict(recipients.order_by().values("class_assignment_id").annotate(n=Count("pk"))
                  .values_list("class_assignment_id", "n"))
    if any(count > CLASS_ANALYTICS_LIMIT for count in counts.values()):
        _class_analytics_limit()
    before_membership = list(membership[:page_size * CLASS_ANALYTICS_LIMIT + 1])
    observed_counts = {}
    for _, context_id in before_membership:
        observed_counts[context_id] = observed_counts.get(context_id, 0) + 1
    if observed_counts != counts:
        raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
    questions = Question.objects.filter(assessment_id=OuterRef("assessment_id"))
    structure_total = questions.order_by().values("assessment_id").annotate(n=Sum("points"))
    candidates = _class_analytics_result_candidates(
        recipients, at, Coalesce(Subquery(structure_total.values("n")[:1]), Value(0)),
        Exists(questions.filter(Q(points__lt=1) | Q(points__gt=100))),
    )
    snapshot_query = candidates.order_by("pk").values_list(
        "pk", "class_assignment_id", "_ever_submitted", "_eligible_id",
        "_awarded_total", "_official_earned", "_official_total",
    )
    snapshot = list(snapshot_query[:page_size * CLASS_ANALYTICS_LIMIT + 1])
    if (len(snapshot) != len(before_membership)
            or any((row[0], row[1]) != member for row, member in zip(snapshot, before_membership))):
        # A cohort that grew after the cap preflight must fail as a reporting
        # conflict, not overflow the bounded ID transport or be truncated.
        raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
    submitted = {}
    official_ids_by_context = {context_id: [] for context_id in context_ids}
    for _, context_id, has_submission, official_id, *_ in snapshot:
        submitted[context_id] = submitted.get(context_id, 0) + int(has_submission)
        if official_id is not None:
            official_ids_by_context[context_id].append(official_id)
    eligible = {context_id: len(ids) for context_id, ids in official_ids_by_context.items()}
    official_ids = _ClassAnalyticsSubmissionIds(
        pk for ids in official_ids_by_context.values() for pk in ids
    )
    # A selected skill's numerator, question denominator, and active state
    # share one statement snapshot. Other skill tags never join or multiply it.
    skill_possible = QuestionSkill.objects.filter(
        question__assessment_id=OuterRef("question__assessment_id"), skill_id=skill_id,
    ).order_by().values("question__assessment_id").annotate(n=Sum("question__points"))
    skill_query = (QuestionSkill.objects.filter(question__assessment_id__in=assessment_ids, skill_id=skill_id)
        .annotate(_eligible_answers=FilteredRelation("question__student_answers", condition=Q(
            question__student_answers__submission_id__in=official_ids,
        )))
        .values("question__assessment_id", "skill__is_active")
        .annotate(earned=Coalesce(Sum("_eligible_answers__points_awarded"), Value(0)))
        .annotate(points=Subquery(skill_possible.values("n")[:1]))
        .order_by("question__assessment_id"))
    skill_snapshot = list(skill_query)
    skill_rows = {row["question__assessment_id"]: row for row in skill_snapshot}
    results = []
    for context in selected:
        n = eligible.get(context.pk, 0)
        row = skill_rows.get(context.assessment_id)
        skill_state, values = "NO_ELIGIBLE_RESULTS", None
        if n:
            if row is None:
                skill_state = "SKILL_NOT_COVERED"
            elif not row["skill__is_active"] or not row["points"]:
                skill_state = "PERFORMANCE_UNAVAILABLE"
            else:
                maximum, awarded = row["points"] * n, row["earned"]
                if not 0 <= awarded <= maximum:
                    raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
                percentage = _percentage_for(awarded, maximum)
                values = {"earned": awarded, "possible": maximum, "percentage": percentage, "level": _level_for(percentage)}
                skill_state = "AVAILABLE"
        results.append({"context": _class_analytics_context_metadata(context),
            "assigned_recipients": counts.get(context.pk, 0),
            "submitted_recipients": submitted.get(context.pk, 0),
            "eligible_scored_recipients": n, "skill_state": skill_state, "skill_performance": values})
    # Bounded final rechecks mirror Area 7A; include awards and selected skill
    # metadata, not just official IDs, to reject mixed outcomes during grading.
    # Frozen IDs are intermediate inputs only. Finish skill revalidation
    # BEFORE the independent final live eligibility read so late retake or
    # grading changes are not hidden by reuse of the original ID set.
    if (list(skill_query.all()) != skill_snapshot
            or list(membership[:page_size * CLASS_ANALYTICS_LIMIT + 1]) != before_membership
            or list(snapshot_query[:page_size * CLASS_ANALYTICS_LIMIT + 1]) != snapshot):
        raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
    if not _teacher_my_classes_queryset(actor, timezone.localdate(), current_only=True).filter(pk=teaching_class_id).exists():
        raise Http404
    refreshed = list(_owned_class_analytics_contexts(actor, timezone.localdate()).filter(pk__in=context_ids).order_by("created_at", "pk"))
    if len(refreshed) != len(selected):
        raise Http404
    if [_class_analytics_context_metadata(item) for item in refreshed] != [_class_analytics_context_metadata(item) for item in selected]:
        raise ClassAnalyticsError("class_analytics.changed", "Class performance changed while loading. Please try again.", 409)
    return {"as_of": at, "page": page, "page_size": page_size, "total": total,
        "skill_id": skill_id, "calculation_mode": "RETROSPECTIVE_CURRENT_RESULTS",
        "ordering": "CREATED_AT_ASC_ID_ASC", "results": results}
