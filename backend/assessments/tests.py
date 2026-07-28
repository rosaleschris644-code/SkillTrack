from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase

from .models import Assessment
from .models import Choice
from .models import Question


class AssessmentModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="assessment-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="assessment-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="assessment-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="assessment-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Foundations of Algebra",
            "subject": "Mathematics",
        }
        values.update(overrides)
        return Assessment(**values)

    def save_assessment(self, **overrides):
        assessment = self.make_assessment(**overrides)
        assessment.full_clean()
        assessment.save()
        return assessment

    def test_teacher_can_be_a_valid_creator(self):
        assessment = self.make_assessment(created_by=self.teacher)

        assessment.full_clean()

    def test_administrator_can_be_a_valid_creator(self):
        assessment = self.make_assessment(created_by=self.admin_user)

        assessment.full_clean()

    def test_student_creator_fails_model_validation(self):
        assessment = self.make_assessment(created_by=self.student)

        with self.assertRaisesMessage(
            ValidationError,
            "Assessment creators must be teachers or administrators.",
        ):
            assessment.full_clean()

    def test_parent_creator_fails_model_validation(self):
        assessment = self.make_assessment(created_by=self.parent)

        with self.assertRaisesMessage(
            ValidationError,
            "Assessment creators must be teachers or administrators.",
        ):
            assessment.full_clean()

    def test_default_status_is_draft(self):
        assessment = self.make_assessment()

        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_duration_lower_bound_is_validated(self):
        assessment = self.make_assessment(duration_minutes=0)

        with self.assertRaises(ValidationError) as context:
            assessment.full_clean()

        self.assertIn("duration_minutes", context.exception.message_dict)

    def test_duration_upper_bound_is_validated(self):
        assessment = self.make_assessment(duration_minutes=601)

        with self.assertRaises(ValidationError) as context:
            assessment.full_clean()

        self.assertIn("duration_minutes", context.exception.message_dict)

    def test_string_representation_is_useful(self):
        assessment = self.make_assessment(title="Linear Equations")

        self.assertEqual(str(assessment), "Linear Equations (Draft)")

    def test_total_points_is_zero_without_questions(self):
        assessment = self.save_assessment()

        self.assertEqual(assessment.total_points, 0)

    def test_total_points_sums_persisted_questions(self):
        assessment = self.save_assessment()
        Question.objects.create(
            assessment=assessment,
            prompt="First question",
            position=1,
            points=2,
        )
        Question.objects.create(
            assessment=assessment,
            prompt="Second question",
            position=2,
            points=3,
        )

        self.assertEqual(assessment.total_points, 5)

    def test_questions_are_ordered_by_position(self):
        assessment = self.save_assessment()
        Question.objects.create(
            assessment=assessment,
            prompt="Second",
            position=2,
        )
        Question.objects.create(
            assessment=assessment,
            prompt="First",
            position=1,
        )

        self.assertEqual(
            list(assessment.questions.values_list("position", flat=True)),
            [1, 2],
        )

    def test_duplicate_question_position_in_assessment_is_rejected(self):
        assessment = self.save_assessment()
        Question.objects.create(
            assessment=assessment,
            prompt="First",
            position=1,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            Question.objects.create(
                assessment=assessment,
                prompt="Duplicate",
                position=1,
            )

    def test_same_question_position_is_allowed_in_other_assessment(self):
        first_assessment = self.save_assessment(title="First assessment")
        second_assessment = self.save_assessment(title="Second assessment")

        Question.objects.create(
            assessment=first_assessment,
            prompt="First",
            position=1,
        )
        Question.objects.create(
            assessment=second_assessment,
            prompt="Also first",
            position=1,
        )

        self.assertEqual(Question.objects.filter(position=1).count(), 2)

    def test_question_position_below_one_is_rejected(self):
        assessment = self.save_assessment()

        with self.assertRaises(IntegrityError), transaction.atomic():
            Question.objects.create(
                assessment=assessment,
                prompt="Invalid",
                position=0,
            )

    def test_question_points_below_one_is_rejected(self):
        assessment = self.save_assessment()

        with self.assertRaises(IntegrityError), transaction.atomic():
            Question.objects.create(
                assessment=assessment,
                prompt="Invalid",
                position=1,
                points=0,
            )

    def test_question_points_above_one_hundred_is_rejected(self):
        assessment = self.save_assessment()

        with self.assertRaises(IntegrityError), transaction.atomic():
            Question.objects.create(
                assessment=assessment,
                prompt="Invalid",
                position=1,
                points=101,
            )

    def test_deleting_assessment_cascades_to_questions(self):
        assessment = self.save_assessment()
        question = Question.objects.create(
            assessment=assessment,
            prompt="Question",
            position=1,
        )

        assessment.delete()

        self.assertFalse(Question.objects.filter(pk=question.pk).exists())

    def test_choices_are_ordered_by_position(self):
        question = self.make_question()
        Choice.objects.create(question=question, text="Second", position=2)
        Choice.objects.create(question=question, text="First", position=1)

        self.assertEqual(
            list(question.choices.values_list("position", flat=True)),
            [1, 2],
        )

    def test_duplicate_choice_position_in_question_is_rejected(self):
        question = self.make_question()
        Choice.objects.create(question=question, text="First", position=1)

        with self.assertRaises(IntegrityError), transaction.atomic():
            Choice.objects.create(
                question=question,
                text="Duplicate",
                position=1,
            )

    def test_same_choice_position_is_allowed_in_other_question(self):
        first_question = self.make_question(position=1)
        second_question = self.make_question(position=2)

        Choice.objects.create(
            question=first_question,
            text="First choice",
            position=1,
        )
        Choice.objects.create(
            question=second_question,
            text="Other first choice",
            position=1,
        )

        self.assertEqual(Choice.objects.filter(position=1).count(), 2)

    def test_choice_position_below_one_is_rejected(self):
        question = self.make_question()

        with self.assertRaises(IntegrityError), transaction.atomic():
            Choice.objects.create(
                question=question,
                text="Invalid",
                position=0,
            )

    def test_second_correct_choice_for_question_is_rejected(self):
        question = self.make_question()
        Choice.objects.create(
            question=question,
            text="Correct",
            position=1,
            is_correct=True,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            Choice.objects.create(
                question=question,
                text="Also correct",
                position=2,
                is_correct=True,
            )

    def test_correct_choices_are_allowed_for_different_questions(self):
        first_question = self.make_question(position=1)
        second_question = self.make_question(position=2)

        Choice.objects.create(
            question=first_question,
            text="Correct one",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=second_question,
            text="Correct two",
            position=1,
            is_correct=True,
        )

        self.assertEqual(Choice.objects.filter(is_correct=True).count(), 2)

    def test_deleting_question_cascades_to_choices(self):
        question = self.make_question()
        choice = Choice.objects.create(
            question=question,
            text="Choice",
            position=1,
        )

        question.delete()

        self.assertFalse(Choice.objects.filter(pk=choice.pk).exists())

    def test_deleting_assessment_creator_is_protected(self):
        user_model = get_user_model()
        creator = user_model.objects.create_user(
            username="protected-creator",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.save_assessment(created_by=creator)

        with self.assertRaises(ProtectedError):
            creator.delete()

    def make_question(self, *, position=1):
        assessment = getattr(self, "choice_assessment", None)
        if assessment is None:
            assessment = self.save_assessment(title="Choice assessment")
            self.choice_assessment = assessment
        return Question.objects.create(
            assessment=assessment,
            prompt=f"Question {position}",
            position=position,
        )
