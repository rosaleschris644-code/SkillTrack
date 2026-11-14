from concurrent.futures import ThreadPoolExecutor
from datetime import UTC
from datetime import datetime
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.http import Http404
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .models import Submission
from .services import ASSIGNMENT_DEADLINE_PASSED_CODE
from .services import ASSIGNMENT_NOT_OPEN_CODE
from .services import close_assessment
from .services import submit_assessment_answers
from .test_api_student import StudentDeliveryAPITestCase


SCHEDULE_NOW = datetime(2026, 9, 26, 8, 0, tzinfo=UTC)


class AssignmentSchedulingAPITests(StudentDeliveryAPITestCase):
    def assignment_list_url(self, assessment):
        return reverse(
            "assessments:assignment-list-create",
            kwargs={"assessment_id": assessment.pk},
        )

    def scheduled_assignment(self, *, available_from=None, due_at=None):
        assessment = self.make_assessment()
        self.add_question(assessment, position=1, points=3)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
            available_from=available_from,
            due_at=due_at,
        )
        return assessment, assignment

    def test_unscheduled_assignment_preserves_existing_create_and_delivery(self):
        assessment = self.make_assessment()
        self.add_question(assessment, position=1, points=3)
        self.authenticate(self.teacher)

        created = self.client.post(
            self.assignment_list_url(assessment),
            {"student_id": self.student.pk},
            format="json",
        )

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(created.data["available_from"])
        self.assertIsNone(created.data["due_at"])
        assignment = StudentAssessmentAssignment.objects.get(pk=created.data["id"])
        self.authenticate()
        self.assertEqual(
            self.client.get(self.detail_url(assignment)).status_code,
            status.HTTP_200_OK,
        )
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

    def test_create_accepts_an_optional_valid_schedule_and_lists_it(self):
        assessment = self.make_assessment()
        available_from = datetime(2026, 11, 15, 1, 0, tzinfo=UTC)
        due_at = datetime(2026, 11, 16, 1, 0, tzinfo=UTC)
        self.authenticate(self.teacher)

        created = self.client.post(
            self.assignment_list_url(assessment),
            {
                "student_id": self.student.pk,
                "available_from": "2026-11-15T09:00:00+08:00",
                "due_at": "2026-11-16T09:00:00+08:00",
            },
            format="json",
        )

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(parse_datetime(created.data["available_from"]), available_from)
        self.assertEqual(parse_datetime(created.data["due_at"]), due_at)
        assignment = StudentAssessmentAssignment.objects.get(pk=created.data["id"])
        assignment.refresh_from_db()
        self.assertEqual(assignment.assessment_id, assessment.pk)
        self.assertEqual(assignment.student_id, self.student.pk)
        self.assertEqual(assignment.available_from, available_from)
        self.assertEqual(assignment.due_at, due_at)
        self.assertEqual(assignment.available_from.astimezone(UTC).isoformat(), "2026-11-15T01:00:00+00:00")
        self.assertEqual(assignment.due_at.astimezone(UTC).isoformat(), "2026-11-16T01:00:00+00:00")
        teacher_list = self.client.get(self.assignment_list_url(assessment))
        self.assertEqual(
            parse_datetime(teacher_list.data[0]["available_from"]),
            available_from,
        )
        self.authenticate()
        student_list = self.client.get(self.list_url())
        self.assertEqual(
            parse_datetime(student_list.data[0]["available_from"]),
            available_from,
        )
        self.assertEqual(parse_datetime(student_list.data[0]["due_at"]), due_at)

    def test_create_rejects_naive_datetimes_and_invalid_ordering(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        naive = self.client.post(
            self.assignment_list_url(assessment),
            {
                "student_id": self.student.pk,
                "available_from": "2026-09-26T09:00:00",
                "due_at": "2026-09-26T10:00:00",
            },
            format="json",
        )
        reversed_window = self.client.post(
            self.assignment_list_url(assessment),
            {
                "student_id": self.student.pk,
                "available_from": "2026-09-26T10:00:00+00:00",
                "due_at": "2026-09-26T09:00:00+00:00",
            },
            format="json",
        )

        self.assertEqual(naive.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            naive.data["available_from"],
            ["Use an ISO 8601 datetime with a timezone offset."],
        )
        self.assertEqual(
            naive.data["due_at"],
            ["Use an ISO 8601 datetime with a timezone offset."],
        )
        self.assertEqual(reversed_window.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            reversed_window.data["due_at"],
            ["The deadline must be after the opening time."],
        )
        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_create_returns_a_field_error_for_an_impossible_calendar_date(self):
        assessment = self.make_assessment()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.assignment_list_url(assessment),
            {
                "student_id": self.student.pk,
                "available_from": "2026-02-30T09:00:00+00:00",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["available_from"],
            [
                "Datetime has wrong format. Use one of these formats instead: "
                "ISO 8601."
            ],
        )
        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_model_rejects_equal_window_and_naive_values(self):
        assessment = self.make_assessment()
        equal_window = StudentAssessmentAssignment(
            assessment=assessment,
            student=self.student,
            available_from=SCHEDULE_NOW,
            due_at=SCHEDULE_NOW,
        )
        naive_opening = StudentAssessmentAssignment(
            assessment=assessment,
            student=self.student,
            available_from=SCHEDULE_NOW.replace(tzinfo=None),
        )

        with self.assertRaises(ValidationError) as equal_error:
            equal_window.full_clean()
        with self.assertRaises(ValidationError) as naive_error:
            naive_opening.full_clean()

        self.assertIn("due_at", equal_error.exception.message_dict)
        self.assertIn("available_from", naive_error.exception.message_dict)

    def test_before_opening_blocks_question_detail_and_direct_submission(self):
        assessment, assignment = self.scheduled_assignment(
            available_from=SCHEDULE_NOW + timedelta(seconds=1),
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            detail = self.client.get(self.detail_url(assignment))
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        for response in (detail, submitted):
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(response.data["code"], ASSIGNMENT_NOT_OPEN_CODE)
        self.assertFalse(Submission.objects.exists())

    def test_exact_opening_is_available(self):
        assessment, assignment = self.scheduled_assignment(
            available_from=SCHEDULE_NOW,
            due_at=SCHEDULE_NOW + timedelta(hours=1),
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            detail = self.client.get(self.detail_url(assignment))
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

    def test_exact_deadline_blocks_question_detail_and_submission(self):
        assessment, assignment = self.scheduled_assignment(due_at=SCHEDULE_NOW)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            detail = self.client.get(self.detail_url(assignment))
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        for response in (detail, submitted):
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
            self.assertEqual(
                response.data["code"],
                ASSIGNMENT_DEADLINE_PASSED_CODE,
            )
        self.assertFalse(Submission.objects.exists())

    def test_submission_that_crosses_the_deadline_is_rejected(self):
        assessment, assignment = self.scheduled_assignment(
            due_at=SCHEDULE_NOW + timedelta(seconds=1),
        )
        self.authenticate()

        with patch(
            "assessments.services.timezone.now",
            side_effect=(SCHEDULE_NOW, SCHEDULE_NOW + timedelta(seconds=1)),
        ):
            response = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data["code"], ASSIGNMENT_DEADLINE_PASSED_CODE)
        self.assertFalse(Submission.objects.exists())

    def test_persisted_submission_timestamp_cannot_cross_the_deadline(self):
        assessment, assignment = self.scheduled_assignment(
            due_at=SCHEDULE_NOW + timedelta(seconds=1),
        )
        self.authenticate()

        with patch(
            "assessments.services.timezone.now",
            side_effect=(
                SCHEDULE_NOW,
                SCHEDULE_NOW,
                SCHEDULE_NOW + timedelta(seconds=1),
            ),
        ):
            response = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data["code"], ASSIGNMENT_DEADLINE_PASSED_CODE)
        self.assertFalse(Submission.objects.exists())

    def test_other_student_cannot_probe_scheduled_assignment(self):
        assessment, assignment = self.scheduled_assignment(
            available_from=SCHEDULE_NOW + timedelta(days=1),
        )
        self.authenticate(self.other_student)

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            detail = self.client.get(self.detail_url(assignment))
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assertEqual(detail.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(submitted.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_student_role_remains_forbidden(self):
        _, assignment = self.scheduled_assignment()
        self.authenticate(self.parent)

        self.assertEqual(
            self.client.get(self.detail_url(assignment)).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_lifecycle_still_blocks_an_in_window_submission(self):
        assessment, assignment = self.scheduled_assignment(
            available_from=SCHEDULE_NOW - timedelta(hours=1),
            due_at=SCHEDULE_NOW + timedelta(hours=1),
        )
        close_assessment(assessment.pk, self.teacher)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            response = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(Submission.objects.exists())

    def test_submitted_history_remains_readable_after_the_deadline(self):
        assessment, assignment = self.scheduled_assignment(
            due_at=SCHEDULE_NOW - timedelta(hours=1),
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=3,
            total_points=3,
        )
        close_assessment(assessment.pk, self.teacher)
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=SCHEDULE_NOW):
            detail = self.client.get(self.detail_url(assignment))
            result = self.client.get(self.result_url(assignment))

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(result.status_code, status.HTTP_200_OK)
        self.assertEqual(result.data["id"], submission.pk)


class AssignmentSchedulingMigrationCompatibilityTests(StudentDeliveryAPITestCase):
    def test_existing_style_rows_default_to_unscheduled(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )

        self.assertIsNone(assignment.available_from)
        self.assertIsNone(assignment.due_at)


class SubmissionClosureConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = StudentAssessmentAssignment._meta.get_field(
            "student"
        ).remote_field.model
        self.teacher = user_model.objects.create_user(
            username="schedule-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="schedule-race-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Scheduling race",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        self.question = Question.objects.create(
            assessment=self.assessment,
            prompt="One plus one?",
            position=1,
            points=1,
        )
        self.choice = Choice.objects.create(
            question=self.question,
            text="Two",
            position=1,
            is_correct=True,
        )
        self.assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
            due_at=timezone.now() + timedelta(days=1),
        )

    def test_concurrent_submission_and_close_serialize_without_deadlock(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def submit_in_thread():
            close_old_connections()
            try:
                student = type(self.student).objects.get(pk=self.student.pk)
                barrier.wait()
                try:
                    submit_assessment_answers(
                        self.assignment.pk,
                        student,
                        [
                            {
                                "question_id": self.question.pk,
                                "choice_id": self.choice.pk,
                            }
                        ],
                    )
                except Http404:
                    return "closed-first"
                return "submitted-first"
            finally:
                close_old_connections()

        def close_in_thread():
            close_old_connections()
            try:
                teacher = type(self.teacher).objects.get(pk=self.teacher.pk)
                barrier.wait()
                close_assessment(self.assessment.pk, teacher)
                return "closed"
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            submit_future = executor.submit(submit_in_thread)
            close_future = executor.submit(close_in_thread)
            submit_outcome = submit_future.result(timeout=10)
            close_outcome = close_future.result(timeout=10)

        self.assertEqual(close_outcome, "closed")
        self.assertIn(submit_outcome, {"closed-first", "submitted-first"})
        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, Assessment.Status.CLOSED)
        self.assertEqual(
            Submission.objects.filter(assignment=self.assignment).exists(),
            submit_outcome == "submitted-first",
        )
