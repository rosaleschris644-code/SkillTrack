from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.http import Http404
from django.test import TransactionTestCase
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
from .services import QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE
from .services import QUESTION_BANK_ADD_INVALID_SOURCE_CODE
from .services import QUESTION_BANK_ADD_NOT_DRAFT_CODE
from .services import add_question_from_bank
from .services import create_question_bank_item
from .services import delete_question_bank_item
from .services import publish_assessment
from .services import update_question_bank_item


class QuestionBankReuseTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="bank-reuse-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="bank-reuse-other",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="bank-reuse-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="bank-reuse-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="bank-reuse-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="QB-REUSE",
            name="Question Bank Reuse Framework",
        )
        cls.grade = GradeLevel.objects.create(
            name="Question Bank Reuse Grade",
            position=208,
        )
        cls.other_grade = GradeLevel.objects.create(
            name="Question Bank Reuse Other Grade",
            position=209,
        )
        cls.subject = Subject.objects.create(name="Question Bank Reuse Science")
        cls.other_subject = Subject.objects.create(name="Question Bank Reuse Math")
        cls.offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )
        cls.other_offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.other_subject,
            grade_level=cls.other_grade,
        )
        cls.skill = Skill.objects.create(name="Question Bank Reuse Evidence")
        cls.skill.curriculum_subjects.add(cls.offering)
        cls.other_skill = Skill.objects.create(name="Question Bank Reuse Algebra")
        cls.other_skill.curriculum_subjects.add(cls.other_offering)

    def setUp(self):
        self.client.force_authenticate(self.teacher)
        self.assessment = self.make_assessment()
        self.item = self.make_item()

    def make_assessment(self, owner=None, **overrides):
        values = {
            "created_by": owner or self.teacher,
            "title": "Reusable assessment",
            "subject": "Science",
            "grade_level": "Grade",
            "curriculum_subject": self.offering,
            "status": Assessment.Status.DRAFT,
        }
        values.update(overrides)
        return Assessment.objects.create(**values)

    def make_item(self, owner=None, **overrides):
        values = {
            "creation_request_id": uuid4(),
            "curriculum_subject_id": self.offering.pk,
            "question_type": "MCQ",
            "difficulty": "medium",
            "prompt": "Which observation supports the claim?",
            "explanation": "Evidence supports the claim.",
            "points": 3,
            "choices": [
                {"position": 1, "text": "Observation A", "is_correct": True},
                {"position": 2, "text": "Observation B", "is_correct": False},
            ],
            "skill_ids": [self.skill.pk],
        }
        values.update(overrides)
        return create_question_bank_item(owner or self.teacher, **values)

    def url(self, assessment=None):
        return reverse(
            "assessments:question-from-bank",
            args=((assessment or self.assessment).pk,),
        )

    def test_service_copies_complete_independent_aggregate_at_max_position(self):
        Question.objects.create(
            assessment=self.assessment,
            prompt="Existing gap",
            position=3,
            points=1,
        )
        copied = add_question_from_bank(
            self.assessment.pk,
            self.item.pk,
            self.teacher,
        )

        self.assertEqual(copied.assessment_id, self.assessment.pk)
        self.assertEqual(copied.position, 4)
        self.assertEqual(copied.prompt, self.item.prompt)
        self.assertEqual(copied.explanation, self.item.explanation)
        self.assertEqual(copied.points, self.item.points)
        self.assertEqual(
            list(copied.choices.values_list("position", "text", "is_correct")),
            [(1, "Observation A", True), (2, "Observation B", False)],
        )
        self.assertEqual(
            set(copied.choices.values_list("question_id", flat=True)),
            {copied.pk},
        )
        self.assertEqual(list(copied.skills.values_list("pk", flat=True)), [self.skill.pk])
        self.assertEqual(
            set(copied.question_skills.values_list("question_id", flat=True)),
            {copied.pk},
        )
        self.assertEqual(
            set(self.item.choices.values_list("bank_item_id", flat=True)),
            {self.item.pk},
        )
        self.assertEqual(
            set(self.item.skill_links.values_list("bank_item_id", flat=True)),
            {self.item.pk},
        )
        self.item.refresh_from_db()
        self.assertEqual(self.item.prompt, "Which observation supports the claim?")

    def test_copy_is_independent_in_both_directions_and_survives_source_delete(self):
        copied = add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        QuestionBankItem.objects.filter(pk=self.item.pk).update(prompt="Bank changed")
        copied.refresh_from_db()
        self.assertEqual(copied.prompt, "Which observation supports the claim?")

        Question.objects.filter(pk=copied.pk).update(prompt="Assessment changed")
        self.item.refresh_from_db()
        self.assertEqual(self.item.prompt, "Bank changed")

        self.item.delete()
        copied.refresh_from_db()
        self.assertEqual(copied.prompt, "Assessment changed")

    def test_owner_and_teacher_role_boundaries_fail_closed(self):
        other_item = self.make_item(owner=self.other_teacher)
        other_assessment = self.make_assessment(owner=self.other_teacher)
        for assessment, item in (
            (self.assessment, other_item),
            (other_assessment, self.item),
        ):
            with self.subTest(assessment=assessment.pk, item=item.pk):
                with self.assertRaises(Http404):
                    add_question_from_bank(assessment.pk, item.pk, self.teacher)
        for actor in (self.admin, self.student, self.parent):
            with self.subTest(role=actor.role):
                with self.assertRaises(PermissionDenied):
                    add_question_from_bank(self.assessment.pk, self.item.pk, actor)

    def test_only_draft_lifecycle_is_accepted(self):
        for lifecycle in (
            Assessment.Status.PUBLISHED,
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            assessment = self.make_assessment(status=lifecycle)
            with self.subTest(status=lifecycle), self.assertRaises(ValidationError) as caught:
                add_question_from_bank(assessment.pk, self.item.pk, self.teacher)
            self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_NOT_DRAFT_CODE)
            self.assertFalse(assessment.questions.exists())

    def test_curriculum_mismatch_or_missing_destination_is_rejected(self):
        for assessment in (
            self.make_assessment(curriculum_subject=self.other_offering),
            self.make_assessment(curriculum_subject=None),
        ):
            with self.subTest(assessment=assessment.pk), self.assertRaises(ValidationError) as caught:
                add_question_from_bank(assessment.pk, self.item.pk, self.teacher)
            self.assertEqual(
                caught.exception.code,
                QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE,
            )

    def test_inactive_or_incompatible_source_dependencies_are_rejected(self):
        self.offering.is_active = False
        self.offering.save(update_fields=["is_active"])
        with self.assertRaises(ValidationError) as caught:
            add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)
        self.offering.is_active = True
        self.offering.save(update_fields=["is_active"])

        self.skill.is_active = False
        self.skill.save(update_fields=["is_active"])
        with self.assertRaises(ValidationError) as caught:
            add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)
        self.skill.is_active = True
        self.skill.save(update_fields=["is_active"])

        self.skill.curriculum_subjects.remove(self.offering)
        with self.assertRaises(ValidationError) as caught:
            add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)

    def test_invalid_bank_aggregate_is_rejected(self):
        self.item.choices.filter(position=2).delete()
        with self.assertRaises(ValidationError) as caught:
            add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual(caught.exception.code, QUESTION_BANK_ADD_INVALID_SOURCE_CODE)
        self.assertFalse(self.assessment.questions.exists())

    def test_child_failure_rolls_back_question_and_preserves_position(self):
        Question.objects.create(
            assessment=self.assessment,
            prompt="Existing",
            position=2,
            points=1,
        )
        with patch(
            "assessments.services.QuestionSkill.objects.bulk_create",
            side_effect=RuntimeError("forced child failure"),
        ):
            with self.assertRaises(RuntimeError):
                add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual(
            list(self.assessment.questions.values_list("position", flat=True)),
            [2],
        )
        self.assertTrue(QuestionBankItem.objects.filter(pk=self.item.pk).exists())

    def test_sequential_adds_use_unique_canonical_positions(self):
        first = add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        second = add_question_from_bank(self.assessment.pk, self.item.pk, self.teacher)
        self.assertEqual((first.position, second.position), (1, 2))

    def test_api_valid_post_returns_ordinary_question_contract(self):
        response = self.client.post(
            self.url(),
            {"bank_item_id": self.item.pk},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            set(response.data),
            {
                "id",
                "question_type",
                "prompt",
                "position",
                "points",
                "explanation",
                "choices",
                "skills",
                "accepted_answer_groups",
                "rubric_criteria",
            },
        )
        self.assertEqual(response.data["question_type"], Question.QuestionType.MULTIPLE_CHOICE)
        self.assertEqual(response.data["prompt"], self.item.prompt)

    def test_api_rejects_malformed_or_unknown_request_fields(self):
        payloads = (
            {},
            {"bank_item_id": 0},
            {"bank_item_id": -1},
            {"bank_item_id": 1.5},
            {"bank_item_id": True},
            {"bank_item_id": str(self.item.pk)},
            {"bank_item_id": self.item.pk, "prompt": "Injected"},
        )
        for payload in payloads:
            with self.subTest(payload=payload):
                response = self.client.post(self.url(), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data, {
                    "code": "question_bank.invalid_request",
                    "detail": "The Question Bank request is invalid.",
                })

    def test_api_uses_safe_not_found_and_fixed_conflicts(self):
        other_item = self.make_item(owner=self.other_teacher)
        hidden = self.client.post(
            self.url(), {"bank_item_id": other_item.pk}, format="json"
        )
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(hidden.data["code"], "question_bank.not_found")

        published = self.make_assessment(status=Assessment.Status.PUBLISHED)
        lifecycle = self.client.post(
            self.url(published), {"bank_item_id": self.item.pk}, format="json"
        )
        self.assertEqual(lifecycle.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(lifecycle.data["code"], QUESTION_BANK_ADD_NOT_DRAFT_CODE)

        mismatch = self.make_assessment(curriculum_subject=self.other_offering)
        curriculum = self.client.post(
            self.url(mismatch), {"bank_item_id": self.item.pk}, format="json"
        )
        self.assertEqual(curriculum.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            curriculum.data["code"], QUESTION_BANK_ADD_CURRICULUM_MISMATCH_CODE
        )

    def test_api_authentication_and_roles(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(
            self.client.post(self.url(), {"bank_item_id": self.item.pk}).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        for actor in (self.admin, self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                self.assertEqual(
                    self.client.post(
                        self.url(), {"bank_item_id": self.item.pk}, format="json"
                    ).status_code,
                    status.HTTP_403_FORBIDDEN,
                )


class QuestionBankReuseConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="bank-reuse-race-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        framework = CurriculumFramework.objects.create(
            code="QB-REUSE-RACE",
            name="Question Bank Reuse Race Framework",
        )
        grade = GradeLevel.objects.create(
            name="Question Bank Reuse Race Grade",
            position=210,
        )
        subject = Subject.objects.create(name="Question Bank Reuse Race Science")
        self.offering = CurriculumSubject.objects.create(
            framework=framework,
            subject=subject,
            grade_level=grade,
        )
        self.skill = Skill.objects.create(name="Question Bank Reuse Race Skill")
        self.skill.curriculum_subjects.add(self.offering)
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Concurrent reuse assessment",
            subject="Science",
            grade_level="Grade",
            curriculum_subject=self.offering,
        )
        self.item = create_question_bank_item(
            self.teacher,
            creation_request_id=uuid4(),
            curriculum_subject_id=self.offering.pk,
            question_type="MCQ",
            difficulty=None,
            prompt="Concurrent bank prompt",
            explanation="Concurrent explanation",
            points=1,
            choices=[
                {"position": 1, "text": "Correct", "is_correct": True},
                {"position": 2, "text": "Incorrect", "is_correct": False},
            ],
            skill_ids=[self.skill.pk],
        )

    def test_concurrent_adds_receive_distinct_canonical_positions(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def add_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                return add_question_from_bank(
                    self.assessment.pk,
                    self.item.pk,
                    actor,
                ).position
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            positions = list(
                executor.map(lambda _: add_from_fresh_connection(), range(2))
            )

        self.assertEqual(sorted(positions), [1, 2])
        self.assertEqual(
            list(
                Question.objects.filter(assessment=self.assessment)
                .order_by("position")
                .values_list("position", flat=True)
            ),
            [1, 2],
        )

    def test_add_and_publish_serialize_to_one_authoritative_outcome(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        existing = add_question_from_bank(
            self.assessment.pk,
            self.item.pk,
            self.teacher,
        )
        barrier = Barrier(2)

        def add_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                try:
                    question = add_question_from_bank(
                        self.assessment.pk,
                        self.item.pk,
                        actor,
                    )
                except ValidationError as exc:
                    return ("rejected", exc.code)
                return ("copied", question.position)
            finally:
                close_old_connections()

        def publish_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                return publish_assessment(self.assessment.pk, actor).valid
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            add_future = executor.submit(add_from_fresh_connection)
            publish_future = executor.submit(publish_from_fresh_connection)
            add_outcome = add_future.result()
            publish_valid = publish_future.result()

        self.assessment.refresh_from_db()
        self.assertTrue(publish_valid)
        self.assertEqual(self.assessment.status, Assessment.Status.PUBLISHED)
        if add_outcome[0] == "copied":
            self.assertEqual(add_outcome, ("copied", 2))
            self.assertEqual(self.assessment.questions.count(), 2)
        else:
            self.assertEqual(
                add_outcome,
                ("rejected", QUESTION_BANK_ADD_NOT_DRAFT_CODE),
            )
            self.assertEqual(self.assessment.questions.count(), 1)
        self.assertTrue(Question.objects.filter(pk=existing.pk).exists())

    def test_copy_and_bank_edit_produce_a_coherent_old_or_new_snapshot(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def copy_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                copied = add_question_from_bank(
                    self.assessment.pk,
                    self.item.pk,
                    actor,
                )
                return (
                    copied.prompt,
                    copied.explanation,
                    copied.points,
                    tuple(copied.choices.values_list("text", flat=True)),
                )
            finally:
                close_old_connections()

        def edit_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                update_question_bank_item(
                    self.item.pk,
                    actor,
                    curriculum_subject_id=self.offering.pk,
                    question_type="MCQ",
                    difficulty="hard",
                    prompt="Edited concurrent prompt",
                    explanation="Edited concurrent explanation",
                    points=2,
                    choices=[
                        {"position": 1, "text": "Edited correct", "is_correct": True},
                        {"position": 2, "text": "Edited incorrect", "is_correct": False},
                    ],
                    skill_ids=[self.skill.pk],
                )
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            copy_future = executor.submit(copy_from_fresh_connection)
            edit_future = executor.submit(edit_from_fresh_connection)
            copied_snapshot = copy_future.result()
            edit_future.result()

        self.assertIn(
            copied_snapshot,
            {
                (
                    "Concurrent bank prompt",
                    "Concurrent explanation",
                    1,
                    ("Correct", "Incorrect"),
                ),
                (
                    "Edited concurrent prompt",
                    "Edited concurrent explanation",
                    2,
                    ("Edited correct", "Edited incorrect"),
                ),
            },
        )

    def test_copy_and_bank_delete_yield_a_copy_or_safe_not_found(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)

        def copy_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                try:
                    copied = add_question_from_bank(
                        self.assessment.pk,
                        self.item.pk,
                        actor,
                    )
                except Http404:
                    return ("not_found", None)
                return ("copied", copied.pk)
            finally:
                close_old_connections()

        def delete_from_fresh_connection():
            close_old_connections()
            try:
                actor = get_user_model().objects.get(pk=self.teacher.pk)
                barrier.wait(timeout=10)
                delete_question_bank_item(self.item.pk, actor)
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as executor:
            copy_future = executor.submit(copy_from_fresh_connection)
            delete_future = executor.submit(delete_from_fresh_connection)
            copy_outcome = copy_future.result()
            delete_future.result()

        self.assertFalse(QuestionBankItem.objects.filter(pk=self.item.pk).exists())
        if copy_outcome[0] == "copied":
            copied = Question.objects.get(pk=copy_outcome[1])
            self.assertEqual(copied.prompt, "Concurrent bank prompt")
            self.assertEqual(copied.choices.count(), 2)
        else:
            self.assertEqual(copy_outcome, ("not_found", None))
            self.assertFalse(self.assessment.questions.exists())
