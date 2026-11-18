"""Effective assignment rules; never rewrite stored attempt timing/history."""
from django.core.exceptions import ValidationError, PermissionDenied
from datetime import datetime
from django.db import transaction
from django.http import Http404
from django.utils import timezone


def effective_due_at(assignment):
    return getattr(assignment, "due_at_override", None) or assignment.due_at


def effective_duration_minutes(assignment):
    override = getattr(assignment, "duration_minutes_override", None)
    return override if override is not None else assignment.assessment.duration_minutes


def attempt_limit(assignment):
    return getattr(assignment, "attempt_limit_override", None) or 2


def validate_override_change(assignment, changes, *, attempt, submitted, at):
    for field, value in changes.items():
        if field == "due_at_override":
            if value is not None and (not isinstance(value, datetime) or timezone.is_naive(value) or value <= at or
                    (assignment.available_from and value <= assignment.available_from)):
                raise ValidationError("The override deadline must be in the future and after opening.")
        elif field == "duration_minutes_override":
            if value is not None and (type(value) is not int or not 1 <= value <= 600):
                raise ValidationError("Time limit must be 1 to 600 minutes, or null to inherit.")
        elif field == "attempt_limit_override":
            if value is not None and (type(value) is not int or value not in (1, 2) or value < attempt.attempt_number):
                raise ValidationError("Attempt limit must be 1 or 2 and cannot remove an existing attempt.")
        else:
            raise ValidationError("Unknown override field.")
    changed = {key for key, value in changes.items() if value != getattr(assignment, key, None)}
    if not changed:
        return
    from .services import _effective_attempt_status
    if changed & {"due_at_override", "duration_minutes_override"} and _effective_attempt_status(assignment, attempt, at=at) in ("EXPIRED", "CANCELLED"):
        raise ValidationError("Expired or cancelled attempts cannot be revived by overrides.")
    if "duration_minutes_override" in changed and (assignment.started_at is not None or attempt.status == "ACTIVE"):
        raise ValidationError("A started timer cannot be changed. Configure the next explicitly granted attempt before it starts.")
    if "due_at_override" in changed and (attempt.started_at is not None or attempt.status == "ACTIVE") and not submitted:
        raise ValidationError("The deadline of an in-progress attempt cannot be changed.")


@transaction.atomic
def update_assignment_overrides(assessment_id, assignment_id, actor, changes):
    from .models import Assessment, StudentAssessmentAssignment
    from .services import (current_assessment_attempt, _submission_for_attempt,
                           _class_assignment_roster_rows, _teacher_my_classes_queryset)
    if not actor.is_authenticated or not actor.is_active or actor.role != "TEACHER":
        raise PermissionDenied
    assessment = Assessment.objects.select_for_update().filter(pk=assessment_id, created_by=actor).first()
    if assessment is None:
        raise Http404
    if assessment.status != Assessment.Status.PUBLISHED:
        raise ValidationError("Overrides are available only for published assessments.")
    assignment = StudentAssessmentAssignment.objects.select_for_update().filter(pk=assignment_id, assessment=assessment).first()
    if assignment is None or not assignment.student.is_active or assignment.student.role != "STUDENT":
        raise Http404
    if assignment.class_assignment_id:
        context = assignment.class_assignment
        day = timezone.localdate()
        if not _teacher_my_classes_queryset(actor, day, current_only=True).filter(pk=context.teaching_class_id).exists():
            raise Http404
        roster = _class_assignment_roster_rows([context.teaching_class.section_id], day)
        if sum(row[1] == assignment.student_id for row in roster) != 1:
            raise ValidationError("The student must have one current eligible enrollment.")
    attempt = current_assessment_attempt(assignment, for_update=True)
    validate_override_change(assignment, changes, attempt=attempt,
                             submitted=_submission_for_attempt(attempt, for_update=True) is not None, at=timezone.now())
    for field, value in changes.items():
        setattr(assignment, field, value)
    if changes:
        assignment.save(update_fields=list(changes))
    return assignment
