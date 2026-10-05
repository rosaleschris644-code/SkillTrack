from datetime import timedelta
from uuid import uuid4

from django.contrib.auth import get_user_model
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
from .models import Question
from .models import QuestionBankItem
from .services import create_question_bank_item


class QuestionBankAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="question-bank-api-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="question-bank-api-other",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="question-bank-api-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="question-bank-api-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="question-bank-api-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="QB-API",
            name="Question Bank API Framework",
        )
        cls.grade = GradeLevel.objects.create(
            name="Question Bank API Grade 8",
            position=108,
        )
        cls.other_grade = GradeLevel.objects.create(
            name="Question Bank API Grade 9",
            position=109,
        )
        cls.subject = Subject.objects.create(name="Question Bank API Science")
        cls.other_subject = Subject.objects.create(name="Question Bank API Math")
        cls.curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )
        cls.other_curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.other_subject,
            grade_level=cls.other_grade,
        )
        cls.skill = Skill.objects.create(name="Question Bank API Cells")
        cls.skill.curriculum_subjects.add(cls.curriculum_subject)
        cls.other_skill = Skill.objects.create(name="Question Bank API Algebra")
        cls.other_skill.curriculum_subjects.add(cls.other_curriculum_subject)

    def setUp(self):
        self.client.force_authenticate(self.teacher)

    @property
    def collection_url(self):
        return reverse("assessments:question-bank-list-create")

    def detail_url(self, item_id):
        return reverse("assessments:question-bank-detail", args=(item_id,))

    def payload(self, *, creation_request_id=None, **overrides):
        payload = {
            "creation_request_id": str(creation_request_id or uuid4()),
            "curriculum_subject_id": self.curriculum_subject.pk,
            "question_type": "MCQ",
            "difficulty": "medium",
            "prompt": "Which structure contains genetic material?",
            "explanation": "The nucleus contains DNA.",
            "points": 2,
            "choices": [
                {"position": 1, "text": "Nucleus", "is_correct": True},
                {"position": 2, "text": "Ribosome", "is_correct": False},
            ],
            "skill_ids": [self.skill.pk],
        }
        payload.update(overrides)
        return payload

    def create_item(self, owner=None, **overrides):
        payload = self.payload(**overrides)
        payload["creation_request_id"] = payload.get("creation_request_id") or str(uuid4())
        return create_question_bank_item(owner or self.teacher, **payload)

    def test_authentication_and_role_permissions(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.collection_url).status_code, status.HTTP_401_UNAUTHORIZED)

        for user in (self.admin, self.student, self.parent):
            with self.subTest(role=user.role):
                self.client.force_authenticate(user)
                self.assertEqual(self.client.get(self.collection_url).status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_crud_and_response_shapes(self):
        created = self.client.post(self.collection_url, self.payload(), format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        detail_keys = {
            "id", "curriculum_subject", "question_type", "difficulty",
            "prompt", "explanation", "points", "skills", "choices",
            "creation_request_id", "created_at", "updated_at",
        }
        self.assertEqual(set(created.data), detail_keys)
        item_id = created.data["id"]

        retrieved = self.client.get(self.detail_url(item_id))
        self.assertEqual(retrieved.status_code, status.HTTP_200_OK)
        self.assertEqual(retrieved.data, created.data)

        update = self.payload(
            prompt="Updated Question Bank prompt",
            difficulty=None,
            skill_ids=[self.skill.pk],
        )
        update.pop("creation_request_id")
        updated = self.client.patch(self.detail_url(item_id), update, format="json")
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["prompt"], "Updated Question Bank prompt")
        self.assertIsNone(updated.data["difficulty"])

        deleted = self.client.delete(self.detail_url(item_id))
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(QuestionBankItem.objects.filter(pk=item_id).exists())

    def test_teacher_list_is_owner_scoped_and_cross_owner_crud_is_safe_404(self):
        own = self.create_item(prompt="Owned item")
        other = self.create_item(owner=self.other_teacher, prompt="Private item")

        listed = self.client.get(self.collection_url)
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in listed.data["items"]], [own.pk])
        self.assertNotContains(listed, "Private item")
        filtered = self.client.get(f"{self.collection_url}?q=Private")
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual(filtered.data["items"], [])

        update = self.payload(prompt="Attempted overwrite")
        update.pop("creation_request_id")
        for method, payload in (
            (self.client.get, None),
            (self.client.patch, update),
            (self.client.delete, None),
        ):
            with self.subTest(method=method.__name__):
                response = (
                    method(self.detail_url(other.pk), payload, format="json")
                    if payload is not None
                    else method(self.detail_url(other.pk))
                )
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                self.assertEqual(
                    response.data,
                    {"code": "question_bank.not_found", "detail": "Question Bank item not found."},
                )
        other.refresh_from_db()
        self.assertEqual(other.prompt, "Private item")

    def test_create_contract_is_strict_and_maps_invalid_aggregates_safely(self):
        invalid_payloads = (
            {**self.payload(), "owner": self.other_teacher.pk},
            {**self.payload(), "creation_request_id": "not-a-uuid"},
            {key: value for key, value in self.payload().items() if key != "prompt"},
            {**self.payload(), "curriculum_subject_id": "1"},
            {**self.payload(), "points": True},
            {**self.payload(), "difficulty": "expert"},
            {**self.payload(), "choices": [{"position": 1, "text": "Only", "is_correct": True}]},
            {**self.payload(), "choices": [{"position": 1, "text": "A", "is_correct": True, "extra": "x"}, {"position": 2, "text": "B", "is_correct": False}]},
        )
        for payload in invalid_payloads:
            with self.subTest(payload=payload):
                response = self.client.post(self.collection_url, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["code"], "question_bank.invalid_request")
        self.assertEqual(QuestionBankItem.objects.count(), 0)

    def test_create_idempotency_exact_retry_conflict_and_different_uuid(self):
        request_id = uuid4()
        payload = self.payload(creation_request_id=request_id)
        first = self.client.post(self.collection_url, payload, format="json")
        retry = self.client.post(self.collection_url, payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(retry.status_code, status.HTTP_201_CREATED)
        self.assertEqual(retry.data["id"], first.data["id"])
        self.assertEqual(QuestionBankItem.objects.count(), 1)

        conflict = self.client.post(
            self.collection_url,
            {**payload, "prompt": "Conflicting content"},
            format="json",
        )
        self.assertEqual(conflict.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(conflict.data["code"], "question_bank.idempotency_conflict")

        separate = self.client.post(
            self.collection_url,
            {**payload, "creation_request_id": str(uuid4())},
            format="json",
        )
        self.assertEqual(separate.status_code, status.HTTP_201_CREATED)
        self.assertNotEqual(separate.data["id"], first.data["id"])

    def test_update_rejects_immutable_unknown_or_partial_payload_and_rolls_back(self):
        item = self.create_item(prompt="Original prompt")
        choices = list(item.choices.values_list("position", "text", "is_correct"))
        invalid_updates = (
            {**self.payload(), "creation_request_id": str(item.creation_request_id)},
            {**{key: value for key, value in self.payload().items() if key != "creation_request_id"}, "owner": self.teacher.pk},
            {"prompt": "Partial"},
            {**{key: value for key, value in self.payload().items() if key != "creation_request_id"}, "choices": [{"position": 1, "text": "Only", "is_correct": True}]},
        )
        for payload in invalid_updates:
            with self.subTest(payload=payload):
                response = self.client.patch(self.detail_url(item.pk), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["code"], "question_bank.invalid_request")
        item.refresh_from_db()
        self.assertEqual(item.prompt, "Original prompt")
        self.assertEqual(list(item.choices.values_list("position", "text", "is_correct")), choices)

    def test_default_pagination_and_deterministic_ordering(self):
        older = self.create_item(prompt="Older")
        newer = self.create_item(prompt="Newer")
        same_time = timezone.now() - timedelta(minutes=1)
        QuestionBankItem.objects.filter(pk__in=(older.pk, newer.pk)).update(updated_at=same_time)

        response = self.client.get(self.collection_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["page"], 1)
        self.assertEqual(response.data["page_size"], 25)
        self.assertEqual(response.data["total"], 2)
        self.assertEqual([item["id"] for item in response.data["items"]], [newer.pk, older.pk])
        self.assertEqual(
            set(response.data["items"][0]),
            {"id", "curriculum_subject", "question_type", "difficulty", "prompt", "points", "skills", "created_at", "updated_at"},
        )

    def test_search_and_each_supported_filter(self):
        science = self.create_item(prompt="Mitochondria prompt", difficulty="easy")
        math = self.create_item(
            curriculum_subject_id=self.other_curriculum_subject.pk,
            skill_ids=[self.other_skill.pk],
            prompt="Algebra prompt",
            explanation="Contains a hidden mitochondria explanation.",
            difficulty=None,
        )
        hard = self.create_item(prompt="Hard science prompt", difficulty="hard")
        medium = self.create_item(
            prompt="Medium science prompt",
            difficulty="medium",
        )
        cases = (
            ("q=Mitochondria", {science.pk, math.pk}),
            (
                f"grade_level_id={self.grade.pk}",
                {science.pk, hard.pk, medium.pk},
            ),
            (f"subject_id={self.other_subject.pk}", {math.pk}),
            (
                f"curriculum_subject_id={self.curriculum_subject.pk}",
                {science.pk, hard.pk, medium.pk},
            ),
            (f"skill_id={self.other_skill.pk}", {math.pk}),
            (
                "question_type=MCQ",
                {science.pk, math.pk, hard.pk, medium.pk},
            ),
            ("difficulty=easy", {science.pk}),
            ("difficulty=medium", {medium.pk}),
            ("difficulty=hard", {hard.pk}),
            ("difficulty=unspecified", {math.pk}),
            (f"subject_id={self.subject.pk}&difficulty=easy&q=prompt", {science.pk}),
        )
        for query, expected in cases:
            with self.subTest(query=query):
                response = self.client.get(f"{self.collection_url}?{query}")
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual({item["id"] for item in response.data["items"]}, expected)

    def test_list_rejects_unknown_malformed_or_oversized_filters(self):
        invalid_queries = (
            "unknown=value",
            "skill_id=0",
            "subject_id=1.5",
            "question_type=ESSAY",
            "difficulty=expert",
            "page=0",
            "page_size=0",
            "page_size=51",
            f"q={'x' * 201}",
            "page=1&page=2",
        )
        for query in invalid_queries:
            with self.subTest(query=query):
                response = self.client.get(f"{self.collection_url}?{query}")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["code"], "question_bank.invalid_filter")

    def test_pagination_slices_owned_results(self):
        items = [self.create_item(prompt=f"Item {index}") for index in range(3)]
        response = self.client.get(f"{self.collection_url}?page=2&page_size=2")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["total"], 3)
        self.assertEqual(response.data["page"], 2)
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["id"], items[0].pk)

    def test_delete_does_not_affect_independent_assessment_data(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Independent assessment",
            subject="Science",
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Independent question",
            position=1,
            points=1,
        )
        item = self.create_item()
        response = self.client.delete(self.detail_url(item.pk))
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(Assessment.objects.filter(pk=assessment.pk).exists())
        self.assertTrue(Question.objects.filter(pk=question.pk).exists())
