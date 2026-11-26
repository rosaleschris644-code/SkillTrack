import uuid
import logging
from io import BytesIO
from pathlib import Path

from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db import DatabaseError
from django.db import transaction
from django.db.models import Count
from django.db.models import IntegerField
from django.db.models import Q
from django.db.models import Sum
from django.db.models import Value
from django.db.models.functions import Coalesce
from django.http import Http404
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework.exceptions import ParseError
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.parsers import JSONParser
from rest_framework.throttling import SimpleRateThrottle
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.models import Skill

from accounts.permissions import IsStudentRole
from accounts.permissions import IsTeacherOrAdmin
from accounts.permissions import IsTeacherRole

from .integrity import IntegritySignalError, record_signal, student_policy, teacher_policy, teacher_summary
from .serializers import (
    IntegrityPolicyWriteSerializer, IntegritySignalWriteSerializer,
    IntegrityTeacherPolicySerializer, IntegrityStudentPolicySerializer,
    IntegritySignalReceiptSerializer, IntegrityTeacherSummarySerializer,
)

from .ai_question_drafts import AiQuestionDraftGenerationError
from .ai_question_drafts import generate_question_drafts
from .ai_question_drafts import skill_code_for
from .essay_grading_suggestions import AI_SUGGESTION_INVALID_RESPONSE_CODE
from .essay_grading_suggestions import EssaySuggestionProviderError
from .essay_grading_suggestions import suggest_essay_rubric_grading
from .constructed_grading_suggestions import ConstructedSuggestionError, suggest_constructed_grading
from .document_extraction import DOCUMENT_TYPE_DOCX
from .document_extraction import DOCUMENT_TYPE_PDF
from .document_extraction import ERROR_INVALID_FILE
from .document_extraction import ERROR_TOO_LARGE
from .document_extraction import ERROR_UNSUPPORTED_TYPE
from .document_extraction import MAX_DOCUMENT_BYTES
from .document_extraction import DocumentExtractionError
from .document_extraction import validate_and_extract_document
from .document_question_drafts import DocumentQuestionDraftGenerationError
from .document_question_drafts import PROVIDER_INVALID_REASONS
from .document_question_drafts import generate_document_question_draft_batch
from .question_generation_safeguards import GenerationRequestRejected
from .question_generation_safeguards import generation_request_guard
from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionBankItem
from .models import StudentAssessmentAssignment
from .models import Submission
from .serializers import AiQuestionDraftApproveRequestSerializer
from .serializers import AiQuestionBatchApproveRequestSerializer
from .serializers import AiQuestionDraftGenerateRequestSerializer
from .serializers import AiQuestionDraftGenerateResponseSerializer
from .serializers import DocumentQuestionDraftGenerateRequestSerializer
from .serializers import GradingDecisionSerializer
from .serializers import AddQuestionFromBankInputSerializer
from .serializers import AssessmentDetailSerializer
from .serializers import AssessmentDuplicateInputSerializer
from .serializers import AssessmentListSerializer
from .serializers import AssessmentLifecycleSerializer
from .serializers import AssessmentResultReleaseSerializer
from .serializers import AssessmentWriteSerializer
from .serializers import ChoiceReadSerializer
from .serializers import ChoiceWriteSerializer
from .serializers import QuestionReadSerializer
from .serializers import QuestionWriteSerializer
from .serializers import QuestionBankCreateInputSerializer
from .serializers import QuestionBankDetailSerializer
from .serializers import QuestionBankListItemSerializer
from .serializers import QuestionBankUpdateInputSerializer
from .serializers import SaveQuestionToBankInputSerializer
from .serializers import AssignableAssessmentSerializer
from .serializers import AssignStudentInputSerializer
from .serializers import ClassAssignmentInputSerializer, ClassAssignmentSummarySerializer
from .serializers import ClassAnalyticsContextPageSerializer, ClassSkillPerformanceSerializer
from .serializers import ClassSkillHistorySerializer
from .serializers import RecommendationActionSerializer
from .serializers import RetakeGrantSerializer
from .serializers import StudentAssessmentDetailSerializer
from .serializers import StudentAssessmentTimingSerializer
from .serializers import StudentAssignmentListItemSerializer
from .serializers import StudentDashboardSummarySerializer
from .serializers import StudentDraftSnapshotSerializer
from .serializers import StudentDraftWriteSerializer
from .serializers import StudentRecommendationSerializer
from .serializers import SubmissionInputSerializer
from .serializers import SubmissionResultSerializer
from .serializers import TeacherAssignmentListItemSerializer
from .serializers import TeacherDashboardSummarySerializer
from .serializers import TeacherRecommendationSerializer
from .serializers import TeacherResultDetailSerializer
from .serializers import TeacherResultListItemSerializer
from .serializers import WithheldSubmissionReceiptSerializer
from .recommendation_content import RecommendationContentError
from .recommendation_content import validate_recommendation_content
from .services import AI_DRAFT_CONFLICT_CODE
from .services import ClassAnalyticsError
from .services import get_teacher_class_skill_performance
from .services import list_teacher_class_analytics_contexts
from .services import get_teacher_class_skill_history
from .services import AI_DRAFT_CONFLICT_MESSAGE
from .services import AI_DRAFT_INVALID_SKILL_CODE
from .services import AI_DRAFT_INVALID_SKILL_MESSAGE
from .services import AI_DRAFT_INCOMPATIBLE_SKILL_CODE
from .services import AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE
from .services import ASSESSMENT_NOT_PUBLISHED_CODE
from .services import ASSESSMENT_NOT_PUBLISHED_MESSAGE
from .services import ASSESSMENT_INVALID_TRANSITION_CODE
from .services import ASSESSMENT_INVALID_TRANSITION_MESSAGE
from .services import ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE
from .services import ASSESSMENT_ARCHIVED_CODE
from .services import ASSESSMENT_ARCHIVED_MESSAGE
from .services import ASSESSMENT_RESULTS_UNRELEASED_CODE
from .services import ASSESSMENT_RESULTS_UNRELEASED_MESSAGE
from .services import ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE
from .services import ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE
from .services import ASSIGNMENT_ALREADY_EXISTS_CODE
from .services import ASSIGNMENT_ALREADY_EXISTS_MESSAGE
from .services import ASSIGNMENT_HAS_SUBMISSION_CODE
from .services import ASSIGNMENT_HAS_SUBMISSION_MESSAGE
from .services import ASSIGNMENT_INVALID_CODE
from .services import ASSIGNMENT_INVALID_MESSAGE
from .services import ASSIGNMENT_DEADLINE_PASSED_CODE
from .services import ASSIGNMENT_DEADLINE_PASSED_MESSAGE
from .services import ASSIGNMENT_NOT_OPEN_CODE
from .services import ASSIGNMENT_NOT_OPEN_MESSAGE
from .services import ASSIGNMENT_NOT_STARTED_CODE
from .services import ASSIGNMENT_NOT_STARTED_MESSAGE
from .services import ASSIGNMENT_EXPIRED_CODE
from .services import ASSIGNMENT_EXPIRED_MESSAGE
from .services import ASSIGNMENT_NOT_EXPIRED_CODE
from .services import ASSIGNMENT_NOT_EXPIRED_MESSAGE
from .services import TIMED_ASSESSMENT_REQUIRED_CODE
from .services import TIMED_ASSESSMENT_REQUIRED_MESSAGE
from .services import DRAFT_CHOICE_QUESTION_MISMATCH_CODE
from .services import DRAFT_CHOICE_QUESTION_MISMATCH_MESSAGE
from .services import DRAFT_DUPLICATE_QUESTIONS_CODE
from .services import DRAFT_DUPLICATE_QUESTIONS_MESSAGE
from .services import DRAFT_INVALID_REVISION_CODE
from .services import DRAFT_INVALID_REVISION_MESSAGE
from .services import DRAFT_MALFORMED_ANSWER_CODE
from .services import DRAFT_MALFORMED_ANSWER_MESSAGE
from .services import DRAFT_TOO_MANY_ANSWERS_CODE
from .services import DRAFT_TOO_MANY_ANSWERS_MESSAGE
from .services import DRAFT_UNKNOWN_QUESTIONS_CODE
from .services import DRAFT_UNKNOWN_QUESTIONS_MESSAGE
from .services import DRAFT_VERSION_CONFLICT_CODE
from .services import DRAFT_VERSION_CONFLICT_MESSAGE
from .services import STUDENT_INELIGIBLE_CODE
from .services import STUDENT_INELIGIBLE_MESSAGE
from .services import RECOMMENDATION_ALREADY_EXISTS_CODE
from .services import RECOMMENDATION_ALREADY_EXISTS_MESSAGE
from .services import RECOMMENDATION_INVALID_TRANSITION_CODE
from .services import RECOMMENDATION_INVALID_TRANSITION_MESSAGE
from .services import RECOMMENDATION_CHANGED_CODE, RECOMMENDATION_CHANGED_MESSAGE
from .services import RECOMMENDATION_REGENERATION_FAILED_CODE, RECOMMENDATION_REGENERATION_FAILED_MESSAGE
from .services import GRADING_INVALID_TRANSITION_CODE
from .services import GRADING_INVALID_TRANSITION_MESSAGE
from .services import RESULT_NOT_RELEASED_CODE
from .services import RESULT_NOT_RELEASED_MESSAGE
from .services import RESULT_GRADING_PENDING_CODE
from .services import RESULT_GRADING_PENDING_MESSAGE
from .services import RESULT_RELEASE_INVALID_TRANSITION_CODE
from .services import RESULT_RELEASE_INVALID_TRANSITION_MESSAGE
from .services import RETAKE_INVALID_TRANSITION_CODE
from .services import RETAKE_INVALID_TRANSITION_MESSAGE
from .services import approve_ai_question_draft
from .services import approve_ai_question_batch, AiQuestionBatchApprovalError
from .services import create_question_bank_item
from .services import save_question_to_bank
from .services import add_question_from_bank
from .services import delete_question_bank_item
from .services import update_question_bank_item
from .services import QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE
from .services import QUESTION_BANK_IDEMPOTENCY_CONFLICT_MESSAGE
from .services import QUESTION_BANK_ADD_CONFLICT_CODE
from .services import QUESTION_BANK_ADD_CONFLICT_MESSAGE
from .services import QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE
from .services import QUESTION_BANK_ADD_CURRICULUM_MISMATCH_MESSAGE
from .services import QUESTION_BANK_ADD_INVALID_SOURCE_CODE
from .services import QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE
from .services import QUESTION_BANK_ADD_NOT_DRAFT_CODE
from .services import QUESTION_BANK_ADD_NOT_DRAFT_MESSAGE
from .services import approve_recommendation
from .services import assessment_results_are_visible
from .services import archive_assessment
from .services import assign_student
from .services import build_student_assessment_timing_snapshot
from .services import compute_skill_breakdown
from .services import close_assessment
from .services import duplicate_assessment
from .services import current_assessment_attempt
from .services import current_submission_for_assignment
from .services import enforce_assignment_access
from .services import finalize_expired_assessment_attempt
from .services import generate_recommendation
from .services import regenerate_recommendation
from .services import grant_assessment_retake
from .services import get_recommendation
from .services import get_student_assessment_timing_status
from .services import get_student_recommendation
from .services import get_student_dashboard_summary
from .services import get_teacher_dashboard_summary
from .services import skill_is_compatible_with_assessment
from .services import get_teacher_result
from .services import get_teacher_submission_result
from .services import list_assignable_assessments
from .services import assign_assessment_classes, ClassAssignmentError
from .services import list_teacher_assignments
from .services import list_teacher_results
from .services import official_result_is_visible
from .services import official_result_is_stable
from .services import official_submission_for_assignment
from .services import load_student_assessment_draft
from .services import publish_assessment
from .services import reject_recommendation
from .services import release_assessment_results
from .services import review_pending_student_answer
from .services import save_student_assessment_draft
from .services import submit_assessment_answers
from .services import start_timed_assessment_assignment
from .services import unassign_student
from .services import validate_assessment_structure


SAFE_CONFLICT_MESSAGE = "The request conflicts with existing assessment data."
SUBMISSION_CONFLICT_CODE = "submission.already_submitted"
GENERIC_ANSWER_ERROR_CODE = "answers.invalid"
NOT_SUBMITTED_CODE = "submission.not_found"
SCHEDULING_FAILURE_CODES = {
    ASSIGNMENT_NOT_OPEN_CODE,
    ASSIGNMENT_DEADLINE_PASSED_CODE,
    ASSIGNMENT_NOT_STARTED_CODE,
    ASSIGNMENT_EXPIRED_CODE,
}
DRAFT_INVALID_CODE = "draft.invalid"
DRAFT_INVALID_MESSAGE = "The draft request could not be completed."
TIMING_ASSIGNMENT_NOT_FOUND_CODE = "assignment.not_found"
TIMING_ASSIGNMENT_NOT_FOUND_MESSAGE = "This assignment is unavailable."
DRAFT_ERROR_DETAILS = {
    DRAFT_VERSION_CONFLICT_CODE: DRAFT_VERSION_CONFLICT_MESSAGE,
    DRAFT_INVALID_REVISION_CODE: DRAFT_INVALID_REVISION_MESSAGE,
    DRAFT_TOO_MANY_ANSWERS_CODE: DRAFT_TOO_MANY_ANSWERS_MESSAGE,
    DRAFT_MALFORMED_ANSWER_CODE: DRAFT_MALFORMED_ANSWER_MESSAGE,
    DRAFT_DUPLICATE_QUESTIONS_CODE: DRAFT_DUPLICATE_QUESTIONS_MESSAGE,
    DRAFT_UNKNOWN_QUESTIONS_CODE: DRAFT_UNKNOWN_QUESTIONS_MESSAGE,
    DRAFT_CHOICE_QUESTION_MISMATCH_CODE: (
        DRAFT_CHOICE_QUESTION_MISMATCH_MESSAGE
    ),
    ASSIGNMENT_NOT_OPEN_CODE: ASSIGNMENT_NOT_OPEN_MESSAGE,
    ASSIGNMENT_DEADLINE_PASSED_CODE: ASSIGNMENT_DEADLINE_PASSED_MESSAGE,
    ASSIGNMENT_NOT_STARTED_CODE: ASSIGNMENT_NOT_STARTED_MESSAGE,
    ASSIGNMENT_EXPIRED_CODE: ASSIGNMENT_EXPIRED_MESSAGE,
    SUBMISSION_CONFLICT_CODE: "This assessment has already been submitted.",
}
DRAFT_QUESTION_ERROR_CODES = {
    DRAFT_DUPLICATE_QUESTIONS_CODE,
    DRAFT_UNKNOWN_QUESTIONS_CODE,
    DRAFT_CHOICE_QUESTION_MISMATCH_CODE,
}

# Fixed, safe detail text per assignment error code. The exception's own
# message is never used as API detail (see _assignment_error_response); an
# unrecognized code always falls back to the generic assignment.invalid pair.
ASSIGNMENT_ERROR_DETAILS = {
    ASSIGNMENT_ALREADY_EXISTS_CODE: ASSIGNMENT_ALREADY_EXISTS_MESSAGE,
    ASSIGNMENT_HAS_SUBMISSION_CODE: ASSIGNMENT_HAS_SUBMISSION_MESSAGE,
    ASSESSMENT_NOT_PUBLISHED_CODE: ASSESSMENT_NOT_PUBLISHED_MESSAGE,
    STUDENT_INELIGIBLE_CODE: STUDENT_INELIGIBLE_MESSAGE,
}
RECOMMENDATION_INVALID_CODE = "recommendation.invalid"
RECOMMENDATION_INVALID_CONTENT_CODE = "recommendation.invalid_content"
RECOMMENDATION_INVALID_CONTENT_MESSAGE = (
    "The recommendation content is invalid."
)

# Same convention as ASSIGNMENT_ERROR_DETAILS: only these fixed code/message
# pairs may reach the API for a recommendation conflict.
RECOMMENDATION_ERROR_DETAILS = {
    RECOMMENDATION_ALREADY_EXISTS_CODE: RECOMMENDATION_ALREADY_EXISTS_MESSAGE,
    RECOMMENDATION_INVALID_TRANSITION_CODE: RECOMMENDATION_INVALID_TRANSITION_MESSAGE,
    RECOMMENDATION_CHANGED_CODE: RECOMMENDATION_CHANGED_MESSAGE,
    RECOMMENDATION_REGENERATION_FAILED_CODE: RECOMMENDATION_REGENERATION_FAILED_MESSAGE,
    ASSESSMENT_ARCHIVED_CODE: ASSESSMENT_ARCHIVED_MESSAGE,
}
RECOMMENDATION_CONFLICT_CODES = {
    RECOMMENDATION_ALREADY_EXISTS_CODE,
    RECOMMENDATION_INVALID_TRANSITION_CODE,
    RECOMMENDATION_CHANGED_CODE,
    ASSESSMENT_ARCHIVED_CODE,
}

ASSIGNMENT_CONFLICT_CODES = {
    ASSIGNMENT_ALREADY_EXISTS_CODE,
    ASSIGNMENT_HAS_SUBMISSION_CODE,
}


def _owned_drafts(user):
    return Assessment.objects.filter(
        created_by=user,
        status=Assessment.Status.DRAFT,
    )


def _save_safely(serializer, **trusted_values):
    try:
        with transaction.atomic():
            return serializer.save(**trusted_values)
    except IntegrityError as exc:
        raise serializers.ValidationError(
            {"non_field_errors": [SAFE_CONFLICT_MESSAGE]}
        ) from exc


class AuthoringAPIView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def handle_exception(self, exc):
        from audit_logs.services import AuditWriteError
        if isinstance(exc, AuditWriteError):
            return Response({"detail": "The change could not be completed. Please try again."}, status=503)
        return super().handle_exception(exc)

    def get_assessment(self, assessment_id, *, nested=False, for_update=False):
        queryset = _owned_drafts(self.request.user).select_related(
            "created_by"
        )
        if for_update:
            queryset = queryset.select_for_update(of=("self",))
        if nested:
            queryset = queryset.prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
                "questions__skills",
            )
        return get_object_or_404(queryset, pk=assessment_id)

    def get_question(self, assessment, question_id):
        return get_object_or_404(
            Question.objects.filter(assessment=assessment),
            pk=question_id,
        )

    def get_choice(self, question, choice_id):
        return get_object_or_404(
            Choice.objects.filter(question=question),
            pk=choice_id,
        )


QUESTION_BANK_INVALID_REQUEST_CODE = "question_bank.invalid_request"
QUESTION_BANK_INVALID_REQUEST_MESSAGE = "The Question Bank request is invalid."
QUESTION_BANK_INVALID_FILTER_CODE = "question_bank.invalid_filter"
QUESTION_BANK_INVALID_FILTER_MESSAGE = "The Question Bank filters are invalid."
QUESTION_BANK_NOT_FOUND_CODE = "question_bank.not_found"
QUESTION_BANK_NOT_FOUND_MESSAGE = "Question Bank item not found."
QUESTION_BANK_FILTER_KEYS = {
    "q",
    "grade_level_id",
    "subject_id",
    "curriculum_subject_id",
    "skill_id",
    "question_type",
    "difficulty",
    "page",
    "page_size",
}


def _question_bank_error(code, detail, response_status):
    return Response({"code": code, "detail": detail}, status=response_status)


def _question_bank_invalid_request_response():
    return _question_bank_error(
        QUESTION_BANK_INVALID_REQUEST_CODE,
        QUESTION_BANK_INVALID_REQUEST_MESSAGE,
        status.HTTP_400_BAD_REQUEST,
    )


def _question_bank_positive_filter(value):
    if not value or not value.isdecimal():
        return None
    parsed = int(value)
    return parsed if parsed >= 1 else None


def _parse_question_bank_filters(query_params):
    if set(query_params) - QUESTION_BANK_FILTER_KEYS:
        return None
    if any(len(values) != 1 for _, values in query_params.lists()):
        return None

    parsed = {"page": 1, "page_size": 25}
    query = query_params.get("q")
    if query is not None:
        query = query.strip()
        if len(query) > 200:
            return None
        if query:
            parsed["q"] = query

    for key in (
        "grade_level_id",
        "subject_id",
        "curriculum_subject_id",
        "skill_id",
        "page",
        "page_size",
    ):
        value = query_params.get(key)
        if value is None:
            continue
        positive = _question_bank_positive_filter(value)
        if positive is None:
            return None
        parsed[key] = positive

    if parsed["page_size"] > 50:
        return None

    question_type = query_params.get("question_type")
    if question_type is not None:
        if question_type != QuestionBankItem.QuestionType.MCQ:
            return None
        parsed["question_type"] = question_type

    difficulty = query_params.get("difficulty")
    if difficulty is not None:
        if difficulty not in {*QuestionBankItem.Difficulty.values, "unspecified"}:
            return None
        parsed["difficulty"] = difficulty

    return parsed


def _question_bank_queryset(user, *, include_choices=False):
    items = (
        QuestionBankItem.objects.filter(owner=user)
        .select_related(
            "curriculum_subject__framework",
            "curriculum_subject__subject",
            "curriculum_subject__grade_level",
        )
        .prefetch_related("skills")
    )
    if include_choices:
        items = items.prefetch_related("choices")
    return items


def _question_bank_detail_or_404(user, item_id):
    item = _question_bank_queryset(
        user,
        include_choices=True,
    ).filter(pk=item_id).first()
    if item is None:
        raise Http404
    return item


class QuestionBankAPIView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)

    def handle_exception(self, exc):
        if isinstance(exc, Http404):
            return _question_bank_error(
                QUESTION_BANK_NOT_FOUND_CODE,
                QUESTION_BANK_NOT_FOUND_MESSAGE,
                status.HTTP_404_NOT_FOUND,
            )
        return super().handle_exception(exc)


class QuestionBankListCreateView(QuestionBankAPIView):
    def get(self, request):
        filters = _parse_question_bank_filters(request.query_params)
        if filters is None:
            return _question_bank_error(
                QUESTION_BANK_INVALID_FILTER_CODE,
                QUESTION_BANK_INVALID_FILTER_MESSAGE,
                status.HTTP_400_BAD_REQUEST,
            )

        items = _question_bank_queryset(request.user)
        if "q" in filters:
            items = items.filter(
                Q(prompt__icontains=filters["q"])
                | Q(explanation__icontains=filters["q"])
            )
        for key, lookup in (
            ("grade_level_id", "curriculum_subject__grade_level_id"),
            ("subject_id", "curriculum_subject__subject_id"),
            ("curriculum_subject_id", "curriculum_subject_id"),
            ("skill_id", "skills__id"),
            ("question_type", "question_type"),
        ):
            if key in filters:
                items = items.filter(**{lookup: filters[key]})
        if filters.get("difficulty") == "unspecified":
            items = items.filter(difficulty__isnull=True)
        elif "difficulty" in filters:
            items = items.filter(difficulty=filters["difficulty"])

        items = items.distinct().order_by("-updated_at", "-id")
        total = items.count()
        start = (filters["page"] - 1) * filters["page_size"]
        page_items = items[start : start + filters["page_size"]]
        return Response(
            {
                "items": QuestionBankListItemSerializer(
                    page_items,
                    many=True,
                ).data,
                "page": filters["page"],
                "page_size": filters["page_size"],
                "total": total,
            }
        )

    def post(self, request):
        serializer = QuestionBankCreateInputSerializer(data=request.data)
        if not serializer.is_valid():
            return _question_bank_invalid_request_response()
        try:
            item = create_question_bank_item(
                request.user,
                **serializer.validated_data,
            )
        except DjangoValidationError as exc:
            if exc.code == QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE:
                return _question_bank_error(
                    QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE,
                    QUESTION_BANK_IDEMPOTENCY_CONFLICT_MESSAGE,
                    status.HTTP_409_CONFLICT,
                )
            return _question_bank_invalid_request_response()
        return Response(
            QuestionBankDetailSerializer(item).data,
            status=status.HTTP_201_CREATED,
        )


class QuestionBankDetailView(QuestionBankAPIView):
    def get(self, request, item_id):
        return Response(
            QuestionBankDetailSerializer(
                _question_bank_detail_or_404(request.user, item_id)
            ).data
        )

    def patch(self, request, item_id):
        serializer = QuestionBankUpdateInputSerializer(data=request.data)
        if not serializer.is_valid():
            return _question_bank_invalid_request_response()
        try:
            item = update_question_bank_item(
                item_id,
                request.user,
                **serializer.validated_data,
            )
        except Http404:
            raise
        except DjangoValidationError:
            return _question_bank_invalid_request_response()
        return Response(QuestionBankDetailSerializer(item).data)

    def delete(self, request, item_id):
        delete_question_bank_item(item_id, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SaveQuestionToBankView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)

    def post(self, request):
        serializer = SaveQuestionToBankInputSerializer(data=request.data)
        if not serializer.is_valid():
            return _question_bank_invalid_request_response()
        try:
            item = save_question_to_bank(
                serializer.validated_data.pop("question_id"),
                request.user,
                **serializer.validated_data,
            )
        except Http404:
            return _question_bank_error(
                QUESTION_BANK_NOT_FOUND_CODE,
                QUESTION_BANK_NOT_FOUND_MESSAGE,
                status.HTTP_404_NOT_FOUND,
            )
        except DjangoValidationError as exc:
            if exc.code == QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE:
                return _question_bank_error(
                    QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE,
                    QUESTION_BANK_IDEMPOTENCY_CONFLICT_MESSAGE,
                    status.HTTP_409_CONFLICT,
                )
            return _question_bank_error(
                QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
                QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
                status.HTTP_409_CONFLICT,
            )
        return Response(
            QuestionBankDetailSerializer(item).data,
            status=status.HTTP_201_CREATED,
        )


QUESTION_BANK_ADD_ERROR_DETAILS = {
    QUESTION_BANK_ADD_NOT_DRAFT_CODE: QUESTION_BANK_ADD_NOT_DRAFT_MESSAGE,
    QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE: (
        QUESTION_BANK_ADD_CURRICULUM_MISMATCH_MESSAGE
    ),
    QUESTION_BANK_ADD_INVALID_SOURCE_CODE: QUESTION_BANK_ADD_INVALID_SOURCE_MESSAGE,
    QUESTION_BANK_ADD_CONFLICT_CODE: QUESTION_BANK_ADD_CONFLICT_MESSAGE,
}


class AddQuestionFromBankView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)

    def post(self, request, assessment_id):
        serializer = AddQuestionFromBankInputSerializer(data=request.data)
        if not serializer.is_valid():
            return _question_bank_invalid_request_response()
        try:
            question = add_question_from_bank(
                assessment_id,
                serializer.validated_data["bank_item_id"],
                request.user,
            )
        except Http404:
            return _question_bank_error(
                QUESTION_BANK_NOT_FOUND_CODE,
                QUESTION_BANK_NOT_FOUND_MESSAGE,
                status.HTTP_404_NOT_FOUND,
            )
        except DjangoValidationError as exc:
            code = getattr(exc, "code", None)
            detail = QUESTION_BANK_ADD_ERROR_DETAILS.get(code)
            if detail is None:
                code = QUESTION_BANK_ADD_CONFLICT_CODE
                detail = QUESTION_BANK_ADD_CONFLICT_MESSAGE
            return _question_bank_error(code, detail, status.HTTP_409_CONFLICT)
        return Response(
            QuestionReadSerializer(question).data,
            status=status.HTTP_201_CREATED,
        )

class AssessmentListCreateView(AuthoringAPIView):
    def get(self, request):
        assessments = (
            _owned_drafts(request.user)
            .select_related("created_by")
            .annotate(
                question_count=Count("questions"),
                api_total_points=Coalesce(
                    Sum("questions__points"),
                    Value(0),
                    output_field=IntegerField(),
                ),
            )
            .order_by("-updated_at", "-id")
        )
        return Response(AssessmentListSerializer(assessments, many=True).data)

    def post(self, request):
        serializer = AssessmentWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        assessment = _save_safely(
            serializer,
            created_by=request.user,
            status=Assessment.Status.DRAFT,
        )
        assessment = self.get_assessment(assessment.pk, nested=True)
        return Response(
            AssessmentDetailSerializer(assessment).data,
            status=status.HTTP_201_CREATED,
        )


class ManagedAssessmentListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        assessments = (
            Assessment.objects.filter(
                created_by=request.user,
                status__in=(
                    Assessment.Status.DRAFT,
                    Assessment.Status.PUBLISHED,
                    Assessment.Status.CLOSED,
                    Assessment.Status.ARCHIVED,
                ),
            )
            .select_related("created_by")
            .annotate(
                question_count=Count("questions"),
                api_total_points=Coalesce(
                    Sum("questions__points"),
                    Value(0),
                    output_field=IntegerField(),
                ),
            )
            .order_by("-updated_at", "-id")
        )
        return Response(AssessmentListSerializer(assessments, many=True).data)


class AssessmentDuplicateView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    @staticmethod
    def _invalid_request_response():
        return Response(
            {
                "code": "assessment.invalid_request",
                "detail": (
                    "The duplicate assessment request must be an empty "
                    "JSON object."
                ),
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    def post(self, request, assessment_id):
        if request.content_type != "application/json":
            return self._invalid_request_response()
        try:
            payload = request.data
        except ParseError:
            return self._invalid_request_response()
        serializer = AssessmentDuplicateInputSerializer(data=payload)
        if not serializer.is_valid():
            return self._invalid_request_response()
        try:
            duplicate = duplicate_assessment(assessment_id, request.user)
        except Http404:
            return Response(
                {
                    "code": "assessment.not_found",
                    "detail": "Assessment not found.",
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        except DjangoValidationError:
            return Response(
                {
                    "code": ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                    "detail": ASSESSMENT_DUPLICATE_INVALID_SOURCE_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )

        duplicate = (
            Assessment.objects.select_related("created_by", "curriculum_subject")
            .prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
                "questions__skills",
            )
            .get(pk=duplicate.pk)
        )
        return Response(
            AssessmentDetailSerializer(duplicate).data,
            status=status.HTTP_201_CREATED,
        )


class AssessmentDetailView(AuthoringAPIView):
    def get_readable_assessment(self, assessment_id):
        return get_object_or_404(
            Assessment.objects.filter(
                created_by=self.request.user,
                status__in=(
                    Assessment.Status.DRAFT,
                    Assessment.Status.PUBLISHED,
                    Assessment.Status.CLOSED,
                    Assessment.Status.ARCHIVED,
                ),
            )
            .select_related("created_by", "curriculum_subject")
            .prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
                "questions__skills",
            ),
            pk=assessment_id,
        )

    def get(self, request, assessment_id):
        assessment = self.get_readable_assessment(assessment_id)
        return Response(AssessmentDetailSerializer(assessment).data)

    def put(self, request, assessment_id):
        return self._update(request, assessment_id, partial=False)

    def patch(self, request, assessment_id):
        return self._update(request, assessment_id, partial=True)

    def _update(self, request, assessment_id, *, partial):
        # Serialize metadata with publication and the separately managed policy;
        # an old DRAFT instance must not restore stale status/policy values.
        with transaction.atomic():
            assessment = self.get_assessment(assessment_id, for_update=True)
            serializer = AssessmentWriteSerializer(
                assessment,
                data=request.data,
                partial=partial,
            )
            serializer.is_valid(raise_exception=True)
            assessment = _save_safely(serializer)
            assessment = self.get_assessment(assessment.pk, nested=True)
        return Response(AssessmentDetailSerializer(assessment).data)

    def delete(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id)
        with transaction.atomic():
            assessment.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AssessmentValidationView(AuthoringAPIView):
    def post(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id, nested=True)
        result = validate_assessment_structure(assessment)
        return Response(result.as_dict())


class AssessmentPublishView(AuthoringAPIView):
    def post(self, request, assessment_id):
        result = publish_assessment(assessment_id, request.user)
        if not result.valid:
            return Response(
                result.as_dict(),
                status=status.HTTP_400_BAD_REQUEST,
            )
        return Response(result.as_dict())


class AssessmentCloseView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id):
        try:
            assessment = close_assessment(assessment_id, request.user)
        except DjangoValidationError as exc:
            code = getattr(exc, "code", None)
            if code != ASSESSMENT_INVALID_TRANSITION_CODE:
                code = ASSESSMENT_INVALID_TRANSITION_CODE
            return Response(
                {
                    "code": code,
                    "detail": ASSESSMENT_INVALID_TRANSITION_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(AssessmentLifecycleSerializer(assessment).data)


class AssessmentArchiveView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id):
        try:
            assessment = archive_assessment(assessment_id, request.user)
        except DjangoValidationError as exc:
            code = getattr(exc, "code", None)
            if code == ASSESSMENT_RESULTS_UNRELEASED_CODE:
                detail = ASSESSMENT_RESULTS_UNRELEASED_MESSAGE
            else:
                code = ASSESSMENT_INVALID_TRANSITION_CODE
                detail = ASSESSMENT_ARCHIVE_INVALID_TRANSITION_MESSAGE
            return Response(
                {
                    "code": code,
                    "detail": detail,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(AssessmentLifecycleSerializer(assessment).data)


class AssessmentResultReleaseView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id):
        if not isinstance(request.data, dict) or request.data:
            return Response(
                {
                    "code": "assessment.result_release_invalid_request",
                    "detail": "This request must be an empty JSON object.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            assessment = release_assessment_results(
                assessment_id,
                request.user,
            )
        except DjangoValidationError:
            return Response(
                {
                    "code": RESULT_RELEASE_INVALID_TRANSITION_CODE,
                    "detail": RESULT_RELEASE_INVALID_TRANSITION_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(AssessmentResultReleaseSerializer(assessment).data)


def _assignment_error_response(exc):
    """Turn an assignment ValidationError into a safe machine-readable error.

    Unlike ``_submission_error_response``, the exception's own message text
    is never used: only ``exc.code`` is read, and it is looked up in the
    fixed ``ASSIGNMENT_ERROR_DETAILS`` table. An unrecognized code falls back
    to the generic ``assignment.invalid`` pair, so no raw model/field
    message, database id, or model name can ever reach the response body.
    """
    code = getattr(exc, "code", None)
    if code not in ASSIGNMENT_ERROR_DETAILS:
        code = ASSIGNMENT_INVALID_CODE
    detail = ASSIGNMENT_ERROR_DETAILS.get(code, ASSIGNMENT_INVALID_MESSAGE)
    payload = {"code": code, "detail": detail}
    if code in ASSIGNMENT_CONFLICT_CODES:
        return Response(payload, status=status.HTTP_409_CONFLICT)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


class AssignableAssessmentListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        assessments = list_assignable_assessments(request.user)
        return Response(
            AssignableAssessmentSerializer(assessments, many=True).data
        )


class TeacherAssignmentListCreateView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id):
        assignments = list_teacher_assignments(assessment_id, request.user)
        return Response(
            TeacherAssignmentListItemSerializer(assignments, many=True).data
        )

    def post(self, request, assessment_id):
        serializer = AssignStudentInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            assignment = assign_student(
                assessment_id,
                request.user,
                serializer.validated_data["student_id"],
                available_from=serializer.validated_data.get("available_from"),
                due_at=serializer.validated_data.get("due_at"),
                allow_late_submissions=serializer.validated_data.get("allow_late_submissions", False),
            )
        except DjangoValidationError as exc:
            return _assignment_error_response(exc)

        assignment = next(
            item
            for item in list_teacher_assignments(assessment_id, request.user)
            if item.pk == assignment.pk
        )
        return Response(
            TeacherAssignmentListItemSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class TeacherClassAssignmentCreateView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)
    http_method_names = ["post", "options"]

    def post(self, request, assessment_id):
        # Role/account eligibility is also rechecked by the transaction service.
        if not request.user.is_active:
            return Response({"code": "class_assignment.forbidden", "detail": "Class assignment is unavailable."}, status=403)
        serializer = ClassAssignmentInputSerializer(data=request.data)
        if not serializer.is_valid():
            return Response({"code": "class_assignment.invalid_request", "detail": "Provide valid classes and timezone-aware schedules."}, status=400)
        try:
            summary = assign_assessment_classes(assessment_id, request.user, serializer.validated_data["classes"])
        except ClassAssignmentError as exc:
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        return Response(ClassAssignmentSummarySerializer(summary).data, status=status.HTTP_201_CREATED)


class TeacherAssignmentDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def patch(self, request, assessment_id, assignment_id):
        from .serializers import AssignmentOverrideInputSerializer
        from .assignment_overrides import update_assignment_overrides
        if request.user.role != "TEACHER" or not request.user.is_active:
            return Response({"detail": "Only the owning Teacher may configure overrides."}, status=403)
        serializer = AssignmentOverrideInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            update_assignment_overrides(assessment_id, assignment_id, request.user, serializer.validated_data)
        except DjangoValidationError as exc:
            return Response({"detail": exc.messages[0]}, status=400)
        return Response({"updated": True}, headers={"Cache-Control": "private, no-store"})

    def delete(self, request, assessment_id, assignment_id):
        try:
            unassign_student(assessment_id, request.user, assignment_id)
        except DjangoValidationError as exc:
            return _assignment_error_response(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


class TeacherRetakeGrantView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id, assignment_id):
        if not isinstance(request.data, dict) or request.data:
            return Response(
                {
                    "code": ASSIGNMENT_INVALID_CODE,
                    "detail": ASSIGNMENT_INVALID_MESSAGE,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            attempt = grant_assessment_retake(
                assessment_id,
                request.user,
                assignment_id,
            )
        except DjangoValidationError:
            return Response(
                {
                    "code": RETAKE_INVALID_TRANSITION_CODE,
                    "detail": RETAKE_INVALID_TRANSITION_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(RetakeGrantSerializer(attempt).data)


class TeacherResultListView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id):
        submissions = list_teacher_results(assessment_id, request.user)
        return Response(
            TeacherResultListItemSerializer(submissions, many=True).data
        )


class TeacherResultDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id, assignment_id):
        submission = get_teacher_result(
            assessment_id,
            assignment_id,
            request.user,
        )
        serializer = TeacherResultDetailSerializer(
            submission,
            context={
                "skill_breakdown": compute_skill_breakdown(submission),
                "is_official": True,
            },
        )
        return Response(serializer.data)


class TeacherSubmissionResultDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id, submission_id):
        submission = get_teacher_submission_result(
            assessment_id,
            submission_id,
            request.user,
        )
        serializer = TeacherResultDetailSerializer(
            submission,
            context={
                "skill_breakdown": compute_skill_breakdown(submission),
                "is_official": submission.is_official,
            },
        )
        return Response(serializer.data)


class TeacherAnswerReviewView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def patch(self, request, assessment_id, submission_id, answer_id):
        serializer = GradingDecisionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            submission = review_pending_student_answer(
                assessment_id,
                submission_id,
                answer_id,
                request.user,
                accepted=(
                    serializer.validated_data["decision"] == "accept"
                    if "decision" in serializer.validated_data
                    else None
                ),
                rubric_scores=serializer.validated_data.get("rubric_scores"),
                feedback=serializer.validated_data.get("feedback", ""),
            )
        except DjangoValidationError as exc:
            if getattr(exc, "code", None) != GRADING_INVALID_TRANSITION_CODE:
                raise
            return Response(
                {
                    "code": GRADING_INVALID_TRANSITION_CODE,
                    "detail": GRADING_INVALID_TRANSITION_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        submission = get_teacher_submission_result(
            assessment_id,
            submission_id,
            request.user,
        )
        return Response(
            TeacherResultDetailSerializer(
                submission,
                context={
                    "skill_breakdown": compute_skill_breakdown(submission),
                    "is_official": submission.is_official,
                },
            ).data
        )


class TeacherConstructedSuggestionView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)

    def post(self, request, assessment_id, submission_id, answer_id):
        if request.data not in ({}, None):
            return Response({"detail": "This request does not accept fields."}, status=400)
        try:
            suggestion = suggest_constructed_grading(assessment_id, submission_id, answer_id, request.user)
        except DjangoValidationError as exc:
            if getattr(exc, "code", None) != GRADING_INVALID_TRANSITION_CODE:
                raise
            return Response({
                "code": GRADING_INVALID_TRANSITION_CODE, "detail": GRADING_INVALID_TRANSITION_MESSAGE,
            }, status=409)
        except ConstructedSuggestionError as exc:
            code, detail, response_status = {
                "disabled": ("constructed_grading.ai_disabled", "AI suggestions are not enabled for these answers. Grade manually.", 503),
                "unavailable": ("constructed_grading.ai_unavailable", "AI suggestions are temporarily unavailable. Grade manually or try again.", 503),
                "invalid_response": ("constructed_grading.ai_invalid_response", "AI returned an invalid suggestion. Grade manually or try again.", 502),
            }[exc.category]
            return Response({"code": code, "detail": detail}, status=response_status)
        return Response(suggestion, headers={"Cache-Control": "private, no-store"})


class TeacherEssaySuggestionView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id, submission_id, answer_id):
        if request.data not in ({}, None):
            return Response(
                {
                    "code": "essay_grading.invalid_request",
                    "detail": "This request does not accept fields.",
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            suggestion = suggest_essay_rubric_grading(
                assessment_id,
                submission_id,
                answer_id,
                request.user,
            )
        except DjangoValidationError as exc:
            if getattr(exc, "code", None) != GRADING_INVALID_TRANSITION_CODE:
                raise
            return Response(
                {
                    "code": GRADING_INVALID_TRANSITION_CODE,
                    "detail": GRADING_INVALID_TRANSITION_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        except EssaySuggestionProviderError as exc:
            response_status = (
                status.HTTP_502_BAD_GATEWAY
                if exc.code == AI_SUGGESTION_INVALID_RESPONSE_CODE
                else status.HTTP_503_SERVICE_UNAVAILABLE
            )
            return Response(
                {"code": exc.code, "detail": exc.detail},
                status=response_status,
            )
        return Response(suggestion)


def _recommendation_error_response(exc):
    """Turn a recommendation ValidationError into a safe machine-readable error.

    Same convention as ``_assignment_error_response``: only ``exc.code`` is
    read and looked up in the fixed ``RECOMMENDATION_ERROR_DETAILS`` table,
    so no raw model/field message can ever reach the response body.
    """
    code = getattr(exc, "code", None)
    if code not in RECOMMENDATION_ERROR_DETAILS:
        code = RECOMMENDATION_INVALID_CODE
    detail = RECOMMENDATION_ERROR_DETAILS.get(
        code,
        "The recommendation request could not be completed.",
    )
    payload = {"code": code, "detail": detail}
    if code in RECOMMENDATION_CONFLICT_CODES:
        return Response(payload, status=status.HTTP_409_CONFLICT)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


class RecommendationGenerateView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id, assignment_id):
        try:
            recommendation = generate_recommendation(
                assessment_id,
                assignment_id,
                request.user,
            )
        except DjangoValidationError as exc:
            return _recommendation_error_response(exc)
        return Response(
            TeacherRecommendationSerializer(recommendation).data,
            status=status.HTTP_201_CREATED,
        )


class RecommendationDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id, assignment_id):
        recommendation = get_recommendation(
            assessment_id,
            assignment_id,
            request.user,
        )
        return Response(TeacherRecommendationSerializer(recommendation).data)

    def patch(self, request, assessment_id, assignment_id):
        return _update_recommendation(
            request,
            assessment_id,
            assignment_id=assignment_id,
        )


def _update_recommendation(
    request,
    assessment_id,
    *,
    assignment_id=None,
    submission_id=None,
):
    serializer = RecommendationActionSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    action = serializer.validated_data["action"]
    try:
        if action == "regenerate":
            recommendation = regenerate_recommendation(
                assessment_id, assignment_id, request.user, submission_id=submission_id,
            )
        elif action == "reject":
            recommendation = reject_recommendation(
                assessment_id,
                assignment_id,
                request.user,
                submission_id=submission_id,
            )
        else:
            raw_content = serializer.validated_data.get("content")
            content = None
            if raw_content is not None:
                try:
                    content = validate_recommendation_content(raw_content)
                except RecommendationContentError:
                    return Response(
                        {
                            "code": RECOMMENDATION_INVALID_CONTENT_CODE,
                            "detail": RECOMMENDATION_INVALID_CONTENT_MESSAGE,
                        },
                        status=status.HTTP_400_BAD_REQUEST,
                    )
            recommendation = approve_recommendation(
                assessment_id,
                assignment_id,
                request.user,
                content=content,
                submission_id=submission_id,
            )
    except DjangoValidationError as exc:
        return _recommendation_error_response(exc)
    except Exception as exc:
        from audit_logs.services import AuditWriteError
        if not isinstance(exc, AuditWriteError):
            raise
        return Response({"detail": "The change could not be completed. Please try again."}, status=503)
    return Response(TeacherRecommendationSerializer(recommendation).data)


class SubmissionRecommendationGenerateView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def post(self, request, assessment_id, submission_id):
        try:
            recommendation = generate_recommendation(
                assessment_id,
                None,
                request.user,
                submission_id=submission_id,
            )
        except DjangoValidationError as exc:
            return _recommendation_error_response(exc)
        return Response(
            TeacherRecommendationSerializer(recommendation).data,
            status=status.HTTP_201_CREATED,
        )


class SubmissionRecommendationDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request, assessment_id, submission_id):
        recommendation = get_recommendation(
            assessment_id,
            None,
            request.user,
            submission_id=submission_id,
        )
        return Response(TeacherRecommendationSerializer(recommendation).data)

    def patch(self, request, assessment_id, submission_id):
        return _update_recommendation(
            request,
            assessment_id,
            submission_id=submission_id,
        )


class QuestionListCreateView(AuthoringAPIView):
    def get(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id)
        questions = assessment.questions.prefetch_related(
            "choices",
            "accepted_answer_groups__alternatives",
            "rubric_criteria",
            "skills",
        ).all()
        return Response(QuestionReadSerializer(questions, many=True).data)

    def post(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id)
        serializer = QuestionWriteSerializer(
            data=request.data,
            context={"assessment": assessment},
        )
        serializer.is_valid(raise_exception=True)
        question = _save_safely(serializer, assessment=assessment)
        return Response(
            QuestionReadSerializer(question).data,
            status=status.HTTP_201_CREATED,
        )


class QuestionDetailView(AuthoringAPIView):
    def get(self, request, assessment_id, question_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        question = Question.objects.prefetch_related(
            "choices",
            "accepted_answer_groups__alternatives",
            "rubric_criteria",
            "skills",
        ).get(pk=question.pk)
        return Response(QuestionReadSerializer(question).data)

    def put(self, request, assessment_id, question_id):
        return self._update(
            request,
            assessment_id,
            question_id,
            partial=False,
        )

    def patch(self, request, assessment_id, question_id):
        return self._update(
            request,
            assessment_id,
            question_id,
            partial=True,
        )

    def _update(
        self,
        request,
        assessment_id,
        question_id,
        *,
        partial,
    ):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        serializer = QuestionWriteSerializer(
            question,
            data=request.data,
            partial=partial,
            context={"assessment": assessment},
        )
        serializer.is_valid(raise_exception=True)
        question = _save_safely(serializer)
        return Response(QuestionReadSerializer(question).data)

    def delete(self, request, assessment_id, question_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        with transaction.atomic():
            question.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ChoiceListCreateView(AuthoringAPIView):
    def get(self, request, assessment_id, question_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        return Response(
            ChoiceReadSerializer(question.choices.all(), many=True).data
        )

    def post(self, request, assessment_id, question_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        serializer = ChoiceWriteSerializer(
            data=request.data,
            context={"question": question},
        )
        serializer.is_valid(raise_exception=True)
        choice = _save_safely(serializer, question=question)
        return Response(
            ChoiceReadSerializer(choice).data,
            status=status.HTTP_201_CREATED,
        )


class ChoiceDetailView(AuthoringAPIView):
    def get(self, request, assessment_id, question_id, choice_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        choice = self.get_choice(question, choice_id)
        return Response(ChoiceReadSerializer(choice).data)

    def put(self, request, assessment_id, question_id, choice_id):
        return self._update(
            request,
            assessment_id,
            question_id,
            choice_id,
            partial=False,
        )

    def patch(self, request, assessment_id, question_id, choice_id):
        return self._update(
            request,
            assessment_id,
            question_id,
            choice_id,
            partial=True,
        )

    def _update(
        self,
        request,
        assessment_id,
        question_id,
        choice_id,
        *,
        partial,
    ):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        choice = self.get_choice(question, choice_id)
        serializer = ChoiceWriteSerializer(
            choice,
            data=request.data,
            partial=partial,
            context={"question": question},
        )
        serializer.is_valid(raise_exception=True)
        choice = _save_safely(serializer)
        return Response(ChoiceReadSerializer(choice).data)

    def delete(self, request, assessment_id, question_id, choice_id):
        assessment = self.get_assessment(assessment_id)
        question = self.get_question(assessment, question_id)
        if question.question_type == Question.QuestionType.TRUE_FALSE:
            raise serializers.ValidationError(
                {
                    "non_field_errors": [
                        "True / False choices cannot be removed."
                    ]
                }
            )
        choice = self.get_choice(question, choice_id)
        with transaction.atomic():
            choice.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def _result_response(submission):
    """Return a scored submission together with its skill breakdown."""
    serializer = SubmissionResultSerializer(
        submission,
        context={"skill_breakdown": compute_skill_breakdown(submission)},
    )
    return Response(serializer.data)


def _submission_error_response(exc):
    """Turn a scoring ValidationError into a safe machine-readable error.

    Only the exception's own code, its own message, and the whitelisted
    ``question_ids`` are echoed back, so no internal detail can ride out on
    an unexpected params entry.
    """
    code = getattr(exc, "code", None) or GENERIC_ANSWER_ERROR_CODE
    params = getattr(exc, "params", None) or {}
    payload = {"code": code, "detail": exc.messages[0]}
    question_ids = params.get("question_ids")
    if question_ids:
        payload["question_ids"] = [int(value) for value in question_ids]
    if code == SUBMISSION_CONFLICT_CODE:
        # A real state conflict, not a malformed request.
        return Response(payload, status=status.HTTP_409_CONFLICT)
    if code in SCHEDULING_FAILURE_CODES:
        return Response(payload, status=status.HTTP_403_FORBIDDEN)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


def _draft_error_response(exc):
    """Map only approved draft-service errors to fixed public responses."""
    code = getattr(exc, "code", None)
    detail = DRAFT_ERROR_DETAILS.get(code)
    if detail is None:
        code = DRAFT_INVALID_CODE
        detail = DRAFT_INVALID_MESSAGE

    payload = {"code": code, "detail": detail}
    params = getattr(exc, "params", None) or {}
    question_ids = params.get("question_ids")
    if (
        code in DRAFT_QUESTION_ERROR_CODES
        and isinstance(question_ids, (list, tuple))
        and all(
            isinstance(value, int) and not isinstance(value, bool) and value > 0
            for value in question_ids
        )
    ):
        payload["question_ids"] = question_ids

    if code in {DRAFT_VERSION_CONFLICT_CODE, SUBMISSION_CONFLICT_CODE}:
        return Response(payload, status=status.HTTP_409_CONFLICT)
    if code in SCHEDULING_FAILURE_CODES:
        return Response(payload, status=status.HTTP_403_FORBIDDEN)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


def _contains_error_code(errors, expected_code):
    if isinstance(errors, dict):
        return any(
            _contains_error_code(value, expected_code)
            for value in errors.values()
        )
    if isinstance(errors, (list, tuple)):
        return any(
            _contains_error_code(value, expected_code)
            for value in errors
        )
    return getattr(errors, "code", None) == expected_code


def _draft_request_error_response(errors):
    """Map serializer failures to the fixed public draft error contract."""
    answers_errors = errors.get("answers")
    if _contains_error_code(answers_errors, "max_length"):
        code = DRAFT_TOO_MANY_ANSWERS_CODE
    elif "revision" in errors:
        code = DRAFT_INVALID_REVISION_CODE
    elif "answers" in errors:
        code = DRAFT_MALFORMED_ANSWER_CODE
    else:
        code = DRAFT_INVALID_CODE

    return Response(
        {
            "code": code,
            "detail": DRAFT_ERROR_DETAILS.get(code, DRAFT_INVALID_MESSAGE),
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


def _timing_not_found_response():
    return Response(
        {
            "code": TIMING_ASSIGNMENT_NOT_FOUND_CODE,
            "detail": TIMING_ASSIGNMENT_NOT_FOUND_MESSAGE,
        },
        status=status.HTTP_404_NOT_FOUND,
    )


def _timing_error_response(exc):
    """Map only approved timed-start service errors to public responses."""
    code = getattr(exc, "code", None)
    details = {
        TIMED_ASSESSMENT_REQUIRED_CODE: TIMED_ASSESSMENT_REQUIRED_MESSAGE,
        ASSIGNMENT_NOT_OPEN_CODE: ASSIGNMENT_NOT_OPEN_MESSAGE,
        ASSIGNMENT_DEADLINE_PASSED_CODE: ASSIGNMENT_DEADLINE_PASSED_MESSAGE,
        SUBMISSION_CONFLICT_CODE: "This assessment has already been submitted.",
    }
    detail = details.get(code)
    if detail is None:
        code = ASSIGNMENT_INVALID_CODE
        detail = ASSIGNMENT_INVALID_MESSAGE

    response_status = status.HTTP_400_BAD_REQUEST
    if code in SCHEDULING_FAILURE_CODES:
        response_status = status.HTTP_403_FORBIDDEN
    elif code == SUBMISSION_CONFLICT_CODE:
        response_status = status.HTTP_409_CONFLICT
    return Response(
        {"code": code, "detail": detail},
        status=response_status,
    )


class IntegrityJSONParser(JSONParser):
    """Read at most 1 KiB plus one sentinel byte; never buffer uploaded files."""
    def parse(self, stream, media_type=None, parser_context=None):
        raw = stream.read(1025)
        if len(raw) > 1024:
            raise IntegritySignalError("integrity.payload_too_large")
        return super().parse(BytesIO(raw), media_type=media_type, parser_context=parser_context)


class IntegrityAPIView(APIView):
    parser_classes = (IntegrityJSONParser,)

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.query_params:
            raise IntegritySignalError("integrity.invalid_request")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response

    def handle_exception(self, exc):
        if isinstance(exc, (serializers.ValidationError, ParseError)):
            exc = IntegritySignalError("integrity.invalid_request")
        elif isinstance(exc, DatabaseError):
            # Never expose SQL, bound values, exception messages or trace locals.
            logging.getLogger(__name__).error("Integrity storage failure: exception_class=%s", type(exc).__name__)
            exc = IntegritySignalError("integrity.unavailable")
        if isinstance(exc, IntegritySignalError):
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        return super().handle_exception(exc)


class TeacherIntegrityPolicyView(IntegrityAPIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)
    http_method_names = ("get", "patch", "options")

    def get(self, request, assessment_id):
        return Response(IntegrityTeacherPolicySerializer(teacher_policy(assessment_id, request.user)).data)

    def patch(self, request, assessment_id):
        serializer = IntegrityPolicyWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = teacher_policy(assessment_id, request.user, **serializer.validated_data)
        return Response(IntegrityTeacherPolicySerializer(data).data)


class IntegritySignalThrottle(SimpleRateThrottle):
    scope = "integrity_signal"
    rate = "60/min"

    def get_cache_key(self, request, view):
        if request.method != "POST":
            return None
        return self.cache_format % {"scope": self.scope, "ident": f"{request.user.pk}:{view.kwargs['assignment_id']}"}


class StudentIntegrityView(IntegrityAPIView):
    permission_classes = (IsAuthenticated, IsStudentRole)
    throttle_classes = (IntegritySignalThrottle,)
    http_method_names = ("get", "post", "options")

    def get(self, request, assignment_id):
        return Response(IntegrityStudentPolicySerializer(student_policy(assignment_id, request.user)).data)

    def post(self, request, assignment_id):
        serializer = IntegritySignalWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = record_signal(assignment_id, request.user, **serializer.validated_data)
        return Response(IntegritySignalReceiptSerializer(data).data, status=201 if data["created"] else 200)


class TeacherIntegritySummaryView(IntegrityAPIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)
    http_method_names = ("get", "options")

    def get(self, request, assessment_id, submission_id):
        data = teacher_summary(assessment_id, submission_id, request.user)
        return Response(IntegrityTeacherSummarySerializer(data).data)


class StudentDeliveryAPIView(APIView):
    permission_classes = (IsAuthenticated, IsStudentRole)

    def get_assignment(self, assignment_id, *, nested=False):
        queryset = StudentAssessmentAssignment.objects.filter(
            student=self.request.user,
        ).select_related("assessment")
        if nested:
            queryset = queryset.prefetch_related(
                "assessment__questions__choices",
            )
        return get_object_or_404(queryset, pk=assignment_id)


class StudentDashboardSummaryView(StudentDeliveryAPIView):
    def get(self, request):
        return Response(StudentDashboardSummarySerializer(
            get_student_dashboard_summary(request.user),
        ).data)


class StudentAnswerReviewView(StudentDeliveryAPIView):
    """Separate, gated key surface. Existing delivery/results never carry keys."""
    http_method_names = ["get", "options"]

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    def get(self, request, assignment_id):
        from .services import official_result_is_visible, official_submission_for_assignment
        if not request.user.is_active:
            return Response({"detail": "Forbidden."}, status=403)
        discovered = self.get_assignment(assignment_id)
        # Same Assessment -> Assignment order as retake/publication services.
        # Retake grants cannot race key serialization inside this transaction.
        with transaction.atomic():
            assessment = Assessment.objects.select_for_update().get(pk=discovered.assessment_id)
            assignment = get_object_or_404(StudentAssessmentAssignment.objects.select_for_update(),
                                           pk=assignment_id, student=request.user, assessment=assessment)
            assignment.assessment = assessment
            unavailable = {"assignment_id": assignment.pk, "submission_id": None, "available": False, "questions": []}
            if (assessment.status not in ("PUBLISHED", "CLOSED", "ARCHIVED")
                    or assessment.answer_review_policy == "HIDDEN"
                    or (assessment.answer_review_policy == "AFTER_CLOSE" and assessment.status not in ("CLOSED", "ARCHIVED"))
                    or not official_result_is_visible(assignment)):
                return Response(unavailable)
            submission = official_submission_for_assignment(assignment)
            if submission is None:
                return Response(unavailable)
            rows = []
            for answer in submission.answers.select_related("question", "selected_choice").order_by("question__position", "id"):
                question = answer.question
                if question.assessment_id != assessment.pk:
                    return Response(unavailable)
                submitted = ([answer.selected_choice.text] if answer.selected_choice_id else
                             answer.enumeration_response if answer.enumeration_response is not None else
                             [answer.text_response or ""])
                correct = ([[choice.text] for choice in question.choices.filter(is_correct=True).order_by("position", "id")]
                           if question.question_type in ("MCQ", "TRUE_FALSE") else
                           [[alt.text for alt in group.alternatives.all()] for group in question.accepted_answer_groups.order_by("position", "id").prefetch_related("alternatives")]
                           if question.question_type in ("SHORT_ANSWER", "ENUMERATION") else [])
                rows.append({"question_id": question.pk, "prompt": question.prompt,
                             "submitted": submitted, "correct": correct})
            return Response({"assignment_id": assignment.pk, "submission_id": submission.pk, "available": True, "questions": rows})


class StudentAssignmentTimingView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        try:
            snapshot = get_student_assessment_timing_status(
                assignment_id,
                request.user,
            )
        except Http404:
            return _timing_not_found_response()
        return Response(StudentAssessmentTimingSerializer(snapshot).data)


class StudentStartTimedAssessmentView(StudentDeliveryAPIView):
    def post(self, request, assignment_id):
        if not isinstance(request.data, dict) or request.data:
            return Response(
                {
                    "code": ASSIGNMENT_INVALID_CODE,
                    "detail": ASSIGNMENT_INVALID_MESSAGE,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            assignment = start_timed_assessment_assignment(
                assignment_id,
                request.user,
            )
        except Http404:
            return _timing_not_found_response()
        except DjangoValidationError as exc:
            return _timing_error_response(exc)

        snapshot = build_student_assessment_timing_snapshot(
            assignment,
            is_submitted=current_submission_for_assignment(assignment)
            is not None,
        )
        return Response(StudentAssessmentTimingSerializer(snapshot).data)


class StudentAssignedAssessmentListView(StudentDeliveryAPIView):
    def get(self, request):
        # Keeps StudentAssessmentAssignment's own ordering (newest first),
        # which is what a student wants at the top of the list.
        assignments = list(
            StudentAssessmentAssignment.objects.filter(student=request.user)
            .select_related("assessment")
            .prefetch_related("attempts", "submissions")
        )
        for assignment in assignments:
            attempts = list(assignment.attempts.all())
            attempt = (
                max(attempts, key=lambda item: (item.attempt_number, item.pk))
                if attempts
                else current_assessment_attempt(assignment)
            )
            assignment.attempt_expires_at = attempt.expires_at
            submission = current_submission_for_assignment(
                assignment,
                attempt=attempt,
            )
            if submission is None and official_result_is_stable(assignment):
                submission = official_submission_for_assignment(assignment)
            assignment.is_submitted = submission is not None
            assignment.submitted_at = (
                submission.submitted_at if assignment.is_submitted else None
            )
        return Response(
            StudentAssignmentListItemSerializer(assignments, many=True).data
        )


class StudentAssignmentDetailView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        # Readable after submitting too: this view carries no answer key, so
        # reviewing what was asked reveals nothing about the score.
        assignment = self.get_assignment(assignment_id)
        attempt = current_assessment_attempt(assignment)
        if current_submission_for_assignment(
            assignment,
            attempt=attempt,
        ) is None:
            try:
                enforce_assignment_access(assignment)
            except DjangoValidationError as exc:
                return _submission_error_response(exc)
        assessment = (
            Assessment.objects.prefetch_related(
                "questions__choices",
                "questions__accepted_answer_groups__alternatives",
                "questions__rubric_criteria",
            )
            .filter(pk=assignment.assessment_id)
            .get()
        )
        return Response(
            StudentAssessmentDetailSerializer(
                assessment,
                context={
                    "attempt": attempt,
                },
            ).data
        )


class StudentDraftView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        try:
            snapshot = load_student_assessment_draft(
                assignment_id,
                request.user,
            )
        except DjangoValidationError as exc:
            return _draft_error_response(exc)
        return Response(StudentDraftSnapshotSerializer(snapshot).data)

    def put(self, request, assignment_id):
        serializer = StudentDraftWriteSerializer(data=request.data)
        if not serializer.is_valid():
            return _draft_request_error_response(serializer.errors)
        try:
            snapshot = save_student_assessment_draft(
                assignment_id,
                request.user,
                revision=serializer.validated_data["revision"],
                answers=serializer.validated_data["answers"],
            )
        except DjangoValidationError as exc:
            return _draft_error_response(exc)
        return Response(StudentDraftSnapshotSerializer(snapshot).data)


class StudentSubmitAssignmentView(StudentDeliveryAPIView):
    def post(self, request, assignment_id):
        serializer = SubmissionInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            submission = submit_assessment_answers(
                assignment_id,
                request.user,
                serializer.validated_data["answers"],
            )
        except DjangoValidationError as exc:
            return _submission_error_response(exc)
        if not assessment_results_are_visible(
            submission.assignment.assessment,
        ) or submission.status == Submission.Status.SUBMITTED:
            return Response(WithheldSubmissionReceiptSerializer(submission).data)
        # 200, not 201: the useful payload is the score, not the new row.
        return _result_response(
            official_submission_for_assignment(submission.assignment)
        )


class StudentFinalizeExpiredAssignmentView(StudentDeliveryAPIView):
    def post(self, request, assignment_id):
        if not isinstance(request.data, dict) or request.data:
            return Response(
                {
                    "code": ASSIGNMENT_INVALID_CODE,
                    "detail": ASSIGNMENT_INVALID_MESSAGE,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            submission = finalize_expired_assessment_attempt(
                assignment_id,
                request.user,
            )
        except Http404:
            return _timing_not_found_response()
        except DjangoValidationError as exc:
            code = getattr(exc, "code", None)
            details = {
                TIMED_ASSESSMENT_REQUIRED_CODE: TIMED_ASSESSMENT_REQUIRED_MESSAGE,
                ASSIGNMENT_NOT_STARTED_CODE: ASSIGNMENT_NOT_STARTED_MESSAGE,
                ASSIGNMENT_NOT_EXPIRED_CODE: ASSIGNMENT_NOT_EXPIRED_MESSAGE,
            }
            detail = details.get(code)
            if detail is None:
                return Response(
                    {
                        "code": ASSIGNMENT_INVALID_CODE,
                        "detail": ASSIGNMENT_INVALID_MESSAGE,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )
            response_status = (
                status.HTTP_409_CONFLICT
                if code == ASSIGNMENT_NOT_EXPIRED_CODE
                else status.HTTP_403_FORBIDDEN
                if code == ASSIGNMENT_NOT_STARTED_CODE
                else status.HTTP_400_BAD_REQUEST
            )
            return Response(
                {"code": code, "detail": detail},
                status=response_status,
            )

        if (
            not assessment_results_are_visible(submission.assignment.assessment)
            or submission.status == Submission.Status.SUBMITTED
        ):
            return Response(WithheldSubmissionReceiptSerializer(submission).data)
        return _result_response(
            official_submission_for_assignment(submission.assignment)
        )


class StudentResultView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        assignment = self.get_assignment(assignment_id)
        current = current_assessment_attempt(assignment)
        current_submission = current_submission_for_assignment(
            assignment,
            attempt=current,
        )
        if (
            current_submission is not None
            and current_submission.status == Submission.Status.SUBMITTED
        ):
            return Response(
                {
                    "code": RESULT_GRADING_PENDING_CODE,
                    "detail": RESULT_GRADING_PENDING_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        submission = official_submission_for_assignment(assignment)
        if submission is None or not official_result_is_stable(assignment):
            # Ownership is already proven here, so saying "not submitted yet"
            # discloses nothing the student cannot see on their own list, and
            # it stops a waiting result reading as a wrong assignment id.
            return Response(
                {
                    "code": NOT_SUBMITTED_CODE,
                    "detail": "This assessment has not been submitted yet.",
                },
                status=status.HTTP_404_NOT_FOUND,
            )
        if not official_result_is_visible(assignment):
            return Response(
                {
                    "code": RESULT_NOT_RELEASED_CODE,
                    "detail": RESULT_NOT_RELEASED_MESSAGE,
                },
                status=status.HTTP_409_CONFLICT,
            )
        return _result_response(submission)


class StudentRecommendationView(APIView):
    permission_classes = (IsAuthenticated, IsStudentRole)

    def get(self, request, assignment_id):
        recommendation = get_student_recommendation(assignment_id, request.user)
        return Response(StudentRecommendationSerializer(recommendation).data)


class TeacherDashboardSummaryView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        # Unknown parameters retain the established default behavior. Only one
        # explicit opt-in enables the new shape; never coerce falsey strings.
        supplied = request.query_params.getlist("include_activity_events")
        if supplied and supplied != ["1"]:
            return Response({"detail": "Use include_activity_events=1 once."}, status=400,
                            headers={"Cache-Control": "no-store"})
        summary = get_teacher_dashboard_summary(request.user, include_activity_events=bool(supplied))
        return Response(TeacherDashboardSummarySerializer(summary).data, headers={"Cache-Control": "no-store"})


AI_DRAFT_INVALID_REQUEST_CODE = "ai_draft.invalid_request"
AI_DRAFT_INVALID_REQUEST_MESSAGE = "This request could not be completed."
AI_DRAFT_GENERATION_UNAVAILABLE_CODE = "ai_draft.generation_unavailable"
AI_DRAFT_GENERATION_UNAVAILABLE_MESSAGE = (
    "Question generation is temporarily unavailable. Please try again."
)
DOCUMENT_DRAFT_INVALID_REQUEST_CODE = "document_generation.invalid_request"
DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE = "The document generation request is invalid."
DOCUMENT_DRAFT_INVALID_FILE_MESSAGE = "Upload one valid DOCX or PDF file."
DOCUMENT_DRAFT_INVALID_RESPONSE_CODE = "document_generation.invalid_response"
DOCUMENT_DRAFT_INVALID_RESPONSE_MESSAGE = (
    "The question generator returned an invalid response. Please try again."
)

# Fixed, safe code/message pairs for a generate-request field failure. Only
# one pair is ever returned per request — the first field below (in this
# priority order) that has an error — so the client always receives exactly
# one safe {code, detail} body, never a raw per-field validation dict.
GENERATE_FIELD_ERROR_DETAILS = {
    "topic": ("ai_draft.invalid_topic", "Enter a topic from 1 to 200 characters."),
    "learner_level": (
        "ai_draft.invalid_learner_level",
        "Learner level must be 80 characters or fewer.",
    ),
    "skill_id": (AI_DRAFT_INVALID_SKILL_CODE, AI_DRAFT_INVALID_SKILL_MESSAGE),
    "difficulty": (
        "ai_draft.invalid_difficulty",
        "Select easy, medium, or hard difficulty.",
    ),
    "count": (
        "ai_draft.invalid_count",
        "Select a draft count from 1 to 3.",
    ),
    "non_field_errors": (AI_DRAFT_INVALID_REQUEST_CODE, AI_DRAFT_INVALID_REQUEST_MESSAGE),
}
GENERATE_FIELD_ERROR_PRIORITY = (
    "topic",
    "learner_level",
    "skill_id",
    "difficulty",
    "count",
    "non_field_errors",
)

DOCUMENT_GENERATE_FIELD_ERROR_DETAILS = {
    "file": (ERROR_INVALID_FILE, DOCUMENT_DRAFT_INVALID_FILE_MESSAGE),
    "skill_id": (AI_DRAFT_INVALID_SKILL_CODE, AI_DRAFT_INVALID_SKILL_MESSAGE),
    "difficulty": (
        "ai_draft.invalid_difficulty",
        "Select easy, medium, or hard difficulty.",
    ),
    "count": (
        "ai_draft.invalid_count",
        "Select a draft count from 1 to 3.",
    ),
    "non_field_errors": (
        DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
        DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
    ),
}
DOCUMENT_GENERATE_FIELD_ERROR_PRIORITY = (
    "file",
    "skill_id",
    "difficulty",
    "count",
    "non_field_errors",
)

_DOCUMENT_UPLOAD_TYPES = {
    ".docx": (
        DOCUMENT_TYPE_DOCX,
        frozenset(
            {
                "application/vnd.openxmlformats-officedocument."
                "wordprocessingml.document",
                "application/octet-stream",
            }
        ),
    ),
    ".pdf": (
        DOCUMENT_TYPE_PDF,
        frozenset({"application/pdf", "application/octet-stream"}),
    ),
}

# Same convention for the approve-request field failures.
APPROVE_FIELD_ERROR_DETAILS = {
    "draft_id": (AI_DRAFT_INVALID_REQUEST_CODE, AI_DRAFT_INVALID_REQUEST_MESSAGE),
    "prompt": (
        "ai_draft.invalid_approval_content",
        "Enter a question prompt from 1 to 500 characters.",
    ),
    "points": (
        "ai_draft.invalid_approval_content",
        "Points must be a whole number from 1 to 100.",
    ),
    "skill_id": (AI_DRAFT_INVALID_SKILL_CODE, AI_DRAFT_INVALID_SKILL_MESSAGE),
    "choices": (
        "ai_draft.invalid_approval_content",
        (
            "Provide exactly four choices with exactly one correct answer "
            "and no duplicates."
        ),
    ),
    "non_field_errors": (AI_DRAFT_INVALID_REQUEST_CODE, AI_DRAFT_INVALID_REQUEST_MESSAGE),
}
APPROVE_FIELD_ERROR_PRIORITY = (
    "draft_id",
    "prompt",
    "points",
    "skill_id",
    "choices",
    "non_field_errors",
)

AI_DRAFT_ERROR_DETAILS = {
    AI_DRAFT_INVALID_SKILL_CODE: AI_DRAFT_INVALID_SKILL_MESSAGE,
    AI_DRAFT_INCOMPATIBLE_SKILL_CODE: AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE,
    AI_DRAFT_CONFLICT_CODE: AI_DRAFT_CONFLICT_MESSAGE,
}
AI_DRAFT_CONFLICT_CODES = {AI_DRAFT_CONFLICT_CODE}


def _first_field_error(errors, *, details, priority):
    for field in priority:
        if field in errors:
            return details[field]
    return AI_DRAFT_INVALID_REQUEST_CODE, AI_DRAFT_INVALID_REQUEST_MESSAGE


def _document_generation_error(
    code,
    detail,
    response_status=status.HTTP_400_BAD_REQUEST,
):
    return Response({"code": code, "detail": detail}, status=response_status)


def _document_multipart_payload(request):
    allowed_fields = DocumentQuestionDraftGenerateRequestSerializer.ALLOWED_FIELDS
    keys = set(request.data.keys()) | set(request.FILES.keys())
    if keys - allowed_fields:
        return None, _document_generation_error(
            DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
            DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
        )

    file_values = request.FILES.getlist("file")
    all_file_values = request.data.getlist("file")
    if len(file_values) != 1 or len(all_file_values) != 1:
        return None, _document_generation_error(
            ERROR_INVALID_FILE,
            DOCUMENT_DRAFT_INVALID_FILE_MESSAGE,
        )

    scalar_values = {}
    for field in ("skill_id", "difficulty", "count", "question_type"):
        if field in request.FILES:
            return None, _document_generation_error(
                DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
                DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
            )
        values = request.data.getlist(field)
        if len(values) > 1:
            return None, _document_generation_error(
                DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
                DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
            )
        if values:
            scalar_values[field] = values[0]

    return {"file": file_values[0], **scalar_values}, None


def _document_upload_type(upload):
    extension = Path(upload.name or "").suffix.casefold()
    configuration = _DOCUMENT_UPLOAD_TYPES.get(extension)
    if configuration is None:
        return None, _document_generation_error(
            ERROR_UNSUPPORTED_TYPE,
            "This document type is not supported.",
        )

    document_type, allowed_mime_types = configuration
    mime_type = (upload.content_type or "").split(";", 1)[0].strip().casefold()
    if mime_type not in allowed_mime_types:
        return None, _document_generation_error(
            ERROR_INVALID_FILE,
            DOCUMENT_DRAFT_INVALID_FILE_MESSAGE,
        )
    if isinstance(upload.size, int) and upload.size > MAX_DOCUMENT_BYTES:
        return None, _document_generation_error(
            ERROR_TOO_LARGE,
            "The document must be 4 MiB or smaller.",
        )
    return document_type, None


def _assessment_curriculum_context(assessment, skill):
    offering = assessment.curriculum_subject
    if offering is None:
        return None
    context = {
        "framework_code": offering.framework.code,
        "subject": offering.subject.name,
        "grade_level": offering.grade_level.name,
        "skill": skill.name,
    }
    if offering.course_type:
        context["course_type"] = offering.course_type
    if offering.track:
        context["track"] = offering.track
    if offering.cluster:
        context["cluster"] = offering.cluster
    return context


def _ai_draft_error_response(exc):
    """Turn an AI-draft-approval ValidationError into a safe machine-readable error.

    Same convention as ``_assignment_error_response``/``_recommendation_error_response``:
    only ``exc.code`` is read and looked up in the fixed ``AI_DRAFT_ERROR_DETAILS``
    table, so no raw model/field message can ever reach the response body.
    """
    code = getattr(exc, "code", None)
    if code not in AI_DRAFT_ERROR_DETAILS:
        code = AI_DRAFT_INVALID_REQUEST_CODE
    detail = AI_DRAFT_ERROR_DETAILS.get(code, AI_DRAFT_INVALID_REQUEST_MESSAGE)
    payload = {"code": code, "detail": detail}
    if code in AI_DRAFT_CONFLICT_CODES:
        return Response(payload, status=status.HTTP_409_CONFLICT)
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


def _generation_admission_error(exc):
    response = Response(exc.payload, status=exc.status)
    if exc.retry_after is not None:
        response["Retry-After"] = str(exc.retry_after)
    return response


class AiQuestionDraftAPIView(AuthoringAPIView):
    """Base for the AI question-draft endpoints.

    Teacher-only, unlike every other authoring endpoint in this module
    (which also allows ADMIN via ``IsTeacherOrAdmin``): the approved product
    contract for this feature explicitly restricts it to the TEACHER role,
    so ADMIN receives 403 here even though ADMIN may otherwise author
    assessments. Still reuses ``AuthoringAPIView.get_assessment`` for the
    owned-DRAFT lookup, so ownership/status scoping and the generic 404 for
    a cross-owner, nonexistent, or non-DRAFT assessment stay identical to
    every other authoring endpoint.
    """

    permission_classes = (IsAuthenticated, IsTeacherRole)


class AiQuestionDraftGenerateView(AiQuestionDraftAPIView):
    def post(self, request, assessment_id):
        if not request.user.is_active:
            raise PermissionDenied()
        # Owned-DRAFT scoping happens first, the same order every other
        # authoring endpoint already uses.
        assessment = self.get_assessment(assessment_id)

        serializer = AiQuestionDraftGenerateRequestSerializer(data=request.data)
        if not serializer.is_valid():
            code, detail = _first_field_error(
                serializer.errors,
                details=GENERATE_FIELD_ERROR_DETAILS,
                priority=GENERATE_FIELD_ERROR_PRIORITY,
            )
            return Response(
                {"code": code, "detail": detail},
                status=status.HTTP_400_BAD_REQUEST,
            )
        data = serializer.validated_data

        skill = Skill.objects.get(pk=data["skill_id"])
        if not skill_is_compatible_with_assessment(assessment, skill):
            return Response(
                {
                    "code": AI_DRAFT_INCOMPATIBLE_SKILL_CODE,
                    "detail": AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE,
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        skill_code = skill_code_for(skill.name)

        curriculum_context = _assessment_curriculum_context(assessment, skill)

        try:
            with generation_request_guard(request.user.pk, assessment.pk, "topic"):
                drafts, source, fallback_reason = generate_question_drafts(
                    topic=data["topic"],
                    learner_level=data["learner_level"],
                    skill_name=skill.name,
                    skill_code=skill_code,
                    difficulty=data["difficulty"],
                    count=data["count"],
                    curriculum_context=curriculum_context,
                    teacher_id=request.user.pk,
                )
        except GenerationRequestRejected as exc:
            return _generation_admission_error(exc)
        except AiQuestionDraftGenerationError:
            return Response(
                {
                    "code": AI_DRAFT_GENERATION_UNAVAILABLE_CODE,
                    "detail": AI_DRAFT_GENERATION_UNAVAILABLE_MESSAGE,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        payload = {
            "source": source,
            "fallback_reason": fallback_reason,
            "drafts": [
                {
                    "draft_id": str(uuid.uuid4()),
                    **({"thinking_level": draft["thinking_level"]} if source != "RULE_BASED" and draft.get("thinking_level") else {}),
                    "prompt": draft["prompt"],
                    "points": 1,
                    "explanation": draft["explanation"],
                    "difficulty": data["difficulty"],
                    "skill": {
                        "id": skill.id,
                        "code": skill_code,
                        "name": skill.name,
                    },
                    "choices": draft["choices"],
                }
                for draft in drafts
            ],
        }
        return Response(AiQuestionDraftGenerateResponseSerializer(payload).data)


class DocumentQuestionDraftGenerateView(AiQuestionDraftAPIView):
    parser_classes = (MultiPartParser,)

    def post(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id)

        content_type = (request.content_type or "").split(";", 1)[0].strip().casefold()
        if content_type != "multipart/form-data":
            return _document_generation_error(
                DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
                DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
            )
        try:
            payload, contract_error = _document_multipart_payload(request)
        except ParseError:
            return _document_generation_error(
                DOCUMENT_DRAFT_INVALID_REQUEST_CODE,
                DOCUMENT_DRAFT_INVALID_REQUEST_MESSAGE,
            )
        if contract_error is not None:
            return contract_error

        serializer = DocumentQuestionDraftGenerateRequestSerializer(data=payload)
        if not serializer.is_valid():
            code, detail = _first_field_error(
                serializer.errors,
                details=DOCUMENT_GENERATE_FIELD_ERROR_DETAILS,
                priority=DOCUMENT_GENERATE_FIELD_ERROR_PRIORITY,
            )
            return _document_generation_error(code, detail)
        data = serializer.validated_data

        skill = Skill.objects.get(pk=data["skill_id"])
        if not skill_is_compatible_with_assessment(assessment, skill):
            return _document_generation_error(
                AI_DRAFT_INCOMPATIBLE_SKILL_CODE,
                AI_DRAFT_INCOMPATIBLE_SKILL_MESSAGE,
            )

        document_type, metadata_error = _document_upload_type(data["file"])
        if metadata_error is not None:
            return metadata_error

        try:
            document = validate_and_extract_document(
                data["file"],
                document_type=document_type,
            )
        except DocumentExtractionError as exc:
            return _document_generation_error(exc.code, exc.detail)

        curriculum_context = _assessment_curriculum_context(assessment, skill)
        offering = assessment.curriculum_subject
        subject = offering.subject.name if offering is not None else assessment.subject
        grade_level = (
            offering.grade_level.name if offering is not None else assessment.grade_level
        )
        skill_code = skill_code_for(skill.name)
        try:
            with generation_request_guard(
                request.user.pk, assessment.pk, "document",
                flow="document" if data["question_type"] == "MCQ" else "typed-document",
            ):
                batch = generate_document_question_draft_batch(
                    document,
                    **({"question_type": data["question_type"]} if data["question_type"] != "MCQ" else {}),
                    skill_name=skill.name,
                    skill_code=skill_code,
                    difficulty=data["difficulty"],
                    count=data["count"],
                    subject=subject,
                    grade_level=grade_level,
                    curriculum_context=curriculum_context,
                )
        except GenerationRequestRejected as exc:
            return _generation_admission_error(exc)
        except DocumentQuestionDraftGenerationError as exc:
            if exc.reason in PROVIDER_INVALID_REASONS:
                return _document_generation_error(
                    DOCUMENT_DRAFT_INVALID_RESPONSE_CODE,
                    DOCUMENT_DRAFT_INVALID_RESPONSE_MESSAGE,
                    status.HTTP_502_BAD_GATEWAY,
                )
            return _document_generation_error(
                AI_DRAFT_GENERATION_UNAVAILABLE_CODE,
                AI_DRAFT_GENERATION_UNAVAILABLE_MESSAGE,
                status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        response_payload = {
            "source": batch.source.value,
            "fallback_reason": None,
            "drafts": [
                {
                    "draft_id": str(uuid.uuid4()),
                    **({"thinking_level": draft["thinking_level"]} if draft.get("thinking_level") else {}),
                    "prompt": draft["prompt"],
                    "points": 1,
                    "explanation": draft["explanation"],
                    "difficulty": data["difficulty"],
                    "skill": {
                        "id": skill.id,
                        "code": skill_code,
                        "name": skill.name,
                    },
                    "choices": draft["choices"],
                }
                for draft in batch.drafts
            ],
        }
        for rendered, draft in zip(response_payload["drafts"], batch.drafts):
            if "question_data" in draft:
                rendered.update(question_data=draft["question_data"], source_quote=draft["source_quote"])
        return Response(
            AiQuestionDraftGenerateResponseSerializer(response_payload).data
        )


class AiQuestionDraftApproveView(AiQuestionDraftAPIView):
    def post(self, request, assessment_id):
        serializer = AiQuestionDraftApproveRequestSerializer(data=request.data)
        if not serializer.is_valid():
            code, detail = _first_field_error(
                serializer.errors,
                details=APPROVE_FIELD_ERROR_DETAILS,
                priority=APPROVE_FIELD_ERROR_PRIORITY,
            )
            return Response(
                {"code": code, "detail": detail},
                status=status.HTTP_400_BAD_REQUEST,
            )
        data = serializer.validated_data

        try:
            question = approve_ai_question_draft(
                assessment_id,
                request.user,
                prompt=data["prompt"],
                points=data["points"],
                skill_id=data["skill_id"],
                choices=data["choices"],
                **({"question_data": data["question_data"]} if "question_data" in data else {}),
            )
        except DjangoValidationError as exc:
            return _ai_draft_error_response(exc)
        return Response(
            QuestionReadSerializer(question).data,
            status=status.HTTP_201_CREATED,
        )


class AiQuestionBatchApproveView(AiQuestionDraftAPIView):
    http_method_names = ("post", "options")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "private, no-store"
        return response

    def post(self, request, assessment_id):
        # Match authoring privacy: unauthorized/non-DRAFT identities are 404.
        self.get_assessment(assessment_id)
        serializer = AiQuestionBatchApproveRequestSerializer(data=request.data)
        if not serializer.is_valid():
            exc = AiQuestionBatchApprovalError("ai_batch.invalid_request")
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        try:
            snapshot, created = approve_ai_question_batch(
                assessment_id, request.user, **serializer.validated_data,
            )
        except AiQuestionBatchApprovalError as exc:
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        # Snapshot already uses the whitelisted QuestionReadSerializer contract.
        return Response(snapshot, status=201 if created else 200)


def _class_analytics_invalid_request():
    return Response(
        {
            "code": "class_analytics.invalid_request",
            "detail": "Provide a teaching class and valid pagination parameters.",
        },
        status=status.HTTP_400_BAD_REQUEST,
    )


class TeacherClassAnalyticsAPIView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherRole)
    http_method_names = ("get", "options")

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


class TeacherClassAnalyticsContextsView(TeacherClassAnalyticsAPIView):
    def get(self, request):
        query = request.query_params
        if set(query) - {"teaching_class_id", "page", "page_size"} or "teaching_class_id" not in query:
            return _class_analytics_invalid_request()
        values = {"page": 1, "page_size": 25}
        for key in ("teaching_class_id", "page", "page_size"):
            supplied = query.getlist(key)
            if not supplied:
                continue
            raw = supplied[0]
            if len(supplied) != 1 or not raw or len(raw) > 16 or not raw.isascii() or not raw.isdecimal():
                return _class_analytics_invalid_request()
            value = int(raw)
            if not 1 <= value <= 9007199254740991 or (key == "page_size" and value > 50):
                return _class_analytics_invalid_request()
            values[key] = value
        data = list_teacher_class_analytics_contexts(request.user, **values)
        return Response(ClassAnalyticsContextPageSerializer(data).data)


class TeacherClassSkillPerformanceView(TeacherClassAnalyticsAPIView):
    def get(self, request, context_id):
        if request.query_params:
            return _class_analytics_invalid_request()
        try:
            data = get_teacher_class_skill_performance(request.user, context_id)
        except ClassAnalyticsError as exc:
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        return Response(ClassSkillPerformanceSerializer(data).data)


class TeacherClassSkillHistoryView(TeacherClassAnalyticsAPIView):
    def get(self, request):
        query = request.query_params
        if set(query) - {"teaching_class_id", "skill_id", "page", "page_size"} or not {"teaching_class_id", "skill_id"} <= set(query):
            return _class_analytics_invalid_request()
        values = {"page": 1, "page_size": 25}
        for key in ("teaching_class_id", "skill_id", "page", "page_size"):
            supplied = query.getlist(key)
            if not supplied:
                continue
            raw = supplied[0]
            if len(supplied) != 1 or not raw or len(raw) > 16 or not raw.isascii() or not raw.isdecimal():
                return _class_analytics_invalid_request()
            value = int(raw)
            if not 1 <= value <= 9007199254740991 or (key == "page_size" and value > 50):
                return _class_analytics_invalid_request()
            values[key] = value
        try:
            data = get_teacher_class_skill_history(request.user, **values)
        except ClassAnalyticsError as exc:
            return Response({"code": exc.code, "detail": exc.detail}, status=exc.status)
        return Response(ClassSkillHistorySerializer(data).data)
