from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from assessments.models import ResultRecommendation

from .models import ParentReportRequest
from .test_api_parent import ParentPortalAPITestsMixin

SAMPLE_CONTENT = {
    "summary": "Solid performance overall.",
    "strengths": ["Addition"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Practice subtraction word problems."],
}


class TeacherParentReportRequestAPITests(ParentPortalAPITestsMixin, APITestCase):
    @classmethod
    def setUpTestData(cls):
        super().setUpTestData()
        user_model = get_user_model()
        cls.other_teacher = user_model.objects.create_user(
            username="pp-other-teacher", password="test-password",
            role=user_model.Role.TEACHER,
        )

    def list_url(self):
        return reverse("parent_portal:teacher-request-list")

    def detail_url(self, request_id):
        return reverse(
            "parent_portal:teacher-request-detail",
            kwargs={"request_id": request_id},
        )

    def approve_url(self, request_id):
        return reverse(
            "parent_portal:teacher-request-approve",
            kwargs={"request_id": request_id},
        )

    def reject_url(self, request_id):
        return reverse(
            "parent_portal:teacher-request-reject",
            kwargs={"request_id": request_id},
        )

    def make_pending_request(self, *, owner=None):
        self.link(verified=True)
        assessment = self.make_assessment(owner=owner)
        _, submission = self.submit(assessment, self.student)
        return ParentReportRequest.objects.create(
            parent=self.parent, submission=submission,
        )

    def test_anonymous_request_returns_401(self):
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden_from_teacher_endpoints(self):
        self.authenticate(self.parent)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_sees_only_requests_for_their_own_assessments(self):
        self.make_pending_request(owner=self.teacher)

        self.authenticate(self.other_teacher)
        response = self.client.get(self.list_url())

        self.assertEqual(response.data, [])

    def test_teacher_cannot_see_another_teachers_request_detail(self):
        report_request = self.make_pending_request(owner=self.teacher)

        self.authenticate(self.other_teacher)
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_owning_teacher_sees_the_request_with_parent_and_student_identity(self):
        report_request = self.make_pending_request(owner=self.teacher)

        self.authenticate(self.teacher)
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["parent"]["id"], self.parent.id)
        self.assertEqual(response.data["student"]["id"], self.student.id)
        self.assertEqual(response.data["status"], "PENDING")

    def test_admin_can_access_the_teacher_endpoint(self):
        self.make_pending_request(owner=self.teacher)

        self.authenticate(self.admin_user)
        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_teacher_can_approve_pending_request(self):
        report_request = self.make_pending_request(owner=self.teacher)

        self.authenticate(self.teacher)
        response = self.client.post(self.approve_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "APPROVED")
        report_request.refresh_from_db()
        self.assertEqual(report_request.status, ParentReportRequest.Status.APPROVED)
        self.assertEqual(report_request.reviewed_by, self.teacher)
        self.assertIsNotNone(report_request.reviewed_at)

    def test_teacher_can_reject_pending_request(self):
        report_request = self.make_pending_request(owner=self.teacher)

        self.authenticate(self.teacher)
        response = self.client.post(self.reject_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "REJECTED")
        report_request.refresh_from_db()
        self.assertEqual(report_request.status, ParentReportRequest.Status.REJECTED)
        self.assertEqual(report_request.reviewed_by, self.teacher)
        self.assertIsNotNone(report_request.reviewed_at)

    def test_another_teachers_approve_attempt_is_a_safe_404(self):
        report_request = self.make_pending_request(owner=self.teacher)

        self.authenticate(self.other_teacher)
        response = self.client.post(self.approve_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        report_request.refresh_from_db()
        self.assertEqual(report_request.status, ParentReportRequest.Status.PENDING)

    def test_completed_request_cannot_be_reviewed_again(self):
        report_request = self.make_pending_request(owner=self.teacher)
        self.authenticate(self.teacher)
        self.client.post(self.approve_url(report_request.id))

        response = self.client.post(self.reject_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        report_request.refresh_from_db()
        self.assertEqual(report_request.status, ParentReportRequest.Status.APPROVED)

    def test_duplicate_approve_is_not_possible(self):
        report_request = self.make_pending_request(owner=self.teacher)
        self.authenticate(self.teacher)
        self.client.post(self.approve_url(report_request.id))

        response = self.client.post(self.approve_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)


class ApprovedParentReportRecommendationExposureAPITests(
    ParentPortalAPITestsMixin, APITestCase
):
    def detail_url(self, request_id):
        return reverse(
            "parent_portal:request-detail", kwargs={"request_id": request_id},
        )

    def make_approved_request(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=submission,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        return submission, report_request

    def test_pending_recommendation_is_not_exposed(self):
        submission, report_request = self.make_approved_request()
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        self.assertIsNone(response.data["report"]["recommendation"])

    def test_rejected_recommendation_is_not_exposed(self):
        submission, report_request = self.make_approved_request()
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.REJECTED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        self.assertIsNone(response.data["report"]["recommendation"])

    def test_approved_recommendation_exposes_only_content_and_revision_flag(self):
        submission, report_request = self.make_approved_request()
        final_content = {**SAMPLE_CONTENT, "summary": "Teacher-revised summary."}
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.GEMINI,
            generated_content=SAMPLE_CONTENT,
            final_content=final_content,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        recommendation = response.data["report"]["recommendation"]
        self.assertEqual(set(recommendation.keys()), {"content", "is_teacher_revised"})
        self.assertEqual(recommendation["content"], final_content)
        self.assertTrue(recommendation["is_teacher_revised"])

    def test_raw_generated_content_and_source_never_appear_in_parent_payload(self):
        submission, report_request = self.make_approved_request()
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.GEMINI,
            generated_content=SAMPLE_CONTENT,
            final_content=SAMPLE_CONTENT,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        payload_text = str(response.data)
        self.assertNotIn("GEMINI", payload_text)
        self.assertNotIn("generated_content", payload_text)
