"""Explicit academic transitions. Callers hold their existing source transaction.

No signals, reconciliation, backfill, external calls, or GET-side event writes.
Batch inserts are for server-derived sources under the Assessment lock only.
Database uniqueness is authoritative; unrelated insert failures are never ignored.
"""

import hashlib
from datetime import timedelta, timezone as datetime_timezone

from django.contrib.auth import get_user_model
from django.db import connection
from django.db.models import F
from django.utils import timezone

from assessments.models import StudentAssessmentAssignment, Submission
from parent_portal.models import ParentReportRequest, ParentStudentLink
from .models import Notification
from .services import _result_notification_stability_q, create_notification


K = Notification.Kind


def _persist_batch(candidates):
    """At most 101 source-validated candidates, including idempotent retries.

    All producer paths serialize on Assessment (or the exact Parent request).
    Do not use ignore_conflicts: a foreign-key/check/uniqueness failure must
    roll back the academic operation too. No recipient/source re-fetch per row.
    """
    if not connection.in_atomic_block:
        raise RuntimeError("Notification producers require a source transaction.")
    existing = {row.event_key: row for row in Notification.objects.filter(
        event_key__in=[item.event_key for item in candidates],
    )}
    fresh, earlier = [], []
    for item in candidates:
        previous = existing.get(item.event_key)
        if previous is None:
            fresh.append(item)
            existing[item.event_key] = item
        elif (item.kind == K.STUDENT_RESULT and previous.not_before is not None
              and (item.not_before is None or item.not_before < previous.not_before)):
            # Closure can make a pre-seeded expiry candidate available sooner.
            # Never reset an existing receipt or postpone an available event.
            previous.not_before = item.not_before
            previous.occurred_at = item.occurred_at
            earlier.append(previous)
    Notification.objects.bulk_create(fresh, batch_size=100)
    if earlier:
        Notification.objects.bulk_update(earlier, ("not_before", "occurred_at"), batch_size=100)


def _candidate(recipient_id, kind, source_id, occurred_at, **values):
    identity = str(source_id)
    if kind == K.STUDENT_DUE:
        identity += f":{values['attempt_id']}:{values['deadline_at'].astimezone(datetime_timezone.utc).isoformat()}"
    return Notification(recipient_id=recipient_id, kind=kind, occurred_at=occurred_at,
                        event_key=hashlib.sha256(f"{kind}:{identity}".encode()).hexdigest(), **values)


def assignments_created(assessment, assignments_and_attempts, students):
    """Exact newly persisted roster and locked eligible users, never a re-query.

    Used by both assignment paths and by the sole new retake (reminders only).
    """
    at = timezone.now()
    batch = []
    deadlines = set()
    for assignment, attempt, newly_assigned in assignments_and_attempts:
        student = students[assignment.student_id]
        # Retake eligibility is an academic rule, not a notification rule.
        # Do not reject an otherwise valid grant to a now-inactive account.
        if not newly_assigned and (not student.is_active or student.role != "STUDENT"):
            continue
        if (not student.is_active or student.role != "STUDENT"
                or assignment.assessment_id != assessment.pk
                or attempt.assignment_id != assignment.pk):
            raise ValueError("Invalid authoritative notification roster.")
        if newly_assigned:
            batch.append(_candidate(student.pk, K.STUDENT_ASSIGNED, assignment.pk,
                                    assignment.assigned_at, assignment_id=assignment.pk))
        due = assignment.due_at
        if due is not None and due > at:
            begins = due - timedelta(hours=24)
            batch.append(_candidate(student.pk, K.STUDENT_DUE, assignment.pk, begins,
                assignment_id=assignment.pk, attempt_id=attempt.pk, deadline_at=due, not_before=begins))
            deadlines.add(due)
        if len(batch) >= 100:
            _persist_batch(batch)
            batch = []
    if batch:
        _persist_batch(batch)
    teacher = _teacher(assessment)
    if teacher:
        for due in sorted(deadlines):
            create_notification(recipient=teacher, kind=K.TEACHER_DEADLINE, assessment=assessment,
                                occurred_at=due - timedelta(hours=24), deadline_at=due)


def _teacher(assessment):
    return get_user_model().objects.filter(pk=assessment.created_by_id,
                                           is_active=True, role="TEACHER").first()


def submission_created(assessment, submission):
    if submission.status == Submission.Status.SUBMITTED:
        teacher = _teacher(assessment)
        if teacher:
            create_notification(recipient=teacher, kind=K.TEACHER_REVIEW,
                                submission=submission, occurred_at=submission.submitted_at)
    else:
        results_available(assessment, at=submission.submitted_at,
                          assignment_ids=[submission.assignment_id])


def results_available(assessment, *, at, assignment_ids=None, schedule_expiry=False):
    """Same read-only official/stability/release SQL as notification visibility.

    Only called for a new academic transition. A new retake can pre-seed a
    currently hidden result candidate for its future deadline. Read-time SQL
    still requires the exact official result and excludes unreconciled timers
    while PUBLISHED, without suppressing accessible CLOSED/ARCHIVED results.
    """
    from assessments.services import _dashboard_result_assignments, result_visibility_q

    sources = StudentAssessmentAssignment.objects.filter(
        assessment=assessment, student__is_active=True, student__role="STUDENT",
    )
    if assignment_ids is not None:
        sources = sources.filter(pk__in=assignment_ids)
    sources = _dashboard_result_assignments(sources, at).filter(result_visibility_q("assessment__"))
    if schedule_expiry:
        sources = sources.filter(_stable=False, _submitted=False, _official_id__isnull=False,
            _current_number__gt=F("_official_number"), _cutoff__gt=at,
            _effective_status__in=("READY", "ACTIVE"))
    else:
        sources = sources.filter(_result_notification_stability_q())
    batch = []
    for student_id, submission_id, cutoff in sources.order_by("pk").values_list(
        "student_id", "_official_id", "_cutoff",
    ).iterator(chunk_size=100):
        moment = cutoff if schedule_expiry else at
        batch.append(_candidate(student_id, K.STUDENT_RESULT, submission_id, moment,
                                submission_id=submission_id, not_before=cutoff if schedule_expiry else None))
        if len(batch) == 100:
            _persist_batch(batch)
            batch = []
    if batch:
        _persist_batch(batch)


def closure_candidates(assessment):
    """Only results unavailable before this new close transition, no backfill.

    Archive cannot newly stabilize a result: both CLOSED and ARCHIVED already
    ignore actionable retakes. It therefore has no result-event producer.
    """
    from assessments.services import _dashboard_result_assignments

    return list(_dashboard_result_assignments(
        StudentAssessmentAssignment.objects.filter(assessment=assessment), timezone.now(),
    ).filter(_stable=False, _official_id__isnull=False, _pending=False)
      .values_list("pk", flat=True))


def parent_request_created(assessment, request):
    teacher = _teacher(assessment)
    if teacher:
        create_notification(recipient=teacher, kind=K.TEACHER_PARENT_REQUEST,
                            report_request=request, occurred_at=request.created_at)


def parent_request_decided(request):
    # Match historical report access, not current-official selection: an
    # approved historical report must remain accessible after later retakes.
    from assessments.services import result_visibility_q

    eligible = ParentReportRequest.objects.filter(pk=request.pk).filter(
        result_visibility_q("submission__assignment__assessment__"),
        parent__is_active=True, parent__role="PARENT",
    ).filter(submission__assignment__student_id__in=ParentStudentLink.objects.filter(
        parent_id=request.parent_id, is_verified=True,
    ).values("student_id")).exists()
    if eligible:
        create_notification(recipient=request.parent,
            kind=K.PARENT_APPROVED if request.status == "APPROVED" else K.PARENT_REJECTED,
            report_request=request, occurred_at=request.reviewed_at)
