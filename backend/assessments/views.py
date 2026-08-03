from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from django.db import transaction
from django.db.models import Count
from django.db.models import Exists
from django.db.models import IntegerField
from django.db.models import OuterRef
from django.db.models import Sum
from django.db.models import Value
from django.db.models.functions import Coalesce
from django.shortcuts import get_object_or_404
from rest_framework import serializers
from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsStudentRole
from accounts.permissions import IsTeacherOrAdmin

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .models import Submission
from .serializers import AssessmentDetailSerializer
from .serializers import AssessmentListSerializer
from .serializers import AssessmentWriteSerializer
from .serializers import ChoiceReadSerializer
from .serializers import ChoiceWriteSerializer
from .serializers import QuestionReadSerializer
from .serializers import QuestionWriteSerializer
from .serializers import AssignableAssessmentSerializer
from .serializers import AssignStudentInputSerializer
from .serializers import RecommendationActionSerializer
from .serializers import StudentAssessmentDetailSerializer
from .serializers import StudentAssignmentListItemSerializer
from .serializers import StudentRecommendationSerializer
from .serializers import SubmissionInputSerializer
from .serializers import SubmissionResultSerializer
from .serializers import TeacherAssignmentListItemSerializer
from .serializers import TeacherDashboardSummarySerializer
from .serializers import TeacherRecommendationSerializer
from .serializers import TeacherResultDetailSerializer
from .serializers import TeacherResultListItemSerializer
from .recommendation_content import RecommendationContentError
from .recommendation_content import validate_recommendation_content
from .services import ASSESSMENT_NOT_PUBLISHED_CODE
from .services import ASSESSMENT_NOT_PUBLISHED_MESSAGE
from .services import ASSIGNMENT_ALREADY_EXISTS_CODE
from .services import ASSIGNMENT_ALREADY_EXISTS_MESSAGE
from .services import ASSIGNMENT_HAS_SUBMISSION_CODE
from .services import ASSIGNMENT_HAS_SUBMISSION_MESSAGE
from .services import ASSIGNMENT_INVALID_CODE
from .services import ASSIGNMENT_INVALID_MESSAGE
from .services import STUDENT_INELIGIBLE_CODE
from .services import STUDENT_INELIGIBLE_MESSAGE
from .services import RECOMMENDATION_ALREADY_EXISTS_CODE
from .services import RECOMMENDATION_ALREADY_EXISTS_MESSAGE
from .services import RECOMMENDATION_INVALID_TRANSITION_CODE
from .services import RECOMMENDATION_INVALID_TRANSITION_MESSAGE
from .services import approve_recommendation
from .services import assign_student
from .services import compute_skill_breakdown
from .services import generate_recommendation
from .services import get_recommendation
from .services import get_student_recommendation
from .services import get_teacher_dashboard_summary
from .services import get_teacher_result
from .services import list_assignable_assessments
from .services import list_teacher_assignments
from .services import list_teacher_results
from .services import publish_assessment
from .services import reject_recommendation
from .services import submit_assessment_answers
from .services import unassign_student
from .services import validate_assessment_structure


SAFE_CONFLICT_MESSAGE = "The request conflicts with existing assessment data."
SUBMISSION_CONFLICT_CODE = "submission.already_submitted"
GENERIC_ANSWER_ERROR_CODE = "answers.invalid"
NOT_SUBMITTED_CODE = "submission.not_found"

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
}
RECOMMENDATION_CONFLICT_CODES = {
    RECOMMENDATION_ALREADY_EXISTS_CODE,
    RECOMMENDATION_INVALID_TRANSITION_CODE,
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

    def get_assessment(self, assessment_id, *, nested=False):
        queryset = _owned_drafts(self.request.user).select_related(
            "created_by"
        )
        if nested:
            queryset = queryset.prefetch_related(
                "questions__choices",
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


class AssessmentDetailView(AuthoringAPIView):
    def get(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id, nested=True)
        return Response(AssessmentDetailSerializer(assessment).data)

    def put(self, request, assessment_id):
        return self._update(request, assessment_id, partial=False)

    def patch(self, request, assessment_id):
        return self._update(request, assessment_id, partial=True)

    def _update(self, request, assessment_id, *, partial):
        assessment = self.get_assessment(assessment_id)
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
            )
        except DjangoValidationError as exc:
            return _assignment_error_response(exc)

        assignment = (
            StudentAssessmentAssignment.objects.select_related("student")
            .annotate(
                is_submitted=Exists(
                    Submission.objects.filter(assignment=OuterRef("pk")),
                ),
            )
            .get(pk=assignment.pk)
        )
        return Response(
            TeacherAssignmentListItemSerializer(assignment).data,
            status=status.HTTP_201_CREATED,
        )


class TeacherAssignmentDetailView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def delete(self, request, assessment_id, assignment_id):
        try:
            unassign_student(assessment_id, request.user, assignment_id)
        except DjangoValidationError as exc:
            return _assignment_error_response(exc)
        return Response(status=status.HTTP_204_NO_CONTENT)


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
            context={"skill_breakdown": compute_skill_breakdown(submission)},
        )
        return Response(serializer.data)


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
        serializer = RecommendationActionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        action = serializer.validated_data["action"]

        if action == "reject":
            try:
                recommendation = reject_recommendation(
                    assessment_id,
                    assignment_id,
                    request.user,
                )
            except DjangoValidationError as exc:
                return _recommendation_error_response(exc)
            return Response(TeacherRecommendationSerializer(recommendation).data)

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

        try:
            recommendation = approve_recommendation(
                assessment_id,
                assignment_id,
                request.user,
                content=content,
            )
        except DjangoValidationError as exc:
            return _recommendation_error_response(exc)
        return Response(TeacherRecommendationSerializer(recommendation).data)


class QuestionListCreateView(AuthoringAPIView):
    def get(self, request, assessment_id):
        assessment = self.get_assessment(assessment_id)
        questions = assessment.questions.prefetch_related(
            "choices",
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
        question = Question.objects.prefetch_related("choices", "skills").get(
            pk=question.pk
        )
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
    return Response(payload, status=status.HTTP_400_BAD_REQUEST)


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


class StudentAssignedAssessmentListView(StudentDeliveryAPIView):
    def get(self, request):
        # Keeps StudentAssessmentAssignment's own ordering (newest first),
        # which is what a student wants at the top of the list.
        assignments = (
            StudentAssessmentAssignment.objects.filter(student=request.user)
            .select_related("assessment")
            .annotate(
                is_submitted=Exists(
                    Submission.objects.filter(assignment=OuterRef("pk")),
                ),
            )
        )
        return Response(
            StudentAssignmentListItemSerializer(assignments, many=True).data
        )


class StudentAssignmentDetailView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        # Readable after submitting too: this view carries no answer key, so
        # reviewing what was asked reveals nothing about the score.
        assignment = self.get_assignment(assignment_id, nested=True)
        return Response(
            StudentAssessmentDetailSerializer(assignment.assessment).data
        )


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
        # 200, not 201: the useful payload is the score, not the new row.
        return _result_response(submission)


class StudentResultView(StudentDeliveryAPIView):
    def get(self, request, assignment_id):
        assignment = self.get_assignment(assignment_id)
        submission = (
            Submission.objects.select_related("assignment__assessment")
            .filter(assignment=assignment)
            .first()
        )
        if submission is None:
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
        return _result_response(submission)


class StudentRecommendationView(APIView):
    permission_classes = (IsAuthenticated, IsStudentRole)

    def get(self, request, assignment_id):
        recommendation = get_student_recommendation(assignment_id, request.user)
        return Response(StudentRecommendationSerializer(recommendation).data)


class TeacherDashboardSummaryView(APIView):
    permission_classes = (IsAuthenticated, IsTeacherOrAdmin)

    def get(self, request):
        summary = get_teacher_dashboard_summary(request.user)
        return Response(TeacherDashboardSummarySerializer(summary).data)
