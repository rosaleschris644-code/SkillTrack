"""Bounded, self-reported visibility signals, independent of academic outcomes.

All write callers lock Assessment -> Assignment -> Attempt, matching delivery.
No external calls, attempt repair, timer mutation, scoring, or notifications.
GETs deliberately do NOT use current_assessment_attempt(), which may write.
"""

from uuid import UUID

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.db.models import F
from django.http import Http404
from django.utils import timezone

from .models import Assessment, AssessmentIntegritySignal, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import enforce_assignment_access, calculate_effective_assignment_cutoff, current_submission_for_assignment


MAX_EVENTS = 200
SAFE_ID = 9_007_199_254_740_991
ERRORS = {
    "integrity.invalid_request": (400, "The integrity signal request is invalid."),
    "integrity.payload_too_large": (413, "The integrity signal request is too large."),
    "integrity.policy_locked": (409, "Integrity tracking can only be changed on a draft assessment."),
    "integrity.tracking_disabled": (409, "Integrity tracking is disabled."),
    "integrity.attempt_unavailable": (409, "The assessment attempt is unavailable."),
    "integrity.attempt_mismatch": (409, "The assessment attempt has changed."),
    "integrity.attempt_terminal": (409, "This attempt no longer accepts integrity signals."),
    "integrity.limit_reached": (409, "The stored signal limit has been reached. No new signal was recorded."),
    "integrity.unavailable": (503, "Integrity signals are temporarily unavailable."),
    "assessment.not_published": (409, "This assessment is not open for integrity recording."),
    "submission.already_submitted": (409, "This assessment attempt has already been submitted."),
    "assignment.not_open": (403, "This assignment is not available yet."),
    "assignment.deadline_passed": (403, "The assignment deadline has passed."),
    "assignment.not_started": (403, "The timed assessment has not been started."),
    "assignment.expired": (403, "The timed assessment has expired."),
}


class IntegritySignalError(Exception):
    def __init__(self, code):
        self.code = code
        self.status, self.detail = ERRORS[code]
        super().__init__(code)


def _actor(actor, role):
    if (not getattr(actor, "is_authenticated", False)
            or not get_user_model().objects.filter(pk=actor.pk, is_active=True, role=role).exists()):
        raise PermissionDenied


def _id(value):
    if type(value) is not int or not 1 <= value <= SAFE_ID:
        raise IntegritySignalError("integrity.invalid_request")


def teacher_policy(assessment_id, actor, *, tracking_enabled=None):
    _id(assessment_id)
    if tracking_enabled is not None and type(tracking_enabled) is not bool:
        raise IntegritySignalError("integrity.invalid_request")
    if tracking_enabled is None:
        _actor(actor, "TEACHER")
        assessment = Assessment.objects.filter(pk=assessment_id, created_by=actor).first()
        if assessment is None:
            raise Http404
        return {"tracking_enabled": assessment.track_focus_changes}
    with transaction.atomic():
        assessment = Assessment.objects.select_for_update().filter(pk=assessment_id, created_by=actor).first()
        _actor(actor, "TEACHER")  # Recheck after any lock wait.
        if assessment is None:
            raise Http404
        if assessment.status != Assessment.Status.DRAFT:
            raise IntegritySignalError("integrity.policy_locked")
        assessment.track_focus_changes = tracking_enabled
        assessment.save(update_fields=("track_focus_changes",))
        return {"tracking_enabled": assessment.track_focus_changes}


def _reason(assessment, assignment, attempt, *, submitted, at):
    if not assessment.track_focus_changes:
        return "integrity.tracking_disabled"
    if assessment.status != Assessment.Status.PUBLISHED:
        return "assessment.not_published"
    if attempt is None:
        return "integrity.attempt_unavailable"
    if submitted:
        return "submission.already_submitted"
    if attempt.status not in (StudentAssessmentAttempt.Status.READY, StudentAssessmentAttempt.Status.ACTIVE):
        return "integrity.attempt_terminal"
    try:
        enforce_assignment_access(assignment, at=at)
    except ValidationError as exc:
        if exc.code not in ERRORS:
            raise
        return exc.code
    from .assignment_overrides import effective_due_at, effective_duration_minutes
    if effective_duration_minutes(assignment) is not None:
        if (attempt.status != StudentAssessmentAttempt.Status.ACTIVE or attempt.started_at is None
                or attempt.expires_at is None or attempt.started_at > at):
            return "assignment.not_started"
        cutoff = calculate_effective_assignment_cutoff(due_at=effective_due_at(assignment), expires_at=attempt.expires_at, allow_late_submissions=assignment.allow_late_submissions)
        if at >= cutoff:
            return "assignment.expired"
    return None


def _count(attempt):
    count = AssessmentIntegritySignal.objects.filter(attempt=attempt).count() if attempt is not None else 0
    if count > MAX_EVENTS:
        raise IntegritySignalError("integrity.unavailable")
    return count


def student_policy(assignment_id, actor):
    _id(assignment_id)
    _actor(actor, "STUDENT")
    assignment = StudentAssessmentAssignment.objects.select_related("assessment").filter(pk=assignment_id, student=actor).first()
    if assignment is None:
        raise Http404
    assessment = assignment.assessment
    attempt = assignment.attempts.order_by("-attempt_number", "-id").first()
    # An explicit Attempt keeps this read-only while honoring Attempt 1's
    # nullable legacy Submission linkage (without blocking a later retake).
    submitted = attempt is not None and current_submission_for_assignment(assignment, attempt=attempt) is not None
    reason = _reason(assessment, assignment, attempt, submitted=submitted, at=timezone.now())
    enabled = assessment.track_focus_changes
    count = _count(attempt) if enabled else 0
    if reason is None and count == MAX_EVENTS:
        reason = "integrity.limit_reached"
    return {
        "tracking_enabled": enabled, "attempt_id": attempt.pk if attempt else None,
        "event_type": "PAGE_HIDDEN" if enabled else None, "max_events": MAX_EVENTS if enabled else None,
        "recorded_count": count, "limit_reached": count == MAX_EVENTS,
        "recording_allowed": reason is None, "unavailable_reason": reason,
    }


def record_signal(assignment_id, actor, *, attempt_id, event_id, event_type):
    _id(assignment_id)
    _id(attempt_id)
    if not isinstance(event_id, UUID) or event_type != "PAGE_HIDDEN":
        raise IntegritySignalError("integrity.invalid_request")
    _actor(actor, "STUDENT")
    with transaction.atomic():
        assessment_id = StudentAssessmentAssignment.objects.filter(pk=assignment_id, student=actor).values_list("assessment_id", flat=True).first()
        if assessment_id is None:
            raise Http404
        assessment = Assessment.objects.select_for_update().filter(pk=assessment_id).first()
        if assessment is None:
            raise Http404
        assignment = StudentAssessmentAssignment.objects.select_for_update().filter(pk=assignment_id, assessment=assessment, student=actor).first()
        if assignment is None:
            raise Http404
        assignment.assessment = assessment
        attempt = assignment.attempts.select_for_update().order_by("-attempt_number", "-id").first()
        _actor(actor, "STUDENT")
        if attempt is None:
            raise IntegritySignalError("integrity.attempt_unavailable")
        if attempt.pk != attempt_id:
            raise IntegritySignalError("integrity.attempt_mismatch")
        submitted = current_submission_for_assignment(assignment, attempt=attempt) is not None
        reason = _reason(assessment, assignment, attempt, submitted=submitted, at=timezone.now())
        if reason:
            raise IntegritySignalError(reason)
        # Duplicate identity is resolved BEFORE the cap, but AFTER eligibility.
        signal = AssessmentIntegritySignal.objects.filter(attempt=attempt, event_id=event_id).first()
        count = _count(attempt)
        created = signal is None
        if created:
            if count == MAX_EVENTS:
                raise IntegritySignalError("integrity.limit_reached")
            signal = AssessmentIntegritySignal.objects.create(attempt=attempt, event_id=event_id, event_type=event_type)
            count += 1
        # Roll back a write that crossed the strict server cutoff during SQL.
        reason = _reason(assessment, assignment, attempt, submitted=submitted, at=timezone.now())
        if reason:
            raise IntegritySignalError(reason)
        return {
            "created": created, "event_id": signal.event_id, "event_type": signal.event_type,
            "recorded_at": signal.recorded_at, "recorded_count": count,
            "max_events": MAX_EVENTS, "limit_reached": count == MAX_EVENTS,
        }


def teacher_summary(assessment_id, submission_id, actor):
    _id(assessment_id)
    _id(submission_id)
    _actor(actor, "TEACHER")
    submission = Submission.objects.select_related("assignment__assessment", "attempt").filter(
        pk=submission_id, assignment__assessment_id=assessment_id, assignment__assessment__created_by=actor,
        status__in=(Submission.Status.SUBMITTED, Submission.Status.SCORED),
        attempt__assignment_id=F("assignment_id"), attempt__status=StudentAssessmentAttempt.Status.COMPLETED,
    ).first()
    if submission is None:
        raise Http404
    enabled = submission.assignment.assessment.track_focus_changes
    events = list(AssessmentIntegritySignal.objects.filter(attempt=submission.attempt)
                  .order_by("recorded_at", "id").values("recorded_at")[:MAX_EVENTS + 1]) if enabled else []
    if len(events) > MAX_EVENTS:
        raise IntegritySignalError("integrity.unavailable")
    return {"tracking_enabled": enabled, "recorded_count": len(events),
            "limit_reached": len(events) == MAX_EVENTS, "max_events": MAX_EVENTS if enabled else None,
            "events": events}
