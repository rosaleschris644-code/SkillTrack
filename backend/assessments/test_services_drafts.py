import json
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.http import Http404
from django.test import TestCase
from django.test import TransactionTestCase
from django.utils import timezone

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission
from .services import enforce_assignment_availability
from .services import load_student_assessment_draft
from .services import save_student_assessment_draft
from .services import submit_assessment_answers


class StudentAssessmentDraftServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="draft-service-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="draft-service-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="draft-service-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft service assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        cls.first_question = cls.make_question(cls.assessment, position=1)
        cls.second_question = cls.make_question(cls.assessment, position=2)
        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment,
            student=cls.student,
        )

    @classmethod
    def make_question(cls, assessment, *, position):
        question = Question.objects.create(
            assessment=assessment,
            prompt=f"Draft service question {position}?",
            position=position,
            points=1,
        )
        Choice.objects.create(
            question=question,
            text="First choice",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Second choice",
            position=2,
            is_correct=False,
        )
        return question

    def answer(self, question, *, correct=True):
        return {
            "question_id": question.pk,
            "choice_id": question.choices.get(is_correct=correct).pk,
        }

    def invalid_identifier_payloads(self):
        choice_id = self.first_question.choices.first().pk
        return (
            ("boolean question", True, choice_id),
            ("boolean choice", self.first_question.pk, False),
            ("fractional question", self.first_question.pk + 0.5, choice_id),
            ("fractional choice", self.first_question.pk, choice_id + 0.5),
            ("zero question", 0, choice_id),
            ("zero choice", self.first_question.pk, 0),
            ("negative question", -1, choice_id),
            ("negative choice", self.first_question.pk, -1),
        )

    def save(self, *, revision=0, answers=None, assignment=None, student=None):
        return save_student_assessment_draft(
            (assignment or self.assignment).pk,
            student or self.student,
            revision=revision,
            answers=[] if answers is None else answers,
        )

    def assert_validation_code(self, code, operation):
        with self.assertRaises(ValidationError) as raised:
            operation()
        self.assertEqual(raised.exception.code, code)
        return raised.exception

    def test_load_without_a_draft_returns_empty_revision_zero_snapshot(self):
        snapshot = load_student_assessment_draft(
            self.assignment.pk,
            self.student,
        )

        self.assertEqual(
            snapshot.as_dict(),
            {"revision": 0, "updated_at": None, "answers": []},
        )
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_first_save_persists_a_partial_snapshot(self):
        snapshot = self.save(answers=[self.answer(self.first_question)])

        self.assertEqual(snapshot.revision, 1)
        self.assertIsNotNone(snapshot.updated_at)
        self.assertEqual(
            [answer.as_dict() for answer in snapshot.answers],
            [self.answer(self.first_question)],
        )
        draft = StudentAssessmentDraft.objects.get(assignment=self.assignment)
        self.assertEqual(draft.revision, 1)
        self.assertEqual(draft.answers.count(), 1)
        self.assertFalse(Submission.objects.exists())

    def test_load_returns_the_persisted_snapshot(self):
        saved = self.save(answers=[self.answer(self.first_question)])

        loaded = load_student_assessment_draft(
            self.assignment.pk,
            self.student,
        )

        self.assertEqual(loaded, saved)

    def test_save_replaces_the_complete_snapshot_and_advances_revision(self):
        first = self.save(answers=[self.answer(self.first_question)])

        second = self.save(
            revision=first.revision,
            answers=[self.answer(self.second_question, correct=False)],
        )

        self.assertEqual(second.revision, 2)
        self.assertGreater(second.updated_at, first.updated_at)
        self.assertEqual(
            [answer.as_dict() for answer in second.answers],
            [self.answer(self.second_question, correct=False)],
        )
        stored = StudentAssessmentDraftAnswer.objects.get()
        self.assertEqual(stored.question_id, self.second_question.pk)

    def test_empty_snapshot_replaces_existing_answers(self):
        first = self.save(answers=[self.answer(self.first_question)])

        cleared = self.save(revision=first.revision, answers=[])

        self.assertEqual(cleared.revision, 2)
        self.assertEqual(cleared.answers, ())
        self.assertFalse(StudentAssessmentDraftAnswer.objects.exists())

    def test_initial_empty_snapshot_is_an_idempotent_noop(self):
        snapshot = self.save(answers=[])

        self.assertEqual(snapshot.revision, 0)
        self.assertIsNone(snapshot.updated_at)
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_identical_retry_does_not_increment_revision_or_timestamp(self):
        payload = [self.answer(self.first_question)]
        first = self.save(answers=payload)

        retried = self.save(revision=0, answers=payload)

        self.assertEqual(retried, first)
        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, 1)
        self.assertEqual(draft.updated_at, first.updated_at)
        self.assertEqual(draft.answers.count(), 1)

    def test_stale_revision_with_changed_snapshot_is_rejected(self):
        first = self.save(answers=[self.answer(self.first_question)])

        self.assert_validation_code(
            "draft.version_conflict",
            lambda: self.save(
                revision=first.revision - 1,
                answers=[self.answer(self.second_question)],
            ),
        )

        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, first.revision)
        self.assertEqual(draft.answers.get().question_id, self.first_question.pk)

    def test_another_students_assignment_is_a_safe_not_found(self):
        with self.assertRaises(Http404):
            self.save(student=self.other_student)
        with self.assertRaises(Http404):
            load_student_assessment_draft(
                self.assignment.pk,
                self.other_student,
            )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_question_from_another_assessment_is_rejected(self):
        other_assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Other assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        unrelated = self.make_question(other_assessment, position=1)

        error = self.assert_validation_code(
            "draft.unknown_questions",
            lambda: self.save(answers=[self.answer(unrelated)]),
        )

        self.assertEqual(error.params["question_ids"], [unrelated.pk])
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_unknown_choice_and_choice_from_another_question_are_rejected(self):
        for choice_id in (999_999, self.second_question.choices.first().pk):
            with self.subTest(choice_id=choice_id):
                error = self.assert_validation_code(
                    "draft.choice_question_mismatch",
                    lambda: self.save(
                        answers=[
                            {
                                "question_id": self.first_question.pk,
                                "choice_id": choice_id,
                            }
                        ],
                    ),
                )
                self.assertEqual(
                    error.params["question_ids"],
                    [self.first_question.pk],
                )
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_duplicate_questions_are_rejected(self):
        error = self.assert_validation_code(
            "draft.duplicate_questions",
            lambda: self.save(
                answers=[
                    self.answer(self.first_question),
                    self.answer(self.first_question, correct=False),
                ],
            ),
        )

        self.assertEqual(error.params["question_ids"], [self.first_question.pk])
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_malformed_answers_and_revision_are_rejected(self):
        self.assert_validation_code(
            "draft.malformed_answer",
            lambda: self.save(answers=[{"question_id": self.first_question.pk}]),
        )
        self.assert_validation_code(
            "draft.invalid_revision",
            lambda: self.save(revision=-1),
        )
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_invalid_identifier_values_are_malformed_and_create_no_draft(self):
        for label, question_id, choice_id in self.invalid_identifier_payloads():
            with self.subTest(label=label):
                self.assert_validation_code(
                    "draft.malformed_answer",
                    lambda: self.save(
                        answers=[
                            {
                                "question_id": question_id,
                                "choice_id": choice_id,
                            }
                        ],
                    ),
                )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_invalid_identifier_values_leave_existing_snapshot_unchanged(self):
        saved = self.save(answers=[self.answer(self.first_question)])

        for label, question_id, choice_id in self.invalid_identifier_payloads():
            with self.subTest(label=label):
                self.assert_validation_code(
                    "draft.malformed_answer",
                    lambda: self.save(
                        revision=saved.revision,
                        answers=[
                            {
                                "question_id": question_id,
                                "choice_id": choice_id,
                            }
                        ],
                    ),
                )

        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, saved.revision)
        self.assertEqual(draft.updated_at, saved.updated_at)
        self.assertEqual(draft.answers.count(), 1)
        self.assertEqual(draft.answers.get().question_id, self.first_question.pk)

    def test_positive_integer_identifiers_are_accepted(self):
        choice_id = self.first_question.choices.first().pk

        snapshot = self.save(
            answers=[
                {
                    "question_id": self.first_question.pk,
                    "choice_id": choice_id,
                }
            ],
        )

        self.assertEqual(snapshot.answers[0].question_id, self.first_question.pk)
        self.assertEqual(snapshot.answers[0].choice_id, choice_id)

    def test_decimal_string_identifiers_preserve_existing_input_compatibility(self):
        choice_id = self.first_question.choices.first().pk

        snapshot = self.save(
            answers=[
                {
                    "question_id": f" {self.first_question.pk} ",
                    "choice_id": f"+{choice_id}",
                }
            ],
        )

        self.assertEqual(snapshot.answers[0].question_id, self.first_question.pk)
        self.assertEqual(snapshot.answers[0].choice_id, choice_id)

    def test_two_hundred_answer_boundary_is_accepted_and_excess_is_rejected(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Large draft assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        questions = Question.objects.bulk_create(
            Question(
                assessment=assessment,
                prompt=f"Question {position}?",
                position=position,
                points=1,
            )
            for position in range(1, 202)
        )
        choices = Choice.objects.bulk_create(
            Choice(
                question=question,
                text="Choice",
                position=1,
                is_correct=False,
            )
            for question in questions
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        payload = [
            {"question_id": question.pk, "choice_id": choice.pk}
            for question, choice in zip(questions, choices, strict=True)
        ]

        self.assert_validation_code(
            "draft.too_many_answers",
            lambda: self.save(answers=payload, assignment=assignment),
        )
        snapshot = self.save(answers=payload[:200], assignment=assignment)

        self.assertEqual(len(snapshot.answers), 200)
        self.assertEqual(snapshot.revision, 1)

    def test_before_opening_is_rejected(self):
        now = timezone.now()
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            available_from=now + timedelta(minutes=1),
        )
        self.assignment.refresh_from_db()

        with patch("assessments.services.timezone.now", return_value=now):
            self.assert_validation_code(
                "assignment.not_open",
                lambda: self.save(answers=[self.answer(self.first_question)]),
            )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_exact_opening_is_allowed_and_exact_deadline_is_rejected(self):
        now = timezone.now()
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            available_from=now,
            due_at=now + timedelta(minutes=1),
        )
        self.assignment.refresh_from_db()

        with patch("assessments.services.timezone.now", return_value=now):
            saved = self.save(answers=[self.answer(self.first_question)])
        self.assertEqual(saved.revision, 1)

        deadline = self.assignment.due_at
        with patch("assessments.services.timezone.now", return_value=deadline):
            self.assert_validation_code(
                "assignment.deadline_passed",
                lambda: self.save(
                    revision=saved.revision,
                    answers=[self.answer(self.second_question)],
                ),
            )

        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, 1)
        self.assertEqual(draft.answers.get().question_id, self.first_question.pk)

    def test_save_crossing_deadline_rolls_back_the_complete_replacement(self):
        saved = self.save(answers=[self.answer(self.first_question)])
        deadline = timezone.now() + timedelta(minutes=1)
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            due_at=deadline,
        )
        self.assignment.refresh_from_db()
        before_deadline = deadline - timedelta(microseconds=1)
        check_times = iter((before_deadline, before_deadline, deadline))

        def enforce_at_test_time(assignment):
            enforce_assignment_availability(
                assignment,
                at=next(check_times),
            )

        with patch(
            "assessments.services.enforce_assignment_availability",
            side_effect=enforce_at_test_time,
        ):
            self.assert_validation_code(
                "assignment.deadline_passed",
                lambda: self.save(
                    revision=saved.revision,
                    answers=[self.answer(self.second_question)],
                ),
            )

        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, saved.revision)
        self.assertEqual(draft.updated_at, saved.updated_at)
        self.assertEqual(draft.answers.count(), 1)
        self.assertEqual(draft.answers.get().question_id, self.first_question.pk)

    def test_closed_and_archived_assessments_are_safe_not_found(self):
        for lifecycle_status in (
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(lifecycle_status=lifecycle_status):
                Assessment.objects.filter(pk=self.assessment.pk).update(
                    status=lifecycle_status,
                )
                with self.assertRaises(Http404):
                    self.save(answers=[self.answer(self.first_question)])
                Assessment.objects.filter(pk=self.assessment.pk).update(
                    status=Assessment.Status.PUBLISHED,
                )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_already_submitted_assignment_rejects_draft_changes(self):
        Submission.objects.create(
            assignment=self.assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )

        self.assert_validation_code(
            "submission.already_submitted",
            lambda: self.save(answers=[self.answer(self.first_question)]),
        )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_submission_error_takes_precedence_over_an_expired_schedule(self):
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            due_at=timezone.now() - timedelta(minutes=1),
        )
        self.assignment.refresh_from_db()
        Submission.objects.create(
            assignment=self.assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )

        self.assert_validation_code(
            "submission.already_submitted",
            lambda: self.save(answers=[self.answer(self.first_question)]),
        )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_successful_submission_deletes_draft_and_preserves_official_result(
        self,
    ):
        self.save(answers=[self.answer(self.first_question, correct=False)])

        submission = submit_assessment_answers(
            self.assignment.pk,
            self.student,
            [
                self.answer(self.first_question),
                self.answer(self.second_question, correct=False),
            ],
        )

        self.assertFalse(StudentAssessmentDraft.objects.exists())
        self.assertFalse(StudentAssessmentDraftAnswer.objects.exists())
        self.assertEqual(submission.earned_points, 1)
        self.assertEqual(submission.total_points, 2)
        self.assertEqual(submission.answers.count(), 2)
        self.assertEqual(
            submission.answers.get(
                question=self.first_question,
            ).selected_choice_id,
            self.first_question.choices.get(is_correct=True).pk,
        )

    def test_invalid_submission_preserves_draft_snapshot(self):
        saved = self.save(answers=[self.answer(self.first_question)])

        self.assert_validation_code(
            "answers.missing_questions",
            lambda: submit_assessment_answers(
                self.assignment.pk,
                self.student,
                [self.answer(self.first_question)],
            ),
        )

        draft = StudentAssessmentDraft.objects.get(assignment=self.assignment)
        self.assertEqual(draft.revision, saved.revision)
        self.assertEqual(draft.answers.count(), 1)
        self.assertFalse(Submission.objects.exists())

    def test_scheduling_rejection_preserves_draft_snapshot(self):
        saved = self.save(answers=[self.answer(self.first_question)])
        StudentAssessmentAssignment.objects.filter(pk=self.assignment.pk).update(
            due_at=timezone.now() - timedelta(minutes=1),
        )
        self.assignment.refresh_from_db()

        self.assert_validation_code(
            "assignment.deadline_passed",
            lambda: submit_assessment_answers(
                self.assignment.pk,
                self.student,
                [
                    self.answer(self.first_question),
                    self.answer(self.second_question),
                ],
            ),
        )

        draft = StudentAssessmentDraft.objects.get(assignment=self.assignment)
        self.assertEqual(draft.revision, saved.revision)
        self.assertEqual(draft.answers.count(), 1)
        self.assertFalse(Submission.objects.exists())

    def test_cleanup_failure_rolls_back_submission_and_preserves_draft(self):
        saved = self.save(answers=[self.answer(self.first_question)])
        original_delete = StudentAssessmentDraft.delete

        def delete_then_fail(draft, *args, **kwargs):
            original_delete(draft, *args, **kwargs)
            raise RuntimeError("simulated cleanup failure")

        with patch.object(
            StudentAssessmentDraft,
            "delete",
            delete_then_fail,
        ):
            with self.assertRaises(RuntimeError):
                submit_assessment_answers(
                    self.assignment.pk,
                    self.student,
                    [
                        self.answer(self.first_question),
                        self.answer(self.second_question),
                    ],
                )

        draft = StudentAssessmentDraft.objects.get(assignment=self.assignment)
        self.assertEqual(draft.revision, saved.revision)
        self.assertEqual(draft.answers.count(), 1)
        self.assertFalse(Submission.objects.exists())
        self.assertFalse(StudentAnswer.objects.exists())

    def test_snapshot_exposes_only_revision_timestamp_and_selected_ids(self):
        snapshot = self.save(answers=[self.answer(self.first_question)])

        payload = snapshot.as_dict()
        self.assertEqual(set(payload), {"revision", "updated_at", "answers"})
        self.assertEqual(
            set(payload["answers"][0]),
            {"question_id", "choice_id"},
        )
        serialized = json.dumps(payload, default=str)
        for forbidden in (
            "is_correct",
            "points_awarded",
            "earned_points",
            "answer_key",
        ):
            self.assertNotIn(forbidden, serialized)

    def test_invalid_replacement_leaves_existing_snapshot_unchanged(self):
        saved = self.save(answers=[self.answer(self.first_question)])
        original = StudentAssessmentDraft.objects.get()

        self.assert_validation_code(
            "draft.choice_question_mismatch",
            lambda: self.save(
                revision=saved.revision,
                answers=[
                    {
                        "question_id": self.second_question.pk,
                        "choice_id": self.first_question.choices.first().pk,
                    }
                ],
            ),
        )

        original.refresh_from_db()
        self.assertEqual(original.revision, saved.revision)
        self.assertEqual(original.updated_at, saved.updated_at)
        self.assertEqual(original.answers.get().question_id, self.first_question.pk)


class StudentAssessmentDraftServiceConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="draft-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="draft-race-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Draft race assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        self.question = Question.objects.create(
            assessment=self.assessment,
            prompt="Race question?",
            position=1,
            points=1,
        )
        self.first_choice = Choice.objects.create(
            question=self.question,
            text="First",
            position=1,
            is_correct=True,
        )
        self.second_choice = Choice.objects.create(
            question=self.question,
            text="Second",
            position=2,
            is_correct=False,
        )
        self.assignment = StudentAssessmentAssignment.objects.create(
            assessment=self.assessment,
            student=self.student,
            due_at=timezone.now() + timedelta(days=1),
        )

    def run_in_thread(self, operation):
        close_old_connections()
        try:
            return operation()
        finally:
            close_old_connections()

    def save_choice(self, choice_id, barrier):
        student = type(self.student).objects.get(pk=self.student.pk)
        barrier.wait()
        try:
            snapshot = save_student_assessment_draft(
                self.assignment.pk,
                student,
                revision=0,
                answers=[
                    {
                        "question_id": self.question.pk,
                        "choice_id": choice_id,
                    }
                ],
            )
            return "saved", snapshot.answers[0].choice_id
        except ValidationError as exc:
            return exc.code, None

    def test_concurrent_first_saves_create_one_draft_and_one_winner(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        with ThreadPoolExecutor(max_workers=2) as executor:
            first_future = executor.submit(
                self.run_in_thread,
                lambda: self.save_choice(self.first_choice.pk, barrier),
            )
            second_future = executor.submit(
                self.run_in_thread,
                lambda: self.save_choice(self.second_choice.pk, barrier),
            )
            outcomes = [
                first_future.result(timeout=10),
                second_future.result(timeout=10),
            ]

        self.assertCountEqual(
            [outcome for outcome, _choice_id in outcomes],
            ["saved", "draft.version_conflict"],
        )
        self.assertEqual(StudentAssessmentDraft.objects.count(), 1)
        self.assertEqual(StudentAssessmentDraftAnswer.objects.count(), 1)
        winner_choice_id = next(
            choice_id
            for outcome, choice_id in outcomes
            if outcome == "saved"
        )
        self.assertEqual(
            StudentAssessmentDraftAnswer.objects.get().selected_choice_id,
            winner_choice_id,
        )

    def test_concurrent_save_and_submission_follow_one_lock_order(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def save():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            try:
                save_student_assessment_draft(
                    self.assignment.pk,
                    student,
                    revision=0,
                    answers=[
                        {
                            "question_id": self.question.pk,
                            "choice_id": self.second_choice.pk,
                        }
                    ],
                )
                return "saved-first"
            except ValidationError as exc:
                return exc.code

        def submit():
            student = type(self.student).objects.get(pk=self.student.pk)
            barrier.wait()
            submit_assessment_answers(
                self.assignment.pk,
                student,
                [
                    {
                        "question_id": self.question.pk,
                        "choice_id": self.first_choice.pk,
                    }
                ],
            )
            return "submitted"

        with ThreadPoolExecutor(max_workers=2) as executor:
            save_future = executor.submit(self.run_in_thread, save)
            submit_future = executor.submit(self.run_in_thread, submit)
            save_outcome = save_future.result(timeout=10)
            submit_outcome = submit_future.result(timeout=10)

        self.assertEqual(submit_outcome, "submitted")
        self.assertIn(
            save_outcome,
            {"saved-first", "submission.already_submitted"},
        )
        self.assertEqual(
            Submission.objects.filter(assignment=self.assignment).count(),
            1,
        )
        self.assertFalse(
            StudentAssessmentDraft.objects.filter(
                assignment=self.assignment,
            ).exists(),
        )
        self.assertFalse(StudentAssessmentDraftAnswer.objects.exists())
        self.assertEqual(StudentAnswer.objects.count(), 1)
