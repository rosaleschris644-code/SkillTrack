from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase
from django.utils import timezone

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Subject

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission


class StudentAssessmentAssignmentModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="assignment-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="assignment-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="assignment-student-two",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.inactive_student = user_model.objects.create_user(
            username="assignment-student-inactive",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )
        cls.parent = user_model.objects.create_user(
            username="assignment-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.published = Assessment.objects.create(
            created_by=cls.teacher,
            title="Published Algebra Check",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        cls.draft = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft Algebra Check",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )

    def make_assignment(self, **overrides):
        values = {"assessment": self.published, "student": self.student}
        values.update(overrides)
        return StudentAssessmentAssignment(**values)

    def save_assignment(self, **overrides):
        assignment = self.make_assignment(**overrides)
        assignment.full_clean()
        assignment.save()
        return assignment

    def test_exact_field_inventory(self):
        self.assertEqual(
            [
                field.name
                for field in StudentAssessmentAssignment._meta.fields
            ],
            [
                "id",
                "assessment",
                "student",
                "class_assignment",
                "available_from",
                "due_at",
                "started_at",
                "expires_at",
                "assigned_at",
            ],
        )

    def test_published_assessment_and_active_student_are_valid(self):
        assignment = self.make_assignment()

        assignment.full_clean()

    def test_assigned_at_is_set_on_creation(self):
        before = timezone.now()

        assignment = self.save_assignment()

        self.assertIsNotNone(assignment.assigned_at)
        self.assertGreaterEqual(assignment.assigned_at, before)

    def test_duplicate_pair_is_rejected_by_the_database(self):
        self.save_assignment()

        with self.assertRaises(IntegrityError):
            StudentAssessmentAssignment.objects.create(
                assessment=self.published,
                student=self.student,
            )

    def test_duplicate_pair_is_rejected_by_full_clean(self):
        self.save_assignment()
        duplicate = self.make_assignment()

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertIn("__all__", raised.exception.message_dict)

    def test_same_assessment_is_allowed_for_another_student(self):
        self.save_assignment()

        self.save_assignment(student=self.other_student)

        self.assertEqual(StudentAssessmentAssignment.objects.count(), 2)

    def test_unpublished_assessment_fails_model_validation(self):
        assignment = self.make_assignment(assessment=self.draft)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["assessment"],
            ["Select a published assessment."],
        )
        self.assertNotIn("student", raised.exception.message_dict)

    def test_assessment_unpublished_after_assignment_fails_revalidation(self):
        assignment = self.save_assignment()
        Assessment.objects.filter(pk=self.published.pk).update(
            status=Assessment.Status.CLOSED,
        )

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertIn("assessment", raised.exception.message_dict)

    def test_non_student_role_fails_model_validation(self):
        assignment = self.make_assignment(student=self.parent)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["student"],
            ["Select an active student."],
        )
        self.assertNotIn("assessment", raised.exception.message_dict)

    def test_teacher_cannot_be_assigned_an_assessment(self):
        assignment = self.make_assignment(student=self.teacher)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertIn("student", raised.exception.message_dict)

    def test_inactive_student_fails_model_validation(self):
        assignment = self.make_assignment(student=self.inactive_student)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["student"],
            ["Select an active student."],
        )

    def test_missing_assessment_does_not_report_a_student_error(self):
        assignment = StudentAssessmentAssignment(student=self.student)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        # The blank assessment is a required-field error, never an
        # eligibility error against the student that *was* supplied.
        self.assertNotIn("student", raised.exception.message_dict)
        self.assertNotIn(
            "Select a published assessment.",
            raised.exception.message_dict["assessment"],
        )

    def test_missing_student_does_not_report_an_assessment_error(self):
        assignment = StudentAssessmentAssignment(assessment=self.published)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertNotIn("assessment", raised.exception.message_dict)
        self.assertNotIn(
            "Select an active student.",
            raised.exception.message_dict["student"],
        )

    def test_both_ineligible_references_are_reported_together(self):
        assignment = self.make_assignment(
            assessment=self.draft,
            student=self.parent,
        )

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            set(raised.exception.message_dict),
            {"assessment", "student"},
        )

    def test_string_representation_is_useful(self):
        assignment = self.save_assignment()

        self.assertEqual(
            str(assignment),
            f"{self.student} — {self.published}",
        )

    def test_assignments_are_ordered_by_newest_first(self):
        older = self.save_assignment()
        newer = self.save_assignment(student=self.other_student)
        # auto_now_add timestamps can land in the same microsecond, so the
        # ordering itself is pinned to known values rather than to clock skew.
        StudentAssessmentAssignment.objects.filter(pk=older.pk).update(
            assigned_at=timezone.now() - timedelta(days=1),
        )

        self.assertEqual(
            list(StudentAssessmentAssignment.objects.all()),
            [newer, older],
        )

    def test_deleting_an_assignment_is_unrestricted(self):
        assignment = self.save_assignment()

        assignment.delete()

        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_deleting_an_assigned_assessment_is_protected(self):
        self.save_assignment()

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.published.delete()

    def test_deleting_an_assigned_student_is_protected(self):
        self.save_assignment()

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.student.delete()


class StudentAssessmentAttemptModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="attempt-model-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="attempt-model-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Attempt foundation check",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment,
            student=cls.student,
        )

    def make_attempt(self, **overrides):
        values = {
            "assignment": self.assignment,
            "attempt_number": 1,
        }
        values.update(overrides)
        return StudentAssessmentAttempt.objects.create(**values)

    def test_valid_attempt_has_bounded_status_and_server_timestamp(self):
        before = timezone.now()

        attempt = self.make_attempt()

        self.assertEqual(attempt.status, StudentAssessmentAttempt.Status.READY)
        self.assertGreaterEqual(attempt.granted_at, before)
        self.assertIsNone(attempt.granted_by)
        self.assertEqual(
            set(StudentAssessmentAttempt.Status.values),
            {"READY", "ACTIVE", "COMPLETED", "EXPIRED", "CANCELLED"},
        )

    def test_attempt_number_is_unique_within_assignment(self):
        self.make_attempt()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.make_attempt()

    def test_attempt_number_must_be_positive(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.make_attempt(attempt_number=0)

    def test_invalid_status_is_rejected(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.make_attempt(status="UNKNOWN")

    def test_timing_values_must_be_a_complete_ordered_pair(self):
        started_at = timezone.now()
        valid = self.make_attempt(
            started_at=started_at,
            expires_at=started_at + timedelta(minutes=30),
        )
        self.assertLess(valid.started_at, valid.expires_at)

        for started, expires in (
            (started_at, None),
            (None, started_at),
            (started_at, started_at),
            (started_at, started_at - timedelta(seconds=1)),
        ):
            with self.subTest(started=started, expires=expires):
                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        StudentAssessmentAttempt.objects.filter(
                            pk=valid.pk,
                        ).update(started_at=started, expires_at=expires)


class StudentAssessmentDraftModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="draft-model-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="draft-model-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft persistence check",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment,
            student=cls.student,
        )
        cls.attempt = StudentAssessmentAttempt.objects.create(
            assignment=cls.assignment,
            attempt_number=1,
        )
        cls.first_question = cls.make_question(position=1)
        cls.second_question = cls.make_question(position=2)

    @classmethod
    def make_question(cls, *, position):
        question = Question.objects.create(
            assessment=cls.assessment,
            prompt=f"Draft question {position}?",
            position=position,
            points=1,
        )
        question.correct_choice = Choice.objects.create(
            question=question,
            text="Selected choice",
            position=1,
            is_correct=True,
        )
        question.other_choice = Choice.objects.create(
            question=question,
            text="Other choice",
            position=2,
            is_correct=False,
        )
        return question

    def make_draft(self):
        return StudentAssessmentDraft.objects.create(
            assignment=self.assignment,
            attempt=self.attempt,
        )

    def add_answer(self, draft, question=None, choice=None):
        question = question or self.first_question
        return StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=choice or question.correct_choice,
        )

    def test_draft_creation_has_only_persistence_metadata(self):
        before = timezone.now()

        draft = self.make_draft()

        self.assertEqual(draft.assignment, self.assignment)
        self.assertEqual(draft.revision, 0)
        self.assertGreaterEqual(draft.created_at, before)
        self.assertGreaterEqual(draft.updated_at, draft.created_at)
        self.assertEqual(
            [field.name for field in StudentAssessmentDraft._meta.fields],
            [
                "id",
                "assignment",
                "attempt",
                "revision",
                "created_at",
                "updated_at",
            ],
        )
        self.assertFalse(Submission.objects.exists())

    def test_one_draft_per_attempt_is_enforced_by_the_database(self):
        self.make_draft()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.make_draft()

    def test_separate_attempts_can_have_separate_drafts(self):
        first = self.make_draft()
        second_attempt = StudentAssessmentAttempt.objects.create(
            assignment=self.assignment,
            attempt_number=2,
        )

        second = StudentAssessmentDraft.objects.create(
            assignment=self.assignment,
            attempt=second_attempt,
        )

        self.assertNotEqual(first.pk, second.pk)
        self.assertEqual(self.assignment.drafts.count(), 2)

    def test_one_draft_can_hold_multiple_question_answers(self):
        draft = self.make_draft()

        first = self.add_answer(draft, self.first_question)
        second = self.add_answer(draft, self.second_question)

        self.assertEqual(list(draft.answers.all()), [first, second])
        self.assertEqual(
            [field.name for field in StudentAssessmentDraftAnswer._meta.fields],
            ["id", "draft", "question", "selected_choice", "text_response", "enumeration_response"],
        )

    def test_duplicate_draft_question_is_rejected_by_the_database(self):
        draft = self.make_draft()
        self.add_answer(draft)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.add_answer(
                    draft,
                    choice=self.first_question.other_choice,
                )

    def test_revision_must_be_nonnegative(self):
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StudentAssessmentDraft.objects.create(
                    assignment=self.assignment,
                    attempt=self.attempt,
                    revision=-1,
                )

    def test_updated_at_changes_without_changing_created_at(self):
        draft = self.make_draft()
        created_at = draft.created_at
        original_updated_at = draft.updated_at
        earlier = original_updated_at - timedelta(days=1)
        StudentAssessmentDraft.objects.filter(pk=draft.pk).update(
            updated_at=earlier,
        )

        draft.refresh_from_db()
        draft.revision = 1
        draft.save()
        draft.refresh_from_db()

        self.assertEqual(draft.created_at, created_at)
        self.assertGreater(draft.updated_at, earlier)
        self.assertEqual(draft.revision, 1)

    def test_deleting_assignment_cascades_draft_and_answers(self):
        draft = self.make_draft()
        answer = self.add_answer(draft)

        self.assignment.delete()

        self.assertFalse(
            StudentAssessmentDraft.objects.filter(pk=draft.pk).exists()
        )
        self.assertFalse(
            StudentAssessmentDraftAnswer.objects.filter(pk=answer.pk).exists()
        )
        self.assertTrue(Question.objects.filter(pk=self.first_question.pk).exists())
        self.assertTrue(Choice.objects.filter(pk=answer.selected_choice_id).exists())

    def test_deleting_draft_cascades_answers_but_preserves_assignment(self):
        draft = self.make_draft()
        answer = self.add_answer(draft)

        draft.delete()

        self.assertFalse(
            StudentAssessmentDraftAnswer.objects.filter(pk=answer.pk).exists()
        )
        self.assertTrue(
            StudentAssessmentAssignment.objects.filter(
                pk=self.assignment.pk,
            ).exists()
        )

    def test_referenced_question_and_choice_are_protected(self):
        draft = self.make_draft()
        answer = self.add_answer(draft)

        for protected_object in (self.first_question, answer.selected_choice):
            with self.subTest(protected_object=protected_object):
                with self.assertRaises(ProtectedError):
                    with transaction.atomic():
                        protected_object.delete()


class AssessmentCurriculumSubjectModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="curriculum-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="K12", name="Revised K-12",
        )
        cls.grade = GradeLevel.objects.create(name="Grade 9", position=9)
        cls.subject = Subject.objects.create(name="MAPEH")
        cls.curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )

    def test_assessment_can_reference_curriculum_subject(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="MAPEH Quarterly Check",
            subject="MAPEH",
            grade_level="Grade 9",
            curriculum_subject=self.curriculum_subject,
        )

        assessment.refresh_from_db()

        self.assertEqual(assessment.curriculum_subject_id, self.curriculum_subject.pk)

    def test_assessment_remains_valid_with_legacy_fields_and_null_curriculum_subject(self):
        assessment = Assessment(
            created_by=self.teacher,
            title="Mathematics Quiz",
            subject="Mathematics",
            grade_level="Grade 5",
        )

        assessment.full_clean()
        assessment.save()
        assessment.refresh_from_db()

        self.assertEqual(assessment.subject, "Mathematics")
        self.assertEqual(assessment.grade_level, "Grade 5")
        self.assertIsNone(assessment.curriculum_subject_id)

    def test_deleting_referenced_curriculum_subject_is_protected(self):
        Assessment.objects.create(
            created_by=self.teacher,
            title="MAPEH Quarterly Check",
            subject="MAPEH",
            grade_level="Grade 9",
            curriculum_subject=self.curriculum_subject,
        )

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.curriculum_subject.delete()
