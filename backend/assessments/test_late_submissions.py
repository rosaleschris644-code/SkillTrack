from datetime import datetime, timedelta, UTC
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.http import Http404
from django.test import SimpleTestCase, TestCase

from .models import Assessment, Choice, Question, StudentAssessmentAssignment, StudentAssessmentAttempt
from .serializers import AssignStudentInputSerializer, ClassAssignmentInputSerializer
from .services import (
    assign_student, build_student_assessment_timing_snapshot,
    calculate_effective_assignment_cutoff, enforce_assignment_access,
    enforce_assignment_availability, submit_assessment_answers,
)

NOW = datetime(2026, 11, 14, 9, tzinfo=UTC)


class LateSubmissionPolicyTests(SimpleTestCase):
    def assignment(self, *, late=False, timed=False):
        return StudentAssessmentAssignment(
            assessment=Assessment(status="PUBLISHED", duration_minutes=30 if timed else None),
            allow_late_submissions=late, due_at=NOW - timedelta(minutes=1),
            started_at=NOW - timedelta(minutes=10) if timed else None,
            expires_at=NOW + timedelta(minutes=20) if timed else None,
        )

    def test_defaults_are_off_on_both_assignment_models(self):
        from .models import AssessmentClassAssignment
        self.assertFalse(StudentAssessmentAssignment().allow_late_submissions)
        self.assertFalse(AssessmentClassAssignment().allow_late_submissions)

    def test_off_preserves_deadline_hard_stop(self):
        with self.assertRaises(ValidationError) as caught:
            enforce_assignment_availability(self.assignment(), at=NOW)
        self.assertEqual(caught.exception.code, "assignment.deadline_passed")

    def test_on_allows_overdue_untimed_access_without_changing_due_date(self):
        assignment = self.assignment(late=True)
        enforce_assignment_access(assignment, at=NOW)
        snapshot = build_student_assessment_timing_snapshot(assignment, at=NOW)
        self.assertIsNone(snapshot.availability_code)
        self.assertIsNone(snapshot.effective_cutoff)
        self.assertEqual(snapshot.due_at, assignment.due_at)
        self.assertTrue(snapshot.allow_late_submissions)

    def test_on_never_bypasses_opening(self):
        assignment = self.assignment(late=True)
        assignment.available_from = NOW + timedelta(hours=1)
        with self.assertRaises(ValidationError) as caught:
            enforce_assignment_availability(assignment, at=NOW)
        self.assertEqual(caught.exception.code, "assignment.not_open")

    def test_on_never_bypasses_timer_expiry(self):
        assignment = self.assignment(late=True, timed=True)
        enforce_assignment_access(assignment, at=NOW)
        snapshot = build_student_assessment_timing_snapshot(assignment, at=NOW)
        self.assertEqual(snapshot.effective_cutoff, assignment.expires_at)
        with self.assertRaises(ValidationError) as caught:
            enforce_assignment_access(assignment, at=assignment.expires_at)
        self.assertEqual(caught.exception.code, "assignment.expired")

    def test_on_does_not_start_a_timed_attempt_implicitly(self):
        assignment = self.assignment(late=True, timed=True)
        assignment.started_at = assignment.expires_at = None
        with self.assertRaises(ValidationError) as caught:
            enforce_assignment_access(assignment, at=NOW)
        self.assertEqual(caught.exception.code, "assignment.not_started")

    def test_null_schedule_still_has_no_cutoff(self):
        for late in (False, True):
            self.assertIsNone(calculate_effective_assignment_cutoff(allow_late_submissions=late))

    def test_default_off_preserves_strict_legacy_response_shapes(self):
        from .serializers import CreatedClassAssignmentSerializer, StudentAssessmentTimingSerializer
        for late in (False, True):
            snapshot = build_student_assessment_timing_snapshot(self.assignment(late=late), at=NOW)
            data = StudentAssessmentTimingSerializer(snapshot).data
            self.assertEqual("allow_late_submissions" in data, late)
            receipt = CreatedClassAssignmentSerializer({"class_assignment_id": 1, "teaching_class_id": 2,
                "recipient_count": 1, "available_from": None, "due_at": None, "allow_late_submissions": late}).data
            self.assertEqual("allow_late_submissions" in receipt, late)

    def test_retake_status_uses_policy_but_completed_attempts_stay_terminal(self):
        from .services import _effective_attempt_status
        attempt = StudentAssessmentAttempt(status="READY")
        self.assertEqual(_effective_attempt_status(self.assignment(), attempt, at=NOW), "EXPIRED")
        self.assertEqual(_effective_attempt_status(self.assignment(late=True), attempt, at=NOW), "READY")
        attempt.status = "COMPLETED"
        self.assertEqual(_effective_attempt_status(self.assignment(late=True), attempt, at=NOW), "COMPLETED")

    def test_policy_input_is_strict_and_defaults_off(self):
        for payload in ({"student_id": 1}, {"student_id": 1, "allow_late_submissions": True}):
            serializer = AssignStudentInputSerializer(data=payload)
            self.assertTrue(serializer.is_valid(), serializer.errors)
            self.assertIs(serializer.validated_data["allow_late_submissions"], payload.get("allow_late_submissions", False))
        for value in (None, "true", 1, {}):
            self.assertFalse(AssignStudentInputSerializer(data={"student_id": 1, "allow_late_submissions": value}).is_valid())
            self.assertFalse(ClassAssignmentInputSerializer(data={"classes": [{"teaching_class_id": 1, "allow_late_submissions": value}]}).is_valid())


class LateSubmissionPersistenceTests(TestCase):
    """Requires approval to apply migrations to a disposable test database."""
    def setUp(self):
        User = get_user_model()
        self.teacher = User.objects.create_user(username="late-teacher", role="TEACHER")
        self.student = User.objects.create_user(username="late-student", role="STUDENT")
        self.assessment = Assessment.objects.create(created_by=self.teacher, title="Late policy", subject="Science",
            status="PUBLISHED", duration_minutes=None)
        self.question = Question.objects.create(assessment=self.assessment, prompt="Which?", position=1, points=1)
        self.correct = Choice.objects.create(question=self.question, text="A", position=1, is_correct=True)
        Choice.objects.create(question=self.question, text="B", position=2, is_correct=False)

    def assigned(self, late):
        return assign_student(self.assessment.pk, self.teacher, self.student.pk,
            due_at=NOW - timedelta(minutes=1), allow_late_submissions=late)

    def submit(self, assignment):
        with patch("assessments.services.timezone.now", return_value=NOW):
            return submit_assessment_answers(assignment.pk, self.student,
                [{"question_id": self.question.pk, "choice_id": self.correct.pk}])

    def test_overdue_submission_opt_in_is_persisted_and_scored_normally(self):
        assignment = self.assigned(True)
        assignment.refresh_from_db()
        self.assertTrue(assignment.allow_late_submissions)
        self.assertEqual(self.submit(assignment).earned_points, 1)

    def test_default_off_rejects_overdue_submission(self):
        with self.assertRaises(ValidationError):
            self.submit(self.assigned(False))

    def test_late_opt_in_does_not_bypass_closed_or_archived(self):
        assignment = self.assigned(True)
        for state in ("CLOSED", "ARCHIVED"):
            self.assessment.status = state
            self.assessment.save(update_fields=["status"])
            with self.assertRaises((ValidationError, Http404)):
                self.submit(assignment)

    def test_late_opt_in_does_not_bypass_timer(self):
        assignment = self.assigned(True)
        self.assessment.duration_minutes = 1
        self.assessment.save(update_fields=["duration_minutes"])
        attempt = StudentAssessmentAttempt.objects.get(assignment=assignment, attempt_number=1)
        attempt.status = "ACTIVE"
        attempt.started_at = NOW - timedelta(minutes=2)
        attempt.expires_at = NOW - timedelta(minutes=1)
        attempt.save(update_fields=["status", "started_at", "expires_at"])
        with self.assertRaises(ValidationError):
            self.submit(assignment)
