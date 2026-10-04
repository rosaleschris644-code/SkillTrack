from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import close_old_connections
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.http import Http404
from django.test import TestCase
from django.test import TransactionTestCase

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Skill
from academics.models import Subject

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionBankChoice
from .models import QuestionBankItem
from .models import QuestionBankItemSkill
from .services import QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE
from .services import QUESTION_BANK_IMMUTABLE_REQUEST_CODE
from .services import create_question_bank_item
from .services import delete_question_bank_item
from .services import update_question_bank_item


class QuestionBankFoundationTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="question-bank-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="question-bank-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="question-bank-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="QB-K12",
            name="Question Bank K-12",
        )
        cls.grade = GradeLevel.objects.create(name="Question Bank Grade 7", position=97)
        cls.subject = Subject.objects.create(name="Question Bank Science")
        cls.curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )
        cls.other_subject = Subject.objects.create(name="Question Bank Mathematics")
        cls.other_curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.other_subject,
            grade_level=cls.grade,
        )
        cls.skill = Skill.objects.create(name="Question Bank Cells")
        cls.skill.curriculum_subjects.add(cls.curriculum_subject)
        cls.second_skill = Skill.objects.create(name="Question Bank Organelles")
        cls.second_skill.curriculum_subjects.add(cls.curriculum_subject)
        cls.incompatible_skill = Skill.objects.create(name="Question Bank Algebra")
        cls.incompatible_skill.curriculum_subjects.add(cls.other_curriculum_subject)
        cls.inactive_skill = Skill.objects.create(
            name="Question Bank Retired Skill",
            is_active=False,
        )
        cls.inactive_skill.curriculum_subjects.add(cls.curriculum_subject)

    def payload(self, *, creation_request_id=None, **overrides):
        payload = {
            "creation_request_id": creation_request_id or uuid4(),
            "curriculum_subject_id": self.curriculum_subject.pk,
            "question_type": QuestionBankItem.QuestionType.MCQ,
            "difficulty": QuestionBankItem.Difficulty.MEDIUM,
            "prompt": "Which organelle contains the cell's genetic material?",
            "explanation": "The nucleus contains the cell's DNA.",
            "points": 2,
            "choices": [
                {"text": "Nucleus", "position": 1, "is_correct": True},
                {"text": "Ribosome", "position": 2, "is_correct": False},
            ],
            "skill_ids": [self.skill.pk],
        }
        payload.update(overrides)
        return payload

    def raw_item(self, **overrides):
        values = {
            "owner": self.teacher,
            "curriculum_subject": self.curriculum_subject,
            "question_type": QuestionBankItem.QuestionType.MCQ,
            "difficulty": None,
            "prompt": "What is a cell?",
            "explanation": "A cell is the basic unit of life.",
            "points": 1,
            "creation_request_id": uuid4(),
        }
        values.update(overrides)
        return QuestionBankItem.objects.create(**values)

    def assert_invalid(self, **overrides):
        before = (
            QuestionBankItem.objects.count(),
            QuestionBankChoice.objects.count(),
            QuestionBankItemSkill.objects.count(),
        )
        with self.assertRaises(ValidationError) as context:
            create_question_bank_item(self.teacher, **self.payload(**overrides))
        self.assertEqual(context.exception.code, "question_bank.invalid")
        self.assertEqual(
            (
                QuestionBankItem.objects.count(),
                QuestionBankChoice.objects.count(),
                QuestionBankItemSkill.objects.count(),
            ),
            before,
        )

    def test_model_accepts_valid_fields_nullable_and_supported_difficulties(self):
        for difficulty in (None, "easy", "medium", "hard"):
            with self.subTest(difficulty=difficulty):
                item = QuestionBankItem(
                    owner=self.teacher,
                    curriculum_subject=self.curriculum_subject,
                    question_type="MCQ",
                    difficulty=difficulty,
                    prompt="Valid prompt",
                    explanation="",
                    points=100,
                    creation_request_id=uuid4(),
                )
                item.full_clean()
                item.save()
        self.assertEqual(QuestionBankItem.objects.count(), 4)

    def test_model_rejects_unsupported_type_difficulty_and_points_bounds(self):
        invalid_values = (
            {"question_type": "ESSAY"},
            {"difficulty": "expert"},
            {"points": 0},
            {"points": 101},
            {"owner": self.admin},
        )
        for overrides in invalid_values:
            with self.subTest(overrides=overrides):
                item = QuestionBankItem(
                    owner=overrides.get("owner", self.teacher),
                    curriculum_subject=self.curriculum_subject,
                    question_type=overrides.get("question_type", "MCQ"),
                    difficulty=overrides.get("difficulty"),
                    prompt="Valid prompt",
                    points=overrides.get("points", 1),
                    creation_request_id=uuid4(),
                )
                with self.assertRaises(ValidationError):
                    item.full_clean()

    def test_database_enforces_owner_request_and_child_uniqueness_constraints(self):
        request_id = uuid4()
        item = self.raw_item(creation_request_id=request_id)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                self.raw_item(creation_request_id=request_id)

        QuestionBankChoice.objects.create(
            bank_item=item,
            text="First",
            position=1,
            is_correct=True,
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                QuestionBankChoice.objects.create(
                    bank_item=item,
                    text="Duplicate position",
                    position=1,
                )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                QuestionBankChoice.objects.create(
                    bank_item=item,
                    text="Second correct",
                    position=2,
                    is_correct=True,
                )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                QuestionBankChoice.objects.create(
                    bank_item=item,
                    text="Invalid position",
                    position=0,
                )

        QuestionBankItemSkill.objects.create(bank_item=item, skill=self.skill)
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                QuestionBankItemSkill.objects.create(bank_item=item, skill=self.skill)

    def test_referenced_owner_curriculum_subject_and_skill_are_protected(self):
        item = create_question_bank_item(self.teacher, **self.payload())
        for protected_object in (
            self.teacher,
            self.curriculum_subject,
            self.skill,
        ):
            with self.subTest(protected_object=protected_object):
                with self.assertRaises(ProtectedError):
                    with transaction.atomic():
                        protected_object.delete()
        self.assertTrue(QuestionBankItem.objects.filter(pk=item.pk).exists())

    def test_service_creates_normalized_complete_aggregate(self):
        item = create_question_bank_item(
            self.teacher,
            **self.payload(
                prompt="  Which organelle contains DNA?  ",
                explanation="  The nucleus does.  ",
                skill_ids=[self.second_skill.pk, self.skill.pk],
                choices=[
                    {"text": "  Ribosome  ", "position": 2, "is_correct": False},
                    {"text": "  Nucleus  ", "position": 1, "is_correct": True},
                ],
            ),
        )
        self.assertEqual(item.prompt, "Which organelle contains DNA?")
        self.assertEqual(item.explanation, "The nucleus does.")
        self.assertEqual(
            list(item.choices.values_list("position", "text", "is_correct")),
            [(1, "Nucleus", True), (2, "Ribosome", False)],
        )
        self.assertEqual(
            set(item.skills.values_list("pk", flat=True)),
            {self.skill.pk, self.second_skill.pk},
        )

    def test_service_rejects_malformed_aggregate_content_without_writes(self):
        invalid_payloads = (
            {"prompt": "   "},
            {"question_type": "ESSAY"},
            {"difficulty": "expert"},
            {"points": 0},
            {"points": 101},
            {"choices": [{"text": "Only", "position": 1, "is_correct": True}]},
            {
                "choices": [
                    {"text": "A", "position": 1, "is_correct": False},
                    {"text": "B", "position": 2, "is_correct": False},
                ]
            },
            {
                "choices": [
                    {"text": "A", "position": 1, "is_correct": True},
                    {"text": "B", "position": 2, "is_correct": True},
                ]
            },
            {
                "choices": [
                    {"text": "A", "position": 1, "is_correct": True},
                    {"text": "B", "position": 3, "is_correct": False},
                ]
            },
            {
                "choices": [
                    {"text": "A", "position": 1, "is_correct": True},
                    {"text": "B", "position": 1, "is_correct": False},
                ]
            },
            {
                "choices": [
                    {"text": "A", "position": 1, "is_correct": True},
                    {"text": " ", "position": 2, "is_correct": False},
                ]
            },
            {"skill_ids": []},
            {"skill_ids": [self.skill.pk, self.skill.pk]},
        )
        for overrides in invalid_payloads:
            with self.subTest(overrides=overrides):
                self.assert_invalid(**overrides)

    def test_service_rejects_inactive_or_incompatible_curriculum_data(self):
        self.curriculum_subject.is_active = False
        self.curriculum_subject.save(update_fields=("is_active",))
        self.assert_invalid()
        self.curriculum_subject.is_active = True
        self.curriculum_subject.save(update_fields=("is_active",))

        self.assert_invalid(skill_ids=[self.inactive_skill.pk])
        self.assert_invalid(skill_ids=[self.incompatible_skill.pk])

    def test_service_is_teacher_owned_and_hides_other_teacher_items(self):
        item = create_question_bank_item(self.teacher, **self.payload())
        with self.assertRaises(PermissionDenied):
            create_question_bank_item(self.admin, **self.payload())
        with self.assertRaises(Http404):
            update_question_bank_item(
                item.pk,
                self.other_teacher,
                **{
                    key: value
                    for key, value in self.payload().items()
                    if key != "creation_request_id"
                },
            )
        with self.assertRaises(Http404):
            delete_question_bank_item(item.pk, self.other_teacher)

    def test_create_rolls_back_the_whole_aggregate_when_a_child_write_fails(self):
        with patch(
            "assessments.services.QuestionBankItemSkill.objects.bulk_create",
            side_effect=IntegrityError("simulated child write failure"),
        ):
            with self.assertRaises(IntegrityError):
                create_question_bank_item(self.teacher, **self.payload())
        self.assertEqual(QuestionBankItem.objects.count(), 0)
        self.assertEqual(QuestionBankChoice.objects.count(), 0)
        self.assertEqual(QuestionBankItemSkill.objects.count(), 0)

    def test_creation_idempotency_exact_retry_conflict_and_different_key(self):
        request_id = uuid4()
        payload = self.payload(creation_request_id=request_id)
        item = create_question_bank_item(self.teacher, **payload)
        retry = create_question_bank_item(
            self.teacher,
            **{
                **payload,
                "choices": list(reversed(payload["choices"])),
            },
        )
        self.assertEqual(retry.pk, item.pk)
        self.assertEqual(QuestionBankItem.objects.count(), 1)
        self.assertEqual(QuestionBankChoice.objects.filter(bank_item=item).count(), 2)
        self.assertEqual(QuestionBankItemSkill.objects.filter(bank_item=item).count(), 1)

        with self.assertRaises(ValidationError) as context:
            create_question_bank_item(
                self.teacher,
                **self.payload(
                    creation_request_id=request_id,
                    prompt="Conflicting prompt",
                ),
            )
        self.assertEqual(
            context.exception.code,
            QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE,
        )
        item.refresh_from_db()
        self.assertEqual(item.prompt, payload["prompt"])

        duplicate_content = create_question_bank_item(
            self.teacher,
            **self.payload(
                creation_request_id=uuid4(),
                prompt=payload["prompt"],
            ),
        )
        self.assertNotEqual(duplicate_content.pk, item.pk)

        other_owner_item = create_question_bank_item(
            self.other_teacher,
            **payload,
        )
        self.assertNotEqual(other_owner_item.pk, item.pk)
        self.assertEqual(other_owner_item.creation_request_id, request_id)

    def test_valid_update_replaces_children_and_keeps_creation_key(self):
        item = create_question_bank_item(self.teacher, **self.payload())
        original_request_id = item.creation_request_id
        updated = update_question_bank_item(
            item.pk,
            self.teacher,
            creation_request_id=original_request_id,
            **{
                key: value
                for key, value in self.payload(
                    prompt="Updated prompt",
                    difficulty=None,
                    choices=[
                        {"text": "First", "position": 1, "is_correct": False},
                        {"text": "Second", "position": 2, "is_correct": True},
                        {"text": "Third", "position": 3, "is_correct": False},
                    ],
                    skill_ids=[self.second_skill.pk],
                ).items()
                if key != "creation_request_id"
            },
        )
        self.assertEqual(updated.creation_request_id, original_request_id)
        self.assertEqual(updated.prompt, "Updated prompt")
        self.assertIsNone(updated.difficulty)
        self.assertEqual(
            list(updated.choices.values_list("position", "is_correct")),
            [(1, False), (2, True), (3, False)],
        )
        self.assertEqual(list(updated.skills.values_list("pk", flat=True)), [self.second_skill.pk])

    def test_update_rejects_changed_creation_key_and_rolls_back_partial_failure(self):
        item = create_question_bank_item(self.teacher, **self.payload())
        original_choices = list(
            item.choices.values_list("position", "text", "is_correct")
        )
        original_skills = list(item.skills.values_list("pk", flat=True))
        update_payload = {
            key: value
            for key, value in self.payload(prompt="Changed prompt").items()
            if key != "creation_request_id"
        }

        with self.assertRaises(ValidationError) as context:
            update_question_bank_item(
                item.pk,
                self.teacher,
                creation_request_id=uuid4(),
                **update_payload,
            )
        self.assertEqual(context.exception.code, QUESTION_BANK_IMMUTABLE_REQUEST_CODE)

        with patch(
            "assessments.services.QuestionBankItemSkill.objects.bulk_create",
            side_effect=IntegrityError("simulated replacement failure"),
        ):
            with self.assertRaises(IntegrityError):
                update_question_bank_item(item.pk, self.teacher, **update_payload)

        item.refresh_from_db()
        self.assertNotEqual(item.prompt, "Changed prompt")
        self.assertEqual(
            list(item.choices.values_list("position", "text", "is_correct")),
            original_choices,
        )
        self.assertEqual(list(item.skills.values_list("pk", flat=True)), original_skills)

    def test_hard_delete_cascades_only_bank_children(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Independent assessment",
            subject="Science",
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Existing assessment question",
            position=1,
            points=1,
        )
        choice = Choice.objects.create(
            question=question,
            text="Existing choice",
            position=1,
            is_correct=True,
        )
        item = create_question_bank_item(self.teacher, **self.payload())
        delete_question_bank_item(item.pk, self.teacher)

        self.assertFalse(QuestionBankItem.objects.filter(pk=item.pk).exists())
        self.assertEqual(QuestionBankChoice.objects.count(), 0)
        self.assertEqual(QuestionBankItemSkill.objects.count(), 0)
        self.assertTrue(Assessment.objects.filter(pk=assessment.pk).exists())
        self.assertTrue(Question.objects.filter(pk=question.pk).exists())
        self.assertTrue(Choice.objects.filter(pk=choice.pk).exists())
        self.assertFalse(hasattr(QuestionBankItem, "source_question"))


class QuestionBankCreationConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="question-bank-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        framework = CurriculumFramework.objects.create(
            code="QB-RACE",
            name="Question Bank Race Framework",
        )
        grade = GradeLevel.objects.create(name="Question Bank Race Grade", position=98)
        subject = Subject.objects.create(name="Question Bank Race Subject")
        self.curriculum_subject = CurriculumSubject.objects.create(
            framework=framework,
            subject=subject,
            grade_level=grade,
        )
        self.skill = Skill.objects.create(name="Question Bank Race Skill")
        self.skill.curriculum_subjects.add(self.curriculum_subject)

    def test_concurrent_identical_creation_returns_one_canonical_aggregate(self):
        request_id = uuid4()
        barrier = Barrier(2)

        def create_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                item = create_question_bank_item(
                    actor,
                    creation_request_id=request_id,
                    curriculum_subject_id=self.curriculum_subject.pk,
                    question_type="MCQ",
                    difficulty="easy",
                    prompt="Concurrent prompt",
                    explanation="Concurrent explanation",
                    points=1,
                    choices=[
                        {"text": "Correct", "position": 1, "is_correct": True},
                        {"text": "Incorrect", "position": 2, "is_correct": False},
                    ],
                    skill_ids=[self.skill.pk],
                )
                return item.pk
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            item_ids = list(executor.map(lambda _: create_from_fresh_connection(), range(2)))

        self.assertEqual(item_ids[0], item_ids[1])
        item = QuestionBankItem.objects.get()
        self.assertEqual(item.creation_request_id, request_id)
        self.assertEqual(item.choices.count(), 2)
        self.assertEqual(item.skill_links.count(), 1)

    def test_concurrent_conflicting_creation_keeps_one_payload_and_rejects_the_other(self):
        request_id = uuid4()
        barrier = Barrier(2)

        def create_from_fresh_connection(prompt):
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                try:
                    item = create_question_bank_item(
                        actor,
                        creation_request_id=request_id,
                        curriculum_subject_id=self.curriculum_subject.pk,
                        question_type="MCQ",
                        difficulty="easy",
                        prompt=prompt,
                        explanation="Concurrent explanation",
                        points=1,
                        choices=[
                            {"text": "Correct", "position": 1, "is_correct": True},
                            {"text": "Incorrect", "position": 2, "is_correct": False},
                        ],
                        skill_ids=[self.skill.pk],
                    )
                except ValidationError as exc:
                    return ("conflict", exc.code)
                return ("created", item.pk)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(
                executor.map(
                    create_from_fresh_connection,
                    ("First concurrent prompt", "Second concurrent prompt"),
                )
            )

        self.assertEqual(sorted(result[0] for result in results), ["conflict", "created"])
        conflict = next(result for result in results if result[0] == "conflict")
        self.assertEqual(conflict[1], QUESTION_BANK_IDEMPOTENCY_CONFLICT_CODE)
        item = QuestionBankItem.objects.get()
        self.assertIn(
            item.prompt,
            {"First concurrent prompt", "Second concurrent prompt"},
        )
        self.assertEqual(item.choices.count(), 2)
        self.assertEqual(item.skill_links.count(), 1)
