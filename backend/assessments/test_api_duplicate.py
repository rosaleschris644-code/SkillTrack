from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.http import Http404
from django.test import TestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Skill
from academics.models import Subject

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
from .services import ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE
from .services import duplicate_assessment


class AssessmentDuplicateFixtureMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="duplicate-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="duplicate-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="duplicate-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="duplicate-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="duplicate-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="DUPLICATE",
            name="Duplicate Assessment Framework",
        )
        cls.grade = GradeLevel.objects.create(
            name="Duplicate Assessment Grade",
            position=912,
        )
        cls.subject = Subject.objects.create(name="Duplicate Assessment Science")
        cls.offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            grade_level=cls.grade,
            subject=cls.subject,
        )
        cls.skill = Skill.objects.create(name="Duplicate Assessment Evidence")
        cls.skill.curriculum_subjects.add(cls.offering)

    def make_source(self, *, owner=None, source_status=Assessment.Status.DRAFT, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Matter check",
            "description": "Reusable description",
            "instructions": "Choose the best answer.",
            "subject": "Science",
            "grade_level": "Grade 7",
            "curriculum_subject": self.offering,
            "status": source_status,
            "duration_minutes": 35,
            "randomize_delivery_order": True,
            "result_release_mode": Assessment.ResultReleaseMode.MANUAL,
        }
        values.update(overrides)
        assessment = Assessment.objects.create(**values)
        first = Question.objects.create(
            assessment=assessment,
            prompt="Which example is a chemical change?",
            explanation="A new substance forms.",
            points=3,
            position=1,
        )
        Choice.objects.create(
            question=first,
            text="Burning paper",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=first,
            text="Melting ice",
            position=2,
            is_correct=False,
        )
        QuestionSkill.objects.create(question=first, skill=self.skill)
        second = Question.objects.create(
            assessment=assessment,
            prompt="Which state has a fixed volume?",
            explanation="Liquids keep their volume.",
            points=2,
            position=2,
        )
        Choice.objects.create(
            question=second,
            text="Liquid",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=second,
            text="Gas",
            position=2,
            is_correct=False,
        )
        QuestionSkill.objects.create(question=second, skill=self.skill)
        return assessment


class AssessmentDuplicateServiceTests(AssessmentDuplicateFixtureMixin, TestCase):
    def test_all_supported_source_states_create_independent_drafts(self):
        for source_status in (
            Assessment.Status.DRAFT,
            Assessment.Status.PUBLISHED,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(source_status=source_status):
                source = self.make_source(source_status=source_status)
                duplicate = duplicate_assessment(source.pk, self.teacher)

                source.refresh_from_db()
                self.assertEqual(source.status, source_status)
                self.assertEqual(duplicate.status, Assessment.Status.DRAFT)
                self.assertEqual(duplicate.created_by_id, self.teacher.pk)
                self.assertNotEqual(duplicate.pk, source.pk)

    def test_copies_authoring_configuration_and_independent_question_aggregate(self):
        source = self.make_source()
        true_false = source.questions.get(position=2)
        true_false.question_type = Question.QuestionType.TRUE_FALSE
        true_false.save(update_fields=("question_type",))
        true_false.choices.filter(position=1).update(text="True")
        true_false.choices.filter(position=2).update(text="False")

        duplicate = duplicate_assessment(source.pk, self.teacher)
        duplicate = Assessment.objects.prefetch_related(
            "questions__choices", "questions__skills"
        ).get(pk=duplicate.pk)

        self.assertEqual(duplicate.title, "Matter check (Copy)")
        self.assertEqual(duplicate.description, source.description)
        self.assertEqual(duplicate.instructions, source.instructions)
        self.assertEqual(duplicate.subject, source.subject)
        self.assertEqual(duplicate.grade_level, source.grade_level)
        self.assertEqual(duplicate.curriculum_subject_id, self.offering.pk)
        self.assertEqual(duplicate.duration_minutes, 35)
        self.assertTrue(duplicate.randomize_delivery_order)
        self.assertEqual(
            duplicate.result_release_mode,
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.assertIsNone(duplicate.results_released_at)

        source_questions = list(source.questions.prefetch_related("choices", "skills"))
        copied_questions = list(duplicate.questions.all())
        self.assertEqual([item.position for item in copied_questions], [1, 2])
        self.assertTrue(
            set(question.pk for question in source_questions).isdisjoint(
                question.pk for question in copied_questions
            )
        )
        for original, copied in zip(source_questions, copied_questions, strict=True):
            self.assertEqual(
                (
                    copied.question_type,
                    copied.prompt,
                    copied.explanation,
                    copied.points,
                    copied.position,
                ),
                (
                    original.question_type,
                    original.prompt,
                    original.explanation,
                    original.points,
                    original.position,
                ),
            )
            original_choices = list(original.choices.all())
            copied_choices = list(copied.choices.all())
            self.assertEqual(
                [(choice.text, choice.position, choice.is_correct) for choice in copied_choices],
                [(choice.text, choice.position, choice.is_correct) for choice in original_choices],
            )
            self.assertTrue(
                set(choice.pk for choice in original_choices).isdisjoint(
                    choice.pk for choice in copied_choices
                )
            )
            self.assertEqual(
                list(copied.skills.values_list("pk", flat=True)),
                [self.skill.pk],
            )
            self.assertTrue(
                set(original.question_skills.values_list("pk", flat=True)).isdisjoint(
                    copied.question_skills.values_list("pk", flat=True)
                )
            )

    def test_manual_release_configuration_is_copied_without_release_state(self):
        source = self.make_source(
            source_status=Assessment.Status.CLOSED,
            results_released_at=timezone.now(),
        )
        duplicate = duplicate_assessment(source.pk, self.teacher)
        self.assertEqual(
            duplicate.result_release_mode,
            Assessment.ResultReleaseMode.MANUAL,
        )
        self.assertIsNone(duplicate.results_released_at)

    def test_source_and_duplicate_question_edits_do_not_cross_mutate(self):
        source = self.make_source()
        duplicate = duplicate_assessment(source.pk, self.teacher)
        source_question = source.questions.get(position=1)
        copied_question = duplicate.questions.get(position=1)

        source_question.prompt = "Changed source prompt"
        source_question.save(update_fields=("prompt",))
        copied_question.refresh_from_db()
        self.assertEqual(copied_question.prompt, "Which example is a chemical change?")

        copied_question.prompt = "Changed duplicate prompt"
        copied_question.save(update_fields=("prompt",))
        source_question.refresh_from_db()
        self.assertEqual(source_question.prompt, "Changed source prompt")

    def test_operational_and_history_relations_are_not_copied(self):
        source = self.make_source(source_status=Assessment.Status.PUBLISHED)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=source,
            student=self.student,
            started_at=timezone.now(),
            expires_at=timezone.now() + timedelta(minutes=35),
        )
        attempt = StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=1,
            status=StudentAssessmentAttempt.Status.COMPLETED,
            started_at=assignment.started_at,
            expires_at=assignment.expires_at,
        )
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            attempt=attempt,
            revision=4,
        )
        question = source.questions.get(position=1)
        choice = question.choices.get(is_correct=True)
        StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=choice,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            attempt=attempt,
            status=Submission.Status.SCORED,
            earned_points=3,
            total_points=5,
        )
        StudentAnswer.objects.create(
            submission=submission,
            question=question,
            selected_choice=choice,
            is_correct=True,
            points_awarded=3,
        )
        ResultRecommendation.objects.create(
            submission=submission,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content={"summary": "Historical only."},
        )
        StudentAssessmentAttempt.objects.create(
            assignment=assignment,
            attempt_number=2,
            status=StudentAssessmentAttempt.Status.READY,
            granted_by=self.teacher,
        )

        duplicate = duplicate_assessment(source.pk, self.teacher)

        self.assertFalse(duplicate.student_assignments.exists())
        self.assertEqual(StudentAssessmentAttempt.objects.filter(assignment__assessment=duplicate).count(), 0)
        self.assertEqual(StudentAssessmentDraft.objects.filter(assignment__assessment=duplicate).count(), 0)
        self.assertEqual(Submission.objects.filter(assignment__assessment=duplicate).count(), 0)
        self.assertEqual(ResultRecommendation.objects.filter(submission__assignment__assessment=duplicate).count(), 0)

    def test_title_is_truncated_before_copy_suffix(self):
        source = self.make_source(title="x" * 200)
        duplicate = duplicate_assessment(source.pk, self.teacher)
        self.assertEqual(len(duplicate.title), 200)
        self.assertTrue(duplicate.title.endswith(" (Copy)"))

    def test_cross_owner_and_missing_sources_are_safe_not_found(self):
        source = self.make_source(owner=self.other_teacher)
        with self.assertRaises(Http404):
            duplicate_assessment(source.pk, self.teacher)
        with self.assertRaises(Http404):
            duplicate_assessment(999_999, self.teacher)

    def test_invalid_curriculum_skill_and_aggregate_fail_atomically(self):
        cases = (
            "inactive-offering",
            "inactive-skill",
            "incompatible-skill",
            "choice-gap",
        )
        for case in cases:
            with self.subTest(case=case):
                source = self.make_source(title=f"Invalid {case}")
                if case == "inactive-offering":
                    self.offering.is_active = False
                    self.offering.save(update_fields=("is_active",))
                elif case == "inactive-skill":
                    self.skill.is_active = False
                    self.skill.save(update_fields=("is_active",))
                elif case == "incompatible-skill":
                    self.skill.curriculum_subjects.remove(self.offering)
                else:
                    choice = source.questions.get(position=1).choices.get(position=2)
                    choice.position = 3
                    choice.save(update_fields=("position",))

                before = Assessment.objects.count()
                with self.assertRaisesMessage(
                    ValidationError,
                    "This assessment cannot be duplicated because its reusable content is no longer valid.",
                ) as captured:
                    duplicate_assessment(source.pk, self.teacher)
                self.assertEqual(
                    getattr(captured.exception, "code", None),
                    ASSESSMENT_DUPLICATE_INVALID_SOURCE_CODE,
                )
                self.assertEqual(Assessment.objects.count(), before)

                self.offering.is_active = True
                self.offering.save(update_fields=("is_active",))
                self.skill.is_active = True
                self.skill.save(update_fields=("is_active",))
                self.skill.curriculum_subjects.add(self.offering)


class AssessmentDuplicateAPITests(AssessmentDuplicateFixtureMixin, APITestCase):
    def setUp(self):
        self.client.force_authenticate(self.teacher)

    def url(self, assessment):
        return reverse("assessments:duplicate", args=(assessment.pk,))

    def test_owned_source_returns_canonical_new_draft_with_201(self):
        source = self.make_source(source_status=Assessment.Status.ARCHIVED)
        response = self.client.post(self.url(source), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["status"], Assessment.Status.DRAFT)
        self.assertEqual(response.data["created_by"], self.teacher.pk)
        self.assertNotEqual(response.data["id"], source.pk)
        self.assertEqual(response.data["title"], "Matter check (Copy)")
        self.assertEqual(len(response.data["questions"]), 2)

    def test_request_requires_exact_empty_json_object(self):
        source = self.make_source()
        before = Assessment.objects.count()
        for payload in ({"unexpected": True}, [], "invalid"):
            with self.subTest(payload=payload):
                response = self.client.post(self.url(source), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(
                    response.data,
                    {
                        "code": "assessment.invalid_request",
                        "detail": "The duplicate assessment request must be an empty JSON object.",
                    },
                )
        self.assertEqual(Assessment.objects.count(), before)

    def test_request_rejects_missing_and_malformed_json_with_same_bounded_error(self):
        source = self.make_source()
        expected = {
            "code": "assessment.invalid_request",
            "detail": "The duplicate assessment request must be an empty JSON object.",
        }
        responses = (
            self.client.post(self.url(source)),
            self.client.post(
                self.url(source),
                data="{",
                content_type="application/json",
            ),
        )
        for response in responses:
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertEqual(response.data, expected)

    def test_cross_owner_and_missing_sources_use_bounded_404(self):
        source = self.make_source(owner=self.other_teacher)
        for url in (self.url(source), reverse("assessments:duplicate", args=(999_999,))):
            with self.subTest(url=url):
                response = self.client.post(url, {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                self.assertEqual(
                    response.data,
                    {"code": "assessment.not_found", "detail": "Assessment not found."},
                )

    def test_student_parent_and_anonymous_are_forbidden(self):
        source = self.make_source()
        for actor, expected in (
            (self.student, status.HTTP_403_FORBIDDEN),
            (self.parent, status.HTTP_403_FORBIDDEN),
            (None, status.HTTP_401_UNAUTHORIZED),
        ):
            with self.subTest(actor=actor):
                self.client.force_authenticate(actor)
                response = self.client.post(self.url(source), {}, format="json")
                self.assertEqual(response.status_code, expected)

    def test_admin_preserves_existing_owned_authoring_behavior(self):
        source = self.make_source(owner=self.admin)
        self.client.force_authenticate(self.admin)
        response = self.client.post(self.url(source), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["created_by"], self.admin.pk)

    def test_invalid_source_returns_bounded_conflict_without_partial_copy(self):
        source = self.make_source()
        self.skill.is_active = False
        self.skill.save(update_fields=("is_active",))
        before = Assessment.objects.count()

        response = self.client.post(self.url(source), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            response.data,
            {
                "code": "assessment.invalid_source",
                "detail": "This assessment cannot be duplicated because its reusable content is no longer valid.",
            },
        )
        self.assertEqual(Assessment.objects.count(), before)
