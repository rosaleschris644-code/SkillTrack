from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from django.http import HttpResponse
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsParentRole
from accounts.permissions import IsAdminRole
from accounts.permissions import IsTeacherOrAdmin
from assessments.models import ResultRecommendation
from assessments.services import assessment_results_are_visible
from assessments.serializers import StudentRecommendationSerializer
from assessments.serializers import SubmissionResultSerializer
from assessments.services import compute_skill_breakdown
from assessments.services import official_submission_for_assignment

from .models import ParentReportRequest
from rest_framework import serializers
from .report_pdf import ParentReportPdfRenderError
from .report_pdf import render_parent_report_pdf
from .serializers import ParentReportableSubmissionSerializer
from .serializers import ParentReportRequestCreateSerializer
from .serializers import ParentReportRequestSerializer
from .serializers import TeacherParentReportRequestSerializer
from .serializers import UserIdentitySerializer
from .serializers import ParentDashboardSummarySerializer
from .serializers import ParentLearnerDashboardSerializer
from .serializers import ParentPerformanceTrendSerializer
from .serializers import AdminParentStudentLinkCreateSerializer
from .serializers import AdminParentStudentLinkSerializer
from .serializers import AdminParentStudentLinkVerificationSerializer
from .services import REPORT_REQUEST_ALREADY_EXISTS_CODE
from .services import REPORT_REQUEST_ALREADY_EXISTS_MESSAGE
from .services import REPORT_REQUEST_INVALID_TRANSITION_CODE
from .services import REPORT_REQUEST_INVALID_TRANSITION_MESSAGE
from .services import REPORT_REQUEST_RESULT_CHANGED_CODE
from .services import REPORT_REQUEST_RESULT_CHANGED_MESSAGE
from .services import approve_report_request
from .services import create_report_request
from .services import get_parent_report_request
from .services import get_teacher_report_request
from .services import list_parent_report_requests
from .services import list_parent_reportable_submissions
from .services import list_teacher_report_requests
from .services import list_verified_linked_students
from .services import parent_dashboard_summary
from .services import parent_performance_trend
from .services import reject_report_request
from .services import ParentStudentLinkError
from .services import create_parent_student_link
from .services import list_admin_parent_student_links
from .services import set_parent_student_link_verified


_LINK_ERROR_DETAILS = {
    "invalid_parent": ("parent_id", "Select an active Parent account."),
    "invalid_student": ("student_id", "Select an active Student account."),
    "inactive_parent": ("parent_id", "Select an active Parent account."),
    "inactive_student": ("student_id", "Select an active Student account."),
    "invalid_link": ("non_field_errors", "This link could not be created."),
}


def _link_error_response(exc):
    if exc.code == "already_exists":
        return Response(
            {
                "code": "parent_student_link.already_exists",
                "detail": "This parent and learner are already linked.",
            },
            status=status.HTTP_409_CONFLICT,
        )
    field, message = _LINK_ERROR_DETAILS.get(
        exc.code, ("non_field_errors", "This link could not be updated."),
    )
    return Response({field: [message]}, status=status.HTTP_400_BAD_REQUEST)


class AdminParentStudentLinkAPIView(APIView):
    permission_classes = (IsAuthenticated, IsAdminRole)

    def handle_exception(self, exc):
        from audit_logs.services import AuditWriteError
        if isinstance(exc, AuditWriteError):
            return Response({"detail": "The change could not be completed. Please try again."}, status=503)
        return super().handle_exception(exc)


class AdminParentStudentLinkListCreateView(AdminParentStudentLinkAPIView):
    def get(self, request):
        verified = request.query_params.get("verified")
        if verified not in (None, "true", "false"):
            return Response(
                {"verified": ["Use true or false."]},
                status=status.HTTP_400_BAD_REQUEST,
            )
        links = list_admin_parent_student_links(
            verified=None if verified is None else verified == "true",
        )
        return Response(AdminParentStudentLinkSerializer(links, many=True).data)

    def post(self, request):
        serializer = AdminParentStudentLinkCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            link = create_parent_student_link(**serializer.validated_data)
        except ParentStudentLinkError as exc:
            return _link_error_response(exc)
        return Response(
            AdminParentStudentLinkSerializer(link).data,
            status=status.HTTP_201_CREATED,
        )


class AdminParentStudentLinkVerificationView(AdminParentStudentLinkAPIView):
    def patch(self, request, link_id):
        serializer = AdminParentStudentLinkVerificationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            link = set_parent_student_link_verified(
                link_id, serializer.validated_data["is_verified"], actor=request.user,
            )
        except ParentStudentLinkError as exc:
            return _link_error_response(exc)
        return Response(AdminParentStudentLinkSerializer(link).data)

REPORT_REQUEST_INVALID_CODE = "parent_report_request.invalid"
_REPORT_REQUEST_ERROR_DETAILS = {
    REPORT_REQUEST_ALREADY_EXISTS_CODE: REPORT_REQUEST_ALREADY_EXISTS_MESSAGE,
    REPORT_REQUEST_INVALID_TRANSITION_CODE: REPORT_REQUEST_INVALID_TRANSITION_MESSAGE,
    REPORT_REQUEST_RESULT_CHANGED_CODE: REPORT_REQUEST_RESULT_CHANGED_MESSAGE,
}
_REPORT_REQUEST_CONFLICT_CODES = {
    REPORT_REQUEST_ALREADY_EXISTS_CODE,
    REPORT_REQUEST_INVALID_TRANSITION_CODE,
    REPORT_REQUEST_RESULT_CHANGED_CODE,
}


def _report_request_error_response(exc):
    """Turns a service ValidationError into a safe machine-readable error.

    Same convention as assessments' ``_recommendation_error_response``: only
    ``exc.code`` is read and looked up in a fixed table, so no raw
    model/field message can ever reach the response body.
    """
    code = getattr(exc, "code", None)
    if code not in _REPORT_REQUEST_ERROR_DETAILS:
        code = REPORT_REQUEST_INVALID_CODE
    detail = _REPORT_REQUEST_ERROR_DETAILS.get(
        code, "The request could not be completed.",
    )
    payload = {"code": code, "detail": detail}
    if code in _REPORT_REQUEST_CONFLICT_CODES:
        return Response(payload, status=status.HTTP_409_CONFLICT)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


def _approved_report_payload(report_request):
    submission = report_request.submission
    if not assessment_results_are_visible(submission.assignment.assessment):
        raise Http404
    result_data = SubmissionResultSerializer(
        submission,
        context={"skill_breakdown": compute_skill_breakdown(submission)},
    ).data
    recommendation = ResultRecommendation.objects.filter(
        submission=submission,
        status=ResultRecommendation.Status.APPROVED,
    ).first()
    if official_submission_for_assignment(submission.assignment) != submission:
        recommendation = None
    return {
        "learner": UserIdentitySerializer(submission.assignment.student).data,
        "approved_at": serializers.DateTimeField().to_representation(report_request.reviewed_at) if report_request.reviewed_at else None,
        "assessment_title": result_data["assessment_title"],
        "submitted_at": result_data["submitted_at"],
        "earned_points": result_data["earned_points"],
        "total_points": result_data["total_points"],
        "percentage": result_data["percentage"],
        "skill_breakdown": result_data["skill_breakdown"],
        "recommendation": (
            StudentRecommendationSerializer(recommendation).data
            if recommendation is not None
            else None
        ),
    }


class ParentAPIView(APIView):
    permission_classes = (IsAuthenticated, IsParentRole)


class ParentDashboardSummaryView(ParentAPIView):
    def get(self, request):
        student_ids = request.query_params.getlist("student_id")
        if student_ids:
            raw = student_ids[0]
            if (len(student_ids) != 1 or not 1 <= len(raw) <= 19 or not raw.isascii()
                    or not raw.isdecimal() or not 0 < int(raw) <= 2**63 - 1):
                raise Http404
            serializer = ParentLearnerDashboardSerializer(
                parent_dashboard_summary(request.user, int(raw)),
            )
        else:
            serializer = ParentDashboardSummarySerializer(parent_dashboard_summary(request.user))
        return Response(serializer.data, headers={"Cache-Control": "private, no-store"})


class ParentPerformanceTrendView(ParentAPIView):
    http_method_names = ("get", "head", "options")

    def get(self, request, student_id):
        return Response(
            ParentPerformanceTrendSerializer(
                parent_performance_trend(request.user, student_id),
            ).data,
            headers={"Cache-Control": "private, no-store"},
        )


class ParentLinkedStudentListView(ParentAPIView):
    def get(self, request):
        students = list_verified_linked_students(request.user)
        return Response(UserIdentitySerializer(students, many=True).data)


class ParentReportableResultListView(ParentAPIView):
    def get(self, request):
        submissions = list_parent_reportable_submissions(request.user)
        existing_requests = {
            report_request.submission_id: report_request
            for report_request in ParentReportRequest.objects.filter(
                parent=request.user, submission__in=submissions,
            )
        }
        serializer = ParentReportableSubmissionSerializer(
            submissions,
            many=True,
            context={"requests_by_submission": existing_requests},
        )
        return Response(serializer.data)


class ParentReportRequestListCreateView(ParentAPIView):
    def get(self, request):
        report_requests = list_parent_report_requests(request.user)
        return Response(
            ParentReportRequestSerializer(report_requests, many=True).data
        )

    def post(self, request):
        serializer = ParentReportRequestCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            report_request = create_report_request(
                request.user, serializer.validated_data["submission_id"],
            )
        except DjangoValidationError as exc:
            return _report_request_error_response(exc)
        return Response(
            ParentReportRequestSerializer(report_request).data,
            status=status.HTTP_201_CREATED,
        )


class ParentReportRequestDetailView(ParentAPIView):
    def get(self, request, request_id):
        report_request = get_parent_report_request(request.user, request_id)
        payload = ParentReportRequestSerializer(report_request).data
        payload["report"] = (
            _approved_report_payload(report_request)
            if report_request.status == ParentReportRequest.Status.APPROVED
            else None
        )
        return Response(payload)


class ParentReportRequestPdfView(ParentAPIView):
    def get(self, request, request_id):
        report_request = get_parent_report_request(request.user, request_id)
        if report_request.status != ParentReportRequest.Status.APPROVED:
            # Missing, unauthorized, pending, and rejected requests deliberately
            # share one non-enumerable response contract.
            raise Http404

        try:
            pdf_bytes = render_parent_report_pdf(
                _approved_report_payload(report_request)
            )
        except ParentReportPdfRenderError:
            return Response(
                {"detail": "Report PDF is temporarily unavailable."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        response = HttpResponse(pdf_bytes, content_type="application/pdf")
        response["Content-Disposition"] = (
            'attachment; filename="skilltrack-report.pdf"'
        )
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class TeacherParentReportAPIView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def handle_exception(self, exc):
        from audit_logs.services import AuditWriteError
        if isinstance(exc, AuditWriteError):
            return Response({"detail": "The change could not be completed. Please try again."}, status=503)
        return super().handle_exception(exc)


class TeacherParentReportRequestListView(TeacherParentReportAPIView):
    def get(self, request):
        report_requests = list_teacher_report_requests(request.user)
        return Response(
            TeacherParentReportRequestSerializer(report_requests, many=True).data
        )


class TeacherParentReportRequestDetailView(TeacherParentReportAPIView):
    def get(self, request, request_id):
        report_request = get_teacher_report_request(request_id, request.user)
        return Response(TeacherParentReportRequestSerializer(report_request).data)


class TeacherParentReportRequestApproveView(TeacherParentReportAPIView):
    def post(self, request, request_id):
        try:
            report_request = approve_report_request(request_id, request.user)
        except DjangoValidationError as exc:
            return _report_request_error_response(exc)
        return Response(TeacherParentReportRequestSerializer(report_request).data)


class TeacherParentReportRequestRejectView(TeacherParentReportAPIView):
    def post(self, request, request_id):
        try:
            report_request = reject_report_request(request_id, request.user)
        except DjangoValidationError as exc:
            return _report_request_error_response(exc)
        return Response(TeacherParentReportRequestSerializer(report_request).data)
