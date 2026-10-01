from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from assessments.models import Assessment
from assessments.models import Choice
from assessments.models import Question
from assessments.models import ResultRecommendation
from assessments.models import StudentAnswer
from assessments.models import StudentAssessmentAssignment
from assessments.models import Submission
from assessments.services import archive_assessment
from assessments.services import close_assessment
from assessments.services import release_assessment_results

from .models import ParentReportRequest
from .models import ParentStudentLink


class ParentResultReleaseGateAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="release-parent-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.parent = user_model.objects.create_user(
            username="release-parent-user",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.student = user_model.objects.create_user(
            username="release-parent-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        ParentStudentLink.objects.create(
            parent=cls.parent,
            student=cls.student,
            is_verified=True,
        )

    def setUp(self):
        self.client.force_authenticate(self.parent)

    def make_submission(self, *, mode=Assessment.ResultReleaseMode.MANUAL):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Parent gated result",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            result_release_mode=mode,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Question",
            position=1,
            points=1,
        )
        choice = Choice.objects.create(
            question=question,
            text="Answer",
            position=1,
            is_correct=True,
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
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
            selected_choice=choice,
            is_correct=True,
            points_awarded=1,
        )
        return assessment, submission

    def test_unreleased_result_is_absent_and_direct_paths_are_safe_404(self):
        assessment, submission = self.make_submission()
        content = {
            "summary": "Private approved recommendation.",
            "strengths": [],
            "focus_areas": [],
            "recommended_actions": [],
        }
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=content,
            final_content=content,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        stale_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=submission,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        reportable = self.client.get(
            reverse("parent_portal:reportable-result-list")
        )
        create = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": submission.pk},
            format="json",
        )
        requests = self.client.get(reverse("parent_portal:request-list-create"))
        detail = self.client.get(
            reverse(
                "parent_portal:request-detail",
                kwargs={"request_id": stale_request.pk},
            )
        )
        with patch("parent_portal.views.render_parent_report_pdf") as renderer:
            pdf = self.client.get(
                reverse(
                    "parent_portal:request-pdf",
                    kwargs={"request_id": stale_request.pk},
                )
            )

        self.assertEqual(reportable.status_code, status.HTTP_200_OK)
        self.assertEqual(reportable.data, [])
        self.assertEqual(create.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(requests.data, [])
        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(pdf.status_code, status.HTTP_404_NOT_FOUND)
        renderer.assert_not_called()
        self.assertNotIn(content["summary"], str(detail.data))
        assessment.refresh_from_db()
        self.assertIsNone(assessment.results_released_at)

    def test_release_enables_normal_parent_flow_and_survives_archive(self):
        assessment, submission = self.make_submission()
        close_assessment(assessment.pk, self.teacher)
        release_assessment_results(assessment.pk, self.teacher)

        reportable = self.client.get(
            reverse("parent_portal:reportable-result-list")
        )
        created = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": submission.pk},
            format="json",
        )
        report_request = ParentReportRequest.objects.get(pk=created.data["id"])
        report_request.status = ParentReportRequest.Status.APPROVED
        report_request.reviewed_by = self.teacher
        report_request.reviewed_at = timezone.now()
        report_request.save(
            update_fields=("status", "reviewed_by", "reviewed_at", "updated_at")
        )
        archive_assessment(assessment.pk, self.teacher)

        detail = self.client.get(
            reverse(
                "parent_portal:request-detail",
                kwargs={"request_id": report_request.pk},
            )
        )
        with patch(
            "parent_portal.views.render_parent_report_pdf",
            return_value=b"%PDF-1.4\n%%EOF",
        ):
            pdf = self.client.get(
                reverse(
                    "parent_portal:request-pdf",
                    kwargs={"request_id": report_request.pk},
                )
            )

        self.assertEqual([row["id"] for row in reportable.data], [submission.pk])
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["report"]["earned_points"], 1)
        self.assertEqual(pdf.status_code, status.HTTP_200_OK)
        self.assertEqual(pdf["Content-Type"], "application/pdf")

    def test_immediate_result_behavior_is_unchanged(self):
        _assessment, submission = self.make_submission(
            mode=Assessment.ResultReleaseMode.IMMEDIATE,
        )

        reportable = self.client.get(
            reverse("parent_portal:reportable-result-list")
        )
        created = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": submission.pk},
            format="json",
        )

        self.assertEqual([row["id"] for row in reportable.data], [submission.pk])
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
