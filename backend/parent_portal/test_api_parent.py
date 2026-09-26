import re
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import Skill
from assessments.models import Assessment
from assessments.models import Choice
from assessments.models import Question
from assessments.models import QuestionSkill
from assessments.models import ResultRecommendation
from assessments.models import StudentAssessmentAssignment
from assessments.models import StudentAnswer
from assessments.models import Submission

from .models import ParentReportRequest
from .models import ParentStudentLink
from .report_pdf import ParentReportPdfRenderError
from .report_pdf import render_parent_report_pdf


class ParentPortalAPITestsMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="pp-teacher", password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="pp-admin", password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.parent = user_model.objects.create_user(
            username="pp-parent", password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.other_parent = user_model.objects.create_user(
            username="pp-other-parent", password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.student = user_model.objects.create_user(
            username="pp-student", password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="pp-other-student", password="test-password",
            role=user_model.Role.STUDENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.parent)

    def make_assessment(self, *, owner=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Parent Portal Assessment",
            "subject": "Mathematics",
            "status": Assessment.Status.PUBLISHED,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def submit(self, assessment, student, *, correct=True):
        question = Question.objects.create(
            assessment=assessment,
            prompt="What is 1 + 1?",
            position=assessment.questions.count() + 1,
            points=1,
        )
        correct_choice = Choice.objects.create(
            question=question, text="Two", position=1, is_correct=True,
        )
        Choice.objects.create(
            question=question, text="Three", position=2, is_correct=False,
        )
        skill, _ = Skill.objects.get_or_create(name="Addition")
        QuestionSkill.objects.create(question=question, skill=skill)

        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment, student=student,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1 if correct else 0,
            total_points=1,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=correct_choice,
            is_correct=correct,
            points_awarded=1 if correct else 0,
        )
        return assignment, submission

    def link(self, *, parent=None, student=None, verified=True):
        return ParentStudentLink.objects.create(
            parent=parent or self.parent,
            student=student or self.student,
            is_verified=verified,
        )


class ParentLinkedStudentListAPITests(ParentPortalAPITestsMixin, APITestCase):
    def url(self):
        return reverse("parent_portal:linked-student-list")

    def test_anonymous_request_returns_401(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_receives_only_verified_linked_children(self):
        self.link(verified=True)
        self.authenticate()
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in response.data], [self.student.id])

    def test_unverified_link_is_not_exposed(self):
        self.link(verified=False)
        self.authenticate()
        response = self.client.get(self.url())
        self.assertEqual(response.data, [])

    def test_unrelated_child_is_never_exposed(self):
        self.link(parent=self.other_parent, student=self.other_student, verified=True)
        self.authenticate()
        response = self.client.get(self.url())
        self.assertEqual(response.data, [])


class ParentReportableResultListAPITests(ParentPortalAPITestsMixin, APITestCase):
    protected_result_fields = {"earned_points", "total_points", "percentage"}

    def url(self):
        return reverse("parent_portal:reportable-result-list")

    def assert_no_protected_result_fields(self, row):
        self.assertTrue(self.protected_result_fields.isdisjoint(row))

    def test_anonymous_request_returns_401(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_teacher_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_only_linked_students_results_appear(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)

        # An unrelated student's result must never appear.
        other_assessment = self.make_assessment()
        self.submit(other_assessment, self.other_student)

        self.authenticate()
        response = self.client.get(self.url())

        self.assertEqual(len(response.data), 1)
        row = response.data[0]
        self.assertEqual(row["assignment_id"], submission.assignment_id)
        self.assertEqual(row["student"]["id"], self.student.id)
        self.assert_no_protected_result_fields(row)
        self.assertIsNone(row["request_id"])
        self.assertIsNone(row["request_status"])

    def test_scores_are_omitted_for_every_request_state(self):
        self.link(verified=True)
        rows_by_submission = {}
        for request_status in (None, "PENDING", "REJECTED", "APPROVED"):
            assessment = self.make_assessment(
                title=f"Result state {request_status or 'NONE'}",
            )
            _, submission = self.submit(assessment, self.student)
            rows_by_submission[submission.id] = request_status
            if request_status is not None:
                reviewed_fields = (
                    {}
                    if request_status == "PENDING"
                    else {
                        "reviewed_by": self.teacher,
                        "reviewed_at": timezone.now(),
                    }
                )
                ParentReportRequest.objects.create(
                    parent=self.parent,
                    submission=submission,
                    status=request_status,
                    **reviewed_fields,
                )

        self.authenticate()
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 4)
        for row in response.data:
            self.assert_no_protected_result_fields(row)
            self.assertEqual(
                row["request_status"], rows_by_submission[row["id"]],
            )

    def test_archived_submitted_result_remains_listed_without_scores(self):
        self.link(verified=True)
        assessment = self.make_assessment(title="Archived result")
        _, submission = self.submit(assessment, self.student)
        assessment.status = Assessment.Status.ARCHIVED
        assessment.save(update_fields=("status", "updated_at"))

        self.authenticate()
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["id"], submission.id)
        self.assertEqual(response.data[0]["assessment_title"], "Archived result")
        self.assert_no_protected_result_fields(response.data[0])

    def test_unverified_link_yields_no_results(self):
        self.link(verified=False)
        assessment = self.make_assessment()
        self.submit(assessment, self.student)

        self.authenticate()
        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_existing_request_status_is_attached(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent, submission=submission,
        )

        self.authenticate()
        response = self.client.get(self.url())

        row = response.data[0]
        self.assertEqual(row["request_id"], report_request.id)
        self.assertEqual(row["request_status"], "PENDING")


class ParentReportRequestAPITests(ParentPortalAPITestsMixin, APITestCase):
    def list_create_url(self):
        return reverse("parent_portal:request-list-create")

    def detail_url(self, request_id):
        return reverse(
            "parent_portal:request-detail", kwargs={"request_id": request_id},
        )

    def test_verified_parent_can_request_own_linked_childs_result(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)

        self.authenticate()
        response = self.client.post(
            self.list_create_url(), {"submission_id": submission.id},
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], "PENDING")
        self.assertTrue(
            ParentReportRequest.objects.filter(
                parent=self.parent, submission=submission,
            ).exists()
        )

    def test_unverified_parent_cannot_request(self):
        self.link(verified=False)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)

        self.authenticate()
        response = self.client.post(
            self.list_create_url(), {"submission_id": submission.id},
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(ParentReportRequest.objects.exists())

    def test_unrelated_parent_cannot_request(self):
        self.link(parent=self.parent, student=self.student, verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)

        self.authenticate(self.other_parent)
        response = self.client.post(
            self.list_create_url(), {"submission_id": submission.id},
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(ParentReportRequest.objects.exists())

    def test_duplicate_request_is_rejected_safely(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        ParentReportRequest.objects.create(parent=self.parent, submission=submission)

        self.authenticate()
        response = self.client.post(
            self.list_create_url(), {"submission_id": submission.id},
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            ParentReportRequest.objects.filter(
                parent=self.parent, submission=submission,
            ).count(),
            1,
        )

    def test_request_begins_pending(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent, submission=submission,
        )
        self.assertEqual(report_request.status, ParentReportRequest.Status.PENDING)

    def test_parent_sees_only_own_requests_in_list(self):
        self.link(parent=self.parent, student=self.student, verified=True)
        self.link(parent=self.other_parent, student=self.other_student, verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        other_assessment = self.make_assessment()
        _, other_submission = self.submit(other_assessment, self.other_student)
        ParentReportRequest.objects.create(parent=self.parent, submission=submission)
        ParentReportRequest.objects.create(
            parent=self.other_parent, submission=other_submission,
        )

        self.authenticate()
        response = self.client.get(self.list_create_url())

        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["submission_id"], submission.id)

    def test_another_parents_request_detail_is_a_safe_404(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent, submission=submission,
        )

        self.authenticate(self.other_parent)
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_pending_request_does_not_expose_report(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent, submission=submission,
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.data["status"], "PENDING")
        self.assertIsNone(response.data["report"])

    def test_rejected_request_does_not_expose_report(self):
        self.link(verified=True)
        assessment = self.make_assessment()
        _, submission = self.submit(assessment, self.student)
        report_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=submission,
            status=ParentReportRequest.Status.REJECTED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.data["status"], "REJECTED")
        self.assertIsNone(response.data["report"])

    def test_approved_request_exposes_report(self):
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

        self.authenticate()
        response = self.client.get(self.detail_url(report_request.id))

        self.assertEqual(response.data["status"], "APPROVED")
        report = response.data["report"]
        self.assertIsNotNone(report)
        self.assertEqual(report["learner"]["id"], self.student.id)
        self.assertEqual(report["earned_points"], 1)
        self.assertEqual(report["total_points"], 1)
        self.assertEqual(report["percentage"], 100)
        self.assertEqual(len(report["skill_breakdown"]), 1)
        self.assertEqual(report["skill_breakdown"][0]["skill_name"], "Addition")
        self.assertIsNone(report["recommendation"])


class ParentReportPdfAPITests(ParentPortalAPITestsMixin, APITestCase):
    def pdf_url(self, request_id):
        return reverse(
            "parent_portal:request-pdf", kwargs={"request_id": request_id},
        )

    def detail_url(self, request_id):
        return reverse(
            "parent_portal:request-detail", kwargs={"request_id": request_id},
        )

    def make_report_request(self, *, status_value=ParentReportRequest.Status.APPROVED):
        self.link(verified=True)
        assessment = self.make_assessment(title="Secure PDF assessment")
        _, submission = self.submit(assessment, self.student)
        reviewed = status_value != ParentReportRequest.Status.PENDING
        report_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=submission,
            status=status_value,
            reviewed_by=self.teacher if reviewed else None,
            reviewed_at=timezone.now() if reviewed else None,
        )
        return assessment, submission, report_request

    def test_approved_parent_downloads_pdf_with_security_headers(self):
        _, _, report_request = self.make_report_request()
        self.authenticate()

        response = self.client.get(self.pdf_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.content.startswith(b"%PDF-"))
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertEqual(
            response["Content-Disposition"],
            'attachment; filename="skilltrack-report.pdf"',
        )
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(response["X-Content-Type-Options"], "nosniff")

    def test_pdf_uses_the_same_authorized_payload_as_browser_detail(self):
        _, _, report_request = self.make_report_request()
        self.authenticate()
        browser_report = self.client.get(
            self.detail_url(report_request.id),
        ).data["report"]

        with patch(
            "parent_portal.views.render_parent_report_pdf",
            return_value=b"%PDF-1.4\n%%EOF",
        ) as render_pdf:
            response = self.client.get(self.pdf_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        render_pdf.assert_called_once_with(browser_report)

    def test_pdf_payload_includes_only_an_approved_recommendation(self):
        _, submission, report_request = self.make_report_request()
        recommendation_content = {
            "summary": "Keep practising this topic.",
            "strengths": ["Careful work"],
            "focus_areas": ["Accuracy"],
            "recommended_actions": ["Review one example each day"],
        }
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=recommendation_content,
            final_content=recommendation_content,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        self.authenticate()

        with patch(
            "parent_portal.views.render_parent_report_pdf",
            return_value=b"%PDF-1.4\n%%EOF",
        ) as render_pdf:
            self.client.get(self.pdf_url(report_request.id))

        report = render_pdf.call_args.args[0]
        self.assertEqual(report["recommendation"]["content"], recommendation_content)
        self.assertEqual(
            set(report["recommendation"]), {"content", "is_teacher_revised"},
        )

    def test_pdf_payload_omits_a_nonapproved_recommendation(self):
        _, submission, report_request = self.make_report_request()
        recommendation_content = {
            "summary": "Not yet approved.",
            "strengths": [],
            "focus_areas": [],
            "recommended_actions": ["Wait for review"],
        }
        ResultRecommendation.objects.create(
            submission=submission,
            status=ResultRecommendation.Status.PENDING_TEACHER_REVIEW,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content=recommendation_content,
        )
        self.authenticate()

        with patch(
            "parent_portal.views.render_parent_report_pdf",
            return_value=b"%PDF-1.4\n%%EOF",
        ) as render_pdf:
            self.client.get(self.pdf_url(report_request.id))

        self.assertIsNone(render_pdf.call_args.args[0]["recommendation"])

    def test_pending_and_rejected_requests_are_safe_404s(self):
        for request_status in (
            ParentReportRequest.Status.PENDING,
            ParentReportRequest.Status.REJECTED,
        ):
            with self.subTest(status=request_status):
                ParentStudentLink.objects.all().delete()
                _, _, report_request = self.make_report_request(
                    status_value=request_status,
                )
                self.authenticate()
                response = self.client.get(self.pdf_url(report_request.id))
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_wrong_parent_role_anonymous_and_invalid_ids_are_denied(self):
        _, _, report_request = self.make_report_request()

        self.authenticate(self.other_parent)
        self.assertEqual(
            self.client.get(self.pdf_url(report_request.id)).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.authenticate(self.teacher)
        self.assertEqual(
            self.client.get(self.pdf_url(report_request.id)).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.get(self.pdf_url(report_request.id)).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

        self.authenticate()
        self.assertEqual(
            self.client.get(self.pdf_url(0)).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get("/api/parent/requests/not-an-id/pdf/").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_unverified_or_revoked_link_denies_an_existing_approved_pdf(self):
        _, _, report_request = self.make_report_request()
        link = ParentStudentLink.objects.get(
            parent=self.parent, student=self.student,
        )
        self.authenticate()
        self.assertEqual(
            self.client.get(self.pdf_url(report_request.id)).status_code,
            status.HTTP_200_OK,
        )

        link.is_verified = False
        link.save(update_fields=("is_verified", "updated_at"))
        response = self.client.get(self.pdf_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_archived_submitted_result_remains_downloadable(self):
        assessment, _, report_request = self.make_report_request()
        assessment.status = Assessment.Status.ARCHIVED
        assessment.save(update_fields=("status", "updated_at"))
        self.authenticate()

        response = self.client.get(self.pdf_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.content.startswith(b"%PDF-"))

    def test_renderer_escapes_markup_and_flows_long_content_across_pages(self):
        report = {
            "learner": {
                "id": 1,
                "username": "learner<script>",
                "first_name": "A&B",
                "last_name": "<Learner>",
            },
            "assessment_title": "Angles < Geometry & Measurement",
            "submitted_at": "2026-09-26T09:00:00Z",
            "earned_points": 75,
            "total_points": 100,
            "percentage": 75,
            "skill_breakdown": [
                {
                    "skill_id": index + 1,
                    "skill_name": f'Skill <{index}> & {"x" * 180}',
                    "earned": 1,
                    "possible": 2,
                    "percentage": 50,
                    "level": "Developing & improving",
                }
                for index in range(90)
            ],
            "recommendation": {
                "content": {
                    "summary": "Use <examples> & review.",
                    "strengths": ["Checks <work>"],
                    "focus_areas": ["Accuracy & fluency"],
                    "recommended_actions": ["Practise 10 <minutes>"],
                },
                "is_teacher_revised": True,
            },
        }

        pdf_bytes = render_parent_report_pdf(report)

        self.assertTrue(pdf_bytes.startswith(b"%PDF-"))
        self.assertGreater(
            len(re.findall(rb"/Type\s*/Page\b", pdf_bytes)),
            1,
        )

    def test_renderer_rejects_an_oversized_report(self):
        report = {
            "learner": {
                "id": 1,
                "username": "learner",
                "first_name": "Long",
                "last_name": "Report",
            },
            "assessment_title": "x" * 100_001,
            "submitted_at": "2026-09-26T09:00:00Z",
            "earned_points": 1,
            "total_points": 1,
            "percentage": 100,
            "skill_breakdown": [],
            "recommendation": None,
        }

        with self.assertRaises(ParentReportPdfRenderError):
            render_parent_report_pdf(report)

    def test_renderer_failure_returns_only_a_generic_503(self):
        _, _, report_request = self.make_report_request()
        self.authenticate()

        with patch(
            "parent_portal.views.render_parent_report_pdf",
            side_effect=ParentReportPdfRenderError,
        ):
            response = self.client.get(self.pdf_url(report_request.id))

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(
            response.data,
            {"detail": "Report PDF is temporarily unavailable."},
        )
