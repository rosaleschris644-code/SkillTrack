import json
from unittest.mock import MagicMock
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.test import override_settings

from academics.models import Skill

from .models import Assessment
from .models import Choice
from .models import Question
from .models import QuestionSkill
from .models import ResultRecommendation
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import Submission
from .recommendations import build_generation_input
from .recommendations import generate_recommendation_content
from .recommendations import generate_rule_based

VALID_GEMINI_PAYLOAD = {
    "summary": "Solid performance overall, with room to grow in Subtraction.",
    "strengths": ["Addition"],
    "focus_areas": ["Subtraction"],
    "recommended_actions": ["Practice subtraction word problems weekly."],
}


class RecommendationProviderTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="provider-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="provider-student",
            password="test-password",
            role=user_model.Role.STUDENT,
            email="provider-student@example.test",
            first_name="Jane",
            last_name="Doe",
        )
        cls.assessment = Assessment.objects.create(
            created_by=cls.teacher,
            title="Provider Test Assessment",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )

        q1 = Question.objects.create(
            assessment=cls.assessment, prompt="Q1", position=1, points=5,
        )
        correct1 = Choice.objects.create(
            question=q1, text="Right", position=1, is_correct=True,
        )
        Choice.objects.create(question=q1, text="Wrong", position=2, is_correct=False)
        addition = Skill.objects.create(name="Addition")
        QuestionSkill.objects.create(question=q1, skill=addition)

        q2 = Question.objects.create(
            assessment=cls.assessment, prompt="Q2", position=2, points=5,
        )
        Choice.objects.create(question=q2, text="Right", position=1, is_correct=True)
        wrong2 = Choice.objects.create(
            question=q2, text="Wrong", position=2, is_correct=False,
        )
        subtraction = Skill.objects.create(name="Subtraction")
        QuestionSkill.objects.create(question=q2, skill=subtraction)

        cls.assignment = StudentAssessmentAssignment.objects.create(
            assessment=cls.assessment, student=cls.student,
        )
        cls.submission = Submission.objects.create(
            assignment=cls.assignment,
            status=Submission.Status.SCORED,
            earned_points=5,
            total_points=10,
        )
        StudentAnswer.objects.create(
            submission=cls.submission,
            question=q1,
            selected_choice=correct1,
            is_correct=True,
            points_awarded=5,
        )
        StudentAnswer.objects.create(
            submission=cls.submission,
            question=q2,
            selected_choice=wrong2,
            is_correct=False,
            points_awarded=0,
        )

    # --- generation input safety ---

    def test_generation_input_contains_no_student_identity_fields(self):
        payload = build_generation_input(self.submission)

        self.assertEqual(set(payload.keys()), {"assessment", "overall_result", "skills"})
        self.assertEqual(set(payload["assessment"].keys()), {"title", "subject"})
        self.assertEqual(
            set(payload["overall_result"].keys()),
            {"earned_points", "total_points", "percentage"},
        )
        for skill_entry in payload["skills"]:
            self.assertEqual(
                set(skill_entry.keys()),
                {"name", "earned_points", "possible_points", "percentage", "level"},
            )

        serialized = json.dumps(payload)
        for forbidden in (
            self.student.username,
            self.student.email,
            self.student.first_name,
            self.student.last_name,
        ):
            self.assertNotIn(forbidden, serialized)

    def test_generation_input_no_provider_result_mutates_scoring_data(self):
        before_earned = self.submission.earned_points
        before_total = self.submission.total_points
        before_answers = list(
            StudentAnswer.objects.filter(submission=self.submission)
            .order_by("id")
            .values_list("points_awarded", "is_correct"),
        )

        generate_recommendation_content(self.submission)

        self.submission.refresh_from_db()
        self.assertEqual(self.submission.earned_points, before_earned)
        self.assertEqual(self.submission.total_points, before_total)
        after_answers = list(
            StudentAnswer.objects.filter(submission=self.submission)
            .order_by("id")
            .values_list("points_awarded", "is_correct"),
        )
        self.assertEqual(before_answers, after_answers)

    # --- rule-based fallback ---

    def test_rule_based_is_deterministic_for_identical_input(self):
        payload = build_generation_input(self.submission)
        first = generate_rule_based(payload)
        second = generate_rule_based(payload)
        self.assertEqual(first, second)

    def test_rule_based_categorizes_skill_levels_correctly(self):
        payload = build_generation_input(self.submission)
        content = generate_rule_based(payload)

        self.assertTrue(any("Addition" in item for item in content["strengths"]))
        self.assertTrue(any("Subtraction" in item for item in content["focus_areas"]))
        self.assertGreaterEqual(len(content["recommended_actions"]), 1)

    # --- Gemini fallback triggers ---

    @override_settings(GEMINI_API_KEY="", GEMINI_MODEL="")
    def test_missing_configuration_uses_rule_based(self):
        _content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.RULE_BASED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.recommendations._gemini_client")
    def test_provider_exception_uses_rule_based(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = RuntimeError("network down")
        mock_client_factory.return_value = (mock_client, "test-model")

        _content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.RULE_BASED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.recommendations._gemini_client")
    def test_empty_response_uses_rule_based(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = ""
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        _content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.RULE_BASED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.recommendations._gemini_client")
    def test_malformed_json_response_uses_rule_based(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = "not valid json {"
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        _content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.RULE_BASED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.recommendations._gemini_client")
    def test_invalid_schema_response_uses_rule_based(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"summary": "Missing other fields."})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        _content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.RULE_BASED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.recommendations._gemini_client")
    def test_valid_response_uses_gemini(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps(VALID_GEMINI_PAYLOAD)
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        content, source = generate_recommendation_content(self.submission)
        self.assertEqual(source, ResultRecommendation.Source.GEMINI)
        self.assertEqual(content["summary"], VALID_GEMINI_PAYLOAD["summary"])
        self.assertEqual(content["strengths"], VALID_GEMINI_PAYLOAD["strengths"])
