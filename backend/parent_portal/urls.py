from django.urls import path

from .views import ParentLinkedStudentListView
from .views import ParentReportableResultListView
from .views import ParentReportRequestDetailView
from .views import ParentReportRequestListCreateView
from .views import TeacherParentReportRequestApproveView
from .views import TeacherParentReportRequestDetailView
from .views import TeacherParentReportRequestListView
from .views import TeacherParentReportRequestRejectView

app_name = "parent_portal"

urlpatterns = [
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
