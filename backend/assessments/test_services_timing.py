from concurrent.futures import ThreadPoolExecutor
from datetime import UTC
from datetime import datetime
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import close_old_connections
from django.db import connection
from django.db import transaction
from django.http import Http404
from django.test import TestCase
from django.test import TransactionTestCase

from .models import Assessment
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import Submission
from .services import ASSIGNMENT_DEADLINE_PASSED_CODE
from .services import ASSIGNMENT_NOT_OPEN_CODE
from .services import TIMED_ASSESSMENT_REQUIRED_CODE
from .services import calculate_duration_expiry
from .services import calculate_effective_assignment_cutoff
from .services import start_timed_assessment_assignment


TIMING_NOW = datetime(2026, 9, 30, 8, 0, tzinfo=UTC)


class StudentAssessmentAssignmentTimingModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="timing-model-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="timing-model-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Timing model assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            duration_minutes=30,
        )

    def assignment(self, **timing):
        return StudentAssessmentAssignment(
            assessment=self.assessment,
            student=self.student,
            **timing,
        )

    def test_default_assignment_has_no_timing_state(self):
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
        )

        self.assertIsNone(assignment.started_at)
        self.assertIsNone(assignment.expires_at)

    def test_paired_ordered_timing_is_valid(self):
        assignment = self.assignment(
            started_at=TIMING_NOW,
            expires_at=TIMING_NOW + timedelta(minutes=30),
        )

        assignment.full_clean()

    def test_start_without_expiry_is_invalid(self):
        with self.assertRaises(ValidationError) as raised:
            self.assignment(started_at=TIMING_NOW).full_clean()

        self.assertIn("expires_at", raised.exception.message_dict)

    def test_expiry_without_start_is_invalid(self):
        with self.assertRaises(ValidationError) as raised:
            self.assignment(
                expires_at=TIMING_NOW + timedelta(minutes=30),
            ).full_clean()

        self.assertIn("started_at", raised.exception.message_dict)

    def test_equal_or_reversed_timing_is_invalid(self):
        for expires_at in (TIMING_NOW, TIMING_NOW - timedelta(seconds=1)):
            with self.subTest(expires_at=expires_at):
                with self.assertRaises(ValidationError) as raised:
                    self.assignment(
                        started_at=TIMING_NOW,
                        expires_at=expires_at,
                    ).full_clean()
                self.assertIn("expires_at", raised.exception.message_dict)

    def test_naive_timing_values_are_structured_validation_errors(self):
        naive_now = TIMING_NOW.replace(tzinfo=None)
        cases = (
            (
                naive_now,
                naive_now + timedelta(minutes=30),
                {"started_at", "expires_at"},
            ),
            (TIMING_NOW, naive_now + timedelta(minutes=30), {"expires_at"}),
            (naive_now, TIMING_NOW + timedelta(minutes=30), {"started_at"}),
        )

        for started_at, expires_at, expected_fields in cases:
            with self.subTest(started_at=started_at, expires_at=expires_at):
                with self.assertRaises(ValidationError) as raised:
                    self.assignment(
                        started_at=started_at,
                        expires_at=expires_at,
                    ).full_clean()
                self.assertTrue(
                    expected_fields.issubset(raised.exception.message_dict)
                )

    def test_database_constraint_rejects_an_unpaired_timing_write(self):
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StudentAssessmentAssignment.objects.filter(
                    pk=assignment.pk,
                ).update(started_at=TIMING_NOW)

    def test_database_constraint_rejects_equal_or_reversed_timing_writes(self):
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
        )

        for expires_at in (TIMING_NOW, TIMING_NOW - timedelta(seconds=1)):
            with self.subTest(expires_at=expires_at):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        StudentAssessmentAssignment.objects.filter(
                            pk=assignment.pk,
                        ).update(
                            started_at=TIMING_NOW,
                            expires_at=expires_at,
                        )


class TimedAssessmentStartServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="timing-service-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="timing-service-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="timing-service-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="timing-service-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Timed service assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            duration_minutes=30,
        )
        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment,
            student=cls.student,
        )

    def assert_service_code(self, expected_code, operation):
        with self.assertRaises(ValidationError) as raised:
            operation()
        self.assertEqual(raised.exception.code, expected_code)

    def test_duration_expiry_uses_the_authoritative_start(self):
        self.assertEqual(
            calculate_duration_expiry(TIMING_NOW, 30),
            TIMING_NOW + timedelta(minutes=30),
        )

    def test_effective_cutoff_uses_the_earliest_configured_boundary(self):
        expires_at = TIMING_NOW + timedelta(minutes=30)
        earlier_due_at = TIMING_NOW + timedelta(minutes=20)
        later_due_at = TIMING_NOW + timedelta(minutes=40)

        cases = (
            (None, None, None),
            (None, expires_at, expires_at),
            (earlier_due_at, expires_at, earlier_due_at),
            (later_due_at, expires_at, expires_at),
            (earlier_due_at, None, earlier_due_at),
        )
        for due_at, timer_expiry, expected in cases:
            with self.subTest(due_at=due_at, expires_at=timer_expiry):
                self.assertEqual(
                    calculate_effective_assignment_cutoff(
                        due_at=due_at,
                        expires_at=timer_expiry,
                    ),
                    expected,
                )

    def test_first_start_records_one_server_generated_timing_pair(self):
        assigned_at = self.assignment.assigned_at

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            started = start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            )

        self.assertEqual(started.started_at, TIMING_NOW)
        self.assertEqual(
            started.expires_at,
            TIMING_NOW + timedelta(minutes=30),
        )
        self.assignment.refresh_from_db()
        self.assertEqual(self.assignment.started_at, started.started_at)
        self.assertEqual(self.assignment.expires_at, started.expires_at)
        self.assertEqual(self.assignment.assigned_at, assigned_at)
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_repeated_start_returns_the_original_timing_without_saving(self):
        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            original = start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            )

        with (
            patch(
                "assessments.services.timezone.now",
                return_value=TIMING_NOW + timedelta(minutes=1),
            ),
            patch.object(StudentAssessmentAssignment, "save") as save_mock,
        ):
            repeated = start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            )

        save_mock.assert_not_called()
        self.assertEqual(repeated.started_at, original.started_at)
        self.assertEqual(repeated.expires_at, original.expires_at)

    def test_opening_boundary_is_enforced_with_exact_opening_allowed(self):
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            available_from=TIMING_NOW,
        )

        with patch(
            "assessments.services.timezone.now",
            return_value=TIMING_NOW - timedelta(microseconds=1),
        ):
            self.assert_service_code(
                ASSIGNMENT_NOT_OPEN_CODE,
                lambda: start_timed_assessment_assignment(
                    self.assignment.pk,
                    self.student,
                ),
            )

        with patch("assessments.services.timezone.now", return_value=TIMING_NOW):
            started = start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            )
        self.assertEqual(started.started_at, TIMING_NOW)

    def test_exact_and_past_deadline_are_rejected(self):
        for current_time in (TIMING_NOW, TIMING_NOW + timedelta(seconds=1)):
            with self.subTest(current_time=current_time):
                StudentAssessmentAssignment.objects.filter(
                    pk=self.assignment.pk,
                ).update(due_at=TIMING_NOW)
                with patch(
                    "assessments.services.timezone.now",
                    return_value=current_time,
                ):
                    self.assert_service_code(
                        ASSIGNMENT_DEADLINE_PASSED_CODE,
                        lambda: start_timed_assessment_assignment(
                            self.assignment.pk,
                            self.student,
                        ),
                    )
                self.assertFalse(
                    StudentAssessmentAssignment.objects.filter(
                        pk=self.assignment.pk,
                        started_at__isnull=False,
                    ).exists()
                )

    def test_existing_submission_takes_precedence_over_schedule(self):
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            due_at=TIMING_NOW,
        )
        Submission.objects.create(
            assignment=self.assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )

        self.assert_service_code(
            "submission.already_submitted",
            lambda: start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            ),
        )

    def test_wrong_student_is_safe_not_found(self):
        with self.assertRaises(Http404):
            start_timed_assessment_assignment(
                self.assignment.pk,
                self.other_student,
            )

    def test_non_student_role_is_forbidden(self):
        with self.assertRaises(PermissionDenied):
            start_timed_assessment_assignment(
                self.assignment.pk,
                self.parent,
            )

    def test_non_published_assessment_is_safe_not_found(self):
        for assessment_status in (
            Assessment.Status.DRAFT,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(assessment_status=assessment_status):
                Assessment.objects.filter(pk=self.assessment.pk).update(
                    status=assessment_status,
                )
                with self.assertRaises(Http404):
                    start_timed_assessment_assignment(
                        self.assignment.pk,
                        self.student,
                    )
                Assessment.objects.filter(pk=self.assessment.pk).update(
                    status=Assessment.Status.PUBLISHED,
                )

    def test_untimed_assessment_uses_an_internal_domain_failure(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(
            duration_minutes=None,
        )

        self.assert_service_code(
            TIMED_ASSESSMENT_REQUIRED_CODE,
            lambda: start_timed_assessment_assignment(
                self.assignment.pk,
                self.student,
            ),
        )


class TimedAssessmentStartConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="timing-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="timing-race-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Timed start race",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            duration_minutes=20,
        )
        self.assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
        )

    def run_start(self, barrier):
        close_old_connections()
        try:
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            started = start_timed_assessment_assignment(
                self.assignment.pk,
                student,
            )
            return started.started_at, started.expires_at
        finally:
            close_old_connections()

    def test_concurrent_starts_persist_and_return_one_timing_pair(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        with ThreadPoolExecutor(max_workers=2) as executor:
            first_future = executor.submit(self.run_start, barrier)
            second_future = executor.submit(self.run_start, barrier)
            timing_pairs = [
                first_future.result(timeout=10),
                second_future.result(timeout=10),
            ]

        self.assertEqual(timing_pairs[0], timing_pairs[1])
        self.assignment.refresh_from_db()
        self.assertEqual(
            timing_pairs[0],
            (self.assignment.started_at, self.assignment.expires_at),
        )
        self.assertEqual(
            StudentAssessmentAssignment.objects.filter(
                pk=self.assignment.pk,
            ).count(),
            1,
        )
        self.assertFalse(StudentAssessmentDraft.objects.exists())
