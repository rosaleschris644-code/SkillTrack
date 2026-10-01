from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.http import Http404
from django.test import TestCase

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Subject
from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import Submission
from .services import _percentage_for
from .services import compute_skill_breakdown
from .services import publish_assessment
from .services import submit_assessment_answers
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
        cls.framework = CurriculumFramework.objects.create(code="VAL", name="Validation")
        cls.subject = Subject.objects.create(name="Science")
        cls.grade = GradeLevel.objects.create(name="Grade 7", position=1)
        cls.offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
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

    def test_offering_backed_active_compatible_skill_is_valid(self):
        skill = Skill.objects.create(name="Cells")
        skill.curriculum_subjects.add(self.offering)
        assessment = self.make_assessment(
            subject=self.subject.name,
            grade_level=self.grade.name,
            curriculum_subject=self.offering,
        )
        self.make_complete_question(assessment, skill=skill)

        result = validate_assessment_structure(assessment)

        self.assertTrue(result.valid)

    def test_offering_backed_incompatible_skill_is_reported(self):
        skill = Skill.objects.create(name="Geometry")
        assessment = self.make_assessment(
            subject=self.subject.name,
            grade_level=self.grade.name,
            curriculum_subject=self.offering,
        )
        question = self.make_complete_question(assessment, skill=skill)

        result = validate_assessment_structure(assessment)

        self.assertIn(
            "question_skill.incompatible_curriculum_offering",
            [error.code for error in result.errors],
        )
        self.assertEqual(
            next(
                error.question_id
                for error in result.errors
                if error.code == "question_skill.incompatible_curriculum_offering"
            ),
            question.pk,
        )

    def test_offering_backed_inactive_skill_is_reported_without_replacing_missing_skill(self):
        inactive = Skill.objects.create(name="Retired", is_active=False)
        inactive.curriculum_subjects.add(self.offering)
        assessment = self.make_assessment(
            subject=self.subject.name,
            grade_level=self.grade.name,
            curriculum_subject=self.offering,
        )
        self.make_complete_question(assessment, skill=inactive)

        codes = self.codes(assessment)

        self.assertIn("question.missing_skill", codes)
        self.assertIn("question_skill.inactive", codes)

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

    def test_question_with_active_and_inactive_skills_reports_inactive_link(self):
        assessment = self.make_assessment()
        inactive = Skill.objects.create(name="Retired skill", is_active=False)
        question = self.make_complete_question(assessment)
        QuestionSkill.objects.create(question=question, skill=inactive)

        result = validate_assessment_structure(assessment)

        self.assertFalse(result.valid)
        self.assertNotIn("question.missing_skill", self.codes(assessment))
        self.assertIn("question_skill.inactive", self.codes(assessment))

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


class SubmissionServiceTestCase(TestCase):
    """Shared fixtures for the two submission-scoring services."""

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="submit-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="submit-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="submit-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.skill = Skill.objects.create(name="Fractions")

    def make_assessment(self, **overrides):
        values = {
            "created_by": self.teacher,
            "title": "Submission assessment",
            "subject": "Mathematics",
            "duration_minutes": None,
            "status": Assessment.Status.PUBLISHED,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def add_question(self, assessment, position=1, points=1, skills=None):
        question = Question.objects.create(
            assessment=assessment,
            prompt=f"Question {position}?",
            position=position,
            points=points,
        )
        Choice.objects.create(
            question=question,
            text="Correct",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(question=question, text="Wrong", position=2)
        for skill in (self.skill,) if skills is None else skills:
            QuestionSkill.objects.create(question=question, skill=skill)
        return question

    def assign(self, assessment, student=None):
        return StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student or self.student,
        )

    def answer(self, question, correct=True):
        choice = question.choices.get(is_correct=correct)
        return {"question_id": question.pk, "choice_id": choice.pk}


class SubmitAssessmentAnswersServiceTests(SubmissionServiceTestCase):
    def test_full_valid_submission_is_scored(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment, points=3)
        assignment = self.assign(assessment)

        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [self.answer(question)],
        )

        self.assertEqual(submission.status, Submission.Status.SCORED)
        self.assertEqual(submission.earned_points, 3)
        self.assertEqual(submission.total_points, 3)
        answer = submission.answers.get()
        self.assertEqual(answer.question_id, question.pk)
        self.assertTrue(answer.is_correct)
        self.assertEqual(answer.points_awarded, 3)

    def test_points_sum_across_questions_with_different_values(self):
        assessment = self.make_assessment()
        first = self.add_question(assessment, position=1, points=2)
        second = self.add_question(assessment, position=2, points=5)
        assignment = self.assign(assessment)

        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [self.answer(first), self.answer(second)],
        )

        self.assertEqual(submission.earned_points, 7)
        self.assertEqual(submission.total_points, 7)

    def test_incorrect_answer_awards_zero_but_still_counts_toward_total(self):
        assessment = self.make_assessment()
        correct = self.add_question(assessment, position=1, points=2)
        missed = self.add_question(assessment, position=2, points=5)
        assignment = self.assign(assessment)

        submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [self.answer(correct), self.answer(missed, correct=False)],
        )

        self.assertEqual(submission.earned_points, 2)
        self.assertEqual(submission.total_points, 7)
        missed_answer = submission.answers.get(question=missed)
        self.assertFalse(missed_answer.is_correct)
        self.assertEqual(missed_answer.points_awarded, 0)

    def test_already_submitted_assignment_is_rejected(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment)
        assignment = self.assign(assessment)
        payload = [self.answer(question)]
        submit_assessment_answers(assignment.pk, self.student, payload)

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(assignment.pk, self.student, payload)

        self.assertEqual(raised.exception.code, "submission.already_submitted")
        self.assertEqual(Submission.objects.count(), 1)
        self.assertEqual(StudentAnswer.objects.count(), 1)

    def test_missing_question_answers_are_rejected(self):
        assessment = self.make_assessment()
        answered = self.add_question(assessment, position=1)
        skipped = self.add_question(assessment, position=2)
        assignment = self.assign(assessment)

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(answered)],
            )

        self.assertEqual(raised.exception.code, "answers.missing_questions")
        self.assertEqual(
            raised.exception.params["question_ids"],
            [skipped.pk],
        )

    def test_answers_outside_the_assessment_are_rejected(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment)
        unrelated = self.add_question(self.make_assessment(title="Other"))
        assignment = self.assign(assessment)

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(question), self.answer(unrelated)],
            )

        self.assertEqual(raised.exception.code, "answers.unknown_questions")
        self.assertEqual(
            raised.exception.params["question_ids"],
            [unrelated.pk],
        )

    def test_choice_from_another_question_is_rejected(self):
        assessment = self.make_assessment()
        first = self.add_question(assessment, position=1)
        second = self.add_question(assessment, position=2)
        assignment = self.assign(assessment)
        crossed = self.answer(first)
        crossed["choice_id"] = second.choices.first().pk

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [crossed, self.answer(second)],
            )

        self.assertEqual(
            raised.exception.code,
            "answers.choice_question_mismatch",
        )
        self.assertEqual(
            raised.exception.params["question_ids"],
            [first.pk],
        )

    def test_duplicate_question_in_the_payload_is_rejected(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment)
        assignment = self.assign(assessment)

        with self.assertRaises(ValidationError) as raised:
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(question), self.answer(question, correct=False)],
            )

        self.assertEqual(raised.exception.code, "answers.duplicate_questions")
        self.assertEqual(
            raised.exception.params["question_ids"],
            [question.pk],
        )

    def test_another_students_assignment_raises_http404(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment)
        assignment = self.assign(assessment, student=self.other_student)

        with self.assertRaises(Http404):
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(question)],
            )

        self.assertFalse(Submission.objects.exists())

    def test_missing_assignment_raises_http404(self):
        with self.assertRaises(Http404):
            submit_assessment_answers(999_999, self.student, [])

    def test_assessment_no_longer_published_raises_http404(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment)
        assignment = self.assign(assessment)
        Assessment.objects.filter(pk=assessment.pk).update(
            status=Assessment.Status.CLOSED,
        )

        with self.assertRaises(Http404):
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(question)],
            )

    def test_a_validation_failure_leaves_no_rows_behind(self):
        assessment = self.make_assessment()
        answered = self.add_question(assessment, position=1)
        self.add_question(assessment, position=2)
        assignment = self.assign(assessment)

        with self.assertRaises(ValidationError):
            submit_assessment_answers(
                assignment.pk,
                self.student,
                [self.answer(answered)],
            )

        # The service is one atomic block, so a rejected payload must not
        # leave a partially scored submission behind.
        self.assertEqual(Submission.objects.count(), 0)
        self.assertEqual(StudentAnswer.objects.count(), 0)


class SkillBreakdownServiceTests(SubmissionServiceTestCase):
    def submit(self, assessment, results):
        assignment = self.assign(assessment)
        return submit_assessment_answers(
            assignment.pk,
            self.student,
            [
                self.answer(question, correct=correct)
                for question, correct in results
            ],
        )

    def test_single_skill_question_computes_correctly(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment, points=4)

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(question, True)])
        )

        self.assertEqual(len(breakdown), 1)
        entry = breakdown[0]
        self.assertEqual(entry.skill_id, self.skill.pk)
        self.assertEqual(entry.skill_name, "Fractions")
        self.assertEqual(entry.earned, 4)
        self.assertEqual(entry.possible, 4)
        self.assertEqual(entry.percentage, 100)
        self.assertEqual(entry.level, "Proficient")

    def test_multi_skill_question_contributes_full_points_to_each_skill(self):
        other = Skill.objects.create(name="Estimation")
        assessment = self.make_assessment()
        question = self.add_question(
            assessment,
            points=4,
            skills=(self.skill, other),
        )

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(question, True)])
        )

        # Points are counted in full against each tagged skill rather than
        # split between them, so the per-skill totals exceed the question.
        self.assertEqual(
            [
                (entry.skill_name, entry.earned, entry.possible)
                for entry in breakdown
            ],
            [("Estimation", 4, 4), ("Fractions", 4, 4)],
        )

    def test_question_tagged_only_with_an_inactive_skill_is_excluded(self):
        retired = Skill.objects.create(name="Retired skill", is_active=False)
        assessment = self.make_assessment()
        active = self.add_question(assessment, position=1, points=2)
        inactive_only = self.add_question(
            assessment,
            position=2,
            points=6,
            skills=(retired,),
        )

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(active, True), (inactive_only, True)])
        )

        self.assertEqual(
            [entry.skill_name for entry in breakdown],
            ["Fractions"],
        )
        self.assertEqual(breakdown[0].possible, 2)

    def test_zero_possible_points_does_not_divide_by_zero(self):
        # Question points are constrained to >= 1, so this guard is only
        # reachable directly; it still must never raise.
        self.assertEqual(_percentage_for(0, 0), 0)

    def test_proficient_threshold_is_inclusive_at_eighty(self):
        assessment = self.make_assessment()
        earned = self.add_question(assessment, position=1, points=80)
        missed = self.add_question(assessment, position=2, points=20)

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(earned, True), (missed, False)])
        )

        self.assertEqual(breakdown[0].percentage, 80)
        self.assertEqual(breakdown[0].level, "Proficient")

    def test_seventy_nine_percent_is_developing(self):
        assessment = self.make_assessment()
        earned = self.add_question(assessment, position=1, points=79)
        missed = self.add_question(assessment, position=2, points=21)

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(earned, True), (missed, False)])
        )

        self.assertEqual(breakdown[0].percentage, 79)
        self.assertEqual(breakdown[0].level, "Developing")

    def test_developing_threshold_is_inclusive_at_sixty(self):
        assessment = self.make_assessment()
        earned = self.add_question(assessment, position=1, points=60)
        missed = self.add_question(assessment, position=2, points=40)

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(earned, True), (missed, False)])
        )

        self.assertEqual(breakdown[0].percentage, 60)
        self.assertEqual(breakdown[0].level, "Developing")

    def test_fifty_nine_percent_needs_improvement(self):
        assessment = self.make_assessment()
        earned = self.add_question(assessment, position=1, points=59)
        missed = self.add_question(assessment, position=2, points=41)

        breakdown = compute_skill_breakdown(
            self.submit(assessment, [(earned, True), (missed, False)])
        )

        self.assertEqual(breakdown[0].percentage, 59)
        self.assertEqual(breakdown[0].level, "Needs Improvement")

    def test_results_are_ordered_by_skill_name(self):
        zebra = Skill.objects.create(name="Zebra patterns")
        alpha = Skill.objects.create(name="Alpha counting")
        assessment = self.make_assessment()
        first = self.add_question(assessment, position=1, skills=(zebra,))
        second = self.add_question(assessment, position=2, skills=(alpha,))
        third = self.add_question(assessment, position=3)

        breakdown = compute_skill_breakdown(
            self.submit(
                assessment,
                [(first, True), (second, True), (third, True)],
            )
        )

        self.assertEqual(
            [entry.skill_name for entry in breakdown],
            ["Alpha counting", "Fractions", "Zebra patterns"],
        )

    def test_breakdown_is_not_persisted(self):
        assessment = self.make_assessment()
        question = self.add_question(assessment, points=4)
        submission = self.submit(assessment, [(question, True)])

        compute_skill_breakdown(submission)

        # Nothing is stored for the breakdown in this pass: it stays derived
        # from the submission's answers and the questions' skill tags.
        self.assertEqual(StudentAnswer.objects.count(), 1)
        self.assertEqual(Submission.objects.count(), 1)
