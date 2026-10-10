from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import connection
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission
from .services import finalize_expired_assessment_attempt
from .services import grant_assessment_retake
from .services import close_assessment
from .services import official_submission_for_assignment
from .services import release_assessment_results
from .services import save_student_assessment_draft
from .services import submit_assessment_answers
from .test_api_student import StudentDeliveryAPITestCase


class TimeoutFinalizationAPITests(StudentDeliveryAPITestCase):
    def finalize_url(self, assignment):
        return reverse(
            "assessments:assigned-finalize-expired",
            kwargs={"assignment_id": assignment.pk},
        )

    def make_expired_assignment(self, *, release_mode="IMMEDIATE"):
        assessment = self.make_assessment(
            duration_minutes=10,
            result_release_mode=release_mode,
        )
        questions = [
            self.add_question(assessment, position=1, points=2),
            self.add_question(assessment, position=2, points=3),
            self.add_question(assessment, position=3, points=1),
        ]
        started_at = timezone.now() - timedelta(minutes=20)
        expires_at = started_at + timedelta(minutes=10)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
            started_at=started_at,
            expires_at=expires_at,
        )
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
        )
        return assessment, assignment, attempt, questions

    def save_draft(self, assignment, attempt, answers):
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            attempt=attempt,
            revision=1,
        )
        StudentAssessmentDraftAnswer.objects.bulk_create(
            StudentAssessmentDraftAnswer(
                draft=draft,
                question=question,
                selected_choice=question.choices.get(is_correct=correct),
            )
            for question, correct in answers
        )
        return draft

    def test_partial_saved_answers_finalize_with_unanswered_zeroes(self):
        _assessment, assignment, attempt, questions = self.make_expired_assignment()
        self.save_draft(assignment, attempt, [(questions[0], True)])
        self.authenticate()

        response = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["earned_points"], 2)
        self.assertEqual(response.data["total_points"], 6)
        self.assertEqual(response.data["percentage"], 33)
        self.assertEqual(StudentAnswer.objects.count(), 1)
        self.assertFalse(ResultRecommendation.objects.exists())
        self.assertFalse(StudentAssessmentDraft.objects.filter(assignment=assignment).exists())
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.COMPLETED)
        breakdown = response.data["skill_breakdown"]
        self.assertEqual(len(breakdown), 1)
        self.assertEqual((breakdown[0]["earned"], breakdown[0]["possible"]), (2, 6))

        student_result = self.client.get(self.result_url(assignment))
        self.authenticate(self.teacher)
        teacher_result = self.client.get(
            reverse(
                "assessments:teacher-submission-result-detail",
                kwargs={
                    "assessment_id": assignment.assessment_id,
                    "submission_id": response.data["id"],
                },
            )
        )
        self.assertEqual(student_result.status_code, status.HTTP_200_OK)
        self.assertEqual(teacher_result.status_code, status.HTTP_200_OK)
        self.assertEqual(
            (student_result.data["earned_points"], student_result.data["total_points"]),
            (teacher_result.data["earned_points"], teacher_result.data["total_points"]),
        )

    def test_fully_saved_answers_finalize_deterministically(self):
        _assessment, assignment, attempt, questions = self.make_expired_assignment()
        self.save_draft(
            assignment,
            attempt,
            [(questions[0], True), (questions[1], False), (questions[2], True)],
        )
        self.authenticate()

        response = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual((response.data["earned_points"], response.data["total_points"]), (3, 6))
        self.assertEqual(StudentAnswer.objects.count(), 3)

    def test_zero_saved_answers_finalize_safely_and_repeat_after_close_is_idempotent(self):
        assessment, assignment, _attempt, _questions = self.make_expired_assignment()
        self.authenticate()

        first = self.client.post(self.finalize_url(assignment), {}, format="json")
        assessment.status = Assessment.Status.CLOSED
        assessment.save(update_fields=("status", "updated_at"))
        second = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["id"], second.data["id"])
        self.assertEqual((first.data["earned_points"], first.data["total_points"]), (0, 6))
        self.assertEqual(Submission.objects.filter(assignment=assignment).count(), 1)
        self.assertEqual(StudentAnswer.objects.count(), 0)

    def test_legacy_untimed_assignment_rejects_timeout_finalization(self):
        assessment = self.make_assessment()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.READY,
        )
        self.authenticate()

        response = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "assignment.not_timed")
        self.assertFalse(Submission.objects.filter(assignment=assignment).exists())

    def test_manual_submission_remains_complete_answers_only_before_expiry(self):
        assessment = self.make_assessment(duration_minutes=10)
        questions = [
            self.add_question(assessment, position=1),
            self.add_question(assessment, position=2),
        ]
        started_at = timezone.now()
        expires_at = started_at + timedelta(minutes=10)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
            started_at=started_at,
            expires_at=expires_at,
        )
        StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
        )
        self.authenticate()

        response = self.client.post(
            self.submit_url(assignment),
            {"answers": [self.answer(questions[0])]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "answers.missing_questions")
        self.assertFalse(Submission.objects.filter(assignment=assignment).exists())

    def test_early_or_unsaved_payload_cannot_finalize(self):
        assessment = self.make_assessment(duration_minutes=10)
        question = self.add_question(assessment)
        started_at = timezone.now()
        expires_at = started_at + timedelta(minutes=10)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
            started_at=started_at,
            expires_at=expires_at,
        )
        StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
        )
        self.authenticate()

        payload_response = self.client.post(
            self.finalize_url(assignment),
            {"answers": [self.answer(question)]},
            format="json",
        )
        early_response = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(payload_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(payload_response.data["code"], "assignment.invalid")
        self.assertEqual(early_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(early_response.data["code"], "assignment.not_expired")
        self.assertFalse(Submission.objects.filter(assignment=assignment).exists())

    def test_manual_release_returns_withheld_receipt(self):
        assessment, assignment, attempt, questions = self.make_expired_assignment(
            release_mode="MANUAL",
        )
        self.save_draft(assignment, attempt, [(questions[0], True)])
        self.authenticate()

        response = self.client.post(self.finalize_url(assignment), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data),
            {"assignment_id", "submitted_at", "result_available", "grading_pending"},
        )
        self.assertFalse(response.data["result_available"])
        self.assertFalse(response.data["grading_pending"])

        assessment.status = Assessment.Status.CLOSED
        assessment.save(update_fields=("status", "updated_at"))
        still_withheld = self.client.post(self.finalize_url(assignment), {}, format="json")
        self.assertEqual(still_withheld.status_code, status.HTTP_200_OK)
        self.assertFalse(still_withheld.data["result_available"])

        release_assessment_results(assessment.pk, self.teacher)
        released = self.client.post(self.finalize_url(assignment), {}, format="json")
        self.assertEqual(released.status_code, status.HTTP_200_OK)
        self.assertEqual((released.data["earned_points"], released.data["total_points"]), (2, 6))

    def test_attempt_two_finalizes_but_higher_attempt_one_remains_official(self):
        assessment, assignment, attempt_one, questions = self.make_expired_assignment()
        attempt_one.status = StudentAssessmentAttempt.Status.COMPLETED
        attempt_one.save(update_fields=("status",))
        first = Submission.objects.create(
            assignment=assignment,
            attempt=attempt_one,
            status=Submission.Status.SCORED,
            earned_points=6,
            total_points=6,
        )
        started_at = timezone.now() - timedelta(minutes=20)
        expires_at = started_at + timedelta(minutes=10)
        attempt_two = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=2,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
            granted_by=self.teacher,
        )
        assignment.started_at = started_at
        assignment.expires_at = expires_at
        assignment.save(update_fields=("started_at", "expires_at"))
        self.save_draft(assignment, attempt_two, [(questions[0], False)])

        second = finalize_expired_assessment_attempt(assignment.pk, self.student)

        self.assertEqual((second.earned_points, second.total_points), (0, 6))
        self.assertEqual(official_submission_for_assignment(assignment), first)
        attempt_two.refresh_from_db()
        self.assertEqual(attempt_two.status, StudentAssessmentAttempt.Status.COMPLETED)

    def test_granting_retake_finalizes_expired_started_timed_attempt_first(self):
        assessment, assignment, attempt_one, questions = self.make_expired_assignment()
        self.save_draft(assignment, attempt_one, [(questions[0], True)])
        self.authenticate(self.teacher)

        response = self.client.post(
            reverse(
                "assessments:assignment-grant-retake",
                kwargs={
                    "assessment_id": assessment.pk,
                    "assignment_id": assignment.pk,
                },
            ),
            {},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        attempt_one.refresh_from_db()
        self.assertEqual(attempt_one.status, StudentAssessmentAttempt.Status.COMPLETED)
        submission = Submission.objects.get(attempt=attempt_one)
        self.assertEqual((submission.earned_points, submission.total_points), (2, 6))
        self.assertFalse(StudentAssessmentDraft.objects.filter(attempt=attempt_one).exists())
        attempt_two = assignment.attempts.get(attempt_number=2)
        self.assertEqual(attempt_two.status, StudentAssessmentAttempt.Status.READY)

    def test_closing_reconciles_expired_timed_attempt_before_lifecycle_transition(self):
        assessment, assignment, attempt, questions = self.make_expired_assignment()
        self.save_draft(assignment, attempt, [(questions[0], True)])

        closed = close_assessment(assessment.pk, self.teacher)

        self.assertEqual(closed.status, Assessment.Status.CLOSED)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.COMPLETED)
        submission = Submission.objects.get(attempt=attempt)
        self.assertEqual((submission.earned_points, submission.total_points), (2, 6))
        self.assertFalse(StudentAssessmentDraft.objects.filter(attempt=attempt).exists())

    def test_closing_does_not_finalize_a_timed_attempt_before_its_cutoff(self):
        assessment = self.make_assessment(duration_minutes=10)
        question = self.add_question(assessment)
        started_at = timezone.now()
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
            started_at=started_at,
            expires_at=started_at + timedelta(minutes=10),
        )
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=assignment.started_at,
            expires_at=assignment.expires_at,
        )
        draft = self.save_draft(assignment, attempt, [(question, True)])

        close_assessment(assessment.pk, self.teacher)

        self.assertFalse(Submission.objects.filter(assignment=assignment).exists())
        self.assertTrue(StudentAssessmentDraft.objects.filter(pk=draft.pk).exists())
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.ACTIVE)

    def test_failure_rolls_back_submission_and_preserves_saved_draft(self):
        _assessment, assignment, attempt, questions = self.make_expired_assignment()
        draft = self.save_draft(assignment, attempt, [(questions[0], True)])

        with patch(
            "assessments.services.StudentAnswer.objects.bulk_create",
            side_effect=RuntimeError("forced persistence failure"),
        ):
            with self.assertRaises(RuntimeError):
                finalize_expired_assessment_attempt(assignment.pk, self.student)

        self.assertFalse(Submission.objects.filter(assignment=assignment).exists())
        self.assertTrue(StudentAssessmentDraft.objects.filter(pk=draft.pk).exists())
        self.assertEqual(StudentAssessmentDraftAnswer.objects.filter(draft=draft).count(), 1)
        attempt.refresh_from_db()
        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.ACTIVE)

    def test_permissions_ownership_invalid_id_and_closed_without_result_are_safe(self):
        assessment, assignment, _attempt, _questions = self.make_expired_assignment()
        url = self.finalize_url(assignment)
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 401)
        for user in (self.teacher, self.admin_user, self.parent):
            self.authenticate(user)
            self.assertEqual(self.client.post(url, {}, format="json").status_code, 403)
        self.authenticate(self.other_student)
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 404)
        self.authenticate()
        self.assertEqual(
            self.client.post(
                reverse(
                    "assessments:assigned-finalize-expired",
                    kwargs={"assignment_id": 999999},
                ),
                {},
                format="json",
            ).status_code,
            404,
        )
        assessment.status = Assessment.Status.CLOSED
        assessment.save(update_fields=("status", "updated_at"))
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 404)


class TimeoutFinalizationConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="timeout-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="timeout-race-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Timeout race",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
            duration_minutes=10,
        )
        self.skill = Skill.objects.create(name="Timeout skill")
        self.question = Question.objects.create(
            assessment=self.assessment,
            prompt="Race question?",
            position=1,
            points=1,
        )
        self.choice = Choice.objects.create(
            question=self.question,
            text="Right",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=self.question,
            text="Wrong",
            position=2,
            is_correct=False,
        )
        QuestionSkill.objects.create(question=self.question, skill=self.skill)
        started_at = timezone.now() - timedelta(minutes=20)
        expires_at = started_at + timedelta(minutes=10)
        self.assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
            started_at=started_at,
            expires_at=expires_at,
        )
        self.attempt = StudentAssessmentAttempt.objects.create(
            assignment=self.assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.ACTIVE,
            started_at=started_at,
            expires_at=expires_at,
        )
        self.draft = StudentAssessmentDraft.objects.create(
            assignment=self.assignment,
            attempt=self.attempt,
            revision=1,
        )
        StudentAssessmentDraftAnswer.objects.create(
            draft=self.draft,
            question=self.question,
            selected_choice=self.choice,
        )

    def run_in_thread(self, operation):
        close_old_connections()
        try:
            return operation()
        finally:
            close_old_connections()

    def test_concurrent_timeout_requests_return_one_submission(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def finalize():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            return finalize_expired_assessment_attempt(
                self.assignment.pk,
                student,
            ).pk

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [executor.submit(self.run_in_thread, finalize) for _ in range(2)]
            submission_ids = [future.result(timeout=10) for future in futures]

        self.assertEqual(submission_ids[0], submission_ids[1])
        self.assertEqual(Submission.objects.filter(assignment=self.assignment).count(), 1)
        self.assertEqual(StudentAnswer.objects.count(), 1)

    def test_autosave_and_manual_submission_cannot_write_after_timeout(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(3)

        def finalize():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            return (
                "finalized",
                finalize_expired_assessment_attempt(self.assignment.pk, student).pk,
            )

        def autosave():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            try:
                save_student_assessment_draft(
                    self.assignment.pk,
                    student,
                    revision=1,
                    answers=[],
                )
                return "saved", None
            except ValidationError as exc:
                return exc.code, None

        def submit():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            try:
                submission = submit_assessment_answers(
                    self.assignment.pk,
                    student,
                    [{"question_id": self.question.pk, "choice_id": self.choice.pk}],
                )
                return "submitted", submission.pk
            except ValidationError as exc:
                return exc.code, None

        with ThreadPoolExecutor(max_workers=3) as executor:
            futures = [
                executor.submit(self.run_in_thread, operation)
                for operation in (finalize, autosave, submit)
            ]
            outcomes = [future.result(timeout=10) for future in futures]

        self.assertEqual(outcomes[0][0], "finalized")
        self.assertIn(outcomes[1][0], {"assignment.expired", "submission.already_submitted"})
        self.assertIn(outcomes[2][0], {"assignment.expired", "submission.already_submitted"})
        self.assertEqual(Submission.objects.filter(assignment=self.assignment).count(), 1)
        self.assertFalse(StudentAssessmentDraft.objects.filter(assignment=self.assignment).exists())
        self.assertEqual(StudentAnswer.objects.count(), 1)

    def test_concurrent_retake_grant_and_timeout_finalization_stay_consistent(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def finalize():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            try:
                return (
                    "finalized",
                    finalize_expired_assessment_attempt(self.assignment.pk, student).pk,
                )
            except ValidationError as exc:
                return exc.code, None

        def grant():
            teacher = type(self.teacher).objects.get(pk=self.teacher.pk)
            barrier.wait()
            return (
                "granted",
                grant_assessment_retake(
                    self.assessment.pk,
                    teacher,
                    self.assignment.pk,
                ).pk,
            )

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(self.run_in_thread, operation)
                for operation in (finalize, grant)
            ]
            outcomes = [future.result(timeout=10) for future in futures]

        self.assertIn(outcomes[0][0], {"finalized", "assignment.not_started"})
        self.assertEqual(outcomes[1][0], "granted")
        attempt_one = self.assignment.attempts.get(attempt_number=1)
        attempt_two = self.assignment.attempts.get(attempt_number=2)
        self.assertEqual(attempt_one.status, StudentAssessmentAttempt.Status.COMPLETED)
        self.assertEqual(attempt_two.status, StudentAssessmentAttempt.Status.READY)
        self.assertEqual(Submission.objects.filter(attempt=attempt_one).count(), 1)
        self.assertFalse(StudentAssessmentDraft.objects.filter(attempt=attempt_one).exists())

    def test_concurrent_close_and_timeout_finalization_create_one_submission(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def finalize():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            return finalize_expired_assessment_attempt(
                self.assignment.pk,
                student,
            ).pk

        def close():
            teacher = type(self.teacher).objects.get(pk=self.teacher.pk)
            barrier.wait()
            return close_assessment(self.assessment.pk, teacher).status

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(self.run_in_thread, operation)
                for operation in (finalize, close)
            ]
            outcomes = [future.result(timeout=10) for future in futures]

        self.assertIsInstance(outcomes[0], int)
        self.assertEqual(outcomes[1], Assessment.Status.CLOSED)
        self.assertEqual(Submission.objects.filter(assignment=self.assignment).count(), 1)
        self.assertFalse(StudentAssessmentDraft.objects.filter(attempt=self.attempt).exists())
        self.attempt.refresh_from_db()
        self.assertEqual(self.attempt.status, StudentAssessmentAttempt.Status.COMPLETED)
