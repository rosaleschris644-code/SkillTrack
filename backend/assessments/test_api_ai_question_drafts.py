import json
from unittest.mock import MagicMock
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Subject
from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill

VALID_GEMINI_BATCH = {
    "drafts": [
        {
            "prompt": "Which of these is a prime number?",
            "explanation": "7 is only divisible by 1 and itself.",
            "choices": [
                {"text": "6", "is_correct": False},
                {"text": "7", "is_correct": True},
                {"text": "8", "is_correct": False},
                {"text": "9", "is_correct": False},
            ],
        }
    ]
}


@override_settings(GEMINI_API_KEY="", GEMINI_MODEL="", AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
class AiQuestionDraftGenerateViewTests(APITestCase):
    """Milestone 2J: AI question-draft generation is Teacher-only, owned-DRAFT-only.

    ``GEMINI_API_KEY``/``GEMINI_MODEL`` are forced empty at the class level
    so every test in this class exercises the deterministic rule-based
    fallback deterministically, regardless of whatever is configured in the
    real environment's ``.env`` — no test in this module ever makes, or
    risks making, a live Gemini request.
    """

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="ai-gen-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="ai-gen-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="ai-gen-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="ai-gen-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="ai-gen-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.skill = Skill.objects.create(name="Fraction addition")
        cls.inactive_skill = Skill.objects.create(
            name="Retired skill", is_active=False,
        )
        cls.framework = CurriculumFramework.objects.create(code="QA", name="QA")
        cls.subject = Subject.objects.create(name="Science")
        cls.grade = GradeLevel.objects.create(name="Grade 7", position=1)
        cls.offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )
        cls.compatible_skill = Skill.objects.create(name="Cells")
        cls.compatible_skill.curriculum_subjects.add(cls.offering)
        cls.incompatible_skill = Skill.objects.create(name="Geometry")

        cls.draft_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        cls.other_teacher_draft = Assessment.objects.create(
            created_by=cls.other_teacher,
            title="Other Draft",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        cls.published_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Published",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        cls.offering_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Offering draft",
            subject=cls.subject.name,
            grade_level=cls.grade.name,
            curriculum_subject=cls.offering,
            status=Assessment.Status.DRAFT,
        )

    def _url(self, assessment_id):
        return reverse(
            "assessments:ai-question-draft-generate",
            kwargs={"assessment_id": assessment_id},
        )

    def _valid_payload(self, **overrides):
        payload = {
            "topic": "Fractions",
            "learner_level": "Grade 5",
            "skill_id": self.skill.id,
            "difficulty": "medium",
            "count": 1,
        }
        payload.update(overrides)
        return payload

    # --- permissions ---

    def test_requires_authentication(self):
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_forbidden_for_admin(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_forbidden_for_student(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_forbidden_for_parent(self):
        self.client.force_authenticate(user=self.parent)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_owner_success(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["source"], "RULE_BASED")
        self.assertEqual(len(response.data["drafts"]), 1)

    @patch("assessments.views.generate_question_drafts")
    def test_offering_incompatible_skill_is_rejected_before_provider(self, provider):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.incompatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.incompatible_skill")
        provider.assert_not_called()

    @patch("assessments.views.generate_question_drafts")
    def test_offering_compatible_skill_receives_canonical_prompt_context(self, provider):
        provider.return_value = ([
            {
                "prompt": "Prompt",
                "explanation": "Explanation",
                "choices": [
                    {"text": "A", "is_correct": True},
                    {"text": "B", "is_correct": False},
                    {"text": "C", "is_correct": False},
                    {"text": "D", "is_correct": False},
                ],
            },
        ], "RULE_BASED", None)
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.compatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        provider.assert_called_once()
        self.assertEqual(
            provider.call_args.kwargs["curriculum_context"],
            {
                "framework_code": "QA",
                "subject": "Science",
                "grade_level": "Grade 7",
                "skill": "Cells",
            },
        )

    def test_non_owner_assessment_unavailable(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.other_teacher_draft.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_nonexistent_assessment_unavailable(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(999999), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_draft_assessment_unavailable(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.published_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # --- generation request validation ---

    def test_missing_topic_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        payload = self._valid_payload()
        del payload["topic"]
        response = self.client.post(self._url(self.draft_assessment.id), payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_topic")

    def test_blank_topic_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(topic="   "),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_topic")

    def test_overlong_topic_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(topic="x" * 201),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_topic")

    def test_overlong_learner_level_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(learner_level="x" * 81),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_learner_level")

    def test_inactive_skill_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(skill_id=self.inactive_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_skill")

    def test_unknown_skill_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(skill_id=999999),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_skill")

    def test_invalid_difficulty_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(difficulty="extreme"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_difficulty")

    def test_count_zero_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(count=0),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_count")

    def test_count_above_three_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(count=4),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_count")

    def test_unknown_field_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        payload = self._valid_payload()
        payload["assessment_id"] = self.draft_assessment.id
        response = self.client.post(self._url(self.draft_assessment.id), payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    # --- provider integration through the API ---

    def test_missing_gemini_configuration_uses_rule_based(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["source"], "RULE_BASED")
        self.assertEqual(response.data["fallback_reason"], "provider_not_configured")

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_valid_gemini_batch_used_and_fallback_reason_null(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps(VALID_GEMINI_BATCH)
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["source"], "GEMINI")
        self.assertIsNone(response.data["fallback_reason"])

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_provider_exception_falls_back_truthfully(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = RuntimeError("boom")
        mock_client_factory.return_value = (mock_client, "test-model")

        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["source"], "RULE_BASED")
        self.assertEqual(response.data["fallback_reason"], "provider_request_failed")

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_provider_timeout_falls_back_truthfully(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = TimeoutError("timed out")
        mock_client_factory.return_value = (mock_client, "test-model")

        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["source"], "RULE_BASED")
        self.assertEqual(response.data["fallback_reason"], "provider_request_failed")

    def test_generation_creates_no_database_records(self):
        self.client.force_authenticate(user=self.teacher)
        before_questions = Question.objects.count()
        self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(count=3),
            format="json",
        )
        self.assertEqual(Question.objects.count(), before_questions)
        self.assertEqual(self.draft_assessment.questions.count(), 0)

    def test_response_uses_trusted_skill_and_backend_supplied_values(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        draft = response.data["drafts"][0]
        self.assertEqual(draft["skill"]["id"], self.skill.id)
        self.assertEqual(draft["skill"]["name"], self.skill.name)
        self.assertEqual(draft["points"], 1)
        self.assertEqual(draft["difficulty"], "medium")
        self.assertTrue(draft["draft_id"])


@override_settings(GEMINI_API_KEY="", GEMINI_MODEL="")
class AiQuestionDraftApproveViewTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="ai-approve-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="ai-approve-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="ai-approve-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="ai-approve-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="ai-approve-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.skill = Skill.objects.create(name="Fraction subtraction")
        cls.inactive_skill = Skill.objects.create(name="Old skill", is_active=False)
        cls.framework = CurriculumFramework.objects.create(code="QA-APP", name="QA Approval")
        cls.subject = Subject.objects.create(name="Biology")
        cls.grade = GradeLevel.objects.create(name="Grade 8", position=2)
        cls.offering = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )
        cls.compatible_skill = Skill.objects.create(name="Cells approval")
        cls.compatible_skill.curriculum_subjects.add(cls.offering)
        cls.incompatible_skill = Skill.objects.create(name="Algebra approval")

        cls.draft_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        cls.other_teacher_draft = Assessment.objects.create(
            created_by=cls.other_teacher,
            title="Other Draft",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )
        cls.published_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Published",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        cls.offering_assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Offering approval draft",
            subject=cls.subject.name,
            grade_level=cls.grade.name,
            curriculum_subject=cls.offering,
            status=Assessment.Status.DRAFT,
        )

    def _url(self, assessment_id):
        return reverse(
            "assessments:ai-question-draft-approve",
            kwargs={"assessment_id": assessment_id},
        )

    def _valid_payload(self, **overrides):
        payload = {
            "draft_id": "11111111-1111-4111-8111-111111111111",
            "prompt": "Which of these is a prime number?",
            "points": 1,
            "skill_id": self.skill.id,
            "choices": [
                {"text": "6", "is_correct": False},
                {"text": "7", "is_correct": True},
                {"text": "8", "is_correct": False},
                {"text": "9", "is_correct": False},
            ],
        }
        payload.update(overrides)
        return payload

    # --- permissions ---

    def test_requires_authentication(self):
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_forbidden_for_admin(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_forbidden_for_student(self):
        self.client.force_authenticate(user=self.student)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_forbidden_for_parent(self):
        self.client.force_authenticate(user=self.parent)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_non_owner_assessment_unavailable(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.other_teacher_draft.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_draft_assessment_unavailable(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.published_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    # --- approval request validation ---

    def test_blank_prompt_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(prompt="   "),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_overlong_prompt_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(prompt="x" * 501),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_points_below_minimum_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(points=0),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_points_above_maximum_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(points=101),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_inactive_skill_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(skill_id=self.inactive_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_skill")

    def test_unknown_skill_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(skill_id=999999),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_skill")

    def test_not_exactly_four_choices_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(choices=self._valid_payload()["choices"][:3]),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_duplicate_choices_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(
                choices=[
                    {"text": "Seven", "is_correct": True},
                    {"text": "seven", "is_correct": False},
                    {"text": "8", "is_correct": False},
                    {"text": "9", "is_correct": False},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_zero_correct_choices_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(
                choices=[
                    {"text": "6", "is_correct": False},
                    {"text": "7", "is_correct": False},
                    {"text": "8", "is_correct": False},
                    {"text": "9", "is_correct": False},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_multiple_correct_choices_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(
                choices=[
                    {"text": "6", "is_correct": True},
                    {"text": "7", "is_correct": True},
                    {"text": "8", "is_correct": False},
                    {"text": "9", "is_correct": False},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.invalid_approval_content")

    def test_unknown_field_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        payload = self._valid_payload()
        payload["explanation"] = "not accepted"
        response = self.client.post(self._url(self.draft_assessment.id), payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_is_correct_true_and_false_are_accepted(self):
        # Confirms the strict boolean field does not reject the two actual
        # JSON boolean values it exists to allow, in either choice position.
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(
                choices=[
                    {"text": "6", "is_correct": False},
                    {"text": "7", "is_correct": True},
                    {"text": "8", "is_correct": False},
                    {"text": "9", "is_correct": False},
                ],
            ),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_malformed_is_correct_rejected(self):
        # DRF's default BooleanField would coerce several of these
        # (`"yes"`, `"true"`, `"false"`, `1`, `0`) to a real boolean; the
        # strict field used for this endpoint must reject every one of
        # them, along with non-boolean JSON types, without creating any
        # Question, Choice, or QuestionSkill record.
        self.client.force_authenticate(user=self.teacher)
        before_questions = Question.objects.count()
        before_choices = Choice.objects.count()
        before_question_skills = QuestionSkill.objects.count()

        malformed_values = ("yes", "true", "false", 1, 0, None, [], {})
        for value in malformed_values:
            with self.subTest(is_correct=value):
                response = self.client.post(
                    self._url(self.draft_assessment.id),
                    self._valid_payload(
                        choices=[
                            {"text": "6", "is_correct": value},
                            {"text": "7", "is_correct": False},
                            {"text": "8", "is_correct": False},
                            {"text": "9", "is_correct": False},
                        ],
                    ),
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(Question.objects.count(), before_questions)
        self.assertEqual(Choice.objects.count(), before_choices)
        self.assertEqual(QuestionSkill.objects.count(), before_question_skills)
        self.assertEqual(self.draft_assessment.questions.count(), 0)

    def test_malformed_points_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id),
            self._valid_payload(points="five"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    # --- approval transaction ---

    def test_valid_add_creates_question_choices_and_skill_link(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.draft_assessment.refresh_from_db()
        self.assertEqual(self.draft_assessment.status, Assessment.Status.DRAFT)
        self.assertEqual(self.draft_assessment.questions.count(), 1)

        question = self.draft_assessment.questions.get()
        self.assertEqual(question.position, 1)
        self.assertEqual(question.choices.count(), 4)
        self.assertEqual(
            list(question.choices.order_by("position").values_list("position", flat=True)),
            [1, 2, 3, 4],
        )
        self.assertEqual(question.skills.count(), 1)
        self.assertEqual(question.skills.get().id, self.skill.id)
        self.assertEqual(question.explanation, "")

    def test_offering_incompatible_skill_is_rejected_without_records(self):
        self.client.force_authenticate(user=self.teacher)
        before = (
            Question.objects.count(),
            Choice.objects.count(),
            QuestionSkill.objects.count(),
        )
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.incompatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.incompatible_skill")
        self.assertEqual(
            (Question.objects.count(), Choice.objects.count(), QuestionSkill.objects.count()),
            before,
        )

    def test_approval_rechecks_skill_link_after_generation_drift(self):
        self.client.force_authenticate(user=self.teacher)
        self.compatible_skill.curriculum_subjects.remove(self.offering)
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.compatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.incompatible_skill")
        self.assertEqual(self.offering_assessment.questions.count(), 0)

    def test_approval_rechecks_current_assessment_offering(self):
        replacement = CurriculumSubject.objects.create(
            framework=self.framework,
            subject=self.subject,
            grade_level=GradeLevel.objects.create(name="Grade 9", position=3),
        )
        self.offering_assessment.curriculum_subject = replacement
        self.offering_assessment.save(update_fields=["curriculum_subject"])
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.compatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "ai_draft.incompatible_skill")
        self.assertEqual(self.offering_assessment.questions.count(), 0)

    def test_offering_compatible_skill_approval_succeeds(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.offering_assessment.id),
            self._valid_payload(skill_id=self.compatible_skill.id),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        question = self.offering_assessment.questions.get()
        self.assertEqual(question.skills.get().id, self.compatible_skill.id)

    def test_draft_id_is_not_a_persisted_field(self):
        self.client.force_authenticate(user=self.teacher)
        self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        field_names = {field.name for field in Question._meta.get_fields()}
        self.assertNotIn("draft_id", field_names)

    def test_next_position_is_computed_server_side(self):
        Question.objects.create(
            assessment=self.draft_assessment, prompt="Existing", position=1, points=1,
        )
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["position"], 2)

    def test_response_uses_authoritative_question_read_representation(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            set(response.data.keys()),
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

    def test_transaction_rolls_back_on_forced_mid_write_failure(self):
        self.client.force_authenticate(user=self.teacher)
        before_questions = Question.objects.count()
        with patch(
            "assessments.services.QuestionSkill.objects.create",
            side_effect=RuntimeError("forced failure"),
        ):
            with self.assertRaises(RuntimeError):
                self.client.post(
                    self._url(self.draft_assessment.id),
                    self._valid_payload(),
                    format="json",
                )
        self.assertEqual(Question.objects.count(), before_questions)
        self.assertEqual(self.draft_assessment.questions.count(), 0)

    def test_approval_does_not_touch_assignment_submission_or_recommendation_data(self):
        self.client.force_authenticate(user=self.teacher)
        response = self.client.post(
            self._url(self.draft_assessment.id), self._valid_payload(), format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(self.draft_assessment.student_assignments.exists())
