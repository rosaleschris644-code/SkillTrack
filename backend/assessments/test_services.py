from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.http import Http404
from django.test import TestCase

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .services import publish_assessment
from .services import validate_assessment_structure


class AssessmentStructureServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user(
            username="structure-teacher",
            password="test-password",
            role=get_user_model().Role.TEACHER,
        )
        cls.skill = Skill.objects.create(name="Fractions")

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
        skill = overrides.pop("skill", None) or self.skill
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
        QuestionSkill.objects.create(question=question, skill=skill)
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

    def test_question_without_any_skill_is_reported(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment)
        Choice.objects.create(
            question=question,
            text="Correct",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(question=question, text="Incorrect", position=2)

        result = validate_assessment_structure(assessment)
        missing = [
            error
            for error in result.errors
            if error.code == "question.missing_skill"
        ]

        self.assertFalse(result.valid)
        self.assertEqual(len(missing), 1)
        self.assertEqual(
            missing[0].message,
            "Each question must have at least one active skill.",
        )
        self.assertEqual(missing[0].question_id, question.pk)
        self.assertEqual(missing[0].question_position, question.position)

    def test_question_with_only_inactive_skills_is_reported(self):
        assessment = self.make_assessment()
        inactive = Skill.objects.create(name="Retired skill", is_active=False)
        self.make_complete_question(assessment, skill=inactive)

        self.assertIn("question.missing_skill", self.codes(assessment))

    def test_question_with_an_active_skill_passes_the_skill_check(self):
        assessment = self.make_assessment()
        inactive = Skill.objects.create(name="Retired skill", is_active=False)
        question = self.make_complete_question(assessment)
        QuestionSkill.objects.create(question=question, skill=inactive)

        result = validate_assessment_structure(assessment)

        self.assertTrue(result.valid)
        self.assertNotIn("question.missing_skill", self.codes(assessment))

    def test_saving_a_question_without_skills_still_succeeds(self):
        assessment = self.make_assessment()

        question = self.make_question(assessment)

        question.refresh_from_db()
        self.assertEqual(question.skills.count(), 0)

    def test_existing_error_codes_are_unchanged(self):
        assessment = self.make_assessment()
        question = self.make_question(assessment, position=2, points=100)
        Choice.objects.create(question=question, text="Only", position=3)
        question.points = 101
        assessment._prefetched_objects_cache = {"questions": [question]}

        codes = self.codes(assessment)

        self.assertEqual(
            codes,
            [
                "question.position_gap",
                "question.invalid_points",
                "question.missing_skill",
                "question.insufficient_choices",
                "choice.position_gap",
                "question.missing_correct_choice",
            ],
        )


class AssessmentPublishServiceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="publish-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="publish-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="publish-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Fractions")

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Publish assessment",
            "subject": "Mathematics",
            "duration_minutes": 30,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def make_publishable(self, assessment):
        question = Question.objects.create(
            assessment=assessment,
            prompt="What is one half plus one half?",
            position=1,
            points=2,
        )
        Choice.objects.create(
            question=question,
            text="One",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(question=question, text="Two", position=2)
        QuestionSkill.objects.create(question=question, skill=self.skill)
        return question

    def test_valid_draft_becomes_published(self):
        assessment = self.make_assessment()
        self.make_publishable(assessment)

        result = publish_assessment(assessment.pk, self.teacher)

        self.assertTrue(result.valid)
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.PUBLISHED)

    def test_invalid_draft_is_not_published_and_returns_the_report(self):
        assessment = self.make_assessment()

        result = publish_assessment(assessment.pk, self.teacher)

        self.assertFalse(result.valid)
        self.assertEqual(
            [error.code for error in result.errors],
            ["assessment.no_questions"],
        )
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_question_missing_a_skill_blocks_publication(self):
        assessment = self.make_assessment()
        question = Question.objects.create(
            assessment=assessment,
            prompt="Unskilled question",
            position=1,
            points=2,
        )
        Choice.objects.create(
            question=question,
            text="One",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(question=question, text="Two", position=2)

        result = publish_assessment(assessment.pk, self.teacher)

        self.assertFalse(result.valid)
        self.assertIn(
            "question.missing_skill",
            [error.code for error in result.errors],
        )
        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_another_owners_draft_raises_http404(self):
        assessment = self.make_assessment(created_by=self.other_teacher)
        self.make_publishable(assessment)

        with self.assertRaises(Http404):
            publish_assessment(assessment.pk, self.teacher)

        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_non_draft_assessment_raises_http404(self):
        assessment = self.make_assessment(status=Assessment.Status.PUBLISHED)
        self.make_publishable(assessment)

        with self.assertRaises(Http404):
            publish_assessment(assessment.pk, self.teacher)

    def test_missing_assessment_raises_http404(self):
        with self.assertRaises(Http404):
            publish_assessment(999_999, self.teacher)

    def test_disallowed_role_is_rejected_before_any_lookup(self):
        assessment = self.make_assessment()
        self.make_publishable(assessment)

        with self.assertRaises(PermissionDenied):
            publish_assessment(assessment.pk, self.student)

        assessment.refresh_from_db()
        self.assertEqual(assessment.status, Assessment.Status.DRAFT)

    def test_publishing_twice_raises_http404_the_second_time(self):
        assessment = self.make_assessment()
        self.make_publishable(assessment)

        publish_assessment(assessment.pk, self.teacher)

        with self.assertRaises(Http404):
            publish_assessment(assessment.pk, self.teacher)

    def test_publication_does_not_alter_questions_or_choices(self):
        assessment = self.make_assessment()
        question = self.make_publishable(assessment)
        before = list(
            Choice.objects.filter(question=question).values(
                "id", "text", "position", "is_correct"
            )
        )

        publish_assessment(assessment.pk, self.teacher)

        after = list(
            Choice.objects.filter(question=question).values(
                "id", "text", "position", "is_correct"
            )
        )
        question.refresh_from_db()
        self.assertEqual(before, after)
        self.assertEqual(question.position, 1)
