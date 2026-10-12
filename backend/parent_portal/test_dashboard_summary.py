from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from assessments.models import Assessment, StudentAssessmentAttempt, Submission

from .models import ParentReportRequest
from .services import get_parent_report_request
from .test_api_parent import ParentPortalAPITestsMixin


class ParentDashboardSummaryTests(ParentPortalAPITestsMixin, APITestCase):
    def setUp(self):
        self.authenticate()
        self.url = reverse("parent_portal:dashboard-summary")

    def make_request(self, request_status="PENDING", *, student=None, parent=None,
                     assessment=None):
        assessment = assessment or self.make_assessment()
        _, submission = self.submit(assessment, student or self.student)
        return ParentReportRequest.objects.create(
            parent=parent or self.parent, submission=submission,
            status=request_status,
            reviewed_by=self.teacher if request_status != "PENDING" else None,
            reviewed_at=timezone.now() if request_status != "PENDING" else None,
        )

    def summary(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        return response.data

    def test_empty_contract(self):
        self.assertEqual(self.summary(), {
            "verified_learners_total": 0,
            "pending_requests_total": 0,
            "approved_reports_total": 0,
            "verified_learners": [], "pending_requests": [],
            "recent_approved_reports": [],
        })

    def test_anonymous_denied(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.url).status_code, 401)

    def test_all_non_parent_roles_denied(self):
        for user in (self.teacher, self.admin_user, self.student):
            with self.subTest(role=user.role):
                self.authenticate(user)
                self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_unsupported_mutations_denied(self):
        for method in ("post", "put", "patch", "delete"):
            with self.subTest(method=method):
                self.assertEqual(getattr(self.client, method)(self.url).status_code, 405)

    def test_multiple_verified_learners_use_existing_order(self):
        self.student.last_name = "Zulu"
        self.student.save(update_fields=("last_name",))
        self.other_student.last_name = "Alpha"
        self.other_student.save(update_fields=("last_name",))
        self.link()
        self.link(student=self.other_student)
        data = self.summary()
        self.assertEqual(data["verified_learners_total"], 2)
        self.assertEqual([row["id"] for row in data["verified_learners"]],
                         [self.other_student.pk, self.student.pk])

    def test_unverified_links_hide_identities_and_requests(self):
        self.link(verified=False)
        self.make_request()
        self.make_request("APPROVED")
        data = self.summary()
        self.assertEqual(data["verified_learners_total"], 0)
        self.assertEqual(data["pending_requests_total"], 0)
        self.assertEqual(data["approved_reports_total"], 0)

    def test_revocation_removes_existing_previews(self):
        link = self.link()
        self.make_request()
        self.make_request("APPROVED")
        self.assertEqual(self.summary()["approved_reports_total"], 1)
        link.is_verified = False
        link.save(update_fields=("is_verified",))
        self.assertEqual(self.summary(), {
            "verified_learners_total": 0, "pending_requests_total": 0,
            "approved_reports_total": 0, "verified_learners": [],
            "pending_requests": [], "recent_approved_reports": [],
        })

    def test_cross_parent_requests_and_unrelated_children_excluded(self):
        self.link()
        self.link(parent=self.other_parent)
        self.link(parent=self.other_parent, student=self.other_student)
        own = self.make_request()
        self.make_request(parent=self.other_parent)
        self.make_request("APPROVED", student=self.other_student)
        data = self.summary()
        self.assertEqual(data["verified_learners_total"], 1)
        self.assertEqual(data["pending_requests_total"], 1)
        self.assertEqual(data["approved_reports_total"], 0)
        self.assertEqual(data["pending_requests"][0]["request_id"], own.pk)

    def test_status_counts_and_exact_metadata_fields(self):
        self.link()
        pending = self.make_request()
        approved = self.make_request("APPROVED")
        self.make_request("REJECTED")
        data = self.summary()
        self.assertEqual(data["pending_requests_total"], 1)
        self.assertEqual(data["approved_reports_total"], 1)
        self.assertEqual(set(data["pending_requests"][0]),
                         {"request_id", "learner", "assessment_title", "created_at"})
        self.assertEqual(set(data["recent_approved_reports"][0]),
                         {"request_id", "learner", "assessment_title", "reviewed_at"})
        for learner in (data["verified_learners"][0],
                        data["pending_requests"][0]["learner"],
                        data["recent_approved_reports"][0]["learner"]):
            self.assertEqual(set(learner), {"id", "username", "first_name", "last_name"})
            self.assertEqual(learner["id"], self.student.pk)
        self.assertEqual(data["pending_requests"][0]["request_id"], pending.pk)
        self.assertEqual(data["recent_approved_reports"][0]["request_id"], approved.pk)

    def test_preview_bounds_do_not_truncate_counts_and_queries_stay_constant(self):
        for index in range(7):
            learner = get_user_model().objects.create_user(
                username=f"summary-learner-{index}", role="STUDENT",
            )
            self.link(student=learner)
            self.make_request(student=learner)
            self.make_request("APPROVED", student=learner)
        with self.assertNumQueries(5):
            data = self.summary()
        for total in ("verified_learners_total", "pending_requests_total", "approved_reports_total"):
            self.assertEqual(data[total], 7)
        for preview in ("verified_learners", "pending_requests", "recent_approved_reports"):
            self.assertEqual(len(data[preview]), 5)

    def test_pending_and_approved_timestamp_ties_use_descending_id(self):
        self.link()
        pending = [self.make_request() for _ in range(3)]
        approved = [self.make_request("APPROVED") for _ in range(3)]
        now = timezone.now()
        ParentReportRequest.objects.all().update(created_at=now)
        ParentReportRequest.objects.filter(status="APPROVED").update(reviewed_at=now)
        data = self.summary()
        self.assertEqual([row["request_id"] for row in data["pending_requests"]],
                         [row.pk for row in reversed(pending)])
        self.assertEqual([row["request_id"] for row in data["recent_approved_reports"]],
                         [row.pk for row in reversed(approved)])

    def test_approved_previews_order_by_review_not_creation(self):
        self.link()
        earlier = self.make_request("APPROVED")
        later = self.make_request("APPROVED")
        ParentReportRequest.objects.filter(pk=earlier.pk).update(
            reviewed_at=timezone.now() + timedelta(hours=1),
        )
        self.assertEqual([row["request_id"] for row in self.summary()["recent_approved_reports"]],
                         [earlier.pk, later.pk])

    def test_manual_unreleased_requests_hidden_until_release(self):
        self.link()
        assessment = self.make_assessment(result_release_mode="MANUAL")
        self.make_request(assessment=assessment)
        self.make_request("APPROVED", assessment=assessment, student=self.other_student)
        self.link(student=self.other_student)
        data = self.summary()
        self.assertEqual(data["verified_learners_total"], 2)
        self.assertEqual(data["pending_requests_total"], 0)
        self.assertEqual(data["approved_reports_total"], 0)
        assessment.results_released_at = timezone.now()
        assessment.status = Assessment.Status.CLOSED
        assessment.save(update_fields=("results_released_at", "status"))
        self.assertEqual(self.summary()["pending_requests_total"], 1)
        self.assertEqual(self.summary()["approved_reports_total"], 1)

    def test_historical_approved_request_survives_new_official_result(self):
        self.link()
        historical = self.make_request("APPROVED")
        first = historical.submission
        first.earned_points = 0
        first.save(update_fields=("earned_points",))
        one = StudentAssessmentAttempt.objects.create(
            assignment=first.assignment, attempt_number=1, status="COMPLETED",
        )
        first.attempt = one
        first.save(update_fields=("attempt",))
        two = StudentAssessmentAttempt.objects.create(
            assignment=first.assignment, attempt_number=2, status="COMPLETED",
        )
        Submission.objects.create(
            assignment=first.assignment, attempt=two, status="SCORED",
            earned_points=1, total_points=1,
        )
        self.assertEqual(get_parent_report_request(self.parent, historical.pk).pk, historical.pk)
        self.assertEqual(self.summary()["recent_approved_reports"][0]["request_id"], historical.pk)

    def test_closed_and_archived_authorized_reports_remain_visible(self):
        self.link()
        for assessment_status in ("CLOSED", "ARCHIVED"):
            self.make_request("APPROVED", assessment=self.make_assessment(status=assessment_status))
        self.assertEqual(self.summary()["approved_reports_total"], 2)

    def test_get_has_no_writes_or_report_computation(self):
        self.link()
        self.make_request("APPROVED")
        with patch("parent_portal.views._approved_report_payload") as payload, \
             patch("parent_portal.views.compute_skill_breakdown") as skills, \
             patch("parent_portal.services.official_submission_for_assignment") as official, \
             CaptureQueriesContext(connection) as queries:
            self.summary()
        payload.assert_not_called()
        skills.assert_not_called()
        official.assert_not_called()
        self.assertEqual(len(queries), 5)
        self.assertTrue(all(query["sql"].lstrip().upper().startswith("SELECT") for query in queries))

    def test_current_retakes_do_not_hide_authorized_historical_request_metadata(self):
        self.link()
        historical = self.make_request("APPROVED")
        StudentAssessmentAttempt.objects.create(
            assignment=historical.submission.assignment, attempt_number=1, status="COMPLETED",
        )
        StudentAssessmentAttempt.objects.create(
            assignment=historical.submission.assignment, attempt_number=2, status="READY",
        )
        self.assertEqual(get_parent_report_request(self.parent, historical.pk).pk, historical.pk)
        self.assertEqual(self.summary()["approved_reports_total"], 1)
