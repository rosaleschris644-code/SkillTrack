from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.http import Http404
from django.test import TestCase
from django.urls import reverse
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
from .models import QuestionBankItem
from .models import QuestionSkill
from .services import QUESTION_BANK_ADD_INVALID_SOURCE_CODE
from .services import QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE
from .services import save_question_to_bank


class SaveQuestionToBankMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="question-bank-snapshot-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="question-bank-snapshot-other",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="question-bank-snapshot-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="question-bank-snapshot-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="question-bank-snapshot-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        framework = CurriculumFramework.objects.create(
            code="QB-SNAPSHOT",
            name="Question Bank Snapshot Framework",
        )
        subject = Subject.objects.create(name="Snapshot Science")
        grade = GradeLevel.objects.create(name="Snapshot Grade", position=212)
        cls.offering = CurriculumSubject.objects.create(
            framework=framework,
            subject=subject,
            grade_level=grade,
        )
        cls.skill = Skill.objects.create(name="Snapshot analysis")
        cls.skill.curriculum_subjects.add(cls.offering)

    def make_question(self, *, owner=None, status_value=Assessment.Status.DRAFT):
        assessment = Assessment.objects.create(
            created_by=owner or self.teacher,
            title="AI-approved snapshot source",
            subject="Science",
            grade_level="Grade",
            curriculum_subject=self.offering,
            status=status_value,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Which observation supports the conclusion?",
            explanation="The evidence directly supports the conclusion.",
            position=1,
            points=2,
        )
        Choice.objects.bulk_create(
            [
                Choice(
                    question=question,
                    position=1,
                    text="Observation A",
                    is_correct=True,
                ),
                Choice(
                    question=question,
                    position=2,
                    text="Observation B",
                    is_correct=False,
                ),
            ]
        )
        QuestionSkill.objects.create(question=question, skill=self.skill)
        return question


class SaveQuestionToBankServiceTests(SaveQuestionToBankMixin, TestCase):
    def test_true_false_question_is_not_coerced_into_the_mcq_only_bank(self):
        question = self.make_question()
        question.question_type = Question.QuestionType.TRUE_FALSE
        question.save(update_fields=("question_type",))

        with self.assertRaises(ValidationError) as raised:
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=uuid4(),
            )

        self.assertEqual(raised.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)
        self.assertFalse(QuestionBankItem.objects.exists())

    def test_owned_persisted_question_is_snapshotted_with_difficulty(self):
        question = self.make_question()
        item = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=uuid4(),
            difficulty="hard",
        )

        self.assertEqual(item.owner_id, self.teacher.pk)
        self.assertEqual(item.curriculum_subject_id, self.offering.pk)
        self.assertEqual(item.question_type, "MCQ")
        self.assertEqual(item.difficulty, "hard")
        self.assertEqual(item.prompt, question.prompt)
        self.assertEqual(item.explanation, question.explanation)
        self.assertEqual(item.points, 2)
        self.assertEqual(
            list(item.choices.values_list("position", "text", "is_correct")),
            [(1, "Observation A", True), (2, "Observation B", False)],
        )
        self.assertEqual(list(item.skills.values_list("pk", flat=True)), [self.skill.pk])

    def test_null_difficulty_and_intentional_duplicate_are_supported(self):
        question = self.make_question()
        first = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=uuid4(),
        )
        second = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=uuid4(),
            difficulty=None,
        )
        self.assertIsNone(first.difficulty)
        self.assertIsNone(second.difficulty)
        self.assertNotEqual(first.pk, second.pk)

    def test_same_request_and_snapshot_is_idempotent(self):
        question = self.make_question()
        request_id = uuid4()
        first = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="medium",
        )
        retry = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="medium",
        )
        self.assertEqual(retry.pk, first.pk)
        self.assertEqual(QuestionBankItem.objects.count(), 1)

    def test_same_request_with_changed_snapshot_is_bounded_conflict(self):
        question = self.make_question()
        request_id = uuid4()
        save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="easy",
        )
        Question.objects.filter(pk=question.pk).update(prompt="Changed source prompt")

        with self.assertRaises(ValidationError) as caught:
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=request_id,
                difficulty="easy",
            )
        self.assertEqual(caught.exception.code, QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE)
        self.assertEqual(QuestionBankItem.objects.count(), 1)

    def test_same_request_recovers_canonical_item_after_publish(self):
        question = self.make_question()
        request_id = uuid4()
        first = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="medium",
        )
        Assessment.objects.filter(pk=question.assessment_id).update(
            status=Assessment.Status.PUBLISHED,
        )

        retry = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="medium",
        )

        self.assertEqual(retry.pk, first.pk)
        self.assertEqual(QuestionBankItem.objects.count(), 1)

    def test_changed_snapshot_conflicts_after_publish(self):
        question = self.make_question()
        request_id = uuid4()
        save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=request_id,
            difficulty="medium",
        )
        Assessment.objects.filter(pk=question.assessment_id).update(
            status=Assessment.Status.PUBLISHED,
        )
        Question.objects.filter(pk=question.pk).update(
            prompt="Changed after publication",
        )

        with self.assertRaises(ValidationError) as caught:
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=request_id,
                difficulty="medium",
            )

        self.assertEqual(caught.exception.code, QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE)
        self.assertEqual(QuestionBankItem.objects.count(), 1)

    def test_cross_teacher_is_safe_not_found_and_other_roles_forbidden(self):
        question = self.make_question(owner=self.other_teacher)
        with self.assertRaises(Http404):
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=uuid4(),
            )
        for actor in (self.admin, self.student, self.parent):
            with self.subTest(role=actor.role), self.assertRaises(PermissionDenied):
                save_question_to_bank(
                    question.pk,
                    actor,
                    creation_request_id=uuid4(),
                )

    def test_non_draft_or_invalid_aggregate_is_rejected(self):
        published = self.make_question(status_value=Assessment.Status.PUBLISHED)
        invalid = self.make_question()
        invalid.choices.filter(position=2).delete()
        for question in (published, invalid):
            with self.subTest(question=question.pk), self.assertRaises(ValidationError) as caught:
                save_question_to_bank(
                    question.pk,
                    self.teacher,
                    creation_request_id=uuid4(),
                )
            self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)
        self.assertFalse(QuestionBankItem.objects.exists())

    def test_inactive_or_incompatible_dependencies_are_rejected(self):
        question = self.make_question()
        self.skill.is_active = False
        self.skill.save(update_fields=["is_active"])
        with self.assertRaises(ValidationError) as inactive_skill:
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=uuid4(),
            )
        self.assertEqual(
            inactive_skill.exception.code,
            QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
        )

        self.skill.is_active = True
        self.skill.save(update_fields=["is_active"])
        self.skill.curriculum_subjects.remove(self.offering)
        with self.assertRaises(ValidationError) as incompatible_skill:
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=uuid4(),
            )
        self.assertEqual(
            incompatible_skill.exception.code,
            QUESTION_BANK_ADD_INVALID_SOURCE_CODE,
        )
        self.assertFalse(QuestionBankItem.objects.exists())

    def test_snapshot_is_independent_of_later_source_edits(self):
        question = self.make_question()
        item = save_question_to_bank(
            question.pk,
            self.teacher,
            creation_request_id=uuid4(),
        )
        Question.objects.filter(pk=question.pk).update(
            prompt="Edited assessment question",
            explanation="Edited explanation",
            points=5,
        )
        Choice.objects.filter(question=question, position=1).update(text="Edited choice")

        item.refresh_from_db()
        self.assertEqual(item.prompt, "Which observation supports the conclusion?")
        self.assertEqual(item.explanation, "The evidence directly supports the conclusion.")
        self.assertEqual(item.points, 2)
        self.assertEqual(item.choices.get(position=1).text, "Observation A")

    def test_child_failure_rolls_back_entire_bank_aggregate(self):
        question = self.make_question()
        with patch(
            "assessments.services._create_question_bank_children",
            side_effect=RuntimeError("forced child failure"),
        ), self.assertRaises(RuntimeError):
            save_question_to_bank(
                question.pk,
                self.teacher,
                creation_request_id=uuid4(),
            )
        self.assertFalse(QuestionBankItem.objects.exists())


class SaveQuestionToBankApiTests(SaveQuestionToBankMixin, APITestCase):
    @property
    def url(self):
        return reverse("assessments:question-bank-from-question")

    def payload(self, question, **overrides):
        value = {
            "question_id": question.pk,
            "creation_request_id": str(uuid4()),
            "difficulty": "medium",
        }
        value.update(overrides)
        return value

    def test_teacher_post_returns_existing_full_bank_contract(self):
        question = self.make_question()
        self.client.force_authenticate(self.teacher)
        response = self.client.post(self.url, self.payload(question), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            set(response.data),
            {
                "id", "curriculum_subject", "question_type", "difficulty",
                "prompt", "explanation", "points", "skills", "choices",
                "creation_request_id", "created_at", "updated_at",
            },
        )
        self.assertEqual(response.data["prompt"], question.prompt)
        self.assertEqual(response.data["difficulty"], "medium")

    def test_omitted_difficulty_is_null(self):
        question = self.make_question()
        self.client.force_authenticate(self.teacher)
        payload = self.payload(question)
        payload.pop("difficulty")
        response = self.client.post(self.url, payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(response.data["difficulty"])

    def test_strict_malformed_and_unknown_fields_are_rejected(self):
        question = self.make_question()
        self.client.force_authenticate(self.teacher)
        payloads = (
            {},
            {**self.payload(question), "question_id": True},
            {**self.payload(question), "question_id": 1.5},
            {**self.payload(question), "question_id": str(question.pk)},
            {**self.payload(question), "creation_request_id": "not-a-uuid"},
            {**self.payload(question), "difficulty": "expert"},
            {**self.payload(question), "source_draft_id": "ephemeral"},
        )
        for payload in payloads:
            with self.subTest(payload=payload):
                response = self.client.post(self.url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(
                    response.data,
                    {
                        "code": "question_bank.invalid_request",
                        "detail": "The Question Bank request is invalid.",
                    },
                )
        self.assertFalse(QuestionBankItem.objects.exists())

    def test_safe_not_found_roles_invalid_source_and_idempotency_conflict(self):
        own = self.make_question()
        hidden = self.make_question(owner=self.other_teacher)
        self.client.force_authenticate(self.teacher)
        not_found = self.client.post(self.url, self.payload(hidden), format="json")
        self.assertEqual(not_found.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(not_found.data["code"], "question_bank.not_found")

        published = self.make_question(status_value=Assessment.Status.PUBLISHED)
        invalid = self.client.post(self.url, self.payload(published), format="json")
        self.assertEqual(invalid.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(invalid.data["code"], "question_bank.invalid_source")

        request_id = str(uuid4())
        first_payload = self.payload(own, creation_request_id=request_id)
        self.assertEqual(
            self.client.post(self.url, first_payload, format="json").status_code,
            status.HTTP_201_CREATED,
        )
        Question.objects.filter(pk=own.pk).update(prompt="Changed after save")
        conflict = self.client.post(self.url, first_payload, format="json")
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(conflict.data["code"], "question_bank.idempotency_conflict")

        for actor in (self.admin, self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.post(self.url, self.payload(own), format="json").status_code,
                    status.HTTP_403_FORBIDDEN,
                )

        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.post(self.url, self.payload(own), format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
