from django.urls import path

from .views import AcademicYearActivateView
from .views import AcademicYearDetailView
from .views import AcademicYearListCreateView
from .views import AdminDashboardSummaryView
from .views import CurriculumFrameworkConfigDetailView
from .views import CurriculumFrameworkConfigListView
from .views import CurriculumFrameworkDeletionPreviewView
from .views import CurriculumSubjectConfigDetailView
from .views import CurriculumSubjectConfigListView
from .views import CurriculumSubjectDeletionPreviewView
from .views import CurriculumSubjectOfferingListView
from .views import GradeLevelConfigDetailView
from .views import GradeLevelConfigListView
from .views import GradeLevelDeletionPreviewView
from .views import SectionDetailView
from .views import SectionListCreateView
from .views import SkillListView
from .views import SkillConfigDetailView
from .views import SkillConfigListView
from .views import SkillDeletionPreviewView
from .views import StudentEnrollmentDetailView
from .views import StudentEnrollmentListCreateView
from .views import SubjectConfigDetailView
from .views import SubjectConfigListView
from .views import SubjectDeletionPreviewView
from .views import TeachingClassDetailView
from .views import TeachingClassListCreateView
from .views import TeacherClassAssignmentDetailView
from .views import TeacherClassAssignmentListCreateView
from .views import TeacherMyClassesView
from .views import TeacherClassRosterView

app_name = "academics"

urlpatterns = [
    path("my-classes/", TeacherMyClassesView.as_view(), name="teacher-my-classes"),
    path("my-classes/<int:teaching_class_id>/roster/", TeacherClassRosterView.as_view(), name="teacher-class-roster"),
    path(
        "admin-dashboard-summary/",
        AdminDashboardSummaryView.as_view(),
        name="admin-dashboard-summary",
    ),
    path(
        "academic-years/",
        AcademicYearListCreateView.as_view(),
        name="academic-year-list",
    ),
    path(
        "academic-years/<int:pk>/",
        AcademicYearDetailView.as_view(),
        name="academic-year-detail",
    ),
    path(
        "academic-years/<int:pk>/activate/",
        AcademicYearActivateView.as_view(),
        name="academic-year-activate",
    ),
    path("sections/", SectionListCreateView.as_view(), name="section-list"),
    path(
        "sections/<int:pk>/",
        SectionDetailView.as_view(),
        name="section-detail",
    ),
    path(
        "teaching-classes/",
        TeachingClassListCreateView.as_view(),
        name="teaching-class-list",
    ),
    path(
        "teaching-classes/<int:pk>/",
        TeachingClassDetailView.as_view(),
        name="teaching-class-detail",
    ),
    path(
        "teacher-class-assignments/",
        TeacherClassAssignmentListCreateView.as_view(),
        name="teacher-class-assignment-list",
    ),
    path(
        "teacher-class-assignments/<int:pk>/",
        TeacherClassAssignmentDetailView.as_view(),
        name="teacher-class-assignment-detail",
    ),
    path(
        "student-enrollments/",
        StudentEnrollmentListCreateView.as_view(),
        name="student-enrollment-list",
    ),
    path(
        "student-enrollments/<int:pk>/",
        StudentEnrollmentDetailView.as_view(),
        name="student-enrollment-detail",
    ),
    path("skills/", SkillListView.as_view(), name="skill-list"),
    path(
        "config/skills/",
        SkillConfigListView.as_view(),
        name="config-skill-list",
    ),
    path(
        "config/skills/<int:pk>/",
        SkillConfigDetailView.as_view(),
        name="config-skill-detail",
    ),
    path(
        "config/skills/<int:pk>/deletion-preview/",
        SkillDeletionPreviewView.as_view(),
        name="config-skill-deletion-preview",
    ),
    path(
        "curriculum-subjects/",
        CurriculumSubjectOfferingListView.as_view(),
        name="curriculum-subject-offering-list",
    ),
    path(
        "config/grade-levels/",
        GradeLevelConfigListView.as_view(),
        name="config-grade-level-list",
    ),
    path(
        "config/grade-levels/<int:pk>/",
        GradeLevelConfigDetailView.as_view(),
        name="config-grade-level-detail",
    ),
    path(
        "config/grade-levels/<int:pk>/deletion-preview/",
        GradeLevelDeletionPreviewView.as_view(),
        name="config-grade-level-deletion-preview",
    ),
    path(
        "config/subjects/",
        SubjectConfigListView.as_view(),
        name="config-subject-list",
    ),
    path(
        "config/subjects/<int:pk>/",
        SubjectConfigDetailView.as_view(),
        name="config-subject-detail",
    ),
    path(
        "config/subjects/<int:pk>/deletion-preview/",
        SubjectDeletionPreviewView.as_view(),
        name="config-subject-deletion-preview",
    ),
    path(
        "config/frameworks/",
        CurriculumFrameworkConfigListView.as_view(),
        name="config-framework-list",
    ),
    path(
        "config/frameworks/<int:pk>/",
        CurriculumFrameworkConfigDetailView.as_view(),
        name="config-framework-detail",
    ),
    path(
        "config/frameworks/<int:pk>/deletion-preview/",
        CurriculumFrameworkDeletionPreviewView.as_view(),
        name="config-framework-deletion-preview",
    ),
    path(
        "config/curriculum-subjects/",
        CurriculumSubjectConfigListView.as_view(),
        name="config-curriculum-subject-list",
    ),
    path(
        "config/curriculum-subjects/<int:pk>/",
        CurriculumSubjectConfigDetailView.as_view(),
        name="config-curriculum-subject-detail",
    ),
    path(
        "config/curriculum-subjects/<int:pk>/deletion-preview/",
        CurriculumSubjectDeletionPreviewView.as_view(),
        name="config-curriculum-subject-deletion-preview",
    ),
]
