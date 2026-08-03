from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import Submission


class TeacherDashboardSummaryViewTests(APITestCase):
    """Milestone 2I: owner-scoped teacher/admin dashboard summary counts."""

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="dashboard-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="dashboard-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="dashboard-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="dashboard-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.admin = user_model.objects.create_user(
            username="dashboard-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.url = reverse("assessments:dashboard-summary")

    def _make_scored_assessment(self, *, owner, title):
        assessment = Assessment.objects.create(
            created_by=owner,
            title=title,
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        question = Question.objects.create(
            assessment=assessment, prompt="Q", position=1, points=1,
        )
        correct = Choice.objects.create(
            question=question, text="Right", position=1, is_correct=True,
        )
        Choice.objects.create(
            question=question, text="Wrong", position=2, is_correct=False,
        )
        skill = Skill.objects.create(name=f"Skill for {title}")
        QuestionSkill.objects.create(question=question, skill=skill)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=self.student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=correct,
            is_correct=True,
            points_awarded=1,
        )
        return assessment, assignment, submission

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_forbidden_for_student(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_forbidden_for_parent(self):
        self.client.force_authenticate(user=self.parent)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_all_zero_counts_for_teacher_with_no_data(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "assessments_total": 0,
                "assessments_draft": 0,
                "assessments_published": 0,
                "assignments_total": 0,
                "submissions_total": 0,
                "recommendations_pending": 0,
            },
        )

    def test_counts_reflect_owned_data_only(self):
        # One draft (no assignment) and one published+submitted assessment
        # for the target teacher.
        Assessment.objects.create(
            created_by=self.teacher,
            title="Draft assessment",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        _assessment, _assignment, submission = self._make_scored_assessment(
            owner=self.teacher, title="Scored assessment",
        )
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
        )

        # Data owned by a different teacher must never be counted.
        self._make_scored_assessment(
            owner=self.other_teacher, title="Other teacher's assessment",
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "assessments_total": 2,
                "assessments_draft": 1,
                "assessments_published": 1,
                "assignments_total": 1,
                "submissions_total": 1,
                "recommendations_pending": 1,
            },
        )

    def test_approved_recommendation_is_not_counted_as_pending(self):
        _assessment, _assignment, submission = self._make_scored_assessment(
            owner=self.teacher, title="Approved recommendation assessment",
        )
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
            final_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["recommendations_pending"], 0)

    def test_rejected_recommendation_is_not_counted_as_pending(self):
        _assessment, _assignment, submission = self._make_scored_assessment(
            owner=self.teacher, title="Rejected recommendation assessment",
        )
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.REJECTED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["recommendations_pending"], 0)

    def test_admin_sees_only_personally_owned_counts(self):
        # The admin's own data: one draft and one published+submitted
        # assessment with a pending recommendation.
        Assessment.objects.create(
            created_by=self.admin,
            title="Admin's draft assessment",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        _assessment, _assignment, admin_submission = self._make_scored_assessment(
            owner=self.admin, title="Admin's scored assessment",
        )
        ResultRecommendation.objects.create(
            submission=admin_submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
        )

        # A different creator's data (assessments, assignments, submissions,
        # and a recommendation) must never be visible to the admin.
        _other_assessment, _other_assignment, other_submission = (
            self._make_scored_assessment(
                owner=self.other_teacher, title="Other creator's assessment",
            )
        )
        ResultRecommendation.objects.create(
            submission=other_submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={
                "summary": "Solid work.",
                "strengths": [],
                "focus_areas": [],
                "recommended_actions": ["Keep practicing."],
            },
        )

        self.client.force_authenticate(user=self.admin)
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "assessments_total": 2,
                "assessments_draft": 1,
                "assessments_published": 1,
                "assignments_total": 1,
                "submissions_total": 1,
                "recommendations_pending": 1,
            },
        )
