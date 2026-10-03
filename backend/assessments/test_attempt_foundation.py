from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.test import TestCase
from django.test import TransactionTestCase
from django.utils import timezone

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentDraft
from .models import Submission
from .services import assign_student
from .services import load_student_assessment_draft
from .services import save_student_assessment_draft
from .services import start_timed_assessment_assignment
from .services import submit_assessment_answers


class AttemptFoundationCompatibilityTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="attempt-foundation-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="attempt-foundation-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )

    def make_assessment(self, *, duration_minutes=None, release_mode="IMMEDIATE"):
        return Assessment.objects.create(
            created_by=self.teacher,
            title="Attempt foundation assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            duration_minutes=duration_minutes,
            result_release_mode=release_mode,
        )

    def assign(self, assessment):
        return assign_student(
            assessment.pk,
            self.teacher,
            self.student.pk,
        )

    def add_question(self, assessment):
        question = Question.objects.create(
            assessment=assessment,
            prompt="Which change is chemical?",
            position=1,
            points=2,
        )
        correct = Choice.objects.create(
            question=question,
            text="Burning paper",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Melting ice",
            position=2,
            is_correct=False,
        )
        return question, correct

    def test_supported_assignment_creation_adds_exactly_one_ready_attempt(self):
        assignment = self.assign(self.make_assessment())

        attempts = list(assignment.attempts.all())

        self.assertEqual(len(attempts), 1)
        self.assertEqual(attempts[0].attempt_number, 1)
        self.assertEqual(attempts[0].status, StudentAssessmentAttempt.Status.READY)
        self.assertIsNone(attempts[0].granted_by_id)

    def test_admin_assignment_creation_adds_exactly_one_ready_attempt(self):
        assignment = StudentAssessmentAssignment(
            assessment=self.make_assessment(),
            student=self.student,
        )
        model_admin = admin.site._registry[StudentAssessmentAssignment]

        model_admin.save_model(None, assignment, None, change=False)

        attempts = list(assignment.attempts.all())
        self.assertEqual(len(attempts), 1)
        self.assertEqual(attempts[0].attempt_number, 1)
        self.assertEqual(attempts[0].status, StudentAssessmentAttempt.Status.READY)

    def test_timed_start_mirrors_attempt_one_and_retry_is_idempotent(self):
        assignment = self.assign(self.make_assessment(duration_minutes=30))
        authoritative_start = timezone.now()

        with patch(
            "assessments.services.timezone.now",
            return_value=authoritative_start,
        ):
            started = start_timed_assessment_assignment(
                assignment.pk,
                self.student,
            )
            retried = start_timed_assessment_assignment(
                assignment.pk,
                self.student,
            )

        attempt = assignment.attempts.get(attempt_number=1)
        self.assertEqual(started.started_at, authoritative_start)
        self.assertEqual(retried.started_at, authoritative_start)
        self.assertEqual(attempt.started_at, authoritative_start)
        self.assertEqual(
            attempt.expires_at,
            authoritative_start + timedelta(minutes=30),
        )
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.ACTIVE)
        self.assertEqual(assignment.attempts.count(), 1)

    def test_assignment_based_draft_contract_attaches_to_attempt_one(self):
        assessment = self.make_assessment()
        question, correct = self.add_question(assessment)
        assignment = self.assign(assessment)

        saved = save_student_assessment_draft(
            assignment.pk,
            self.student,
            revision=0,
            answers=[
                {"question_id": question.pk, "choice_id": correct.pk},
            ],
        )
        loaded = load_student_assessment_draft(assignment.pk, self.student)

        draft = StudentAssessmentDraft.objects.get(assignment=assignment)
        attempt = assignment.attempts.get(attempt_number=1)
        self.assertEqual(draft.attempt, attempt)
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.ACTIVE)
        self.assertEqual(loaded, saved)
        self.assertEqual(saved.revision, 1)

    def test_submission_links_and_completes_attempt_without_changing_scoring(self):
        assessment = self.make_assessment(release_mode="MANUAL")
        question, correct = self.add_question(assessment)
        assignment = self.assign(assessment)
        save_student_assessment_draft(
            assignment.pk,
            self.student,
            revision=0,
            answers=[
                {"question_id": question.pk, "choice_id": correct.pk},
            ],
        )

        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "choice_id": correct.pk}],
        )

        attempt = assignment.attempts.get(attempt_number=1)
        self.assertEqual(submission.attempt, attempt)
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.COMPLETED)
        self.assertEqual(submission.earned_points, 2)
        self.assertEqual(submission.total_points, 2)
        self.assertEqual(StudentAnswer.objects.filter(submission=submission).count(), 1)
        self.assertFalse(StudentAssessmentDraft.objects.filter(assignment=assignment).exists())

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [{"question_id": question.pk, "choice_id": correct.pk}],
            )
        self.assertEqual(raised.exception.code, "submission.already_submitted")
        self.assertEqual(Submission.objects.filter(assignment=assignment).count(), 1)


class AttemptFoundationAssignmentConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="attempt-concurrency-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="attempt-concurrency-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Concurrent assignment attempt",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )

    def assign_in_thread(self, barrier):
        close_old_connections()
        try:
            teacher = type(self.teacher).objects.get(pk=self.teacher.pk)
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            try:
                assignment = assign_student(
                    self.assessment.pk,
                    teacher,
                    student.pk,
                )
                return ("created", assignment.pk)
            except ValidationError as exc:
                return (exc.code, None)
        finally:
            close_old_connections()

    def test_concurrent_duplicate_assignment_creates_one_initial_attempt(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        with ThreadPoolExecutor(max_workers=2) as executor:
            outcomes = [
                executor.submit(self.assign_in_thread, barrier),
                executor.submit(self.assign_in_thread, barrier),
            ]
            results = [future.result(timeout=10) for future in outcomes]

        self.assertEqual(
            sorted(result[0] for result in results),
            ["assignment.already_exists", "created"],
        )
        assignment = StudentAssessmentAssignment.objects.get()
        self.assertEqual(
            list(
                assignment.attempts.values_list(
                    "attempt_number",
                    "status",
                )
            ),
            [(1, StudentAssessmentAttempt.Status.READY)],
        )
