from datetime import timedelta

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill
from parent_portal.models import ParentReportRequest

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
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

    def _make_assignment(self, assessment, *, username):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username=username,
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        return StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student,
        )

    @staticmethod
    def _make_submission(assignment, *, status_value, attempt=None):
        return Submission.objects.create(
            assignment=assignment,
            attempt=attempt,
            status=status_value,
            earned_points=0,
            total_points=1,
        )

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
                "responses_needing_review": 0,
                "parent_requests_pending": 0,
                "grading_attention": [],
                "active_assessments": [],
                "performance_trend": [],
                "skill_performance": [],
                "recent_activity": [],
                "results_sampled": 0,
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
                "responses_needing_review": 0,
                "parent_requests_pending": 0,
                "grading_attention": [],
                "active_assessments": [
                    {
                        "assessment_id": _assessment.pk,
                        "title": "Scored assessment",
                        "subject": "Mathematics",
                        "grade_level": "",
                        "assigned_students": 1,
                        "submitted_students": 1,
                        "responses_needing_review": 0,
                    }
                ],
                "performance_trend": [],
                "skill_performance": [{
                    "skill_id": Skill.objects.get(name="Skill for Scored assessment").pk,
                    "skill_name": "Skill for Scored assessment", "earned": 1, "possible": 1,
                    "percentage": 100, "level": "Proficient",
                }],
                "recent_activity": [{
                    "submission_id": submission.pk, "assessment_id": _assessment.pk,
                    "assessment_title": "Scored assessment",
                    "submitted_at": response.data["recent_activity"][0]["submitted_at"],
                    "status": "SCORED",
                }],
                "results_sampled": 1,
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
                "responses_needing_review": 0,
                "parent_requests_pending": 0,
                "grading_attention": [],
                "active_assessments": [
                    {
                        "assessment_id": _assessment.pk,
                        "title": "Admin's scored assessment",
                        "subject": "Mathematics",
                        "grade_level": "",
                        "assigned_students": 1,
                        "submitted_students": 1,
                        "responses_needing_review": 0,
                    }
                ],
                "performance_trend": [],
                "skill_performance": [{
                    "skill_id": Skill.objects.get(name="Skill for Admin's scored assessment").pk,
                    "skill_name": "Skill for Admin's scored assessment", "earned": 1, "possible": 1,
                    "percentage": 100, "level": "Proficient",
                }],
                "recent_activity": [{
                    "submission_id": admin_submission.pk, "assessment_id": _assessment.pk,
                    "assessment_title": "Admin's scored assessment",
                    "submitted_at": response.data["recent_activity"][0]["submitted_at"],
                    "status": "SCORED",
                }],
                "results_sampled": 1,
            },
        )

    def test_pending_grading_counts_only_owned_published_and_closed_submissions(self):
        assessments = {}
        for assessment_status in (
            Assessment.Status.PUBLISHED,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            assessment = Assessment.objects.create(
                created_by=self.teacher,
                title=f"{assessment_status} grading",
                subject="Mathematics",
                status=assessment_status,
            )
            assignment = self._make_assignment(
                assessment,
                username=f"dashboard-{assessment_status.lower()}-student",
            )
            self._make_submission(
                assignment,
                status_value=Submission.Status.SUBMITTED,
            )
            assessments[assessment_status] = assessment

        scored_assessment, _scored_assignment, _submission = (
            self._make_scored_assessment(
                owner=self.teacher,
                title="Already scored",
            )
        )
        other_assessment = Assessment.objects.create(
            created_by=self.other_teacher,
            title="Other teacher pending",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        other_assignment = self._make_assignment(
            other_assessment,
            username="dashboard-other-pending-student",
        )
        self._make_submission(
            other_assignment,
            status_value=Submission.Status.SUBMITTED,
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["responses_needing_review"], 2)
        attention_by_status = {
            item["assessment_status"]: item
            for item in response.data["grading_attention"]
        }
        self.assertEqual(
            set(attention_by_status),
            {Assessment.Status.PUBLISHED, Assessment.Status.CLOSED},
        )
        self.assertEqual(
            attention_by_status[Assessment.Status.PUBLISHED][
                "assessment_id"
            ],
            assessments[Assessment.Status.PUBLISHED].pk,
        )
        self.assertEqual(
            attention_by_status[Assessment.Status.CLOSED][
                "assessment_id"
            ],
            assessments[Assessment.Status.CLOSED].pk,
        )
        self.assertNotIn(
            assessments[Assessment.Status.ARCHIVED].pk,
            {
                item["assessment_id"]
                for item in response.data["grading_attention"]
            },
        )
        active_ids = {
            item["assessment_id"] for item in response.data["active_assessments"]
        }
        self.assertEqual(
            active_ids,
            {
                assessments[Assessment.Status.PUBLISHED].pk,
                scored_assessment.pk,
            },
        )

    def test_multiple_pending_answers_count_as_one_submission(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Constructed responses",
            subject="English",
            status=Assessment.Status.PUBLISHED,
        )
        assignment = self._make_assignment(
            assessment,
            username="dashboard-constructed-student",
        )
        submission = self._make_submission(
            assignment,
            status_value=Submission.Status.SUBMITTED,
        )
        for position in (1, 2):
            question = Question.objects.create(
                assessment=assessment,
                question_type=Question.QuestionType.SHORT_ANSWER,
                prompt=f"Constructed question {position}",
                position=position,
                points=1,
            )
            StudentAnswer.objects.create(
                submission=submission,
                question=question,
                text_response="Needs review",
            )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)

        self.assertEqual(response.data["responses_needing_review"], 1)
        self.assertEqual(
            response.data["grading_attention"][0]["responses_needing_review"],
            1,
        )

    def test_pending_parent_requests_are_owner_scoped_and_status_specific(self):
        own_assessment, _assignment, own_submission = self._make_scored_assessment(
            owner=self.teacher,
            title="Owned parent request",
        )
        ParentReportRequest.objects.create(
            parent=self.parent,
            submission=own_submission,
        )

        reviewed_parent = get_user_model().objects.create_user(
            username="dashboard-reviewed-parent",
            password="test-password",
            role=get_user_model().Role.PARENT,
        )
        ParentReportRequest.objects.create(
            parent=reviewed_parent,
            submission=own_submission,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        _other_assessment, _other_assignment, other_submission = (
            self._make_scored_assessment(
                owner=self.other_teacher,
                title="Other parent request",
            )
        )
        ParentReportRequest.objects.create(
            parent=self.parent,
            submission=other_submission,
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)

        self.assertEqual(response.data["parent_requests_pending"], 1)
        self.assertEqual(response.data["submissions_total"], 1)
        self.assertEqual(
            response.data["active_assessments"][0]["assessment_id"],
            own_assessment.pk,
        )

    def test_submission_progress_counts_distinct_assignments_not_attempts(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Retake progress",
            subject="Science",
            grade_level="Grade 8",
            status=Assessment.Status.PUBLISHED,
        )
        retake_assignment = self._make_assignment(
            assessment,
            username="dashboard-retake-student",
        )
        attempt_one = StudentAssessmentAttempt.objects.create(
            assignment=retake_assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.COMPLETED,
        )
        attempt_two = StudentAssessmentAttempt.objects.create(
            assignment=retake_assignment,
            attempt_number=2,
            status=StudentAssessmentAttempt.Status.COMPLETED,
        )
        self._make_submission(
            retake_assignment,
            attempt=attempt_one,
            status_value=Submission.Status.SCORED,
        )
        self._make_submission(
            retake_assignment,
            attempt=attempt_two,
            status_value=Submission.Status.SCORED,
        )

        started_assignment = self._make_assignment(
            assessment,
            username="dashboard-started-student",
        )
        StudentAssessmentAttempt.objects.create(
            assignment=started_assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
        )

        in_progress_assignment = self._make_assignment(
            assessment,
            username="dashboard-in-progress-student",
        )
        self._make_submission(
            in_progress_assignment,
            status_value=Submission.Status.IN_PROGRESS,
        )

        legacy_assignment = self._make_assignment(
            assessment,
            username="dashboard-legacy-student",
        )
        self._make_submission(
            legacy_assignment,
            status_value=Submission.Status.RESULT_PUBLISHED,
        )

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)

        progress = response.data["active_assessments"][0]
        self.assertEqual(progress["assigned_students"], 4)
        self.assertEqual(progress["submitted_students"], 2)
        self.assertLessEqual(
            progress["submitted_students"],
            progress["assigned_students"],
        )
        self.assertEqual(response.data["submissions_total"], 4)

    def test_previews_are_bounded_to_five_and_deterministically_ordered(self):
        base_time = timezone.now() - timedelta(hours=1)
        created = []
        for index in range(6):
            assessment = Assessment.objects.create(
                created_by=self.teacher,
                title=f"Preview {index}",
                subject="Mathematics",
                status=Assessment.Status.PUBLISHED,
            )
            Assessment.objects.filter(pk=assessment.pk).update(
                updated_at=base_time + timedelta(minutes=index),
            )
            assignment = self._make_assignment(
                assessment,
                username=f"dashboard-preview-student-{index}",
            )
            self._make_submission(
                assignment,
                status_value=Submission.Status.SUBMITTED,
            )
            created.append(assessment)

        self.client.force_authenticate(user=self.teacher)
        response = self.client.get(self.url)

        expected_ids = [assessment.pk for assessment in reversed(created[1:])]
        self.assertEqual(response.data["responses_needing_review"], 6)
        self.assertEqual(len(response.data["active_assessments"]), 5)
        self.assertEqual(len(response.data["grading_attention"]), 5)
        self.assertEqual(
            [item["assessment_id"] for item in response.data["active_assessments"]],
            expected_ids,
        )
        self.assertEqual(
            [item["assessment_id"] for item in response.data["grading_attention"]],
            expected_ids,
        )

    def test_query_count_stays_bounded_as_dashboard_data_grows(self):
        for index in range(3):
            assessment = Assessment.objects.create(
                created_by=self.teacher,
                title=f"Query count {index}",
                subject="Mathematics",
                status=Assessment.Status.PUBLISHED,
            )
            assignment = self._make_assignment(
                assessment,
                username=f"dashboard-query-student-{index}",
            )
            self._make_submission(
                assignment,
                status_value=Submission.Status.SUBMITTED,
            )

        self.client.force_authenticate(user=self.teacher)
        # The two new reads select analytics candidates and recent activity;
        # no scored graph exists here, so no prefetch queries are needed.
        with self.assertNumQueries(8):
            response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["responses_needing_review"], 3)
