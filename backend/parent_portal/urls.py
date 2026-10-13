from django.urls import path

from .views import ParentLinkedStudentListView
from .views import ParentDashboardSummaryView
from .views import ParentPerformanceTrendView
from .views import ParentReportableResultListView
from .views import ParentReportRequestDetailView
from .views import ParentReportRequestListCreateView
from .views import ParentReportRequestPdfView
from .views import TeacherParentReportRequestApproveView
from .views import TeacherParentReportRequestDetailView
from .views import TeacherParentReportRequestListView
from .views import TeacherParentReportRequestRejectView
from .views import AdminParentStudentLinkListCreateView
from .views import AdminParentStudentLinkVerificationView

app_name = "parent_portal"

urlpatterns = [
    path(
        "performance-trend/<int:student_id>/",
        ParentPerformanceTrendView.as_view(),
        name="performance-trend",
    ),
    path(
        "dashboard-summary/",
        ParentDashboardSummaryView.as_view(),
        name="dashboard-summary",
    ),
    path(
        "admin/links/",
        AdminParentStudentLinkListCreateView.as_view(),
        name="admin-link-list-create",
    ),
    path(
        "admin/links/<int:link_id>/verification/",
        AdminParentStudentLinkVerificationView.as_view(),
        name="admin-link-verification",
    ),
    path(
        "linked-students/",
        ParentLinkedStudentListView.as_view(),
        name="linked-student-list",
    ),
    path(
        "reportable-results/",
        ParentReportableResultListView.as_view(),
        name="reportable-result-list",
    ),
    path(
        "requests/",
        ParentReportRequestListCreateView.as_view(),
        name="request-list-create",
    ),
    path(
        "requests/<int:request_id>/",
        ParentReportRequestDetailView.as_view(),
        name="request-detail",
    ),
    path(
        "requests/<int:request_id>/pdf/",
        ParentReportRequestPdfView.as_view(),
        name="request-pdf",
    ),
    path(
        "teacher/requests/",
        TeacherParentReportRequestListView.as_view(),
        name="teacher-request-list",
    ),
    path(
        "teacher/requests/<int:request_id>/",
        TeacherParentReportRequestDetailView.as_view(),
        name="teacher-request-detail",
    ),
    path(
        "teacher/requests/<int:request_id>/approve/",
        TeacherParentReportRequestApproveView.as_view(),
        name="teacher-request-approve",
    ),
    path(
        "teacher/requests/<int:request_id>/reject/",
        TeacherParentReportRequestRejectView.as_view(),
        name="teacher-request-reject",
    ),
]
