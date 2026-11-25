"""Offline service-boundary tests: no database, credentials or inference."""
import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from django.core.exceptions import PermissionDenied, ValidationError
from django.http import Http404
from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import Throttled

from . import essay_grading_suggestions as service
from . import question_generation_safeguards as safeguards
from .question_generation_providers import FailureReason, ProviderFailure


PAYLOAD = {"criterion_suggestions": [
    {"criterion_id": 11, "points_awarded": 2, "justification": "Synthetic explanation meets the criterion."},
], "overall_feedback": "Practise explaining each step."}


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                   GEMINI_API_KEY="synthetic", GEMINI_MODEL="synthetic",
                   GROQ_API_KEY="synthetic", GROQ_MODEL="synthetic",
                   CLOUDFLARE_API_TOKEN="synthetic", CLOUDFLARE_AI_MODEL="synthetic",
                   CLOUDFLARE_ACCOUNT_ID="a" * 32, AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
@override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"essay-suggestion":["GEMINI","GROQ","CLOUDFLARE"]}')
class EssayMultiProviderTests(SimpleTestCase):
    def setUp(self):
        self.actor = SimpleNamespace(pk=7, username="PRIVATE_USER")
        self.assessment = SimpleNamespace(pk=31)
        self.answer = SimpleNamespace(text_response="Synthetic essay text.",
                                      question=SimpleNamespace(prompt="Explain evaporation.", points=3))
        self.criteria = (SimpleNamespace(pk=11, position=1, title="Accuracy", description="Explain correctly.", max_points=3),)
        self.context = (self.assessment, self.answer, self.criteria)
        self.context_patch = patch.object(service, "_pending_essay_context", return_value=self.context)
        self.pending = self.context_patch.start()
        self.addCleanup(self.context_patch.stop)
        state = patch.object(safeguards, "_state", safeguards.LocalSafeguards())
        state.start()
        self.addCleanup(state.stop)

    def suggest(self):
        return service.suggest_essay_rubric_grading(31, 42, 55, self.actor)

    def test_each_provider_and_exact_minimal_context(self):
        for index, expected in enumerate(("GEMINI", "GROQ", "CLOUDFLARE")):
            providers = []

            async def generate(adapter, **kwargs):
                providers.append(adapter.config.provider.value)
                prompt = kwargs["prompt"]
                data = json.loads(prompt.split("Grading data:\n")[1])
                self.assertEqual(set(data), {"question", "maximum_points", "rubric", "student_response"})
                self.assertNotIn("PRIVATE_USER", prompt)
                if len(providers) <= index:
                    raise ProviderFailure(FailureReason.RATE_LIMITED)
                return json.dumps(PAYLOAD)

            with self.subTest(source=expected), patch("assessments.question_generation.QuestionProviderAdapter.generate", generate):
                result = self.suggest()
                self.assertEqual(result["suggested_total"], 2)
                self.assertEqual(providers, ["GEMINI", "GROQ", "CLOUDFLARE"][:index + 1])
                self.assertEqual(providers[-1], expected)

    def test_invalid_outputs_fail_over_without_leaking_text(self):
        invalid = dict(PAYLOAD, criterion_suggestions=[{"criterion_id": 11, "points_awarded": 99, "justification": "x"}])
        with patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock,
                   side_effect=["PRIVATE RAW RESPONSE", json.dumps(invalid), json.dumps(PAYLOAD)]) as transport:
            with self.assertLogs("assessments.question_generation") as logs:
                self.assertEqual(self.suggest()["suggested_total"], 2)
            self.assertEqual(transport.call_count, 3)
            self.assertNotIn("PRIVATE", str(logs.output))
            self.assertNotIn(self.answer.text_response, str(logs.output))

    def test_exact_coverage_bounds_and_feedback_validation(self):
        for payload in ({}, dict(PAYLOAD, overall_feedback=""), dict(PAYLOAD, overall_feedback="x" * 2001),
                        dict(PAYLOAD, criterion_suggestions=[]),
                        dict(PAYLOAD, criterion_suggestions=PAYLOAD["criterion_suggestions"] * 2)):
            with self.subTest(payload=payload), patch("assessments.question_generation.QuestionProviderAdapter.generate",
                    new_callable=AsyncMock, return_value=json.dumps(payload)) as transport:
                with self.assertRaises(service.EssaySuggestionProviderError) as raised:
                    self.suggest()
                self.assertEqual(raised.exception.code, service.AI_SUGGESTION_INVALID_RESPONSE_CODE)
                self.assertEqual(transport.call_count, 3)

    @override_settings(GEMINI_API_KEY="", GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="")
    def test_no_credentials_never_calls_transport(self):
        with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
            with self.assertRaises(service.EssaySuggestionProviderError) as raised:
                self.suggest()
            self.assertEqual(raised.exception.code, service.AI_SUGGESTION_UNAVAILABLE_CODE)
            transport.assert_not_called()

    def test_exhaustion_no_grading_fallback(self):
        with patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock,
                   side_effect=ProviderFailure(FailureReason.TIMEOUT)) as transport:
            with self.assertRaises(service.EssaySuggestionProviderError) as raised:
                self.suggest()
            self.assertEqual(raised.exception.code, service.AI_SUGGESTION_UNAVAILABLE_CODE)
            self.assertEqual(transport.call_count, 3)

    @override_settings(AI_QUESTION_GENERATION_DEADLINE_SECONDS=0.01)
    def test_overall_deadline_cancels_without_backup_or_retry(self):
        async def slow(**kwargs):
            await asyncio.sleep(1)
            return json.dumps(PAYLOAD)

        with patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock,
                   side_effect=slow) as transport:
            with self.assertRaises(service.EssaySuggestionProviderError) as raised:
                self.suggest()
            self.assertEqual(raised.exception.code, service.AI_SUGGESTION_UNAVAILABLE_CODE)
            self.assertEqual(transport.call_count, 1)

    def test_permission_and_application_errors_do_not_fail_over(self):
        for error in (PermissionDenied(), ValueError(), RuntimeError()):
            with self.subTest(error=type(error).__name__), patch("assessments.question_generation.QuestionProviderAdapter.generate",
                    new_callable=AsyncMock, side_effect=error) as transport:
                with self.assertRaises(type(error)):
                    self.suggest()
                self.assertEqual(transport.call_count, 1)

    def test_authorization_or_archived_gate_precedes_any_provider(self):
        for error in (Http404(), ValidationError("Archived or finalized")):
            self.pending.side_effect = error
            with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
                with self.assertRaises(type(error)):
                    self.suggest()
                transport.assert_not_called()

    def test_duplicate_request_admission_does_not_call_provider(self):
        with safeguards.generation_request_guard(7, 31, "essay-suggestion"):
            with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
                with self.assertRaises(Throttled):
                    self.suggest()
                transport.assert_not_called()

    def test_stale_context_rejected_after_generation(self):
        changed = SimpleNamespace(text_response="Changed essay text.", question=self.answer.question)
        for second in (ValidationError("Finalized or archived"), (self.assessment, changed, self.criteria)):
            self.pending.side_effect = [self.context, second]
            with patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock,
                       return_value=json.dumps(PAYLOAD)):
                with self.assertRaises(ValidationError):
                    self.suggest()

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_disabled_legacy_gemini_preserved(self):
        client = SimpleNamespace(models=SimpleNamespace(generate_content=lambda **kwargs: SimpleNamespace(text=json.dumps(PAYLOAD))))
        with patch.object(service, "_gemini_client", return_value=(client, "synthetic")), patch.object(service, "run_generation_sync") as multi:
            self.assertEqual(self.suggest()["suggested_total"], 2)
            multi.assert_not_called()
