"""Offline recommendation transport contracts; no database or real providers."""
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from django.core.exceptions import PermissionDenied
from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import Throttled

from . import question_generation_safeguards as safeguards
from .models import ResultRecommendation
from .question_generation_providers import FailureReason, ProviderFailure
from .recommendations import generate_recommendation_content


CONTENT = {"summary": "Practise the assessed skills.", "strengths": [],
           "focus_areas": [], "recommended_actions": ["Review the practice examples."]}
INPUT = {"assessment": {"title": "PRIVATE TITLE", "subject": "Science"},
         "overall_result": {"earned_points": 1, "total_points": 2, "percentage": 50},
         "skills": [{"name": "Matter", "earned_points": 1, "possible_points": 2,
                     "percentage": 50, "level": "Needs Improvement"}]}


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                   GEMINI_API_KEY="dummy", GEMINI_MODEL="dummy",
                   GROQ_API_KEY="dummy", GROQ_MODEL="dummy",
                   CLOUDFLARE_API_TOKEN="dummy", CLOUDFLARE_AI_MODEL="dummy",
                   CLOUDFLARE_ACCOUNT_ID="a" * 32, AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
class MultiProviderRecommendationTests(SimpleTestCase):
    def setUp(self):
        self.submission = SimpleNamespace(assignment=SimpleNamespace(
            assessment=SimpleNamespace(pk=31, created_by_id=7)))
        self.input_patch = patch("assessments.recommendations.build_generation_input", return_value=INPUT)
        self.input_patch.start()
        self.addCleanup(self.input_patch.stop)
        self.state_patch = patch.object(safeguards, "_state", safeguards.LocalSafeguards())
        self.state_patch.start()
        self.addCleanup(self.state_patch.stop)

    def run_outputs(self, outputs):
        with patch("assessments.question_generation.QuestionProviderAdapter.generate",
                   new_callable=AsyncMock, side_effect=outputs) as transport:
            result = generate_recommendation_content(self.submission)
        return result, transport

    def test_order_and_strict_validation_then_cerebras_success(self):
        providers = []

        async def generate(adapter, **kwargs):
            providers.append(adapter.config.provider.value)
            if len(providers) == 1:
                raise ProviderFailure(FailureReason.RATE_LIMITED)
            if len(providers) == 2:
                return '{"summary":"invalid schema"}'
            return json.dumps(CONTENT)

        with patch("assessments.question_generation.QuestionProviderAdapter.generate", generate):
            content, source = generate_recommendation_content(self.submission)
        self.assertEqual(providers, ["GEMINI", "GROQ", "CLOUDFLARE"])
        self.assertEqual((content, source), (CONTENT, "CLOUDFLARE"))

    def test_groq_success_and_minimal_private_context(self):
        (content, source), transport = self.run_outputs([
            ProviderFailure(FailureReason.TIMEOUT), json.dumps(CONTENT)])
        self.assertEqual((content, source), (CONTENT, "GROQ"))
        prompt = transport.call_args.kwargs["prompt"]
        context = json.loads(prompt.split("Result data:\n")[1])
        self.assertEqual(context, {key: INPUT[key] for key in ("overall_result", "skills")})
        self.assertNotIn("PRIVATE TITLE", prompt)
        self.assertEqual(transport.call_count, 2)

    def test_exhaustion_malformed_and_unsafe_content_use_rules(self):
        unsafe = dict(CONTENT, summary="The student is lazy.")
        (_, source), transport = self.run_outputs([
            "not JSON", json.dumps(unsafe), ProviderFailure(FailureReason.NETWORK)])
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(transport.call_count, 3)

    @override_settings(GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="")
    def test_unconfigured_backups_skipped(self):
        (_, source), transport = self.run_outputs([ProviderFailure(FailureReason.UNAVAILABLE)])
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(transport.call_count, 1)

    def test_application_and_permission_errors_never_fail_over(self):
        for error in (PermissionDenied(), ValueError("invalid application input"), RuntimeError()):
            with self.subTest(error=type(error).__name__):
                with patch("assessments.question_generation.QuestionProviderAdapter.generate",
                           new_callable=AsyncMock, side_effect=error) as transport:
                    with self.assertRaises(type(error)):
                        generate_recommendation_content(self.submission)
                    self.assertEqual(transport.call_count, 1)

    def test_duplicate_admission_does_not_call_provider(self):
        with safeguards.generation_request_guard(7, 31, "recommendation"):
            with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
                with self.assertRaises(Throttled):
                    generate_recommendation_content(self.submission)
                transport.assert_not_called()

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_disabled_preserves_legacy_gemini(self):
        with patch("assessments.recommendations.generate_with_gemini", return_value=CONTENT) as legacy:
            self.assertEqual(generate_recommendation_content(self.submission), (CONTENT, "GEMINI"))
            legacy.assert_called_once_with(INPUT)

    def test_sources_and_teacher_review_default(self):
        field = ResultRecommendation._meta.get_field("source")
        for source in ("GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE", "RULE_BASED"):
            field.validate(source, None)
            recommendation = ResultRecommendation(source=source, generated_content=CONTENT)
            self.assertEqual(recommendation.status, "PENDING_TEACHER_REVIEW")
            self.assertIsNone(recommendation.final_content)
            self.assertIsNone(recommendation.reviewed_by_id)
