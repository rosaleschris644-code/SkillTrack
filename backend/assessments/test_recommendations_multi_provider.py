"""Offline recommendation transport contracts; no database or real providers."""
import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from django.core.exceptions import PermissionDenied
from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import Throttled

from . import question_generation_safeguards as safeguards
from .models import ResultRecommendation
from .question_generation_providers import FailureReason, ProviderFailure
from .recommendations import GEMINI_PROMPT_INSTRUCTIONS, generate_recommendation_content, generate_rule_based
from .recommendation_content import validate_generated_recommendation_content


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
@override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"recommendation":["GEMINI","GROQ","CLOUDFLARE"]}')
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


@override_settings(GEMINI_API_KEY="dummy", GEMINI_MODEL="dummy",
                   GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="",
                   AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
@override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"recommendation":["GEMINI","GROQ","CLOUDFLARE"]}')
class RecommendationEvidenceTests(SimpleTestCase):
    """Check instructions and contracts, not real-model educational compliance."""

    def generate_in_both_modes(self, evidence, content):
        submission = SimpleNamespace(assignment=SimpleNamespace(
            assessment=SimpleNamespace(pk=31, created_by_id=7)))
        for enabled in (False, True):
            with self.subTest(multi_provider=enabled):
                legacy = Mock(return_value=SimpleNamespace(text=json.dumps(content)))
                client = SimpleNamespace(models=SimpleNamespace(generate_content=legacy))
                with override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=enabled), patch(
                    "assessments.recommendations.build_generation_input", return_value=evidence,
                ), patch.object(safeguards, "_state", safeguards.LocalSafeguards()), patch(
                    "assessments.recommendations._gemini_client", return_value=(client, "dummy"),
                ) as factory, patch(
                    "assessments.question_generation.QuestionProviderAdapter.generate",
                    new_callable=AsyncMock, return_value=json.dumps(content),
                ) as adapter:
                    generated, source = generate_recommendation_content(submission)
                self.assertEqual((generated, source), (content, "GEMINI"))
                if enabled:
                    factory.assert_not_called()
                    adapter.assert_called_once()
                    prompt = adapter.call_args.kwargs["prompt"]
                else:
                    adapter.assert_not_called()
                    legacy.assert_called_once()
                    prompt = legacy.call_args.kwargs["contents"]
                instructions, context = prompt.split("\n\nResult data:\n", 1)
                self.assertEqual(instructions, GEMINI_PROMPT_INSTRUCTIONS)
                expected = {key: evidence[key] for key in ("overall_result", "skills")} if enabled else evidence
                self.assertEqual(json.loads(context), expected)
                for instruction in (
                    "earned and possible points, percentages and skill-performance labels",
                    "Do not infer broader understanding, mastery, consistency or progress",
                    "without supplied evidence, or invent item-level evidence",
                    "Never infer how many assessment items or questions there were from "
                    "earned or possible points; describe item counts only if explicitly supplied.",
                    "Do not infer the number of attempts or assessment history.",
                    "return strengths: []",
                    "do not treat missing evidence as failure",
                    "actionable practice activities tied to the assessed skills",
                    "Teacher review remains required",
                ):
                    self.assertIn(instruction, prompt)

    def test_low_evidence_allows_empty_strengths_and_concrete_skill_practice(self):
        content = {
            "summary": "On this assessment, Matter earned 1 of 2 points (50%), labeled Needs Improvement. This limited evidence does not establish broader understanding.",
            "strengths": [], "focus_areas": ["Matter"],
            "recommended_actions": ["Sort examples of solids, liquids and gases; explain each choice to the Teacher."],
        }
        self.generate_in_both_modes(deepcopy(INPUT), content)

    def test_no_scored_evidence_does_not_invent_strengths_or_failure(self):
        evidence = {**deepcopy(INPUT), "overall_result": {
            "earned_points": 0, "total_points": 0, "percentage": 0}, "skills": []}
        content = {
            "summary": "No scored skill evidence is available for skill-specific conclusions.",
            "strengths": [], "focus_areas": [],
            "recommended_actions": ["Ask the Teacher to select a suitable skill practice activity."],
        }
        self.generate_in_both_modes(evidence, content)

    def test_stronger_evidence_remains_specific_to_this_assessment(self):
        evidence = deepcopy(INPUT)
        evidence["overall_result"] = {"earned_points": 4, "total_points": 4, "percentage": 100}
        evidence["skills"][0].update(earned_points=4, possible_points=4, percentage=100, level="Proficient")
        content = {
            "summary": "Matter earned 4 of 4 points (100%), labeled Proficient on this assessment.",
            "strengths": ["Matter: Proficient on this assessment."], "focus_areas": [],
            "recommended_actions": ["Classify unfamiliar examples of matter and discuss the reasoning with the Teacher."],
        }
        self.generate_in_both_modes(evidence, content)

    def test_fallback_uses_authoritative_label_without_claiming_consistency(self):
        for level, expected in (("Needs Improvement", []), ("Proficient", ["Assessment: Matter — Proficient."])):
            evidence = deepcopy(INPUT)
            evidence["skills"][0].update(level=level)
            if level == "Proficient":
                evidence["overall_result"] = {"earned_points": 4, "total_points": 4, "percentage": 100}
                evidence["skills"][0].update(earned_points=4, possible_points=4, percentage=100)
            before = deepcopy(evidence)
            with self.subTest(level=level):
                first = generate_rule_based(evidence)
                self.assertEqual(first, generate_rule_based(evidence))
                self.assertEqual(first["strengths"], expected)
                self.assertNotIn("Consistently accurate", json.dumps(first))
                self.assertEqual(evidence, before)

    def test_fallback_wording_preserves_the_existing_strength_length_budget(self):
        evidence = deepcopy(INPUT)
        evidence["skills"][0].update(name="M" * 174, level="Proficient",
                                     earned_points=2, possible_points=2, percentage=100)
        evidence["overall_result"] = {"earned_points": 2, "total_points": 2, "percentage": 100}
        content = generate_rule_based(evidence)
        self.assertEqual(content["strengths"], [f"Assessment: {'M' * 174} — Proficient."])
        self.assertLessEqual(len(content["strengths"][0]), 200)

    def test_prompt_guidance_is_not_a_semantic_validation_guarantee(self):
        # A canary documenting the remaining need for independent Teacher review.
        content = {**CONTENT, "strengths": ["Demonstrated foundational understanding."]}
        self.assertEqual(validate_generated_recommendation_content(content), content)
