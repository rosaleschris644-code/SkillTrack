from django.urls import path
from .views import StudentAnswerReviewView

from .views import AiQuestionDraftApproveView
from .views import AiQuestionBatchApproveView
from .views import AiQuestionDraftGenerateView
from .views import DocumentQuestionDraftGenerateView
from .views import AddQuestionFromBankView
from .views import AssessmentDetailView
from .views import AssessmentDuplicateView
from .views import AssessmentArchiveView
from .views import AssessmentCloseView
from .views import AssessmentListCreateView
from .views import ManagedAssessmentListView
from .views import AssessmentPublishView
from .views import AssessmentResultReleaseView
from .views import AssessmentValidationView
from .views import AssignableAssessmentListView
from .views import ChoiceDetailView
from .views import ChoiceListCreateView
from .views import QuestionDetailView
from .views import QuestionListCreateView
from .views import QuestionBankDetailView
from .views import QuestionBankListCreateView
from .views import SaveQuestionToBankView
from .views import RecommendationDetailView
from .views import RecommendationGenerateView
from .views import SubmissionRecommendationDetailView
from .views import SubmissionRecommendationGenerateView
from .views import StudentAssignedAssessmentListView
from .views import StudentAssignmentDetailView
from .views import StudentAssignmentTimingView
from .views import StudentDashboardSummaryView
from .views import StudentDraftView
from .views import StudentRecommendationView
from .views import StudentResultView
from .views import StudentStartTimedAssessmentView
from .views import StudentSubmitAssignmentView
from .views import StudentFinalizeExpiredAssignmentView
from .views import TeacherAssignmentDetailView
from .views import TeacherAssignmentListCreateView
from .views import TeacherClassAssignmentCreateView
from .views import TeacherClassAnalyticsContextsView, TeacherClassSkillPerformanceView
from .views import TeacherClassSkillHistoryView
from .views import TeacherAnswerReviewView
from .views import TeacherEssaySuggestionView
from .views import TeacherConstructedSuggestionView
from .views import TeacherDashboardSummaryView
from .views import TeacherResultDetailView
from .views import TeacherResultListView
from .views import TeacherSubmissionResultDetailView
from .views import TeacherRetakeGrantView

from .views import TeacherIntegrityPolicyView, StudentIntegrityView, TeacherIntegritySummaryView

app_name = "assessments"
urlpatterns = [
    path("assigned/<int:assignment_id>/answer-review/", StudentAnswerReviewView.as_view(), name="assigned-answer-review"),
    path("<int:assessment_id>/integrity-policy/", TeacherIntegrityPolicyView.as_view(), name="integrity-policy"),
    path("assigned/<int:assignment_id>/integrity/", StudentIntegrityView.as_view(), name="assigned-integrity"),
    path("<int:assessment_id>/submissions/<int:submission_id>/integrity/", TeacherIntegritySummaryView.as_view(), name="submission-integrity"),
    path("class-analytics/history/", TeacherClassSkillHistoryView.as_view(), name="class-skill-history"),
    path(
        "class-analytics/contexts/",
        TeacherClassAnalyticsContextsView.as_view(),
        name="class-analytics-contexts",
    ),
    path(
        "class-analytics/contexts/<int:context_id>/performance/",
        TeacherClassSkillPerformanceView.as_view(),
        name="class-skill-performance",
    ),
    path("<int:assessment_id>/class-assignments/", TeacherClassAssignmentCreateView.as_view(), name="class-assignment-create"),
    path(
        "question-bank/",
        QuestionBankListCreateView.as_view(),
        name="question-bank-list-create",
    ),
    path(
        "question-bank/<int:item_id>/",
        QuestionBankDetailView.as_view(),
        name="question-bank-detail",
    ),
    path(
        "question-bank/from-question/",
        SaveQuestionToBankView.as_view(),
        name="question-bank-from-question",
    ),
    path("", AssessmentListCreateView.as_view(), name="list-create"),
    path(
        "managed/",
        ManagedAssessmentListView.as_view(),
        name="managed-list",
    ),
    path(
        "assignable/",
        AssignableAssessmentListView.as_view(),
        name="assignable-list",
    ),
    path(
        "dashboard-summary/",
        TeacherDashboardSummaryView.as_view(),
        name="dashboard-summary",
    ),
    path(
        "student-dashboard-summary/",
        StudentDashboardSummaryView.as_view(),
        name="student-dashboard-summary",
    ),
    path(
        "<int:assessment_id>/validate/",
        AssessmentValidationView.as_view(),
        name="validate",
    ),
    path(
        "<int:assessment_id>/duplicate/",
        AssessmentDuplicateView.as_view(),
        name="duplicate",
    ),
    path(
        "<int:assessment_id>/publish/",
        AssessmentPublishView.as_view(),
        name="publish",
    ),
    path(
        "<int:assessment_id>/close/",
        AssessmentCloseView.as_view(),
        name="close",
    ),
    path(
        "<int:assessment_id>/archive/",
        AssessmentArchiveView.as_view(),
        name="archive",
    ),
    path(
        "<int:assessment_id>/release-results/",
        AssessmentResultReleaseView.as_view(),
        name="release-results",
    ),
    path(
        "<int:assessment_id>/ai-question-drafts/generate/",
        AiQuestionDraftGenerateView.as_view(),
        name="ai-question-draft-generate",
    ),
    path(
        "<int:assessment_id>/ai-question-drafts/generate-from-document/",
        DocumentQuestionDraftGenerateView.as_view(),
        name="ai-question-draft-generate-from-document",
    ),
    path(
        "<int:assessment_id>/ai-question-drafts/approve-batch/",
        AiQuestionBatchApproveView.as_view(),
        name="ai-question-draft-approve-batch",
    ),
    path(
        "<int:assessment_id>/ai-question-drafts/approve/",
        AiQuestionDraftApproveView.as_view(),
        name="ai-question-draft-approve",
    ),
    path(
        "<int:assessment_id>/questions/",
        QuestionListCreateView.as_view(),
        name="question-list-create",
    ),
    path(
        "<int:assessment_id>/questions/from-bank/",
        AddQuestionFromBankView.as_view(),
        name="question-from-bank",
    ),
    path(
        "<int:assessment_id>/questions/<int:question_id>/",
        QuestionDetailView.as_view(),
        name="question-detail",
    ),
    path(
        "<int:assessment_id>/questions/<int:question_id>/choices/",
        ChoiceListCreateView.as_view(),
        name="choice-list-create",
    ),
    path(
        (
            "<int:assessment_id>/questions/<int:question_id>/choices/"
            "<int:choice_id>/"
        ),
        ChoiceDetailView.as_view(),
        name="choice-detail",
    ),
    path(
        "<int:assessment_id>/assignments/",
        TeacherAssignmentListCreateView.as_view(),
        name="assignment-list-create",
    ),
    path(
        "<int:assessment_id>/assignments/<int:assignment_id>/",
        TeacherAssignmentDetailView.as_view(),
        name="assignment-detail",
    ),
    path(
        "<int:assessment_id>/assignments/<int:assignment_id>/grant-retake/",
        TeacherRetakeGrantView.as_view(),
        name="assignment-grant-retake",
    ),
    path(
        "<int:assessment_id>/results/",
        TeacherResultListView.as_view(),
        name="teacher-result-list",
    ),
    path(
        "<int:assessment_id>/assignments/<int:assignment_id>/result/",
        TeacherResultDetailView.as_view(),
        name="teacher-result-detail",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/result/",
        TeacherSubmissionResultDetailView.as_view(),
        name="teacher-submission-result-detail",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/answers/<int:answer_id>/review/",
        TeacherAnswerReviewView.as_view(),
        name="teacher-answer-review",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/answers/<int:answer_id>/constructed-suggestion/",
        TeacherConstructedSuggestionView.as_view(),
        name="teacher-constructed-suggestion",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/answers/<int:answer_id>/essay-suggestion/",
        TeacherEssaySuggestionView.as_view(),
        name="teacher-essay-suggestion",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/recommendation/generate/",
        SubmissionRecommendationGenerateView.as_view(),
        name="submission-recommendation-generate",
    ),
    path(
        "<int:assessment_id>/submissions/<int:submission_id>/recommendation/",
        SubmissionRecommendationDetailView.as_view(),
        name="submission-recommendation-detail",
    ),
    path(
        "<int:assessment_id>/assignments/<int:assignment_id>/recommendation/generate/",
        RecommendationGenerateView.as_view(),
        name="recommendation-generate",
    ),
    path(
        "<int:assessment_id>/assignments/<int:assignment_id>/recommendation/",
        RecommendationDetailView.as_view(),
        name="recommendation-detail",
    ),
    path(
        "assigned/",
        StudentAssignedAssessmentListView.as_view(),
        name="assigned-list",
    ),
    path(
        "assigned/<int:assignment_id>/",
        StudentAssignmentDetailView.as_view(),
        name="assigned-detail",
    ),
    path(
        "assigned/<int:assignment_id>/draft/",
        StudentDraftView.as_view(),
        name="assigned-draft",
    ),
    path(
        "assigned/<int:assignment_id>/timing/",
        StudentAssignmentTimingView.as_view(),
        name="assigned-timing",
    ),
    path(
        "assigned/<int:assignment_id>/start/",
        StudentStartTimedAssessmentView.as_view(),
        name="assigned-start",
    ),
    path(
        "assigned/<int:assignment_id>/submit/",
        StudentSubmitAssignmentView.as_view(),
        name="assigned-submit",
    ),
    path(
        "assigned/<int:assignment_id>/finalize-expired/",
        StudentFinalizeExpiredAssignmentView.as_view(),
        name="assigned-finalize-expired",
    ),
    path(
        "assigned/<int:assignment_id>/result/",
        StudentResultView.as_view(),
        name="assigned-result",
    ),
    path(
        "assigned/<int:assignment_id>/recommendation/",
        StudentRecommendationView.as_view(),
        name="assigned-recommendation",
    ),
    path(
        "<int:assessment_id>/",
        AssessmentDetailView.as_view(),
        name="detail",
    ),
]
