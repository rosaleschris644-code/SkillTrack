import json

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import StudentAssessmentAssignment
from .models import Submission
from .models import StudentAnswer


class TeacherResultsAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="results-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="other-results-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="results-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="results-student",
            password="test-password",
            role=user_model.Role.STUDENT,
            email="results-student@example.test",
            first_name="Jane",
            last_name="Doe",
        )
        cls.other_student = user_model.objects.create_user(
            username="results-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="results-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def make_assessment(self, *, owner=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Results API Assessment",
            "subject": "Mathematics",
            "status": Assessment.Status.PUBLISHED,
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def add_question(self, assessment, *, points=1, skill_name="Addition"):
        question = Question.objects.create(
            assessment=assessment,
            prompt="What is 1 + 1?",
            position=assessment.questions.count() + 1,
            points=points,
        )
        correct = Choice.objects.create(
            question=question, text="Two", position=1, is_correct=True,
        )
        Choice.objects.create(
            question=question, text="Three", position=2, is_correct=False,
        )
        skill, _ = Skill.objects.get_or_create(name=skill_name)
        QuestionSkill.objects.create(question=question, skill=skill)
        return question, correct

    def submit(self, assessment, student, *, correct=True):
        question, correct_choice = self.add_question(assessment)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=question.points if correct else 0,
            total_points=question.points,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=correct_choice,
            is_correct=correct,
            points_awarded=question.points if correct else 0,
        )
        return assignment, submission

    def list_url(self, assessment_id):
        return reverse(
            "assessments:teacher-result-list",
            kwargs={"assessment_id": assessment_id},
        )

    def detail_url(self, assessment_id, assignment_id):
        return reverse(
            "assessments:teacher-result-detail",
            kwargs={
                "assessment_id": assessment_id,
                "assignment_id": assignment_id,
            },
        )

    # 1. Teacher lists own submitted results.
    def test_teacher_lists_own_submitted_results(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        row = response.data[0]
        self.assertEqual(
            set(row.keys()),
            {
                "assignment_id",
                "submission_id",
                "assessment_id",
                "assessment_title",
                "student_id",
                "student_username",
                "student_first_name",
                "student_last_name",
                "status",
                "submitted_at",
                "earned_points",
                "total_points",
                "percentage",
                "attempt_number",
                "is_official",
                "grading_pending",
            },
        )
        self.assertEqual(row["assignment_id"], assignment.pk)
        self.assertEqual(row["submission_id"], submission.pk)
        self.assertEqual(row["attempt_number"], 1)
        self.assertTrue(row["is_official"])
        self.assertFalse(row["grading_pending"])
        self.assertEqual(row["assessment_id"], assessment.pk)
        self.assertEqual(row["assessment_title"], assessment.title)
        self.assertEqual(row["student_id"], self.student.pk)
        self.assertEqual(row["student_username"], self.student.username)
        self.assertEqual(row["student_first_name"], self.student.first_name)
        self.assertEqual(row["student_last_name"], self.student.last_name)
        self.assertEqual(row["status"], Submission.Status.SCORED)
        self.assertEqual(row["earned_points"], 1)
        self.assertEqual(row["total_points"], 1)
        self.assertEqual(row["percentage"], 100)

    # 2. Admin lists own submitted results.
    def test_admin_lists_own_submitted_results(self):
        assessment = self.make_assessment(owner=self.admin_user)
        self.submit(assessment, self.student)
        self.authenticate(self.admin_user)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    # 3. List excludes unsubmitted assignments.
    def test_list_excludes_unsubmitted_assignments(self):
        assessment = self.make_assessment()
        StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    # 4. Empty list returns 200 [].
    def test_empty_list_returns_200(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    # 5. Newest-submission-first deterministic ordering.
    def test_list_orders_newest_submission_first(self):
        assessment = self.make_assessment()
        first_assignment, first_submission = self.submit(assessment, self.student)
        second_assignment, second_submission = self.submit(
            assessment, self.other_student,
        )
        # auto_now_add prevents setting submitted_at on create(); force
        # distinct, known timestamps via a queryset update afterward so the
        # ordering assertion does not depend on real-clock timing.
        Submission.objects.filter(pk=first_submission.pk).update(
            submitted_at="2026-01-01T00:00:00Z",
        )
        Submission.objects.filter(pk=second_submission.pk).update(
            submitted_at="2026-01-02T00:00:00Z",
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        assignment_ids = [row["assignment_id"] for row in response.data]
        self.assertEqual(
            assignment_ids,
            [second_assignment.pk, first_assignment.pk],
        )

    def test_list_ties_break_on_assignment_id_descending(self):
        assessment = self.make_assessment()
        first_assignment, first_submission = self.submit(assessment, self.student)
        second_assignment, second_submission = self.submit(
            assessment, self.other_student,
        )
        same_timestamp = "2026-01-01T00:00:00Z"
        Submission.objects.filter(pk=first_submission.pk).update(
            submitted_at=same_timestamp,
        )
        Submission.objects.filter(pk=second_submission.pk).update(
            submitted_at=same_timestamp,
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(assessment.pk))

        assignment_ids = [row["assignment_id"] for row in response.data]
        self.assertEqual(
            assignment_ids,
            sorted([first_assignment.pk, second_assignment.pk], reverse=True),
        )

    # 6, 7, 8, 9. Teacher views own result detail; score, percentage, and
    # skill breakdown match the backend's own calculations.
    def test_teacher_views_own_result_detail(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data.keys()),
            {
                "id",
                "assignment_id",
                "assessment_id",
                "assessment_title",
                "student_id",
                "student_username",
                "student_first_name",
                "student_last_name",
                "status",
                "submitted_at",
                "earned_points",
                "total_points",
                "percentage",
                "skill_breakdown",
                "attempt_number",
                "is_official",
                "grading_pending",
                "pending_answers",
                "graded_essays",
            },
        )
        self.assertEqual(response.data["graded_essays"], [])
        self.assertEqual(response.data["id"], submission.pk)
        self.assertEqual(response.data["assignment_id"], assignment.pk)
        self.assertEqual(response.data["assessment_id"], assessment.pk)
        self.assertEqual(response.data["assessment_title"], assessment.title)
        self.assertEqual(response.data["student_id"], self.student.pk)
        self.assertEqual(response.data["student_username"], self.student.username)
        self.assertEqual(
            response.data["student_first_name"], self.student.first_name,
        )
        self.assertEqual(
            response.data["student_last_name"], self.student.last_name,
        )
        self.assertEqual(
            response.data["earned_points"], submission.earned_points,
        )
        self.assertEqual(response.data["total_points"], submission.total_points)
        self.assertEqual(response.data["percentage"], 100)
        self.assertFalse(response.data["grading_pending"])
        self.assertEqual(response.data["pending_answers"], [])

        breakdown = response.data["skill_breakdown"]
        self.assertEqual(len(breakdown), 1)
        self.assertEqual(
            set(breakdown[0].keys()),
            {
                "skill_id",
                "skill_name",
                "earned",
                "possible",
                "percentage",
                "level",
            },
        )
        self.assertEqual(breakdown[0]["skill_name"], "Addition")
        self.assertEqual(breakdown[0]["earned"], 1)
        self.assertEqual(breakdown[0]["possible"], 1)
        self.assertEqual(breakdown[0]["percentage"], 100)
        self.assertEqual(breakdown[0]["level"], "Proficient")

    def test_detail_percentage_reflects_a_partial_score(self):
        assessment = self.make_assessment()
        assignment, submission = self.submit(
            assessment, self.student, correct=False,
        )
        self.authenticate(self.teacher)

        response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["earned_points"], 0)
        self.assertEqual(response.data["total_points"], 1)
        self.assertEqual(response.data["percentage"], 0)
        self.assertEqual(
            response.data["skill_breakdown"][0]["level"],
            "Needs Improvement",
        )

    # 10. Cross-owner list returns 404.
    def test_cross_owner_list_returns_404(self):
        assessment = self.make_assessment()
        self.submit(assessment, self.student)
        self.authenticate(self.other_teacher)

        response = self.client.get(self.list_url(assessment.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # 11. Cross-owner detail returns 404.
    def test_cross_owner_detail_returns_404(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.other_teacher)

        response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # 12. Mismatched assessment/assignment returns 404.
    def test_mismatched_assessment_and_assignment_returns_404(self):
        owned_assessment = self.make_assessment()
        other_assessment = self.make_assessment(
            owner=self.teacher, title="A different assessment",
        )
        other_assignment, _submission = self.submit(
            other_assessment, self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.get(
            self.detail_url(owned_assessment.pk, other_assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # 13. Unsubmitted assignment detail returns 404.
    def test_unsubmitted_assignment_detail_returns_404(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        self.authenticate(self.teacher)

        response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unknown_assessment_list_returns_404(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.list_url(999999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_unknown_assignment_detail_returns_404(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.get(
            self.detail_url(assessment.pk, 999999)
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # 14. STUDENT is forbidden.
    def test_student_is_forbidden(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.student)

        list_response = self.client.get(self.list_url(assessment.pk))
        detail_response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(list_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(detail_response.status_code, status.HTTP_403_FORBIDDEN)

    # 15. PARENT is forbidden.
    def test_parent_is_forbidden(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.parent)

        list_response = self.client.get(self.list_url(assessment.pk))
        detail_response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        self.assertEqual(list_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(detail_response.status_code, status.HTTP_403_FORBIDDEN)

    # 16. No student email, password, token, or other unsafe account fields.
    def test_no_unsafe_student_fields_are_exposed(self):
        assessment = self.make_assessment()
        assignment, _submission = self.submit(assessment, self.student)
        self.authenticate(self.teacher)

        list_response = self.client.get(self.list_url(assessment.pk))
        detail_response = self.client.get(
            self.detail_url(assessment.pk, assignment.pk)
        )

        list_body = json.dumps(list_response.data)
        detail_body = json.dumps(detail_response.data)
        for forbidden in (
            self.student.email,
            "password",
            "token",
            "is_active",
            "is_staff",
            "is_superuser",
        ):
            self.assertNotIn(forbidden, list_body)
            self.assertNotIn(forbidden, detail_body)
