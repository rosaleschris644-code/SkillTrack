from django.urls import path

from .views import CurriculumFrameworkConfigDetailView
from .views import CurriculumFrameworkConfigListView
from .views import CurriculumSubjectConfigDetailView
from .views import CurriculumSubjectConfigListView
from .views import GradeLevelConfigDetailView
from .views import GradeLevelConfigListView
from .views import SkillListView
from .views import SubjectConfigDetailView
from .views import SubjectConfigListView

app_name = "academics"

urlpatterns = [
    path("skills/", SkillListView.as_view(), name="skill-list"),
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
        "config/curriculum-subjects/",
        CurriculumSubjectConfigListView.as_view(),
        name="config-curriculum-subject-list",
    ),
    path(
        "config/curriculum-subjects/<int:pk>/",
        CurriculumSubjectConfigDetailView.as_view(),
        name="config-curriculum-subject-detail",
    ),
]
