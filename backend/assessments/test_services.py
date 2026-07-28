from django.contrib.auth import get_user_model
from django.test import TestCase

from .models import Assessment
from .models import Choice
from .models import Question
from .services import validate_assessment_structure


class AssessmentStructureServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user(
            username="structure-teacher",
            password="test-password",
            role=get_user_model().Role.TEACHER,
        )

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Structure assessment",
            "subject": "Mathematics",
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def make_question(self, assessment, **overrides):
        values = {
            "assessment": assessment,
            "prompt": "Complete question",
            "position": 1,
            "points": 2,
        }
        values.update(overrides)
        return Question.objects.create(**values)

    def make_complete_question(self, assessment, **overrides):
        question = self.make_question(assessment, **overrides)
        Choice.objects.create(
            question=question,
            text="Correct",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Incorrect",
            position=2,
        )
        return question

    def codes(self, assessment):
        return [
            error.code
            for error in validate_assessment_structure(assessment).errors
        ]

    def test_empty_assessment_is_invalid(self):
        assessment = self.make_assessment()

        result = validate_assessment_structure(assessment)

        self.assertFalse(result.valid)
        self.assertEqual(self.codes(assessment), ["assessment.no_questions"])

    def test_assessment_with_one_complete_question_is_valid(self):
        assessment = self.make_assessment()
        self.make_complete_question(assessment)

        result = validate_assessment_structure(assessment)

        self.assertTrue(result.valid)
        self.assertEqual(result.errors, ())

    def test_question_positions_must_start_at_one(self):
        assessment = self.make_assessment()
        self.make_complete_question(assessment, position=2)

        self.assertIn("question.position_gap", self.codes(assessment))

    def test_question_positions_must_be_contiguous(self):
        assessment = self.make_assessment()
        self.make_complete_question(assessment, position=1)
        self.make_complete_question(assessment, position=3)

        self.assertIn("question.position_gap", self.codes(assessment))

    def test_every_question_needs_at_least_two_choices(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        Choice.objects.create(
            question=question,
            text="Only choice",
            position=1,
            is_correct=True,
        )

        self.assertIn("question.insufficient_choices", self.codes(assessment))

    def test_choice_positions_must_start_at_one(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        Choice.objects.create(
            question=question,
            text="Correct",
            position=2,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Incorrect",
            position=3,
        )

        self.assertIn("choice.position_gap", self.codes(assessment))

    def test_choice_positions_must_be_contiguous(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        Choice.objects.create(
            question=question,
            text="Correct",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Incorrect",
            position=3,
        )

        self.assertIn("choice.position_gap", self.codes(assessment))

    def test_every_question_needs_exactly_one_correct_choice(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        Choice.objects.create(question=question, text="One", position=1)
        Choice.objects.create(question=question, text="Two", position=2)

        self.assertIn(
            "question.missing_correct_choice",
            self.codes(assessment),
        )

    def test_multiple_correct_choices_produce_a_safe_error_for_legacy_data(self):
        assessment = self.make_assessment()
        question = self.make_complete_question(assessment)
        choices = list(question.choices.all())
        choices[1].is_correct = True
        question._prefetched_objects_cache = {"choices": choices}
        assessment._prefetched_objects_cache = {"questions": [question]}

        result = validate_assessment_structure(assessment)

        self.assertIn(
            "question.multiple_correct_choices",
            [error.code for error in result.errors],
        )
        self.assertNotIn("database", result.errors[-1].message.lower())

    def test_error_ordering_is_deterministic(self):
        assessment = self.make_assessment()
        first = self.make_question(
            assessment,
            prompt="Valid",
            position=1,
        )
        Choice.objects.create(question=first, text="One", position=1)
        second = self.make_question(
            assessment,
            prompt="Valid",
            position=3,
        )
        Choice.objects.create(question=second, text="One", position=1)

        first_result = validate_assessment_structure(assessment).as_dict()
        second_result = validate_assessment_structure(assessment).as_dict()

        self.assertEqual(first_result, second_result)

    def test_validation_does_not_mutate_the_database(self):
        assessment = self.make_assessment()
        question = self.make_complete_question(assessment)
        before = {
            "assessment": Assessment.objects.filter(pk=assessment.pk).values(
                "id",
                "created_by_id",
                "title",
                "description",
                "instructions",
                "subject",
                "grade_level",
                "status",
                "duration_minutes",
                "created_at",
                "updated_at",
            ).get(),
            "question": Question.objects.filter(pk=question.pk).values(
                "id",
                "assessment_id",
                "prompt",
                "position",
                "points",
                "explanation",
            ).get(),
            "choices": list(
                Choice.objects.filter(question=question).values(
                    "id", "text", "position", "is_correct"
                )
            ),
        }

        validate_assessment_structure(assessment)

        after = {
            "assessment": Assessment.objects.filter(pk=assessment.pk).values(
                "id",
                "created_by_id",
                "title",
                "description",
                "instructions",
                "subject",
                "grade_level",
                "status",
                "duration_minutes",
                "created_at",
                "updated_at",
            ).get(),
            "question": Question.objects.filter(pk=question.pk).values(
                "id",
                "assessment_id",
                "prompt",
                "position",
                "points",
                "explanation",
            ).get(),
            "choices": list(
                Choice.objects.filter(question=question).values(
                    "id", "text", "position", "is_correct"
                )
            ),
        }
        self.assertEqual(before, after)

    def test_blank_question_prompt_is_reported_for_deliberate_data(self):
        assessment = self.make_assessment()
        question = self.make_complete_question(assessment)
        question.prompt = "   "
        assessment._prefetched_objects_cache = {"questions": [question]}

        self.assertIn("question.invalid_prompt", self.codes(assessment))

    def test_invalid_question_points_are_reported_for_deliberate_data(self):
        assessment = self.make_assessment()
        question = self.make_complete_question(assessment)
        question.points = 101
        assessment._prefetched_objects_cache = {"questions": [question]}

        self.assertIn("question.invalid_points", self.codes(assessment))

    def test_blank_choice_text_is_reported_for_deliberate_data(self):
        assessment = self.make_assessment()
        question = self.make_complete_question(assessment)
        choices = list(question.choices.all())
        choices[1].text = "   "
        question._prefetched_objects_cache = {"choices": choices}
        assessment._prefetched_objects_cache = {"questions": [question]}

        self.assertIn("choice.invalid_text", self.codes(assessment))

    def test_invalid_assessment_fields_are_reported_safely(self):
        assessment = self.make_assessment()
        assessment.title = ""

        result = validate_assessment_structure(assessment)

        self.assertEqual(result.errors[0].code, "assessment.invalid")
        self.assertNotIn("title", result.errors[0].as_dict())
