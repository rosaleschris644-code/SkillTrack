import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from google.genai.errors import ClientError
from rest_framework.test import APIClient

from assessments import legacy_ai_observations as legacy
from assessments import question_generation_safeguards as safeguards
from assessments.ai_question_drafts import generate_question_drafts, generate_validated_batch_with_gemini
from assessments.constructed_grading_suggestions import _generate as generate_constructed_suggestion
from assessments.document_question_drafts import generate_document_question_draft_batch
from assessments.essay_grading_suggestions import EssaySuggestionProviderError, _generate_legacy_suggestion
from assessments.recommendations import generate_with_gemini
from assessments.question_generation_providers import FailureReason, Provider
from assessments.test_ai_question_draft_provider import VALID_BATCH
from assessments.test_document_typed_drafts import SOURCE, draft
from config.ai_availability import availability_snapshot


def gemini_client_error(status=400, *, reason=None, domain="googleapis.com"):
    error = {"code": status, "message": "Fictional provider error"}
    if reason is not None:
        error["details"] = [{"@type": "type.googleapis.com/google.rpc.ErrorInfo",
                             "domain": domain, "reason": reason}]
    return ClientError(status, {"error": error})


@override_settings(
    AI_QUESTION_MULTI_PROVIDER_ENABLED=False,
    AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY="",
    AI_CONSTRUCTED_RESPONSE_EXTERNAL_ENABLED=False,
    GEMINI_API_KEY="fixture-key", GEMINI_MODEL="fixture-model",
    GROQ_API_KEY="fixture-backup", GROQ_MODEL="fixture-model",
    CLOUDFLARE_API_TOKEN="", CLOUDFLARE_AI_MODEL="", CLOUDFLARE_ACCOUNT_ID="",
)
class AiAvailabilityTests(SimpleTestCase):
    def setUp(self):
        self.clock = Mock(return_value=1000.0)
        self.legacy = legacy.LocalObservations(self.clock)
        self.coordinator = safeguards.LocalSafeguards(self.clock)
        for target, value in (
            ("config.ai_availability.time.monotonic", self.clock),
            ("assessments.legacy_ai_observations._state", self.legacy),
            ("assessments.question_generation_safeguards._state", self.coordinator),
        ):
            handle = patch(target, value)
            handle.start()
            self.addCleanup(handle.stop)

    def test_exact_payload_permissions_and_no_probe(self):
        client = APIClient()
        url = reverse("ai-availability")
        self.assertIn(client.get(url).status_code, (401, 403))
        self.assertEqual(client.get(url)["Cache-Control"], "no-store")
        for role in ("ADMIN", "STUDENT", "PARENT"):
            client.force_authenticate(SimpleNamespace(pk=21, is_authenticated=True, role=role, is_superuser=role == "ADMIN"))
            self.assertEqual(client.get(url).status_code, 403)
        client.force_authenticate(SimpleNamespace(pk=21, is_authenticated=True, role="TEACHER", is_superuser=False))
        before = self.coordinator.snapshot()
        with patch("google.genai.Client") as sdk, patch("httpx.AsyncClient") as transport:
            for _ in range(3):
                response = client.get(url)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response["Cache-Control"], "no-store")
                self.assertEqual(set(response.json()), {"status", "checked_at", "valid_for_seconds"})
                self.assertEqual(response.json()["status"], "UNKNOWN")
            self.assertEqual(client.post(url).status_code, 405)
            self.assertEqual(client.get(reverse("system-health")).status_code, 403)
            sdk.assert_not_called()
            transport.assert_not_called()
        self.assertEqual(self.coordinator.snapshot(), before)
        self.assertEqual(self.legacy.snapshot(), {})

    def test_legacy_mixed_evidence_expiry_and_reset(self):
        self.assertEqual(availability_snapshot(21), ("UNKNOWN", 120))
        self.legacy.record(legacy.LegacyPath.RECOMMENDATION, legacy.Outcome.VALIDATED)
        self.assertEqual(availability_snapshot(21), ("ONLINE", 120))
        self.legacy.record(legacy.LegacyPath.MCQ_BATCH, legacy.Outcome.INVALID_OUTPUT)
        self.assertEqual(availability_snapshot(21), ("LIMITED", 120))
        self.clock.return_value = 1294.25
        self.assertEqual(availability_snapshot(21), ("LIMITED", 5))
        self.clock.return_value = 1300
        self.assertEqual(availability_snapshot(21), ("UNKNOWN", 120))
        self.assertEqual(legacy.LocalObservations(self.clock).snapshot(), {})

    @override_settings(GEMINI_API_KEY="")
    def test_no_usable_configuration_is_offline_even_with_old_success(self):
        self.legacy.record(legacy.LegacyPath.RECOMMENDATION, legacy.Outcome.VALIDATED)
        self.assertEqual(availability_snapshot(21), ("OFFLINE", 120))

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY="invalid")
    def test_invalid_eligibility_is_unknown(self):
        self.legacy.record(legacy.LegacyPath.RECOMMENDATION, legacy.Outcome.VALIDATED)
        self.assertEqual(availability_snapshot(21), ("UNKNOWN", 120))

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                       AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}',
                       AI_TOPIC_PILOT_TEACHER_IDS="[21]")
    def test_topic_pilot_and_excluded_provider_evidence(self):
        self.coordinator.record("validated_successes", Provider.CLOUDFLARE)
        self.assertEqual(availability_snapshot(21)[0], "UNKNOWN")
        self.coordinator.record("validated_successes", Provider.GROQ)
        self.assertEqual(availability_snapshot(22)[0], "UNKNOWN")
        self.assertEqual(availability_snapshot(21)[0], "ONLINE")
        self.coordinator.provider_failed(Provider.GROQ, FailureReason.TIMEOUT, 12)
        self.coordinator.record("validated_successes", Provider.GROQ)
        self.assertEqual(availability_snapshot(21), ("LIMITED", 11))
        self.assertEqual(availability_snapshot(22)[0], "UNKNOWN")
        self.clock.return_value = 1011.5
        self.assertEqual(availability_snapshot(21), ("UNKNOWN", 1))

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, AI_TOPIC_PILOT_TEACHER_IDS="[21]",
                       AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY=json.dumps({
                           flow: ["GEMINI", "GROQ"] for flow in safeguards.GENERATION_FLOWS
                       }))
    def test_all_active_coordinator_routes_paused_are_offline(self):
        for provider in (Provider.GEMINI, Provider.GROQ):
            self.coordinator.provider_failed(provider, FailureReason.NETWORK, 20)
        self.assertEqual(availability_snapshot(21), ("OFFLINE", 19))
        self.assertEqual(availability_snapshot(22), ("LIMITED", 19))

    def test_disabled_constructed_path_observations_are_ignored(self):
        self.legacy.record(legacy.LegacyPath.CONSTRUCTED_RESPONSE, legacy.Outcome.VALIDATED)
        self.assertEqual(availability_snapshot(21)[0], "UNKNOWN")
        with override_settings(AI_CONSTRUCTED_RESPONSE_EXTERNAL_ENABLED=True):
            self.assertEqual(availability_snapshot(21)[0], "ONLINE")

    def test_worker_local_storage_is_bounded_under_concurrent_reads_and_writes(self):
        def write(n):
            path = list(legacy.LegacyPath)[n % len(legacy.LegacyPath)]
            self.legacy.record(path, legacy.Outcome.VALIDATED)
            self.assertLessEqual(len(self.legacy.snapshot()), len(legacy.LegacyPath))

        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(write, range(100)))
        self.assertEqual(set(self.legacy.snapshot()), set(legacy.LegacyPath))
        self.assertTrue(all(isinstance(result[0], legacy.Outcome) for result in self.legacy.snapshot().values()))

    def test_mcq_transport_and_validation_observe_only_existing_request(self):
        cases = (
            (TimeoutError(), legacy.Outcome.REQUEST_FAILED),
            ("", legacy.Outcome.INVALID_OUTPUT),
            ("{", legacy.Outcome.INVALID_OUTPUT),
            ('{"drafts":[]}', legacy.Outcome.INVALID_OUTPUT),
            (json.dumps(VALID_BATCH), legacy.Outcome.VALIDATED),
        )
        before = self.coordinator.snapshot()
        for result, outcome in cases:
            with self.subTest(outcome=outcome):
                client = Mock()
                request = client.models.generate_content
                if isinstance(result, Exception):
                    request.side_effect = result
                else:
                    request.return_value = SimpleNamespace(text=result)
                with patch("assessments.ai_question_drafts._gemini_client", return_value=(client, "fixture")):
                    generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
                request.assert_called_once()
                self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.MCQ_BATCH][0], outcome)
        self.assertEqual(self.coordinator.snapshot(), before)

    def test_unexpected_sdk_error_and_missing_configuration_are_not_provider_failures(self):
        client = Mock()
        client.models.generate_content.side_effect = ValueError("unrelated application failure")
        with patch("assessments.ai_question_drafts._gemini_client", return_value=(client, "fixture")):
            generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
        with override_settings(GEMINI_API_KEY=""):
            generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
        self.assertEqual(self.legacy.snapshot(), {})

    def test_explicit_key_rejection_replaces_success_until_validation_recovers(self):
        client = Mock()
        request = client.models.generate_content
        valid = SimpleNamespace(text=json.dumps(VALID_BATCH))
        request.side_effect = [valid, gemini_client_error(reason="API_KEY_INVALID"), valid]
        with patch("assessments.ai_question_drafts._gemini_client", return_value=(client, "fixture")):
            drafts, reason = generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
            self.assertIsNotNone(drafts)
            self.assertIsNone(reason)
            self.assertEqual(availability_snapshot(21)[0], "ONLINE")

            drafts, reason = generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
            self.assertIsNone(drafts)
            self.assertEqual(reason, "provider_request_failed")
            self.assertEqual(availability_snapshot(21)[0], "LIMITED")

            drafts, reason = generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1)
            self.assertIsNotNone(drafts)
            self.assertIsNone(reason)
            self.assertEqual(availability_snapshot(21)[0], "ONLINE")
        self.assertEqual(request.call_count, 3)

    def test_ambiguous_400_does_not_replace_a_valid_observation(self):
        self.legacy.record(legacy.LegacyPath.MCQ_BATCH, legacy.Outcome.VALIDATED)
        before = self.legacy.snapshot()
        for error in (
            gemini_client_error(),
            gemini_client_error(reason="INVALID_ARGUMENT"),
            gemini_client_error(reason="API_KEY_INVALID", domain="fictional.example"),
        ):
            with self.subTest(error=error):
                request = Mock(side_effect=error)
                client = SimpleNamespace(models=SimpleNamespace(generate_content=request))
                with patch("assessments.ai_question_drafts._gemini_client", return_value=(client, "fixture")):
                    self.assertEqual(generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1),
                                     (None, "provider_request_failed"))
                request.assert_called_once()
                self.assertEqual(self.legacy.snapshot(), before)
                self.assertEqual(availability_snapshot(21)[0], "ONLINE")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                       AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}',
                       AI_TOPIC_PILOT_TEACHER_IDS="[21]")
    def test_legacy_credential_failure_is_scoped_and_expires_with_an_available_backup(self):
        client = Mock()
        request = client.models.generate_content
        request.side_effect = gemini_client_error(reason="API_KEY_INVALID")
        with patch("assessments.recommendations._gemini_client", return_value=(client, "fixture")):
            self.assertIsNone(generate_with_gemini({}))
        request.assert_called_once()
        self.assertEqual(availability_snapshot(21)[0], "LIMITED")
        self.clock.return_value = 1290
        self.coordinator.record("validated_successes", Provider.GROQ)
        self.assertEqual(availability_snapshot(21), ("LIMITED", 10))
        self.assertEqual(availability_snapshot(22), ("LIMITED", 10))
        self.clock.return_value = 1300
        self.assertEqual(availability_snapshot(21)[0], "ONLINE")
        self.assertEqual(availability_snapshot(22)[0], "UNKNOWN")

    def test_essay_credential_failure_preserves_advisory_exception(self):
        client = Mock()
        request = client.models.generate_content
        request.side_effect = gemini_client_error(reason="API_KEY_INVALID")
        with patch("assessments.essay_grading_suggestions._gemini_client", return_value=(client, "fixture")), \
                patch("assessments.essay_grading_suggestions._build_prompt", return_value="fictional prompt"):
            with self.assertRaises(EssaySuggestionProviderError):
                _generate_legacy_suggestion(None, [])
        request.assert_called_once()
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.ESSAY][0], legacy.Outcome.REQUEST_FAILED)
        self.assertEqual(availability_snapshot(21)[0], "LIMITED")

    def test_legacy_sdk_authentication_and_capacity_failures_still_record_impairment(self):
        for status in (401, 403, 429):
            with self.subTest(status=status):
                client = Mock()
                request = client.models.generate_content
                request.side_effect = gemini_client_error(status)
                with patch("assessments.ai_question_drafts._gemini_client", return_value=(client, "fixture")):
                    self.assertEqual(generate_validated_batch_with_gemini(prompt="Fictional lesson", count=1),
                                     (None, "provider_request_failed"))
                request.assert_called_once()
                self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.MCQ_BATCH][0], legacy.Outcome.REQUEST_FAILED)

    def test_configured_sdk_init_failure_and_fallback_do_not_count_as_success(self):
        with patch("assessments.ai_question_drafts._gemini_client", return_value=(None, None)):
            _, source, _ = generate_question_drafts(
                topic="Fractions", learner_level="Grade 8", skill_name="Fractions",
                skill_code="F1", difficulty="medium", count=1,
            )
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.MCQ_BATCH][0], legacy.Outcome.INITIALIZATION_FAILED)

    def test_recommendation_safety_rejection_is_not_success(self):
        client = Mock()
        payload = {"summary": "The student is lazy.", "strengths": [], "focus_areas": [],
                   "recommended_actions": ["Practice fractions."]}
        client.models.generate_content.return_value = SimpleNamespace(text=json.dumps(payload))
        with patch("assessments.recommendations._gemini_client", return_value=(client, "fixture")):
            self.assertIsNone(generate_with_gemini({}))
        client.models.generate_content.assert_called_once()
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.RECOMMENDATION][0], legacy.Outcome.INVALID_OUTPUT)

    def test_essay_invalid_output_preserves_existing_exception(self):
        client = Mock()
        client.models.generate_content.return_value = SimpleNamespace(text="{")
        with patch("assessments.essay_grading_suggestions._gemini_client", return_value=(client, "fixture")), \
                patch("assessments.essay_grading_suggestions._build_prompt", return_value="fictional prompt"):
            with self.assertRaises(EssaySuggestionProviderError):
                _generate_legacy_suggestion(None, [])
        client.models.generate_content.assert_called_once()
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.ESSAY][0], legacy.Outcome.INVALID_OUTPUT)

    def test_direct_typed_document_path_records_one_grounded_result(self):
        adapter = AsyncMock(return_value=json.dumps({"drafts": [draft("TRUE_FALSE")]}))
        with patch("assessments.question_generation_providers.QuestionProviderAdapter.generate", adapter):
            generated = generate_document_question_draft_batch(
                SimpleNamespace(text=SOURCE, segments=[]), skill_name="Cells", skill_code="CELLS",
                difficulty="medium", count=1, subject="Science", grade_level="9", question_type="TRUE_FALSE",
            )
        self.assertEqual(generated.source, Provider.GEMINI)
        adapter.assert_awaited_once()
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.TYPED_DOCUMENT][0], legacy.Outcome.VALIDATED)

    def test_direct_constructed_response_path_records_one_validated_result(self):
        result = {"suggested_score": 1, "reasoning": "Matches the key.", "feedback": "Correct.", "matches": []}
        adapter = AsyncMock(return_value=json.dumps(result))
        with patch("assessments.question_generation_providers.QuestionProviderAdapter.generate", adapter):
            suggestion = asyncio.run(generate_constructed_suggestion({
                "question_type": "SHORT_ANSWER", "maximum_points": 1,
                "question": "Name the process.", "accepted_answer_groups": [["addition"]],
                "learner_response": "addition",
            }))
        self.assertEqual(suggestion["suggested_score"], 1)
        adapter.assert_awaited_once()
        self.assertEqual(self.legacy.snapshot()[legacy.LegacyPath.CONSTRUCTED_RESPONSE][0], legacy.Outcome.VALIDATED)
