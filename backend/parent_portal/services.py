from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.http import Http404
from django.utils import timezone

from assessments.models import Submission

from .models import ParentReportRequest
from .models import ParentStudentLink

REPORT_REQUEST_ALREADY_EXISTS_CODE = "parent_report_request.already_exists"
REPORT_REQUEST_ALREADY_EXISTS_MESSAGE = (
    "A report request already exists for this result."
)
REPORT_REQUEST_INVALID_TRANSITION_CODE = "parent_report_request.invalid_transition"
REPORT_REQUEST_INVALID_TRANSITION_MESSAGE = (
    "This request has already been reviewed."
)


def list_verified_linked_students(parent):
    """The parent's own verified children only — ordered deterministically."""
    user_model = get_user_model()
    return user_model.objects.filter(
        role=user_model.Role.STUDENT,
        student_parent_links__parent=parent,
        student_parent_links__is_verified=True,
    ).order_by("last_name", "first_name", "id")


def list_parent_reportable_submissions(parent):
    """Submitted results belonging to this parent's verified children only."""
    linked_student_ids = ParentStudentLink.objects.filter(
        parent=parent, is_verified=True,
    ).values_list("student_id", flat=True)

    return Submission.objects.select_related(
        "assignment", "assignment__assessment", "assignment__student",
    ).filter(assignment__student_id__in=linked_student_ids)


def list_parent_report_requests(parent):
    """A parent's own report requests, in any status."""
    return ParentReportRequest.objects.select_related(
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(parent=parent)


def create_report_request(parent, submission_id) -> ParentReportRequest:
    """Creates a PENDING request, proving the verified link before creation.

    A nonexistent submission and a submission belonging to an unrelated or
    unverified-only-linked student are both reported as a generic Http404 —
    neither leaks whether the submission exists nor whether an unverified
    link exists, matching the same unauthorized-access contract the
    recommendation/result services already use.
    """
    submission = Submission.objects.select_related("assignment").filter(
        pk=submission_id,
    ).first()
    if submission is None:
        raise Http404

    is_verified_link = ParentStudentLink.objects.filter(
        parent=parent,
        student_id=submission.assignment.student_id,
        is_verified=True,
    ).exists()
    if not is_verified_link:
        raise Http404

    try:
        with transaction.atomic():
            report_request = ParentReportRequest.objects.create(
                parent=parent,
                submission=submission,
                status=ParentReportRequest.Status.PENDING,
            )
    except IntegrityError as exc:
        raise ValidationError(
            REPORT_REQUEST_ALREADY_EXISTS_MESSAGE,
            code=REPORT_REQUEST_ALREADY_EXISTS_CODE,
        ) from exc
    return report_request


def get_parent_report_request(parent, request_id) -> ParentReportRequest:
    """One of the parent's own requests, in any status, or Http404.

    Another parent's request id resolves identically to a nonexistent one.
    """
    report_request = ParentReportRequest.objects.select_related(
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(pk=request_id, parent=parent).first()
    if report_request is None:
        raise Http404
    return report_request


def _owned_report_request(request_id, actor, *, for_update=False):
    queryset = ParentReportRequest.objects.select_related(
        "parent",
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(
        pk=request_id,
        submission__assignment__assessment__created_by=actor,
    )
    if for_update:
        queryset = queryset.select_for_update()
    return queryset.first()


def list_teacher_report_requests(actor):
    """Requests for the teacher/admin's own assessments only."""
    return ParentReportRequest.objects.select_related(
        "parent",
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(submission__assignment__assessment__created_by=actor)


def get_teacher_report_request(request_id, actor) -> ParentReportRequest:
    """One request for the teacher/admin's own assessment, or Http404.

    A nonexistent id and a request belonging to another teacher's
    assessment both resolve identically, so ownership can never be probed.
    """
    report_request = _owned_report_request(request_id, actor)
    if report_request is None:
        raise Http404
    return report_request


def _locked_pending_report_request(request_id, actor):
    report_request = _owned_report_request(request_id, actor, for_update=True)
    if report_request is None:
        raise Http404
    if report_request.status != ParentReportRequest.Status.PENDING:
        # APPROVED and REJECTED are both terminal: neither may be reviewed
        # again, mirroring ResultRecommendation's approve/reject lifecycle.
        raise ValidationError(
            REPORT_REQUEST_INVALID_TRANSITION_MESSAGE,
            code=REPORT_REQUEST_INVALID_TRANSITION_CODE,
        )
    return report_request


def approve_report_request(request_id, actor) -> ParentReportRequest:
    with transaction.atomic():
        report_request = _locked_pending_report_request(request_id, actor)
        report_request.status = ParentReportRequest.Status.APPROVED
        report_request.reviewed_by = actor
        report_request.reviewed_at = timezone.now()
        report_request.full_clean()
        report_request.save()
    return report_request


def reject_report_request(request_id, actor) -> ParentReportRequest:
    with transaction.atomic():
        report_request = _locked_pending_report_request(request_id, actor)
        report_request.status = ParentReportRequest.Status.REJECTED
        report_request.reviewed_by = actor
        report_request.reviewed_at = timezone.now()
        report_request.full_clean()
        report_request.save()
    return report_request
