from functools import partial
from itertools import islice

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.db.models import Count, Prefetch, Q
from django.http import Http404
from django.utils import timezone

from assessments.models import Assessment
from assessments.models import ResultRecommendation
from assessments.models import StudentAssessmentAssignment
from assessments.models import StudentAssessmentAttempt
from assessments.models import Submission
from assessments.services import official_result_is_visible
from assessments.services import official_submission_for_assignment
from assessments.services import result_visibility_q
from assessments.services import AssignmentResultSnapshot
from assessments.services import _initial_attempt_status
from assessments.services import _level_for
from assessments.services import _percentage_for
from assessments.services import calculate_effective_assignment_cutoff
from assessments.services import compute_skill_breakdown
from assessments.assignment_overrides import effective_due_at, effective_duration_minutes

from .models import ParentReportRequest
from .models import ParentStudentLink
from .report_email import send_report_ready_email

REPORT_REQUEST_ALREADY_EXISTS_CODE = "parent_report_request.already_exists"
REPORT_REQUEST_ALREADY_EXISTS_MESSAGE = (
    "A report request already exists for this result."
)
REPORT_REQUEST_INVALID_TRANSITION_CODE = "parent_report_request.invalid_transition"
REPORT_REQUEST_INVALID_TRANSITION_MESSAGE = (
    "This request has already been reviewed."
)
REPORT_REQUEST_RESULT_CHANGED_CODE = "parent_report_request.result_changed"
REPORT_REQUEST_RESULT_CHANGED_MESSAGE = (
    "This result is no longer the learner's official result."
)


class ParentStudentLinkError(Exception):
    """A fixed code; API responses never include model/database exception text."""

    def __init__(self, code):
        self.code = code
        super().__init__(code)


def list_admin_parent_student_links(*, verified=None):
    links = ParentStudentLink.objects.select_related("parent", "student")
    if verified is not None:
        links = links.filter(is_verified=verified)
    return links.order_by("-created_at", "id")


def create_parent_student_link(parent_id, student_id):
    """Create unverified, serializing competing attempts on the two users."""
    user_model = get_user_model()
    try:
        with transaction.atomic():
            users = {
                user.pk: user
                for user in user_model.objects.select_for_update()
                .filter(pk__in=(parent_id, student_id))
                .order_by("pk")
            }
            parent = users.get(parent_id)
            student = users.get(student_id)
            if parent is None or parent.role != user_model.Role.PARENT:
                raise ParentStudentLinkError("invalid_parent")
            if student is None or student.role != user_model.Role.STUDENT:
                raise ParentStudentLinkError("invalid_student")
            if not parent.is_active:
                raise ParentStudentLinkError("inactive_parent")
            if not student.is_active:
                raise ParentStudentLinkError("inactive_student")
            if ParentStudentLink.objects.filter(
                parent_id=parent_id, student_id=student_id,
            ).exists():
                raise ParentStudentLinkError("already_exists")
            link = ParentStudentLink(parent=parent, student=student)
            try:
                link.full_clean()
            except ValidationError as exc:
                raise ParentStudentLinkError("invalid_link") from exc
            link.save()
    except IntegrityError as exc:
        raise ParentStudentLinkError("already_exists") from exc
    return link


def set_parent_student_link_verified(link_id, is_verified, *, actor=None):
    with transaction.atomic():
        # Lock only the link row; related users are read after the lock.
        link = ParentStudentLink.objects.select_for_update().filter(
            pk=link_id,
        ).first()
        if link is None:
            raise Http404
        if is_verified:
            user_model = get_user_model()
            active_ids = set(user_model.objects.filter(
                pk__in=(link.parent_id, link.student_id), is_active=True,
            ).values_list("pk", flat=True))
            if link.parent_id not in active_ids:
                raise ParentStudentLinkError("inactive_parent")
            if link.student_id not in active_ids:
                raise ParentStudentLinkError("inactive_student")
        if link.is_verified != is_verified:
            link.is_verified = is_verified
            link.save(update_fields=("is_verified", "updated_at"))
            if is_verified:
                from audit_logs.services import record_success
                record_success(actor=actor, action="PARENT_LINK_VERIFIED",
                               target_type="PARENT_STUDENT_LINK", target_id=link.pk,
                               channel="ADMIN_UI")
        # Resolve identities while the status mutation is still authoritative.
        link.parent
        link.student
        return link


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

    assignments = StudentAssessmentAssignment.objects.select_related(
        "assessment", "student",
    ).filter(student_id__in=linked_student_ids)
    official = []
    for assignment in assignments:
        if not official_result_is_visible(assignment):
            continue
        submission = official_submission_for_assignment(assignment)
        if submission is not None:
            official.append(submission)
    return sorted(
        official,
        key=lambda submission: (submission.submitted_at, submission.id),
        reverse=True,
    )


def list_parent_report_requests(parent):
    """A parent's requests for currently verified linked learners only."""
    return ParentReportRequest.objects.select_related(
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(
        result_visibility_q("submission__assignment__assessment__"),
        parent=parent,
        submission__assignment__student__student_parent_links__parent=parent,
        submission__assignment__student__student_parent_links__is_verified=True,
    )


def parent_dashboard_summary(parent, student_id=None):
    """Read-only metadata using the same authorization as Parent report reads."""
    learners = list_verified_linked_students(parent)
    requests = list_parent_report_requests(parent)
    if student_id is not None:
        if not learners.filter(pk=student_id).exists():
            raise Http404
        requests = requests.filter(submission__assignment__student_id=student_id)
    totals = requests.aggregate(
        pending_requests_total=Count(
            "id", filter=Q(status=ParentReportRequest.Status.PENDING),
        ),
        approved_reports_total=Count(
            "id", filter=Q(status=ParentReportRequest.Status.APPROVED),
        ),
    )
    # Fetch only preview metadata; never build or compute an academic report.
    previews = requests.only(
        "id", "created_at", "reviewed_at",
        "submission__assignment__assessment__title",
        "submission__assignment__student__id",
        "submission__assignment__student__username",
        "submission__assignment__student__first_name",
        "submission__assignment__student__last_name",
    )
    summary = {
        **totals,
        "pending_requests": previews.filter(
            status=ParentReportRequest.Status.PENDING,
        ).order_by("-created_at", "-id")[:5],
        "recent_approved_reports": previews.filter(
            status=ParentReportRequest.Status.APPROVED,
        ).order_by("-reviewed_at", "-id")[:5],
    }
    if student_id is None:
        return {
            **summary, "verified_learners_total": learners.count(),
            "verified_learners": learners.only("id", "username", "first_name", "last_name")[:5],
        }
    approved = requests.filter(status=ParentReportRequest.Status.APPROVED)
    results = list(islice(_eligible_report_results(approved.order_by(
        "-submission__submitted_at", "-submission_id", "-id",
    )), 6))
    totals_by_skill = {}
    for _, submission in results:
        for entry in compute_skill_breakdown(submission):
            bucket = totals_by_skill.setdefault(entry.skill_id, {
                "skill_id": entry.skill_id, "skill_name": entry.skill_name, "earned": 0, "possible": 0,
            })
            bucket["earned"] += entry.earned
            bucket["possible"] += entry.possible
    skills = sorted(totals_by_skill.values(), key=lambda item: (item["skill_name"], item["skill_id"]))
    for item in skills:
        item["percentage"] = _percentage_for(item["earned"], item["possible"])
        item["level"] = _level_for(item["percentage"])

    recommendation = None
    with_recommendation = approved.filter(
        submission__result_recommendation__status=ResultRecommendation.Status.APPROVED,
    ).order_by("-submission__result_recommendation__reviewed_at", "-submission_id", "-id")
    for report, submission in _eligible_report_results(with_recommendation):
        final = submission.result_recommendation.final_content
        if isinstance(final, dict) and isinstance(final.get("summary"), str) and final["summary"].strip():
            recommendation = {
                "request_id": report.pk,
                "assessment_title": submission.assignment.assessment.title,
                "summary": final["summary"],
            }
            break
    return {
        **summary, "student_id": student_id,
        "results": [_performance_result(report, submission) for report, submission in reversed(results)],
        "skill_progress": skills, "recommendation": recommendation,
    }


def parent_performance_trend(parent, student_id):
    """Latest six approved, visible official results for one verified learner.

    Historical approvals remain readable elsewhere; they are not authority to
    expose a replacement official Submission. Prefetched snapshots avoid legacy
    Attempt creation. Scan in batches so ineligible records never consume the
    result limit, without issuing queries for each assignment.
    """
    if not list_verified_linked_students(parent).filter(pk=student_id).exists():
        raise Http404
    requests = list_parent_report_requests(parent).filter(
        status=ParentReportRequest.Status.APPROVED,
        submission__assignment__student_id=student_id,
    ).order_by("-submission__submitted_at", "-submission_id", "-id")
    results = list(islice(_eligible_report_results(requests), 6))
    return {"results": [_performance_result(report, submission) for report, submission in reversed(results)]}


def _eligible_report_results(requests):
    requests = requests.filter(
        submission__assignment__assessment__status__in=(
            Assessment.Status.PUBLISHED, Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ),
    ).prefetch_related(
        "submission__assignment__attempts",
        Prefetch(
            "submission__assignment__submissions",
            queryset=Submission.objects.select_related("attempt").order_by("id"),
        ),
    )
    at = timezone.now()
    seen_assignments = set()
    for report_request in requests.iterator(chunk_size=100):
        assignment = report_request.submission.assignment
        if assignment.pk in seen_assignments:
            continue
        attempts = list(assignment.attempts.all())
        current = max(
            attempts, key=lambda item: (item.attempt_number, item.pk),
        ) if attempts else StudentAssessmentAttempt(
            assignment=assignment, attempt_number=1,
            status=_initial_attempt_status(assignment),
            started_at=assignment.started_at, expires_at=assignment.expires_at,
        )
        submissions = list(assignment.submissions.all())
        current_submission = max(
            (
                item for item in submissions
                if (current.pk is not None and item.attempt_id == current.pk)
                or (current.attempt_number == 1 and item.attempt_id is None)
            ),
            key=lambda item: (item.submitted_at, item.pk), default=None,
        )
        cutoff = calculate_effective_assignment_cutoff(
            due_at=effective_due_at(assignment), expires_at=current.expires_at,
            allow_late_submissions=assignment.allow_late_submissions,
        )
        if (
            current_submission is None
            and effective_duration_minutes(assignment) is not None
            and current.started_at is not None
            and current.expires_at is not None
            and cutoff is not None and at >= cutoff
        ):
            continue
        official = official_submission_for_assignment(
            assignment, submissions=submissions,
        )
        snapshot = AssignmentResultSnapshot(current, current_submission, official)
        if (
            official is None
            or official.pk != report_request.submission_id
            or not official_result_is_visible(assignment, at=at, snapshot=snapshot)
        ):
            continue
        seen_assignments.add(assignment.pk)
        yield report_request, official


def _performance_result(report_request, official):
    return {
        "request_id": report_request.pk,
        "assessment_title": report_request.submission.assignment.assessment.title,
        "submitted_at": official.submitted_at,
        "earned_points": official.earned_points,
        "total_points": official.total_points,
        "percentage": _percentage_for(official.earned_points, official.total_points),
    }


@transaction.atomic
def create_report_request(parent, submission_id) -> ParentReportRequest:
    """Creates a PENDING request, proving the verified link before creation.

    A nonexistent submission and a submission belonging to an unrelated or
    unverified-only-linked student are both reported as a generic Http404 —
    neither leaks whether the submission exists nor whether an unverified
    link exists, matching the same unauthorized-access contract the
    recommendation/result services already use.
    """
    try:
        with transaction.atomic():
            discovered = Submission.objects.filter(pk=submission_id).values(
                "assignment_id", "assignment__assessment_id",
            ).first()
            if discovered is None:
                raise Http404
            assessment = Assessment.objects.select_for_update().filter(
                pk=discovered["assignment__assessment_id"],
            ).first()
            assignment = (
                StudentAssessmentAssignment.objects.select_for_update()
                .select_related("assessment")
                .filter(pk=discovered["assignment_id"], assessment=assessment)
                .first()
            )
            if assignment is None:
                raise Http404
            list(
                StudentAssessmentAttempt.objects.select_for_update()
                .filter(assignment=assignment)
                .order_by("attempt_number", "id")
            )
            list(
                Submission.objects.select_for_update()
                .filter(assignment=assignment)
                .order_by("id")
            )
            submission = official_submission_for_assignment(assignment)
            if (
                submission is None
                or submission.pk != submission_id
                or not official_result_is_visible(assignment)
            ):
                raise Http404
            if not ParentStudentLink.objects.filter(
                parent=parent,
                student_id=assignment.student_id,
                is_verified=True,
            ).exists():
                raise Http404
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
    from notifications.events import parent_request_created
    parent_request_created(assessment, report_request)
    return report_request


def get_parent_report_request(parent, request_id) -> ParentReportRequest:
    """One of the parent's verified-linked requests, or Http404.

    Another parent's or now-unlinked request resolves as a nonexistent one.
    """
    report_request = ParentReportRequest.objects.select_related(
        "submission__assignment__assessment",
        "submission__assignment__student",
    ).filter(
        result_visibility_q("submission__assignment__assessment__"),
        pk=request_id,
        parent=parent,
        submission__assignment__student__student_parent_links__parent=parent,
        submission__assignment__student__student_parent_links__is_verified=True,
    ).first()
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
        queryset = queryset.select_for_update(of=("self",))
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
        discovered = _owned_report_request(request_id, actor)
        if discovered is None:
            raise Http404
        assignment_id = discovered.submission.assignment_id
        assessment_id = discovered.submission.assignment.assessment_id
        assessment = Assessment.objects.select_for_update().filter(
            pk=assessment_id,
            created_by=actor,
        ).first()
        assignment = (
            StudentAssessmentAssignment.objects.select_for_update()
            .select_related("assessment")
            .filter(pk=assignment_id, assessment=assessment)
            .first()
        )
        if assignment is None:
            raise Http404
        list(
            StudentAssessmentAttempt.objects.select_for_update()
            .filter(assignment=assignment)
            .order_by("attempt_number", "id")
        )
        list(
            Submission.objects.select_for_update()
            .filter(assignment=assignment)
            .order_by("id")
        )
        report_request = _locked_pending_report_request(request_id, actor)
        official = official_submission_for_assignment(assignment)
        if (
            official is None
            or official.pk != report_request.submission_id
            or not official_result_is_visible(assignment)
        ):
            raise ValidationError(
                REPORT_REQUEST_RESULT_CHANGED_MESSAGE,
                code=REPORT_REQUEST_RESULT_CHANGED_CODE,
            )
        report_request.status = ParentReportRequest.Status.APPROVED
        report_request.reviewed_by = actor
        report_request.reviewed_at = timezone.now()
        report_request.full_clean()
        report_request.save()
        from notifications.events import parent_request_decided
        parent_request_decided(report_request)
        from audit_logs.services import record_success
        record_success(actor=actor, action="REPORT_APPROVED", target_type="PARENT_REPORT_REQUEST",
                       target_id=report_request.pk, channel="TEACHER_UI")
        transaction.on_commit(partial(send_report_ready_email, report_request.pk))
    return report_request


def reject_report_request(request_id, actor) -> ParentReportRequest:
    with transaction.atomic():
        report_request = _locked_pending_report_request(request_id, actor)
        report_request.status = ParentReportRequest.Status.REJECTED
        report_request.reviewed_by = actor
        report_request.reviewed_at = timezone.now()
        report_request.full_clean()
        report_request.save()
        from notifications.events import parent_request_decided
        parent_request_decided(report_request)
        from audit_logs.services import record_success
        record_success(actor=actor, action="REPORT_REJECTED", target_type="PARENT_REPORT_REQUEST",
                       target_id=report_request.pk, channel="TEACHER_UI")
    return report_request
