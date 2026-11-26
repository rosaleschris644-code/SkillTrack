from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core import mail
from django.db import transaction
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from assessments.models import ResultRecommendation
from notifications.models import Notification

from .models import ParentReportRequest, ParentStudentLink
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


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    SKILLTRACK_FRONTEND_BASE_URL="https://skilltrack.example/",
)
class ParentReportReadyEmailAPITests(ParentPortalAPITestsMixin, APITestCase):
    def pending_request(self):
        self.parent.email = "requesting-parent@example.com"
        self.parent.save(update_fields=("email",))
        self.link()
        assessment = self.make_assessment(title="Private assessment title")
        _, submission = self.submit(assessment, self.student)
        return ParentReportRequest.objects.create(parent=self.parent, submission=submission)

    def teacher_action(self, report, action="approve"):
        return self.client.post(reverse(f"parent_portal:teacher-request-{action}", args=(report.pk,)))

    def test_approval_registers_email_after_commit_without_duplicate_or_sensitive_content(self):
        report = self.pending_request()
        self.authenticate(self.teacher)
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            self.assertEqual(self.teacher_action(report).status_code, 200)
            self.assertEqual(mail.outbox, [])
            self.assertEqual(self.teacher_action(report).status_code, 409)
        self.assertEqual(len(callbacks), 1)
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, [self.parent.email])
        self.assertEqual(message.subject, "Your SkillTrack report is ready")
        self.assertEqual(message.body, (
            "Your requested report is ready in SkillTrack.\n\n"
            f"View your report: https://skilltrack.example/workspace/reports/{report.pk}\n\n"
            "If prompted, sign in with your SkillTrack Parent account, "
            "then open the report link again if needed."
        ))
        self.assertEqual(message.attachments, [])
        self.assertEqual(Notification.objects.filter(
            recipient=self.parent, kind=Notification.Kind.PARENT_APPROVED, report_request=report,
        ).count(), 1)

    def test_rollback_discards_delivery_and_rejection_does_not_schedule_it(self):
        report = self.pending_request()
        self.authenticate(self.teacher)
        with self.captureOnCommitCallbacks(execute=True) as callbacks:
            with self.assertRaisesMessage(RuntimeError, "forced rollback"):
                with transaction.atomic():
                    self.assertEqual(self.teacher_action(report).status_code, 200)
                    raise RuntimeError("forced rollback")
            report.refresh_from_db()
            self.assertEqual(report.status, ParentReportRequest.Status.PENDING)
            self.assertEqual(self.teacher_action(report, "reject").status_code, 200)
        self.assertEqual(callbacks, [])
        self.assertEqual(mail.outbox, [])

    def test_delivery_rechecks_link_and_does_not_select_another_parent(self):
        report = self.pending_request()
        self.other_parent.email = "another-parent@example.com"
        self.other_parent.save(update_fields=("email",))
        self.link(parent=self.other_parent)
        self.authenticate(self.teacher)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.teacher_action(report).status_code, 200)
            ParentStudentLink.objects.filter(parent=self.parent, student=self.student).update(is_verified=False)
        self.assertEqual(mail.outbox, [])

    def test_delivery_rechecks_active_account_current_email_and_report_visibility(self):
        report = self.pending_request()
        self.authenticate(self.teacher)
        with self.captureOnCommitCallbacks() as callbacks:
            self.assertEqual(self.teacher_action(report).status_code, 200)
        assessment = report.submission.assignment.assessment
        # Simulate independent changes made after approval but before delivery.
        cases = (
            ({"is_active": False}, {}),
            ({"email": ""}, {}),
            ({"email": "invalid-address"}, {}),
            ({}, {"result_release_mode": "MANUAL", "results_released_at": None}),
        )
        users = get_user_model().objects.filter(pk=self.parent.pk)
        assessments = type(assessment).objects.filter(pk=assessment.pk)
        for account_change, assessment_change in cases:
            with self.subTest(account_change=account_change, assessment_change=assessment_change):
                users.update(**{"is_active": True, "email": "requesting-parent@example.com", **account_change})
                assessments.update(**{"result_release_mode": "IMMEDIATE", **assessment_change})
                callbacks[0]()
                self.assertEqual(mail.outbox, [])

    def test_missing_delivery_configuration_is_safe(self):
        report = self.pending_request()
        self.authenticate(self.teacher)
        with self.captureOnCommitCallbacks() as callbacks:
            self.assertEqual(self.teacher_action(report).status_code, 200)
        with patch("parent_portal.report_email.send_mail") as send:
            with override_settings(EMAIL_BACKEND="django.core.mail.backends.dummy.EmailBackend"):
                callbacks[0]()
            with override_settings(SKILLTRACK_FRONTEND_BASE_URL=""):
                callbacks[0]()
            send.assert_not_called()
        report.refresh_from_db()
        self.assertEqual(report.status, ParentReportRequest.Status.APPROVED)

    def test_delivery_failure_keeps_approval_report_pdf_and_notification_available(self):
        report = self.pending_request()
        self.authenticate(self.teacher)
        with patch("parent_portal.report_email.send_mail", side_effect=RuntimeError("PRIVATE SMTP detail")) as send:
            with self.assertLogs("parent_portal.report_email", level="WARNING") as logs:
                with self.captureOnCommitCallbacks(execute=True):
                    self.assertEqual(self.teacher_action(report).status_code, 200)
        send.assert_called_once()
        self.assertEqual(logs.output, ["WARNING:parent_portal.report_email:parent_report_email.delivery_failed"])
        self.assertTrue(Notification.objects.filter(
            recipient=self.parent, kind=Notification.Kind.PARENT_APPROVED, report_request=report,
        ).exists())
        detail = reverse("parent_portal:request-detail", args=(report.pk,))
        pdf = reverse("parent_portal:request-pdf", args=(report.pk,))
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(detail).status_code, 401)
        self.authenticate(self.other_parent)
        self.assertEqual(self.client.get(detail).status_code, 404)
        self.authenticate(self.parent)
        self.assertIsNotNone(self.client.get(detail).data["report"])
        self.assertTrue(self.client.get(pdf).content.startswith(b"%PDF-"))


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
