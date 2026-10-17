"""Real API/service coverage; PostgreSQL races explicitly skip on SQLite."""

from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.db.models.query import QuerySet
from django.forms import modelform_factory
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from notifications.models import Notification
from .integrity import MAX_EVENTS, IntegritySignalError, record_signal, student_policy, teacher_policy, teacher_summary
from .models import (
    Assessment, AssessmentIntegritySignal, Choice, Question, StudentAnswer,
    StudentAssessmentAssignment, StudentAssessmentAttempt, StudentAssessmentDraft, Submission,
)
from .services import (
    archive_assessment, assign_student, close_assessment, duplicate_assessment,
    finalize_expired_assessment_attempt, grant_assessment_retake, publish_assessment,
    start_timed_assessment_assignment, submit_assessment_answers,
)
from .test_api_duplicate import AssessmentDuplicateFixtureMixin


class IntegrityFixture:
    def prepare(self):
        User = get_user_model()
        self.teacher = User.objects.create_user(username="integrity-teacher", role="TEACHER")
        self.other_teacher = User.objects.create_user(username="integrity-other", role="TEACHER")
        self.student = User.objects.create_user(username="integrity-student", role="STUDENT")
        self.other_student = User.objects.create_user(username="integrity-other-student", role="STUDENT")
        self.admin = User.objects.create_user(username="integrity-admin", role="ADMIN", is_superuser=True)
        self.parent = User.objects.create_user(username="integrity-parent", role="PARENT")
        self.assessment = Assessment.objects.create(created_by=self.teacher, title="Controlled assessment",
                                                    subject="Science", status="PUBLISHED", track_focus_changes=True)
        self.question = Question.objects.create(assessment=self.assessment, prompt="Controlled prompt", points=2, position=1)
        self.correct = Choice.objects.create(question=self.question, text="Correct", is_correct=True, position=1)
        Choice.objects.create(question=self.question, text="Other", position=2)
        self.assignment = assign_student(self.assessment.pk, self.teacher, self.student.pk)
        self.attempt = self.assignment.attempts.get()
        self.now = timezone.now()

    def record(self, event_id=None, attempt=None):
        return record_signal(self.assignment.pk, self.student, attempt_id=(attempt or self.attempt).pk,
                             event_id=event_id or uuid4(), event_type="PAGE_HIDDEN")

    def submit(self):
        return submit_assessment_answers(self.assignment.pk, self.student, [
            {"question_id": self.question.pk, "choice_id": self.correct.pk},
        ])

    def timed(self):
        self.assessment.duration_minutes = 5
        self.assessment.save(update_fields=("duration_minutes",))
        start_timed_assessment_assignment(self.assignment.pk, self.student)
        self.assignment.refresh_from_db()
        self.attempt.refresh_from_db()


class IntegrityAPITests(IntegrityFixture, APITestCase):
    def setUp(self):
        cache.clear()
        self.prepare()
        self.client.force_authenticate(self.student)
        self.url = reverse("assessments:assigned-integrity", args=[self.assignment.pk])
        self.policy_url = reverse("assessments:integrity-policy", args=[self.assessment.pk])

    def post(self, **changes):
        body = {"attempt_id": self.attempt.pk, "event_id": str(uuid4()), "event_type": "PAGE_HIDDEN"}
        body.update(changes)
        return self.client.post(self.url, body, format="json")

    def summary_url(self, submission, assessment=None):
        return reverse("assessments:submission-integrity", args=[(assessment or self.assessment).pk, submission.pk])

    def assert_error(self, response, code, status):
        self.assertEqual(response.status_code, status, response.data)
        self.assertEqual(response.data["code"], code)
        self.assertEqual(set(response.data), {"code", "detail"})
        self.assertEqual(response["Cache-Control"], "no-store")

    def test_policy_get_exact_current_untimed_ready_and_read_only(self):
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, {
            "tracking_enabled": True, "attempt_id": self.attempt.pk, "event_type": "PAGE_HIDDEN",
            "max_events": 200, "recorded_count": 0, "limit_reached": False,
            "recording_allowed": True, "unavailable_reason": None,
        })
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "READY")

    def test_legacy_missing_attempt_is_not_repaired_by_get_or_post(self):
        attempt_id = self.attempt.pk
        self.attempt.delete()
        response = self.client.get(self.url)
        self.assertIsNone(response.data["attempt_id"])
        self.assertFalse(response.data["recording_allowed"])
        self.assertEqual(response.data["unavailable_reason"], "integrity.attempt_unavailable")
        self.assert_error(self.post(attempt_id=attempt_id), "integrity.attempt_unavailable", 409)
        self.assertFalse(self.assignment.attempts.exists())

    def test_legacy_submission_disables_attempt_one_policy_without_writes(self):
        # Supported legacy linkage: the submission predates its Attempt link,
        # and an untimed compatibility Attempt can still be stored as READY.
        Submission.objects.create(assignment=self.assignment, attempt=None, status="SCORED",
                                  earned_points=2, total_points=2)
        attempts_before = list(self.assignment.attempts.values())
        submissions_before = list(self.assignment.submissions.values())
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["attempt_id"], self.attempt.pk)
        self.assertFalse(response.data["recording_allowed"])
        self.assertEqual(response.data["unavailable_reason"], "submission.already_submitted")
        self.assertGreater(len(queries), 0)
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))
        self.assertEqual(list(self.assignment.attempts.values()), attempts_before)
        self.assertEqual(list(self.assignment.submissions.values()), submissions_before)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_legacy_submission_rejects_attempt_one_post_without_mutation(self):
        Submission.objects.create(assignment=self.assignment, attempt=None, status="SCORED",
                                  earned_points=2, total_points=2)
        attempts_before = list(self.assignment.attempts.values())
        submissions_before = list(self.assignment.submissions.values())
        assignment_before = StudentAssessmentAssignment.objects.values().get(pk=self.assignment.pk)
        self.assert_error(self.post(), "submission.already_submitted", 409)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())
        self.assertEqual(list(self.assignment.attempts.values()), attempts_before)
        self.assertEqual(list(self.assignment.submissions.values()), submissions_before)
        self.assertEqual(StudentAssessmentAssignment.objects.values().get(pk=self.assignment.pk), assignment_before)

    def legacy_submitted_retake(self):
        identity = uuid4()
        self.record(identity)
        submission = self.submit()
        # Represent historical null linkage without inventing a completed
        # Attempt: real submission above establishes its terminal state.
        Submission.objects.filter(pk=submission.pk).update(attempt=None)
        second = grant_assessment_retake(self.assessment.pk, self.teacher, self.assignment.pk)
        return second, identity

    def test_legacy_submission_does_not_block_authorized_retake(self):
        second, identity = self.legacy_submitted_retake()
        submissions_before = list(self.assignment.submissions.values())
        attempts_before = list(self.assignment.attempts.values())
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["attempt_id"], second.pk)
        self.assertTrue(response.data["recording_allowed"])
        self.assertEqual(response.data["recorded_count"], 0)
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))
        self.assertEqual(list(self.assignment.attempts.values()), attempts_before)
        self.assert_error(self.post(), "integrity.attempt_mismatch", 409)
        result = self.post(attempt_id=second.pk, event_id=str(identity))
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.data["recorded_count"], 1)
        self.assertEqual(AssessmentIntegritySignal.objects.filter(attempt=self.attempt, event_id=identity).count(), 1)
        self.assertEqual(AssessmentIntegritySignal.objects.filter(attempt=second, event_id=identity).count(), 1)
        self.assertEqual(list(self.assignment.submissions.values()), submissions_before)

    def test_submitted_retake_is_independently_ineligible_after_legacy_result(self):
        second, _ = self.legacy_submitted_retake()
        self.assertEqual(self.post(attempt_id=second.pk).status_code, 201)
        submission = self.submit()
        self.assertEqual(submission.attempt_id, second.pk)
        attempts_before = list(self.assignment.attempts.values())
        submissions_before = list(self.assignment.submissions.values())
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["attempt_id"], second.pk)
        self.assertFalse(response.data["recording_allowed"])
        self.assertEqual(response.data["unavailable_reason"], "submission.already_submitted")
        self.assertEqual(response.data["recorded_count"], 1)
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))
        self.assert_error(self.post(attempt_id=second.pk), "submission.already_submitted", 409)
        self.assertEqual(AssessmentIntegritySignal.objects.filter(attempt=self.attempt).count(), 1)
        self.assertEqual(AssessmentIntegritySignal.objects.filter(attempt=second).count(), 1)
        self.assertEqual(list(self.assignment.attempts.values()), attempts_before)
        self.assertEqual(list(self.assignment.submissions.values()), submissions_before)

    def test_disabled_policy_and_write_denial(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(track_focus_changes=False)
        response = self.client.get(self.url)
        self.assertFalse(response.data["tracking_enabled"])
        self.assertIsNone(response.data["max_events"])
        self.assertIsNone(response.data["event_type"])
        self.assert_error(self.post(), "integrity.tracking_disabled", 409)

    def test_timed_prestart_policy_never_starts_timer(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(duration_minutes=5)
        response = self.client.get(self.url)
        self.assertTrue(response.data["tracking_enabled"])
        self.assertFalse(response.data["recording_allowed"])
        self.assertEqual(response.data["unavailable_reason"], "assignment.not_started")
        self.assert_error(self.post(), "assignment.not_started", 403)
        self.assignment.refresh_from_db()
        self.attempt.refresh_from_db()
        self.assertIsNone(self.assignment.started_at)
        self.assertEqual(self.attempt.status, "READY")

    def test_timed_active_event_and_server_timestamp(self):
        self.timed()
        recorded_at = self.attempt.started_at + timedelta(seconds=1)
        with patch("assessments.integrity.timezone.now", return_value=recorded_at):
            result = self.post()
        self.assertEqual(result.status_code, 201)
        row = AssessmentIntegritySignal.objects.get()
        self.assertEqual(row.recorded_at, recorded_at)
        self.assertEqual(row.attempt_id, self.attempt.pk)
        self.assertEqual(set(result.data), {"created", "event_id", "event_type", "recorded_at", "recorded_count", "max_events", "limit_reached"})

    def test_untimed_ready_accepts_without_academic_mutation(self):
        before_assignment = StudentAssessmentAssignment.objects.get(pk=self.assignment.pk).__dict__.copy()
        before_attempt = StudentAssessmentAttempt.objects.get(pk=self.attempt.pk).__dict__.copy()
        notifications = Notification.objects.count()
        self.assertEqual(self.post().status_code, 201)
        self.assignment.refresh_from_db()
        self.attempt.refresh_from_db()
        for key, value in before_assignment.items():
            if key != "_state":
                self.assertEqual(getattr(self.assignment, key), value)
        for key, value in before_attempt.items():
            if key != "_state":
                self.assertEqual(getattr(self.attempt, key), value)
        self.assertFalse(Submission.objects.exists())
        self.assertFalse(StudentAssessmentDraft.objects.exists())
        self.assertFalse(StudentAnswer.objects.exists())
        self.assertEqual(Notification.objects.count(), notifications)

    def test_duplicate_returns_original_timestamp(self):
        event = str(uuid4())
        first = self.post(event_id=event)
        second = self.post(event_id=event)
        self.assertEqual((first.status_code, second.status_code), (201, 200))
        self.assertFalse(second.data["created"])
        self.assertEqual(first.data["recorded_at"], second.data["recorded_at"])
        self.assertEqual(AssessmentIntegritySignal.objects.count(), 1)

    def test_exact_200_cap_and_duplicate_at_cap(self):
        first = self.record()
        for _ in range(MAX_EVENTS - 1):
            self.record()
        self.assertEqual(AssessmentIntegritySignal.objects.count(), MAX_EVENTS)
        self.assert_error(self.post(), "integrity.limit_reached", 409)
        response = self.post(event_id=str(first["event_id"]))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["limit_reached"])
        self.assertEqual(response.data["recorded_count"], MAX_EVENTS)
        policy = self.client.get(self.url).data
        self.assertTrue(policy["limit_reached"])
        self.assertFalse(policy["recording_allowed"])
        self.assertEqual(AssessmentIntegritySignal.objects.count(), MAX_EVENTS)
        self.assertFalse(Submission.objects.exists())

    def test_strict_ids_uuids_event_type_and_unknown_fields(self):
        for field, values in {
            "attempt_id": [True, False, 1.5, "1", 0, -1, 9_007_199_254_740_992, None, [], {}],
            "event_id": [None, 123, [], {}, "bad", "a" * 36],
            "event_type": [None, "BLUR", "PAGE_VISIBLE", True],
            "recorded_at": ["2020-01-01T00:00:00Z"],
            "metadata": [{"url": "private"}],
        }.items():
            for value in values:
                with self.subTest(field=field, value=value):
                    self.assert_error(self.post(**{field: value}), "integrity.invalid_request", 400)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_missing_fields_nonobjects_and_malformed_json(self):
        for body in ({}, {"event_id": str(uuid4())}, [], True, None):
            self.assert_error(self.client.post(self.url, body, format="json"), "integrity.invalid_request", 400)
        self.assert_error(self.client.post(self.url, "{broken", content_type="application/json"), "integrity.invalid_request", 400)

    def test_payload_bound_and_unsupported_query_parameters(self):
        self.assert_error(self.post(metadata="x" * 2000), "integrity.payload_too_large", 413)
        self.assert_error(self.client.get(self.url + "?attempt_id=1"), "integrity.invalid_request", 400)

    def test_wrong_role_and_anonymous_requests_cannot_record(self):
        for actor in (self.teacher, self.admin, self.parent):
            self.client.force_authenticate(actor)
            self.assertEqual(self.post().status_code, 403)
            self.assertEqual(self.client.get(self.url).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.post().status_code, 401)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_other_student_and_foreign_attempt_fail_closed(self):
        self.client.force_authenticate(self.other_student)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.post().status_code, 404)
        self.client.force_authenticate(self.student)
        other = assign_student(self.assessment.pk, self.teacher, self.other_student.pk)
        self.assert_error(self.post(attempt_id=other.attempts.get().pk), "integrity.attempt_mismatch", 409)

    def test_inactive_or_demoted_actor_is_rechecked(self):
        for changes in ({"is_active": False}, {"is_active": True, "role": "PARENT"}):
            get_user_model().objects.filter(pk=self.student.pk).update(**changes)
            self.assertEqual(self.post().status_code, 403)
            self.assertEqual(self.client.get(self.url).status_code, 403)

    def test_all_nonpublished_states_reject_without_mutation(self):
        for state in ("DRAFT", "FOR_REVIEW", "APPROVED", "CLOSED", "ARCHIVED"):
            Assessment.objects.filter(pk=self.assessment.pk).update(status=state)
            self.assert_error(self.post(), "assessment.not_published", 409)
            self.assertFalse(self.client.get(self.url).data["recording_allowed"])
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_future_open_and_passed_deadline(self):
        self.assignment.available_from = self.now + timedelta(hours=1)
        self.assignment.save()
        self.assert_error(self.post(), "assignment.not_open", 403)
        self.assignment.available_from = None
        self.assignment.due_at = self.now - timedelta(seconds=1)
        self.assignment.save()
        self.assert_error(self.post(), "assignment.deadline_passed", 403)

    def test_timed_expiry_does_not_finalize_or_repair(self):
        self.timed()
        with patch("assessments.integrity.timezone.now", return_value=self.attempt.expires_at):
            self.assert_error(self.post(), "assignment.expired", 403)
        self.assertFalse(Submission.objects.exists())
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, "ACTIVE")

    def test_terminal_attempts_and_submitted_attempt_reject(self):
        for state in ("EXPIRED", "CANCELLED", "COMPLETED"):
            StudentAssessmentAttempt.objects.filter(pk=self.attempt.pk).update(status=state)
            self.assert_error(self.post(), "integrity.attempt_terminal", 409)
        StudentAssessmentAttempt.objects.filter(pk=self.attempt.pk).update(status="READY")
        self.submit()
        self.assert_error(self.post(), "submission.already_submitted", 409)

    def test_cutoff_crossed_during_insert_rolls_back_signal(self):
        self.timed()
        clock = [timezone.now()]
        original = AssessmentIntegritySignal.objects.create
        def insert(**values):
            result = original(**values)
            clock[0] = self.attempt.expires_at
            return result
        with patch("assessments.integrity.timezone.now", side_effect=lambda: clock[0]), \
                patch.object(AssessmentIntegritySignal.objects, "create", side_effect=insert):
            self.assert_error(self.post(), "assignment.expired", 403)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_unrelated_integrity_error_is_not_treated_as_a_duplicate(self):
        with patch.object(AssessmentIntegritySignal.objects, "create", side_effect=IntegrityError("private SQL")):
            response = self.post()
        self.assert_error(response, "integrity.unavailable", 503)
        self.assertNotIn("private", str(response.data))
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_throttle_is_defense_in_depth_not_the_cap(self):
        with patch("assessments.views.IntegritySignalThrottle.rate", "1/min"):
            self.assertEqual(self.post().status_code, 201)
            self.assertEqual(self.post().status_code, 429)
        self.assertEqual(AssessmentIntegritySignal.objects.count(), 1)

    def test_query_cost_is_constant_and_bounded(self):
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(self.post().status_code, 201)
        self.assertLessEqual(len(queries), 16)
        self.assertFalse(any(row["sql"].lstrip().upper().startswith("UPDATE ") for row in queries))

    def test_retake_has_distinct_identity_cap_and_historical_summary(self):
        event_id = uuid4()
        first = self.record(event_id)
        submission_one = self.submit()
        second = grant_assessment_retake(self.assessment.pk, self.teacher, self.assignment.pk)
        self.assertEqual(self.client.get(self.url).data["attempt_id"], second.pk)
        self.assert_error(self.post(), "integrity.attempt_mismatch", 409)
        self.record(event_id, second)
        submission_two = self.submit()
        self.client.force_authenticate(self.teacher)
        first_summary = self.client.get(self.summary_url(submission_one))
        second_summary = self.client.get(self.summary_url(submission_two))
        self.assertEqual(first_summary.data["recorded_count"], 1)
        self.assertEqual(second_summary.data["recorded_count"], 1)
        self.assertEqual(AssessmentIntegritySignal.objects.filter(event_id=first["event_id"]).count(), 2)

    def test_teacher_summary_is_exact_bounded_chronological_and_read_only(self):
        for seconds in (2, 0, 1):
            with patch("assessments.integrity.timezone.now", return_value=self.now + timedelta(seconds=seconds)):
                self.record()
        submission = self.submit()
        self.client.force_authenticate(self.teacher)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.summary_url(submission))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(set(response.data), {"tracking_enabled", "recorded_count", "limit_reached", "max_events", "events"})
        times = [event["recorded_at"] for event in response.data["events"]]
        self.assertEqual(times, sorted(times))
        self.assertEqual(response.data["recorded_count"], 3)
        self.assertTrue(all(set(event) == {"recorded_at"} for event in response.data["events"]))
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries))

    def test_teacher_empty_disabled_and_capped_states(self):
        submission = self.submit()
        empty = teacher_summary(self.assessment.pk, submission.pk, self.teacher)
        self.assertEqual((empty["recorded_count"], empty["events"]), (0, []))
        AssessmentIntegritySignal.objects.bulk_create([
            AssessmentIntegritySignal(attempt=self.attempt, event_id=uuid4()) for _ in range(MAX_EVENTS)
        ])
        capped = teacher_summary(self.assessment.pk, submission.pk, self.teacher)
        self.assertTrue(capped["limit_reached"])
        self.assertEqual(len(capped["events"]), MAX_EVENTS)
        Assessment.objects.filter(pk=self.assessment.pk).update(track_focus_changes=False)
        disabled = teacher_summary(self.assessment.pk, submission.pk, self.teacher)
        self.assertFalse(disabled["tracking_enabled"])
        self.assertIsNone(disabled["max_events"])
        self.assertEqual(disabled["events"], [])

    def test_teacher_cross_owner_assessment_mismatch_and_legacy_null_attempt(self):
        submission = self.submit()
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.client.get(self.summary_url(submission)).status_code, 404)
        self.client.force_authenticate(self.teacher)
        other = Assessment.objects.create(created_by=self.teacher, title="Other", subject="Science")
        self.assertEqual(self.client.get(self.summary_url(submission, other)).status_code, 404)
        Submission.objects.filter(pk=submission.pk).update(attempt=None)
        self.assertEqual(self.client.get(self.summary_url(submission)).status_code, 404)

    def test_teacher_summary_rejects_other_roles_and_inactive_teacher(self):
        submission = self.submit()
        for actor in (self.student, self.parent, self.admin):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.get(self.summary_url(submission)).status_code, 403)
        self.client.force_authenticate(self.teacher)
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.summary_url(submission)).status_code, 403)

    def test_teacher_summary_rejects_corrupt_cross_student_attempt_correlation(self):
        submission = self.submit()
        other = assign_student(self.assessment.pk, self.teacher, self.other_student.pk)
        other_attempt = other.attempts.get()
        other_attempt.status = "COMPLETED"
        other_attempt.save(update_fields=("status",))
        Submission.objects.filter(pk=submission.pk).update(attempt=other_attempt)
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.get(self.summary_url(submission)).status_code, 404)

    def test_source_shape_constraints_and_attempt_cascade(self):
        first = self.record()
        for values in ({"event_id": first["event_id"]}, {"event_id": uuid4(), "event_type": "BLUR"}):
            with self.assertRaises(IntegrityError), transaction.atomic():
                AssessmentIntegritySignal.objects.create(attempt=self.attempt, **values)
        row = AssessmentIntegritySignal.objects.get()
        self.assertEqual(set(row.__dict__) - {"_state"}, {"id", "attempt_id", "event_id", "event_type", "recorded_at"})
        self.attempt.delete()
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_get_only_teacher_endpoint_and_allowed_student_methods(self):
        self.assertEqual(self.client.patch(self.url, {}, format="json").status_code, 405)
        submission = self.submit()
        self.client.force_authenticate(self.teacher)
        self.assertEqual(self.client.post(self.summary_url(submission), {}, format="json").status_code, 405)

    def test_existing_student_and_result_contracts_are_unchanged(self):
        self.record()
        detail = self.client.get(reverse("assessments:assigned-detail", args=[self.assignment.pk]))
        self.assertNotIn("track_focus_changes", detail.data)
        self.assertNotIn("integrity", detail.data)
        submission = self.submit()
        self.client.force_authenticate(self.teacher)
        result = self.client.get(reverse("assessments:teacher-submission-result-detail", args=[self.assessment.pk, submission.pk]))
        self.assertEqual(result.data["earned_points"], 2)
        self.assertNotIn("tracking_enabled", result.data)
        self.assertNotIn("integrity", result.data)


class IntegritySettingTests(AssessmentDuplicateFixtureMixin, APITestCase):
    def setUp(self):
        self.assessment = self.make_source()
        self.url = reverse("assessments:integrity-policy", args=[self.assessment.pk])
        self.client.force_authenticate(self.teacher)

    def test_new_default_off_and_generic_admin_form_cannot_edit(self):
        self.assertFalse(self.assessment.track_focus_changes)
        self.assertNotIn("track_focus_changes", modelform_factory(Assessment, fields="__all__").base_fields)

    def test_owner_can_toggle_draft_only_through_dedicated_api(self):
        for value in (True, False):
            response = self.client.patch(self.url, {"tracking_enabled": value}, format="json")
            self.assertEqual(response.status_code, 200)
            self.assessment.refresh_from_db()
            self.assertEqual(self.assessment.track_focus_changes, value)
            self.assertEqual(self.client.get(self.url).data, {"tracking_enabled": value})

    def test_stale_generic_metadata_or_admin_save_cannot_overwrite_policy(self):
        stale = Assessment.objects.get(pk=self.assessment.pk)
        self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 200)
        stale.title = "Updated metadata"
        stale.save()
        self.assessment.refresh_from_db()
        self.assertTrue(self.assessment.track_focus_changes)
        self.assertEqual(self.assessment.title, "Updated metadata")

    def test_setting_payload_is_strict(self):
        for value in (None, 1, 0, "true", [], {}):
            self.assertEqual(self.client.patch(self.url, {"tracking_enabled": value}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.url, {}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True, "extra": 1}, format="json").status_code, 400)

    def test_unauthorized_policy_changes_are_rejected(self):
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 404)
        for actor in (self.student, self.parent, self.admin):
            self.client.force_authenticate(actor)
            self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 403)
        self.client.force_authenticate(self.teacher)
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 403)

    def test_all_non_draft_states_are_immutable(self):
        for state in ("FOR_REVIEW", "APPROVED", "PUBLISHED", "CLOSED", "ARCHIVED"):
            Assessment.objects.filter(pk=self.assessment.pk).update(status=state)
            response = self.client.patch(self.url, {"tracking_enabled": True}, format="json")
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["code"], "integrity.policy_locked")
        self.assessment.refresh_from_db()
        self.assertFalse(self.assessment.track_focus_changes)

    def test_setting_rechecks_status_after_authoritative_lock(self):
        original = QuerySet.first
        def concurrent_publish(rows):
            if rows.model == Assessment and rows.query.select_for_update:
                Assessment.objects.filter(pk=self.assessment.pk).update(status="PUBLISHED")
            return original(rows)
        with patch.object(QuerySet, "first", concurrent_publish):
            self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 409)
        self.assessment.refresh_from_db()
        self.assertFalse(self.assessment.track_focus_changes)

    def test_publish_preserves_opt_in_and_duplicate_requires_new_opt_in(self):
        self.assertEqual(self.client.patch(self.url, {"tracking_enabled": True}, format="json").status_code, 200)
        published = publish_assessment(self.assessment.pk, self.teacher)
        self.assertTrue(published.valid)
        self.assessment.refresh_from_db()
        self.assertTrue(self.assessment.track_focus_changes)
        duplicate = duplicate_assessment(self.assessment.pk, self.teacher)
        self.assertEqual(duplicate.status, "DRAFT")
        self.assertFalse(duplicate.track_focus_changes)

    def test_legacy_generic_metadata_endpoint_cannot_toggle_policy(self):
        response = self.client.patch(reverse("assessments:detail", args=[self.assessment.pk]),
                                     {"track_focus_changes": True}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("track_focus_changes", response.data)
        self.assessment.refresh_from_db()
        self.assertFalse(self.assessment.track_focus_changes)


@skipUnless(connection.vendor == "postgresql", "Integrity serialization requires disposable PostgreSQL row locks.")
class IntegrityPostgreSQLTests(IntegrityFixture, TransactionTestCase):
    def setUp(self):
        self.prepare()

    def race(self, first, second):
        barrier = Barrier(2)
        def run(operation):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                try:
                    return operation()
                except IntegritySignalError as exc:
                    return exc.code
            finally:
                close_old_connections()
        with ThreadPoolExecutor(max_workers=2) as pool:
            jobs = [pool.submit(run, operation) for operation in (first, second)]
            return [job.result(timeout=20) for job in jobs]

    def test_same_uuid_race_returns_one_original_record(self):
        identity = uuid4()
        receipts = self.race(lambda: self.record(identity), lambda: self.record(identity))
        self.assertEqual(AssessmentIntegritySignal.objects.count(), 1)
        self.assertEqual(sorted(row["created"] for row in receipts), [False, True])
        self.assertEqual(receipts[0]["recorded_at"], receipts[1]["recorded_at"])

    def test_concurrent_distinct_events_cannot_cross_cap(self):
        AssessmentIntegritySignal.objects.bulk_create([
            AssessmentIntegritySignal(attempt=self.attempt, event_id=uuid4()) for _ in range(MAX_EVENTS - 1)
        ])
        results = self.race(self.record, self.record)
        self.assertEqual(sum(isinstance(row, dict) for row in results), 1)
        self.assertIn("integrity.limit_reached", results)
        self.assertEqual(AssessmentIntegritySignal.objects.count(), MAX_EVENTS)

    def test_event_versus_submission(self):
        results = self.race(self.record, self.submit)
        self.assertTrue(isinstance(results[0], dict) or results[0] == "submission.already_submitted")
        submission = Submission.objects.get()
        self.assertFalse(AssessmentIntegritySignal.objects.filter(recorded_at__gt=submission.submitted_at).exists())
        with self.assertRaises(IntegritySignalError):
            self.record()

    def test_event_versus_close(self):
        results = self.race(self.record, lambda: close_assessment(self.assessment.pk, self.teacher))
        self.assertTrue(isinstance(results[0], dict) or results[0] == "assessment.not_published")
        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, "CLOSED")
        with self.assertRaises(IntegritySignalError):
            self.record()

    def test_event_versus_expired_timeout(self):
        self.timed()
        for row in (self.assignment, self.attempt):
            row.started_at = timezone.now() - timedelta(minutes=6)
            row.expires_at = timezone.now() - timedelta(minutes=1)
            row.save(update_fields=("started_at", "expires_at"))
        results = self.race(self.record, lambda: finalize_expired_assessment_attempt(self.assignment.pk, self.student))
        self.assertIn(results[0], ("assignment.expired", "submission.already_submitted"))
        self.assertEqual(Submission.objects.count(), 1)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_stale_event_versus_retake_never_attaches_to_new_attempt(self):
        self.submit()
        results = self.race(self.record, lambda: grant_assessment_retake(self.assessment.pk, self.teacher, self.assignment.pk))
        self.assertIn(results[0], ("submission.already_submitted", "integrity.attempt_mismatch"))
        self.assertEqual(self.assignment.attempts.count(), 2)
        self.assertFalse(AssessmentIntegritySignal.objects.exists())

    def test_three_locks_follow_existing_order_with_bounded_queries(self):
        with CaptureQueriesContext(connection) as queries:
            self.record()
        locked = [row["sql"] for row in queries if "FOR UPDATE" in row["sql"].upper()]
        self.assertEqual(len(locked), 3)
        for query, model in zip(locked, (Assessment, StudentAssessmentAssignment, StudentAssessmentAttempt)):
            self.assertIn(model._meta.db_table, query)
        self.assertLessEqual(len(queries), 16)

    def test_policy_write_versus_publication(self):
        from academics.models import Skill
        assessment = Assessment.objects.create(created_by=self.teacher, title="Policy publication race", subject="Science")
        question = Question.objects.create(assessment=assessment, prompt="Controlled", position=1, points=1)
        question.skills.add(Skill.objects.create(name="Integrity publication skill"))
        Choice.objects.create(question=question, text="Yes", is_correct=True, position=1)
        Choice.objects.create(question=question, text="No", position=2)
        results = self.race(lambda: teacher_policy(assessment.pk, self.teacher, tracking_enabled=True),
                            lambda: publish_assessment(assessment.pk, self.teacher))
        self.assertTrue(results[1].valid)
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, "PUBLISHED")
        self.assertEqual(assessment.track_focus_changes, isinstance(results[0], dict))
        with self.assertRaises(IntegritySignalError):
            teacher_policy(assessment.pk, self.teacher, tracking_enabled=False)


class IntegrityMigrationTests(APITestCase):
    def test_actual_additive_migration_preserves_legacy_records_and_reverses(self):
        from importlib import import_module
        from django.apps import apps
        from django.contrib.postgres.constraints import ExclusionConstraint
        from django.db import connections
        from django.db.backends.sqlite3.base import DatabaseWrapper
        from django.db.migrations.state import ProjectState

        before = ProjectState.from_apps(apps)
        before.remove_model("assessments", "assessmentintegritysignal")
        before.remove_field("assessments", "assessment", "track_focus_changes")
        config = {**connection.settings_dict, "ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:",
                  "OPTIONS": {}, "USER": "", "PASSWORD": "", "HOST": "", "PORT": "", "TIME_ZONE": None}
        isolated = DatabaseWrapper(config, alias="integrity_migration_private_memory")
        connections[isolated.alias] = isolated
        try:
            with isolated.schema_editor(atomic=False) as editor:
                for model in before.apps.get_models():
                    model._meta.constraints = [c for c in model._meta.constraints if not isinstance(c, ExclusionConstraint)]
                    editor.create_model(model)
            def model(name, state=before):
                return state.apps.get_model("assessments", name).objects.using(isolated.alias)
            User = before.apps.get_model("accounts", "User")
            teacher = User.objects.using(isolated.alias).create(username="migration-teacher", role="TEACHER")
            student = User.objects.using(isolated.alias).create(username="migration-student", role="STUDENT")
            assessment = model("Assessment").create(created_by_id=teacher.pk, title="Legacy", subject="Science", status="PUBLISHED")
            assignment = model("StudentAssessmentAssignment").create(assessment_id=assessment.pk, student_id=student.pk)
            attempt = model("StudentAssessmentAttempt").create(assignment_id=assignment.pk, attempt_number=1, status="COMPLETED")
            question = model("Question").create(assessment_id=assessment.pk, prompt="Legacy", position=1, points=2)
            choice = model("Choice").create(question_id=question.pk, text="Answer", is_correct=True, position=1)
            submission = model("Submission").create(assignment_id=assignment.pk, attempt_id=attempt.pk, status="SCORED", earned_points=2, total_points=2)
            model("StudentAnswer").create(submission_id=submission.pk, question_id=question.pk,
                                          selected_choice_id=choice.pk, is_correct=True, points_awarded=2)
            names = ("Assessment", "StudentAssessmentAssignment", "StudentAssessmentAttempt", "Question", "Choice", "Submission", "StudentAnswer")
            original = {name: list(model(name).order_by("pk").values()) for name in names}
            operations = import_module("assessments.migrations.0019_assessment_integrity_signals").Migration.operations
            states = [before]
            for operation in operations:
                after = states[-1].clone()
                operation.state_forwards("assessments", after)
                with isolated.schema_editor(atomic=False) as editor:
                    operation.database_forwards("assessments", editor, states[-1], after)
                states.append(after)
            def assert_preserved():
                for name in names:
                    rows = list(model(name, states[-1]).order_by("pk").values())
                    if name == "Assessment":
                        self.assertTrue(all(row.pop("track_focus_changes") is False for row in rows))
                    self.assertEqual(rows, original[name])
            assert_preserved()
            Signal = states[-1].apps.get_model("assessments", "AssessmentIntegritySignal")
            identity = uuid4()
            Signal.objects.using(isolated.alias).create(attempt_id=attempt.pk, event_id=identity)
            for values in ({"event_id": identity}, {"event_id": uuid4(), "event_type": "BLUR"}):
                with self.assertRaises(IntegrityError), transaction.atomic(using=isolated.alias):
                    Signal.objects.using(isolated.alias).create(attempt_id=attempt.pk, **values)
            with isolated.cursor() as cursor:
                constraints = isolated.introspection.get_constraints(cursor, Signal._meta.db_table)
            self.assertTrue(constraints["integrity_attempt_event_uniq"]["unique"])
            self.assertTrue(constraints["integrity_event_type_valid"]["check"])
            self.assertTrue(constraints["integrity_attempt_time_idx"]["index"])
            for i in reversed(range(len(operations))):
                with isolated.schema_editor(atomic=False) as editor:
                    operations[i].database_backwards("assessments", editor, states[i + 1], states[i])
            for name in names:
                self.assertEqual(list(model(name).order_by("pk").values()), original[name])
            # Reversal intentionally drops signals; reapplication does not
            # fabricate history or modify any legacy academic rows.
            for i, operation in enumerate(operations):
                with isolated.schema_editor(atomic=False) as editor:
                    operation.database_forwards("assessments", editor, states[i], states[i + 1])
            assert_preserved()
            self.assertEqual(Signal.objects.using(isolated.alias).count(), 0)
        finally:
            isolated.close()
            del connections[isolated.alias]
