from dataclasses import asdict
from dataclasses import dataclass

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import transaction
from django.http import Http404

from .models import Assessment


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

        choices = sorted(
            question.choices.all(),
            key=lambda choice: (choice.position, choice.pk or 0),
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
        return result
