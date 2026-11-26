from datetime import timedelta
import re

from django.db import connection
from django.test import SimpleTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from assessments.models import ResultRecommendation, StudentAssessmentAttempt, Submission

from .models import ParentReportRequest
from .services import get_parent_report_request
from .test_api_parent import ParentPortalAPITestsMixin


def is_read_only_query(sql):
    """Recognize SELECTs and Django's PostgreSQL SELECT cursor declarations."""
    return bool(re.match(
        r'\s*(?:SELECT\b|DECLARE\s+"_django_curs_[^"]+"\s+NO\s+SCROLL\s+CURSOR'
        r'(?:\s+(?:WITH|WITHOUT)\s+HOLD)?\s+FOR\s+SELECT\b)',
        sql, re.IGNORECASE,
    ))


class ReadOnlyQueryClassificationTests(SimpleTestCase):
    def test_select_and_postgresql_select_cursors_are_accepted(self):
        for sql in (' SELECT 1', 'DECLARE "_django_curs_123" NO SCROLL CURSOR FOR SELECT 1',
                    'DECLARE "_django_curs_123" NO SCROLL CURSOR WITH HOLD FOR SELECT 1',
                    'DECLARE "_django_curs_123" NO SCROLL CURSOR WITHOUT HOLD FOR SELECT 1'):
            with self.subTest(sql=sql):
                self.assertTrue(is_read_only_query(sql))

    def test_mutating_and_nonselect_statements_are_rejected(self):
        for sql in ('INSERT INTO example VALUES (1)', 'UPDATE example SET id = 2',
                    'DELETE FROM example', 'CREATE TABLE example (id integer)', 'TRUNCATE example',
                    'ALTER TABLE example ADD COLUMN value integer', 'DROP TABLE example', 'BEGIN',
                    'DECLARE "_django_curs_123" NO SCROLL CURSOR FOR UPDATE example SET id = 2'):
            with self.subTest(sql=sql):
                self.assertFalse(is_read_only_query(sql))


class ParentPerformanceTrendTests(ParentPortalAPITestsMixin, APITestCase):
    def setUp(self):
        self.authenticate()
        self.link()
        self.url = self.trend_url(self.student.pk)

    def trend_url(self, student_id):
        return reverse("parent_portal:performance-trend", args=(student_id,))

    def make_result(self, *, student=None, parent=None, request_status="APPROVED",
                    earned=1, total=1, submission_status="SCORED", **assessment_values):
        assessment = self.make_assessment(**assessment_values)
        _, submission = self.submit(assessment, student or self.student)
        submission.earned_points = earned
        submission.total_points = total
        submission.status = submission_status
        submission.save(update_fields=("earned_points", "total_points", "status"))
        return ParentReportRequest.objects.create(
            parent=parent or self.parent, submission=submission,
            status=request_status,
            reviewed_by=self.teacher if request_status != "PENDING" else None,
            reviewed_at=timezone.now() if request_status != "PENDING" else None,
        )

    def results(self, url=None):
        response = self.client.get(url or self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), {"results"})
        return response.data["results"]

    def add_retake(self, request, *, earned=1, status="COMPLETED",
                   submission_status="SCORED", with_submission=True):
        first = request.submission
        one = StudentAssessmentAttempt.objects.create(
            assignment=first.assignment, attempt_number=1, status="COMPLETED",
        )
        first.attempt = one
        first.save(update_fields=("attempt",))
        two = StudentAssessmentAttempt.objects.create(
            assignment=first.assignment, attempt_number=2, status=status,
        )
        if not with_submission:
            return two, None
        second = Submission.objects.create(
            assignment=first.assignment, attempt=two, status=submission_status,
            earned_points=earned, total_points=1,
        )
        return two, second

    def approve(self, submission):
        return ParentReportRequest.objects.create(
            parent=self.parent, submission=submission, status="APPROVED",
            reviewed_by=self.teacher, reviewed_at=timezone.now(),
        )

    def test_empty_and_no_approved_reports(self):
        self.assertEqual(self.results(), [])
        self.make_result(request_status="PENDING")
        self.make_result(request_status="REJECTED")
        self.assertEqual(self.results(), [])

    def test_scoped_dashboard_uses_own_reports_and_approved_final_recommendation(self):
        self.link(student=self.other_student)
        own = self.make_result(title="Own assessment")
        self.make_result(student=self.other_student, title="Other learner assessment")
        pending = self.make_result(request_status="PENDING", title="Own pending report")
        self.make_result(student=self.other_student, request_status="PENDING")
        newer = self.make_result(title="Newer result")
        hidden = self.make_result(title="Unreleased result", result_release_mode="MANUAL")
        for report in (own, hidden):
            ResultRecommendation.objects.create(
                submission=report.submission, status="APPROVED", source="GEMINI",
                generated_content={"summary": "Raw draft"}, final_content={"summary": "Teacher final"},
                reviewed_at=timezone.now(), reviewed_by=self.teacher,
            )
        ResultRecommendation.objects.create(
            submission=newer.submission, status="PENDING_TEACHER_REVIEW", source="GEMINI",
            generated_content={"summary": "Pending draft"},
        )
        response = self.client.get(reverse("parent_portal:dashboard-summary"), {"student_id": self.student.pk})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        data = response.json()
        self.assertEqual(data["student_id"], self.student.pk)
        self.assertEqual(data["pending_requests_total"], 1)
        self.assertEqual(data["approved_reports_total"], 2)
        self.assertEqual([item["request_id"] for item in data["pending_requests"]], [pending.pk])
        self.assertEqual({item["request_id"] for item in data["recent_approved_reports"]}, {own.pk, newer.pk})
        self.assertEqual([item["request_id"] for item in data["results"]], [own.pk, newer.pk])
        self.assertEqual([(item["skill_name"], item["earned"], item["possible"], item["percentage"], item["level"])
                          for item in data["skill_progress"]], [("Addition", 2, 2, 100, "Proficient")])
        self.assertEqual(data["recommendation"], {
            "request_id": own.pk, "assessment_title": "Own assessment", "summary": "Teacher final",
        })

    def test_scoped_dashboard_denies_unverified_unrelated_and_ambiguous_ids(self):
        self.link(student=self.other_student, verified=False)
        url = reverse("parent_portal:dashboard-summary")
        for query in (f"student_id={self.other_student.pk}", "student_id=999999", "student_id=0",
                      f"student_id={self.student.pk}&student_id={self.student.pk}"):
            with self.subTest(query=query):
                self.assertEqual(self.client.get(f"{url}?{query}").status_code, 404)
    def test_exact_minimal_contract_and_authoritative_percentage(self):
        request = self.make_result(earned=1, total=8)
        response = self.client.get(self.url)
        row = response.data["results"][0]
        self.assertEqual(set(row), {
            "request_id", "assessment_title", "submitted_at",
            "earned_points", "total_points", "percentage",
        })
        self.assertEqual(row["request_id"], request.pk)
        self.assertEqual(row["assessment_title"], request.submission.assignment.assessment.title)
        self.assertEqual(row["earned_points"], 1)
        self.assertEqual(row["total_points"], 8)
        self.assertEqual(row["percentage"], 12)  # Shared round-to-even rule.
        self.assertEqual(response["Cache-Control"], "private, no-store")

    def test_multiple_results_are_chronological_by_submission_not_approval(self):
        requests = [self.make_result() for _ in range(3)]
        now = timezone.now()
        for index, request in enumerate(requests):
            Submission.objects.filter(pk=request.submission_id).update(
                submitted_at=now - timedelta(days=index),
            )
        self.assertEqual([row["request_id"] for row in self.results()],
                         [request.pk for request in reversed(requests)])

    def test_selected_learner_isolated_from_other_verified_learner(self):
        self.link(student=self.other_student)
        own = self.make_result()
        other = self.make_result(student=self.other_student)
        self.assertEqual([row["request_id"] for row in self.results()], [own.pk])
        self.assertEqual([row["request_id"] for row in self.results(self.trend_url(self.other_student.pk))],
                         [other.pk])

    def test_unrelated_unverified_nonexistent_and_zero_share_safe_404(self):
        self.link(student=self.other_student, verified=False)
        self.make_result(student=self.other_student)
        for student_id in (self.other_student.pk, 999999, 0):
            with self.subTest(student_id=student_id):
                response = self.client.get(self.trend_url(student_id))
                self.assertEqual(response.status_code, 404)
                self.assertEqual(set(response.data), {"detail"})

    def test_revoked_link_hides_previously_approved_results(self):
        self.make_result()
        self.parent.parent_student_links.update(is_verified=False)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_other_parents_approval_cannot_authorize_current_result(self):
        self.link(parent=self.other_parent)
        self.make_result(parent=self.other_parent)
        self.assertEqual(self.results(), [])

    def test_cross_parent_cannot_probe_unrelated_learner(self):
        self.make_result()
        self.authenticate(self.other_parent)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def test_anonymous_and_non_parent_roles_denied(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.url).status_code, 401)
        for user in (self.student, self.teacher, self.admin_user):
            self.authenticate(user)
            self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_mutation_methods_not_allowed(self):
        for method in ("post", "put", "patch", "delete"):
            with self.subTest(method=method):
                self.assertEqual(getattr(self.client, method)(self.url).status_code, 405)

    def test_manual_unreleased_excluded_then_closed_and_archived_visible(self):
        request = self.make_result(result_release_mode="MANUAL")
        self.assertEqual(self.results(), [])
        assessment = request.submission.assignment.assessment
        assessment.status = "CLOSED"
        assessment.save(update_fields=("status",))
        self.assertEqual(self.results(), [])
        assessment.results_released_at = timezone.now()
        for status in ("CLOSED", "ARCHIVED"):
            assessment.status = status
            assessment.save(update_fields=("status", "results_released_at"))
            self.assertEqual([row["request_id"] for row in self.results()], [request.pk])

    def test_immediate_closed_and_archived_results_visible(self):
        requests = [self.make_result(status=status) for status in ("CLOSED", "ARCHIVED")]
        self.assertEqual([row["request_id"] for row in self.results()], [r.pk for r in requests])

    def test_draft_and_dormant_lifecycle_states_excluded(self):
        for status in ("DRAFT", "FOR_REVIEW", "APPROVED"):
            self.make_result(status=status)
        self.assertEqual(self.results(), [])

    def test_unscored_or_invalid_totals_excluded(self):
        for values in ({"submission_status": "SUBMITTED"}, {"earned": 2},
                       {"earned": 0, "total": 0}):
            self.make_result(**values)
        valid = self.make_result(earned=0, total=1, submission_status="RESULT_PUBLISHED")
        self.assertEqual([row["request_id"] for row in self.results()], [valid.pk])
        self.assertEqual(self.results()[0]["percentage"], 0)

    def test_incomplete_attempt_submission_excluded(self):
        request = self.make_result()
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=request.submission.assignment, attempt_number=1, status="ACTIVE",
        )
        request.submission.attempt = attempt
        request.submission.save(update_fields=("attempt",))
        self.assertEqual(self.results(), [])

    def test_superseded_approved_report_does_not_authorize_new_official(self):
        historical = self.make_result(earned=0)
        _, second = self.add_retake(historical)
        self.assertEqual(self.results(), [])
        self.assertEqual(get_parent_report_request(self.parent, historical.pk).pk, historical.pk)
        current = self.approve(second)
        self.assertEqual([row["request_id"] for row in self.results()], [current.pk])

    def test_lower_retake_keeps_only_first_official_report(self):
        first = self.make_result()
        _, second = self.add_retake(first, earned=0)
        self.approve(second)
        self.assertEqual([row["request_id"] for row in self.results()], [first.pk])

    def test_tied_retake_keeps_first_official_report(self):
        first = self.make_result()
        _, second = self.add_retake(first)
        self.approve(second)
        self.assertEqual([row["request_id"] for row in self.results()], [first.pk])

    def test_ready_or_active_retake_suppresses_prior_result(self):
        for status in ("READY", "ACTIVE"):
            first = self.make_result()
            self.add_retake(first, status=status, with_submission=False)
        self.assertEqual(self.results(), [])

    def test_pending_grading_retake_suppresses_prior_result(self):
        first = self.make_result()
        self.add_retake(first, submission_status="SUBMITTED")
        self.assertEqual(self.results(), [])

    def test_expired_started_retake_awaiting_finalization_excluded(self):
        first = self.make_result(duration_minutes=10)
        attempt, _ = self.add_retake(first, status="EXPIRED", with_submission=False)
        attempt.started_at = timezone.now() - timedelta(hours=1)
        attempt.expires_at = attempt.started_at + timedelta(minutes=10)
        attempt.save(update_fields=("started_at", "expires_at"))
        self.assertEqual(self.results(), [])

    def test_six_latest_eligible_results_with_deterministic_timestamp_ties(self):
        requests = [self.make_result() for _ in range(8)]
        Submission.objects.all().update(submitted_at=timezone.now())
        rows = self.results()
        self.assertEqual([row["request_id"] for row in rows], [r.pk for r in requests[-6:]])

    def test_ineligible_newer_records_do_not_displace_valid_six(self):
        eligible = [self.make_result() for _ in range(6)]
        for _ in range(7):
            self.make_result(earned=2)
        self.assertEqual([row["request_id"] for row in self.results()], [r.pk for r in eligible])

    def test_constant_queries_and_read_only_legacy_compatibility(self):
        for _ in range(8):
            self.make_result()
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(len(self.results()), 6)
        self.assertEqual(len(queries), 4)
        self.assertTrue(all(is_read_only_query(q["sql"]) for q in queries))
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)

    def test_batched_scan_reaches_eligible_results_after_invalid_first_batch(self):
        eligible = [self.make_result() for _ in range(6)]
        for _ in range(100):
            self.make_result(earned=2)
        with self.assertNumQueries(6):
            self.assertEqual([row["request_id"] for row in self.results()],
                             [r.pk for r in eligible])

    def test_existing_attempt_reads_are_also_read_only(self):
        first = self.make_result()
        self.add_retake(first, earned=0)
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(len(self.results()), 1)
        self.assertEqual(len(queries), 4)
        self.assertTrue(all(is_read_only_query(q["sql"]) for q in queries))
