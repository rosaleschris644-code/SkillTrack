"""Internal creation only. Reads filter source permissions in SQL before LIMIT."""

import hashlib
from datetime import datetime, timedelta, timezone as datetime_timezone
from uuid import UUID

from django.core import signing
from django.core.exceptions import ValidationError as ModelValidationError
from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.http import Http404
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import ValidationError

from assessments.models import Assessment, StudentAssessmentAssignment, Submission
from assessments.services import _dashboard_result_assignments, result_visibility_q
from parent_portal.models import ParentReportRequest, ParentStudentLink
from .models import Notification


K = Notification.Kind
CURSOR_SALT = "notifications.page.v1"
ROLES = {"ADMIN", "TEACHER", "STUDENT", "PARENT"}


def _result_notification_stability_q():
    """For assignments annotated by the authoritative dashboard result query.

    CLOSED/ARCHIVED results already ignore an unfinished retake under the
    official stability rules, and its timer cannot be finalized after closure.
    Keep the additional unreconciled-timer guard for PUBLISHED assessments.
    """
    return Q(_stable=True) & (
        Q(_reconcile=False)
        | Q(assessment__status__in=(Assessment.Status.CLOSED, Assessment.Status.ARCHIVED))
    )


def create_notification(*, recipient, kind, occurred_at, assignment=None, submission=None,
                        report_request=None, attempt=None, deadline_at=None, operation_id=None,
                        assessment=None, not_before=None):
    """Call inside the source transaction.

    get_or_create uses a nested savepoint and retries only the unique identity
    race. Unrelated integrity/database failures propagate to the caller.
    Admin producers must supply their stable operation UUID, never error text.
    """
    if not isinstance(occurred_at, datetime) or timezone.is_naive(occurred_at):
        raise ModelValidationError("Provide an aware event time.")
    if kind not in K.values:
        raise ModelValidationError("Unsupported notification kind.")
    if kind.startswith("ADMIN_"):
        if not isinstance(operation_id, UUID):
            raise ModelValidationError("Provide the stable operation UUID.")
        identity = str(operation_id)
    else:
        source = report_request or submission or assignment or assessment
        if source is None or source.pk is None:
            raise ModelValidationError("Provide a persisted source.")
        identity = str(source.pk)
    if kind in (K.TEACHER_DEADLINE, K.STUDENT_DUE):
        if not isinstance(deadline_at, datetime) or timezone.is_naive(deadline_at):
            raise ModelValidationError("Provide an aware deadline.")
        if kind == K.STUDENT_DUE:
            identity += f":{getattr(attempt, 'pk', None)}"
        identity += f":{deadline_at.astimezone(datetime_timezone.utc).isoformat()}"
    if not_before is not None and (kind != K.STUDENT_RESULT or not isinstance(not_before, datetime)
                                  or timezone.is_naive(not_before)):
        raise ModelValidationError("Only result candidates accept an aware visibility time.")
    key = hashlib.sha256(f"{kind}:{identity}".encode()).hexdigest()
    values = dict(kind=kind, occurred_at=occurred_at, assignment=assignment, submission=submission,
                  report_request=report_request, attempt=attempt, deadline_at=deadline_at,
                  assessment=assessment,
                  not_before=deadline_at - timedelta(hours=24) if deadline_at else not_before)
    candidate = Notification(recipient=recipient, event_key=key, **values)
    candidate.full_clean(validate_unique=False, validate_constraints=False)
    expected_role = kind.split("_", 1)[0]
    if not recipient.is_active or recipient.role != expected_role:
        raise ModelValidationError("The recipient is ineligible for this notification kind.")
    # FK shape constraints are also checked before the insert; no raw content is accepted.
    candidate.validate_constraints(exclude=["event_key"])
    return Notification.objects.get_or_create(recipient=recipient, event_key=key, defaults=values)[0]


def visible_notifications(user, *, at=None):
    at = at or timezone.now()
    rows = Notification.objects.filter(recipient=user).filter(Q(not_before__isnull=True) | Q(not_before__lte=at))
    if not user.is_active or user.role not in ROLES:
        return rows.none()
    if user.role == "ADMIN":
        allowed = Q(kind__in=(K.ADMIN_IMPORT_FAILED, K.ADMIN_SETUP_FAILED, K.ADMIN_ACCOUNT_FAILED), assignment__isnull=True,
                    submission__isnull=True, report_request__isnull=True, attempt__isnull=True,
                    deadline_at__isnull=True)
    elif user.role == "PARENT":
        requests = ParentReportRequest.objects.filter(
            pk=OuterRef("report_request_id"), parent=user,
        ).filter(result_visibility_q("submission__assignment__assessment__")).filter(
            Exists(ParentStudentLink.objects.filter(parent=user, is_verified=True,
                   student_id=OuterRef("submission__assignment__student_id"))),
        )
        rows = rows.annotate(_approved=Exists(requests.filter(status="APPROVED")),
                             _rejected=Exists(requests.filter(status="REJECTED")))
        allowed = Q(kind=K.PARENT_APPROVED, _approved=True) | Q(kind=K.PARENT_REJECTED, _rejected=True)
    elif user.role == "TEACHER":
        requests = ParentReportRequest.objects.filter(
            pk=OuterRef("report_request_id"), submission__assignment__assessment__created_by=user,
            status="PENDING",
        )
        reviews = Submission.objects.filter(pk=OuterRef("submission_id"), status="SUBMITTED",
            assignment__assessment__created_by=user, assignment__assessment__status__in=("PUBLISHED", "CLOSED"))
        rows = rows.annotate(_request=Exists(requests), _review=Exists(reviews))
        allowed = Q(kind=K.TEACHER_PARENT_REQUEST, _request=True) | Q(kind=K.TEACHER_REVIEW, _review=True)
    else:
        assignments = StudentAssessmentAssignment.objects.filter(pk=OuterRef("assignment_id"), student=user)
        official = _dashboard_result_assignments(StudentAssessmentAssignment.objects.filter(student=user), at).filter(
            result_visibility_q("assessment__"), _result_notification_stability_q(),
            _official_id=OuterRef("submission_id"),
        )
        rows = rows.annotate(_assignment=Exists(assignments), _official=Exists(official))
        allowed = Q(kind=K.STUDENT_ASSIGNED, _assignment=True) | Q(kind=K.STUDENT_RESULT, _official=True)
    if user.role in ("TEACHER", "STUDENT"):
        scope = {"assessment__created_by": user} if user.role == "TEACHER" else {"student": user}
        deadlines = _dashboard_result_assignments(StudentAssessmentAssignment.objects.filter(**scope), at).filter(
            due_at=OuterRef("deadline_at"), due_at__gt=at, due_at__lte=at + timedelta(hours=24),
            assessment__status="PUBLISHED", _submitted=False,
            _effective_status__in=("READY", "ACTIVE"), _cutoff__gt=at,
        ).filter(Q(available_from__isnull=True) | Q(available_from__lte=at))
        if user.role == "TEACHER":
            deadlines = deadlines.filter(assessment_id=OuterRef("assessment_id"),
                                         student__is_active=True, student__role="STUDENT")
        else:
            deadlines = deadlines.filter(pk=OuterRef("assignment_id"), _current_id=OuterRef("attempt_id"))
        rows = rows.annotate(_deadline=Exists(deadlines))
        allowed |= Q(kind=K.TEACHER_DEADLINE if user.role == "TEACHER" else K.STUDENT_DUE, _deadline=True)
    # Corrupt/incomplete sources are excluded even if inserted outside our internal service.
    clean_shape = (
        Q(kind__in=(K.TEACHER_PARENT_REQUEST, K.PARENT_APPROVED, K.PARENT_REJECTED),
          assessment__isnull=True, assignment__isnull=True, submission__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
        | Q(kind__in=(K.TEACHER_REVIEW, K.STUDENT_RESULT), assignment__isnull=True,
            assessment__isnull=True, report_request__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
        | Q(kind=K.STUDENT_ASSIGNED, submission__isnull=True, report_request__isnull=True,
            assessment__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
        | Q(kind=K.STUDENT_DUE, assessment__isnull=True, submission__isnull=True, report_request__isnull=True)
        | Q(kind=K.TEACHER_DEADLINE, assignment__isnull=True, attempt__isnull=True,
            submission__isnull=True, report_request__isnull=True)
        | Q(kind__in=(K.ADMIN_IMPORT_FAILED, K.ADMIN_SETUP_FAILED, K.ADMIN_ACCOUNT_FAILED), assignment__isnull=True,
            assessment__isnull=True, submission__isnull=True, report_request__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
    )
    return rows.filter(allowed & clean_shape).order_by("-occurred_at", "-id")


def _cursor(value, user):
    try:
        data = signing.loads(value, salt=CURSOR_SALT)
        if not isinstance(data, dict) or set(data) != {"user", "at", "id"} or data["user"] != user.pk:
            raise ValueError
        moment = parse_datetime(data["at"]) if isinstance(data["at"], str) else None
        if moment is None or timezone.is_naive(moment) or type(data["id"]) is not int or not 1 <= data["id"] <= 9007199254740991:
            raise ValueError
        return moment, data["id"]
    except (signing.BadSignature, ValueError, TypeError, KeyError):
        raise ValidationError({"cursor": ["Invalid notification cursor."]}) from None


def list_notifications(user, params):
    if set(params) - {"cursor", "page_size"} or any(len(params.getlist(key)) != 1 for key in params):
        raise ValidationError({"detail": "Invalid notification query parameters."})
    size = params.get("page_size", "25")
    if not isinstance(size, str) or not size.isascii() or not size.isdecimal() or not 1 <= len(size) <= 2 or size.startswith("0") or not 1 <= int(size) <= 50:
        raise ValidationError({"page_size": ["Choose a page size from 1 to 50."]})
    size = int(size)
    rows = visible_notifications(user)
    if "cursor" in params:
        token = params["cursor"]
        if len(token) > 1024:
            raise ValidationError({"cursor": ["Invalid notification cursor."]})
        moment, identifier = _cursor(token, user)
        rows = rows.filter(Q(occurred_at__lt=moment) | Q(occurred_at=moment, id__lt=identifier))
    items = list(rows.select_related("submission__assignment", "assignment")[:size + 1])
    cursor = None
    if len(items) > size:
        last = items[size - 1]
        cursor = signing.dumps({"user": user.pk, "at": last.occurred_at.isoformat(), "id": last.pk}, salt=CURSOR_SALT)
    return {"results": items[:size], "next_cursor": cursor}


def mark_read(user, identifier):
    # No source-row locks: preserve existing academic lock ordering. Authorization
    # is evaluated in the UPDATE statement, never trusted from a browser payload.
    with transaction.atomic():
        rows = visible_notifications(user).filter(pk=identifier)
        rows.filter(read_at__isnull=True).update(read_at=timezone.now())
        item = rows.select_related("submission__assignment", "assignment").first()
        if item is None:
            raise Http404
        return item


def presentation(item):
    """Fixed metadata only; intentionally no learner names or academic contents."""
    templates = {
        K.TEACHER_PARENT_REQUEST: ("New Parent report request", "A Parent has requested a report.", f"/workspace/parent-requests/{item.report_request_id}"),
        K.TEACHER_REVIEW: ("Responses need review", "A submission requires Teacher grading.",
                           f"/workspace/assessments/assign/{item.submission.assignment.assessment_id}/results" if item.submission_id else ""),
        K.TEACHER_DEADLINE: ("Assignment deadline approaching", "An assignment deadline is within 24 hours.",
                             f"/workspace/assessments/assign/{item.assessment_id}" if item.assessment_id else ""),
        K.STUDENT_ASSIGNED: ("Assessment assigned", "An assessment has been assigned to you.", "/workspace/assigned"),
        K.STUDENT_DUE: ("Assessment due soon", "An assessment is due within 24 hours.", "/workspace/assigned"),
        K.STUDENT_RESULT: ("Result available", "Your official assessment result is available.", "/workspace/assigned"),
        K.PARENT_APPROVED: ("Report ready", "Your report request was approved. You can now view the report.", f"/workspace/reports/{item.report_request_id}"),
        K.PARENT_REJECTED: ("Report request rejected", "Your report request was rejected.", f"/workspace/reports/{item.report_request_id}"),
        K.ADMIN_IMPORT_FAILED: ("Import failed", "An import operation could not be completed. Review the import workflow.", "/workspace/users/import"),
        K.ADMIN_SETUP_FAILED: ("Setup operation failed", "A school setup operation could not be completed.", "/workspace/school-setup"),
        K.ADMIN_ACCOUNT_FAILED: ("Account operation failed", "An account operation could not be completed. Review account setup.", "/workspace/users"),
    }
    return templates[item.kind]
