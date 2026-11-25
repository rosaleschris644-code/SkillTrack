from assessments.question_generation_providers import ACTIVE_PROVIDERS
import asyncio
import json
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from unittest.mock import AsyncMock, patch

from django.contrib.auth import get_user_model
from django.db import DatabaseError, connection
from django.test import SimpleTestCase, override_settings
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APITestCase

from assessments import question_generation_safeguards as guards
from assessments.question_generation_providers import FailureReason, Provider
from assessments.question_generation_providers import ProviderFailure, QuestionProviderAdapter
from assessments.question_generation import GenerationRequest, generate_question_batch
from assessments.test_ai_question_draft_provider import VALID_BATCH, mock_topic_pilot_policy
from config.system_health import QuestionGenerationDiagnosticSerializer, provider_diagnostics


CONFIG = {"AI_QUESTION_MULTI_PROVIDER_ENABLED": True,
          "AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY": '{"topic":["GEMINI","GROQ","CLOUDFLARE"]}',
          "CLOUDFLARE_ACCOUNT_ID": "a" * 32,
          "CLOUDFLARE_API_TOKEN": "synthetic-secret", "CLOUDFLARE_AI_MODEL": "synthetic-model"}
for provider in ACTIVE_PROVIDERS:
    CONFIG[f"{provider.value}_API_KEY"] = "synthetic-secret"
    CONFIG[f"{provider.value}_MODEL"] = "synthetic-model"


@override_settings(**CONFIG)
class DiagnosticStateTests(SimpleTestCase):
    def setUp(self):
        self.now = 1000.0
        self.state = guards.LocalSafeguards(clock=lambda: self.now)
        replacement = patch.object(guards, "_state", self.state)
        replacement.start()
        self.addCleanup(replacement.stop)

    def test_configured_is_unknown_without_any_request(self):
        rows = provider_diagnostics()["providers"]
        self.assertEqual([row["provider"] for row in rows], [p.value for p in ACTIVE_PROVIDERS])
        self.assertTrue(all(row["status"] == "CONFIGURED_UNKNOWN" for row in rows))

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}')
    @override_settings(AI_TOPIC_PILOT_TEACHER_IDS='[987654321]')
    def test_topic_pilot_does_not_report_excluded_provider_activity(self):
        self.state.record("validated_successes", Provider.CLOUDFLARE)
        with patch.object(QuestionProviderAdapter, "generate") as transport:
            data = provider_diagnostics()
        transport.assert_not_called()
        self.assertEqual(data["eligible_flows"], {"topic": ["GEMINI", "GROQ"]})
        self.assertEqual(QuestionGenerationDiagnosticSerializer(data).data["eligible_flows"],
                         {"topic": ["GEMINI", "GROQ"]})
        self.assertNotIn("987654321", json.dumps(QuestionGenerationDiagnosticSerializer(data).data))
        self.assertEqual([row["status"] for row in data["providers"]],
                         ["CONFIGURED_UNKNOWN", "CONFIGURED_UNKNOWN", "UNKNOWN"])
        self.assertIsNone(data["providers"][-1]["observation_age_seconds"])

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"unknown":["GEMINI","GROQ"]}')
    def test_invalid_eligibility_reports_legacy_mode(self):
        data = provider_diagnostics()
        self.assertEqual(data["mode"], "GEMINI_ONLY")
        self.assertNotIn("eligible_flows", QuestionGenerationDiagnosticSerializer(data).data)

    def test_missing_and_invalid_configuration_never_expose_values(self):
        with override_settings(GEMINI_API_KEY="", GROQ_MODEL="bad\nsecret"):
            rows = provider_diagnostics()["providers"]
        self.assertEqual([row["status"] for row in rows], ["NOT_CONFIGURED", "UNKNOWN", "CONFIGURED_UNKNOWN"])
        self.assertNotIn("secret", str(rows))

    def test_success_is_observed_only_after_validation(self):
        self.state.record("attempts", Provider.GEMINI)
        self.assertEqual(provider_diagnostics()["providers"][0]["status"], "CONFIGURED_UNKNOWN")
        self.state.record("validated_successes", Provider.GEMINI)
        self.now += 2.5
        row = provider_diagnostics()["providers"][0]
        self.assertEqual((row["status"], row["observation_age_seconds"]), ("RECENT_SUCCESS", 2))

    @mock_topic_pilot_policy()
    def test_real_coordinator_hooks_observe_primary_failure_and_validated_backup(self):
        provider = AsyncMock(side_effect=[ProviderFailure(FailureReason.NETWORK), json.dumps(VALID_BATCH)])
        with patch.object(QuestionProviderAdapter, "generate", provider):
            batch = asyncio.run(generate_question_batch(GenerationRequest("synthetic lesson", 1)))
        self.assertEqual(batch.source, Provider.GROQ)
        self.assertEqual([row["status"] for row in provider_diagnostics()["providers"]],
                         ["TEMPORARILY_PAUSED", "RECENT_SUCCESS", "CONFIGURED_UNKNOWN"])
        self.assertEqual(provider.await_count, 2)

    def test_failure_without_cooldown_and_stale_observation(self):
        self.state.provider_failed(Provider.GEMINI, FailureReason.INVALID_SCHEMA, 60)
        self.assertEqual(provider_diagnostics()["providers"][0]["status"], "RECENT_FAILURE")
        self.now += guards.OBSERVATION_MAX_AGE_SECONDS + 1
        row = provider_diagnostics()["providers"][0]
        self.assertEqual((row["status"], row["observation_age_seconds"]), ("UNKNOWN", None))

    def test_cooldown_overrides_success_and_expires_without_read_mutation(self):
        self.state.provider_failed(Provider.GEMINI, FailureReason.NETWORK, 60)
        self.state.record("validated_successes", Provider.GEMINI)
        row = provider_diagnostics()["providers"][0]
        self.assertEqual((row["status"], row["cooldown_remaining_seconds"]), ("TEMPORARILY_PAUSED", 60))
        self.now += 61
        self.assertEqual(provider_diagnostics()["providers"][0]["status"], "RECENT_SUCCESS")
        self.assertIn(Provider.GEMINI, self.state._cooldowns)

    def test_passive_reads_change_no_counters_admission_or_evidence(self):
        self.state.provider_failed(Provider.GEMINI, FailureReason.NETWORK, 60)
        key = self.state.enter(1, 2, "topic", limit=6, window=60)
        self.now += 61
        attributes = ("_counters", "_cooldowns", "_observations", "_teachers", "_in_flight")
        before = [deepcopy(getattr(self.state, name)) for name in attributes]
        for _ in range(3):
            provider_diagnostics()
        self.assertEqual(before, [getattr(self.state, name) for name in attributes])
        self.state.leave(key)

    def test_state_is_worker_local_and_resets(self):
        self.state.record("validated_successes", Provider.GEMINI)
        other = guards.LocalSafeguards(clock=lambda: self.now)
        self.assertEqual(other.diagnostic_snapshot()[Provider.GEMINI]["status"], "CONFIGURED_UNKNOWN")
        self.assertEqual(self.state.diagnostic_snapshot()[Provider.GEMINI]["status"], "RECENT_SUCCESS")

    def test_concurrent_updates_and_reads_are_bounded_and_preserve_cooldown(self):
        def update(index):
            if index % 2:
                self.state.record("validated_successes", Provider.GEMINI)
            else:
                self.state.provider_failed(Provider.GEMINI, FailureReason.NETWORK, 60)
            self.assertEqual(len(self.state.diagnostic_snapshot()), len(Provider))
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(update, range(40)))
        self.assertEqual(len(self.state._observations), len(Provider))
        self.assertEqual(self.state.diagnostic_snapshot()[Provider.GEMINI]["status"], "TEMPORARILY_PAUSED")
        self.assertEqual(self.state.snapshot()["GEMINI.validated_successes"], 20)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_legacy_path_does_not_claim_backup_or_tracked_availability(self):
        self.state.record("validated_successes", Provider.GROQ)
        data = provider_diagnostics()
        self.assertEqual(data["mode"], "GEMINI_ONLY")
        self.assertEqual([r["status"] for r in data["providers"]], ["CONFIGURED_UNKNOWN", "UNKNOWN", "UNKNOWN"])
        self.assertTrue(all(r["observation_age_seconds"] is None for r in data["providers"]))


@override_settings(**CONFIG)
class SystemHealthAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = {role: get_user_model().objects.create_user(username=f"health-{role}", role=role)
                     for role in ("ADMIN", "TEACHER", "STUDENT", "PARENT")}

    def setUp(self):
        self.client.force_authenticate(self.users["ADMIN"])
        self.url = "/api/system/health/"

    def test_admin_get_has_exact_sanitized_shape_and_one_read_query(self):
        with patch("assessments.question_generation_providers.QuestionProviderAdapter.generate") as provider, \
                CaptureQueriesContext(connection) as queries:
            response = self.client.get(self.url)
        provider.assert_not_called()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(set(response.data), {"checked_at", "application", "database", "question_generation"})
        self.assertEqual(response.data["application"], "RESPONDING")
        self.assertEqual(response.data["database"], "AVAILABLE")
        self.assertEqual(len(queries), 1)
        self.assertEqual(queries[0]["sql"], "SELECT 1")
        generation = response.data["question_generation"]
        self.assertEqual(set(generation), {"mode", "scope", "providers", "eligible_flows"})
        self.assertEqual(generation["scope"], "WORKER_LOCAL")
        for row in generation["providers"]:
            self.assertEqual(set(row), {"provider", "status", "observation_age_seconds", "cooldown_remaining_seconds"})
        for private in ("synthetic-secret", "synthetic-model", "password", "hostname", "DB_NAME", "username"):
            self.assertNotIn(private, response.content.decode())

    def test_nonadmin_and_anonymous_are_denied_before_diagnostics(self):
        with patch("config.system_health.provider_diagnostics") as snapshot:
            for role in ("TEACHER", "STUDENT", "PARENT"):
                self.client.force_authenticate(self.users[role])
                response = self.client.get(self.url)
                self.assertEqual(response.status_code, 403)
                self.assertEqual(response["Cache-Control"], "no-store")
            self.client.force_authenticate(None)
            self.assertEqual(self.client.get(self.url).status_code, 401)
        snapshot.assert_not_called()

    def test_mutation_methods_and_head_are_not_allowed(self):
        for method in ("post", "put", "patch", "delete", "head"):
            response = getattr(self.client, method)(self.url)
            self.assertEqual(response.status_code, 405)
            self.assertEqual(response["Cache-Control"], "no-store")

    def test_database_failure_is_sanitized_without_hiding_application_response(self):
        with patch("config.system_health.connection.cursor", side_effect=DatabaseError("PRIVATE connection details")):
            response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["database"], "UNAVAILABLE")
        self.assertEqual(response.data["application"], "RESPONDING")
        self.assertNotIn("PRIVATE", response.content.decode())

    def test_authentication_failure_does_not_run_the_diagnostic_view(self):
        self.client.force_authenticate(None)
        with patch("config.system_health.provider_diagnostics") as snapshot:
            response = self.client.get(self.url, HTTP_AUTHORIZATION="Bearer invalid-synthetic-token")
        self.assertEqual(response.status_code, 401)
        self.assertNotIn("database", response.data)
        snapshot.assert_not_called()
