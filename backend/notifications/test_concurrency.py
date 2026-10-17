"""Separate-connection checks: explicitly skipped on SQLite, never claimed passed."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest import skipUnless
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections, connection
from django.test import TransactionTestCase
from django.utils import timezone

from .models import Notification
from .services import create_notification, mark_read


@skipUnless(connection.vendor == "postgresql", "Separate-connection uniqueness/read receipts require PostgreSQL.")
class NotificationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(username="notification-concurrency", role="ADMIN")

    def parallel(self, action):
        barrier = Barrier(2)

        def run(_):
            close_old_connections()
            try:
                user = get_user_model().objects.get(pk=self.user.pk)
                barrier.wait(timeout=10)
                return action(user)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(run, range(2)))

    def test_duplicate_event_race_returns_one_record(self):
        operation = uuid4()
        now = timezone.now()
        identifiers = self.parallel(lambda user: create_notification(recipient=user,
            kind=Notification.Kind.ADMIN_IMPORT_FAILED, occurred_at=now, operation_id=operation).pk)
        self.assertEqual(identifiers[0], identifiers[1])
        self.assertEqual(Notification.objects.count(), 1)

    def test_concurrent_mark_read_preserves_one_original_timestamp(self):
        row = create_notification(recipient=self.user, kind=Notification.Kind.ADMIN_IMPORT_FAILED,
                                  occurred_at=timezone.now(), operation_id=uuid4())
        receipts = self.parallel(lambda user: mark_read(user, row.pk).read_at)
        self.assertIsNotNone(receipts[0])
        self.assertEqual(receipts[0], receipts[1])
        row.refresh_from_db()
        self.assertEqual(row.read_at, receipts[0])


@skipUnless(connection.vendor == "postgresql", "Academic event serialization requires PostgreSQL row locks.")
class AcademicNotificationConcurrencyTests(TransactionTestCase):
    def setUp(self):
        from assessments.models import Assessment, Choice, Question
        User = get_user_model()
        self.teacher = User.objects.create_user(username="event-race-teacher", role="TEACHER")
        self.students = [User.objects.create_user(username=f"event-race-{index}", role="STUDENT") for index in range(2)]
        self.assessment = Assessment.objects.create(created_by=self.teacher, title="Controlled race", subject="Science", status="PUBLISHED")
        self.question = Question.objects.create(assessment=self.assessment, prompt="Controlled", points=1, position=1)
        self.choice = Choice.objects.create(question=self.question, text="Correct", is_correct=True, position=1)

    def race(self, action):
        barrier = Barrier(2)

        def run(index):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                return action(index)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            return list(pool.map(run, range(2)))

    def test_two_assignments_same_deadline_have_one_teacher_group(self):
        from datetime import timedelta
        from assessments.services import assign_student
        due = timezone.now() + timedelta(hours=12)
        self.race(lambda index: assign_student(self.assessment.pk, self.teacher, self.students[index].pk, due_at=due).pk)
        self.assertEqual(Notification.objects.filter(kind="TEACHER_DEADLINE").count(), 1)
        self.assertEqual(Notification.objects.filter(kind="STUDENT_ASSIGNED").count(), 2)
        self.assertEqual(Notification.objects.filter(kind="STUDENT_DUE").count(), 2)

    def test_duplicate_submission_creates_one_result_event(self):
        from assessments.models import Submission
        from assessments.services import assign_student, submit_assessment_answers
        assignment = assign_student(self.assessment.pk, self.teacher, self.students[0].pk)

        def submit(_):
            try:
                return submit_assessment_answers(assignment.pk, self.students[0], [
                    {"question_id": self.question.pk, "choice_id": self.choice.pk},
                ]).pk
            except ValidationError as error:
                self.assertEqual(error.code, "submission.already_submitted")
                return None

        results = self.race(submit)
        self.assertEqual(sum(item is not None for item in results), 1)
        self.assertEqual(Submission.objects.count(), 1)
        self.assertEqual(Notification.objects.filter(kind="STUDENT_RESULT").count(), 1)

    def test_concurrent_manual_releases_share_one_result_event(self):
        from assessments.services import assign_student, close_assessment, release_assessment_results, submit_assessment_answers
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        assignment = assign_student(self.assessment.pk, self.teacher, self.students[0].pk)
        submit_assessment_answers(assignment.pk, self.students[0], [
            {"question_id": self.question.pk, "choice_id": self.choice.pk},
        ])
        close_assessment(self.assessment.pk, self.teacher)
        timestamps = self.race(lambda _: release_assessment_results(self.assessment.pk, self.teacher).results_released_at)
        self.assertEqual(timestamps[0], timestamps[1])
        self.assertEqual(Notification.objects.filter(kind="STUDENT_RESULT").count(), 1)
