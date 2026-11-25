"""Offline Area 15C isolation, boundedness, concurrency and API contracts."""

import asyncio
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import AsyncMock, patch

from django.test import SimpleTestCase, override_settings
from rest_framework.test import APITestCase

from . import question_generation_safeguards as guards
from . import test_question_generation_integration as integration
from .ai_question_drafts import generate_question_drafts
from .document_question_drafts import DocumentQuestionDraftGenerationError, generate_document_question_drafts
from .models import Assessment
from .question_generation import GenerationRequest, generate_question_batch
from .question_generation_providers import FailureReason, Provider, ProviderFailure, QuestionProviderAdapter
from .question_generation_providers import ACTIVE_PROVIDERS
from .test_ai_question_draft_provider import VALID_BATCH
from .test_question_generation import CONFIG
from .test_ai_question_draft_provider import mock_topic_pilot_policy


SETTINGS = {**CONFIG, "AI_QUESTION_MULTI_PROVIDER_ENABLED": True,
            "AI_QUESTION_PROVIDER_COOLDOWN_SECONDS": 30}


class StateFixture:
    def setUp(self):
        self.now = 1000.0
        self.state = guards.LocalSafeguards(clock=lambda: self.now)
        patcher = patch.object(guards, "_state", self.state)
        patcher.start()
        self.addCleanup(patcher.stop)


@override_settings(**SETTINGS)
@mock_topic_pilot_policy()
class SafeguardTests(StateFixture, SimpleTestCase):
    def test_eligible_failures_activate_cooldown_and_expire(self):
        for reason in guards.COOLDOWN_FAILURES:
            with self.subTest(reason=reason):
                guards.provider_failed(Provider.GEMINI, reason)
                self.assertFalse(guards.provider_available(Provider.GEMINI))
                self.now += 30
                self.assertTrue(guards.provider_available(Provider.GEMINI))

    def test_malformed_output_does_not_cool_down_provider(self):
        for reason in set(FailureReason) - guards.COOLDOWN_FAILURES:
            guards.provider_failed(Provider.GEMINI, reason)
            self.assertTrue(guards.provider_available(Provider.GEMINI))

    def test_concurrent_failure_updates_and_stale_success_cannot_clear_cooldown(self):
        barrier = threading.Barrier(8)

        def fail(_index):
            barrier.wait(timeout=2)
            guards.provider_failed(Provider.GEMINI, FailureReason.RATE_LIMITED)

        with ThreadPoolExecutor(max_workers=8) as workers:
            list(workers.map(fail, range(8)))
        guards.record("validated_successes", Provider.GEMINI)
        self.assertFalse(guards.provider_available(Provider.GEMINI))
        self.assertEqual(self.state.snapshot()["GEMINI.failure.rate_limited"], 8)
        self.now += 30
        self.assertTrue(guards.provider_available(Provider.GEMINI))

    def test_cooldown_skips_primary_then_recovers_without_reordering(self):
        calls = []

        async def generate(adapter, **kwargs):
            calls.append(adapter.config.provider)
            if adapter.config.provider is Provider.GEMINI:
                raise ProviderFailure(FailureReason.RATE_LIMITED)
            return json.dumps(VALID_BATCH)

        with patch.object(QuestionProviderAdapter, "generate", generate):
            self.assertEqual(generate_question_drafts(**integration.TOPIC)[1], "GROQ")
            self.assertEqual(generate_question_drafts(**integration.TOPIC)[1], "GROQ")
        self.assertEqual(calls, [Provider.GEMINI, Provider.GROQ, Provider.GROQ])
        self.now += 30
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(VALID_BATCH))) as provider:
            self.assertEqual(generate_question_drafts(**integration.TOPIC)[1], "GEMINI")
            provider.assert_awaited_once()
        counts = self.state.snapshot()
        self.assertEqual(counts["GEMINI.attempts"], 2)
        self.assertEqual(counts["GEMINI.validated_successes"], 1)
        self.assertEqual(counts["GEMINI.cooldown_skips"], 1)

    @override_settings(AI_QUESTION_REQUESTS_PER_WINDOW=2)
    def test_teacher_budget_shared_between_operations_but_isolated_between_teachers(self):
        for operation in ("topic", "document"):
            with guards.generation_request_guard(1, 10, operation):
                pass
        with self.assertRaises(guards.GenerationRequestRejected) as raised:
            with guards.generation_request_guard(1, 11, "topic"):
                self.fail("Throttled work admitted.")
        self.assertEqual(raised.exception.status, 429)
        self.assertEqual(raised.exception.retry_after, 60)
        with guards.generation_request_guard(2, 10, "topic"):
            pass
        self.now += 59.2
        with self.assertRaises(guards.GenerationRequestRejected) as raised:
            with guards.generation_request_guard(1, 10, "topic"):
                pass
        self.assertEqual(raised.exception.retry_after, 1)
        self.now += 0.8
        with guards.generation_request_guard(1, 10, "topic"):
            pass

    @override_settings(AI_QUESTION_REQUESTS_PER_WINDOW=2)
    def test_concurrent_teacher_requests_cannot_overspend_budget(self):
        barrier = threading.Barrier(8)

        def request(index):
            barrier.wait(timeout=2)
            try:
                with guards.generation_request_guard(1, index + 1, "topic"):
                    return True
            except guards.GenerationRequestRejected as exc:
                self.assertEqual(exc.status, 429)
                return False

        with ThreadPoolExecutor(max_workers=8) as workers:
            admitted = list(workers.map(request, range(8)))
        self.assertEqual(sum(admitted), 2)
        self.assertEqual(self.state.snapshot()["throttled_requests"], 6)
        self.assertEqual(self.state._in_flight, set())

    def test_invalid_limit_configuration_fails_before_admission(self):
        for limit in (True, 0, 1001, "6"):
            with override_settings(AI_QUESTION_REQUESTS_PER_WINDOW=limit), self.assertRaises(ValueError):
                with guards.generation_request_guard(1, 10, "topic"):
                    self.fail("Invalid budget admitted.")
        for window in (True, 0, 3601, float("nan")):
            with override_settings(AI_QUESTION_REQUEST_WINDOW_SECONDS=window), self.assertRaises(ValueError):
                with guards.generation_request_guard(1, 10, "topic"):
                    self.fail("Invalid window admitted.")
        self.assertEqual(self.state._teachers, {})

    def test_concurrent_duplicate_rejection_is_scoped_and_does_not_queue(self):
        entered, release = threading.Event(), threading.Event()
        errors = []

        def first():
            try:
                with guards.generation_request_guard(1, 10, "topic"):
                    entered.set()
                    if not release.wait(2):
                        raise AssertionError("Test did not release first request.")
            except BaseException as exc:
                errors.append(exc)

        worker = threading.Thread(target=first)
        worker.start()
        try:
            self.assertTrue(entered.wait(1))
            with self.assertRaises(guards.GenerationRequestRejected) as raised:
                with guards.generation_request_guard(1, 10, "topic"):
                    self.fail("Duplicate admitted.")
            self.assertEqual(raised.exception.status, 409)
            for teacher, assessment, operation in ((2, 10, "topic"), (1, 11, "topic"), (1, 10, "document")):
                with guards.generation_request_guard(teacher, assessment, operation):
                    pass
        finally:
            release.set()
            worker.join(2)
        self.assertFalse(worker.is_alive())
        self.assertEqual(errors, [])
        with guards.generation_request_guard(1, 10, "topic"):
            pass
        self.assertEqual(self.state.snapshot()["duplicate_rejections"], 1)

    def test_error_and_timeout_release_duplicate_guard(self):
        for error in (ValueError("private"), TimeoutError()):
            with self.assertRaises(type(error)):
                with guards.generation_request_guard(1, 10, "topic"):
                    raise error
            with guards.generation_request_guard(1, 10, "topic"):
                pass

    def test_async_cancellation_releases_guard_without_provider_penalty(self):
        async def run():
            entered = asyncio.Event()

            async def request():
                with guards.generation_request_guard(1, 10, "topic"):
                    entered.set()
                    await asyncio.Future()

            task = asyncio.create_task(request())
            await entered.wait()
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
            with guards.generation_request_guard(1, 10, "topic"):
                pass
        asyncio.run(run())
        self.assertEqual(sum(self.state.snapshot().values()), 0)

    def test_storage_bounds_do_not_evict_live_teacher_budgets(self):
        with patch.object(guards, "MAX_TEACHERS", 2):
            for teacher in (1, 2):
                with guards.generation_request_guard(teacher, 10, "topic"):
                    pass
            with self.assertRaises(guards.GenerationRequestRejected):
                with guards.generation_request_guard(3, 10, "topic"):
                    pass
            self.assertEqual(len(self.state._teachers), 2)
            self.now += 60
            with guards.generation_request_guard(3, 10, "topic"):
                pass
            self.assertEqual(len(self.state._teachers), 1)
        with patch.object(guards, "MAX_IN_FLIGHT", 1):
            with guards.generation_request_guard(3, 10, "topic"):
                with self.assertRaises(guards.GenerationRequestRejected):
                    with guards.generation_request_guard(4, 10, "topic"):
                        pass

    def test_usage_fallbacks_fail_closed_and_logs_are_content_free(self):
        provider = AsyncMock(side_effect=ProviderFailure(FailureReason.NETWORK))
        with patch.object(QuestionProviderAdapter, "generate", provider), self.assertLogs("assessments.question_generation", level="WARNING") as logs:
            self.assertEqual(generate_question_drafts(**integration.TOPIC)[1], "RULE_BASED")
            with self.assertRaises(DocumentQuestionDraftGenerationError):
                generate_document_question_drafts(integration.DOCUMENT, **integration.DOCUMENT_OPTIONS)
        self.assertEqual(provider.await_count, 3)
        counts = self.state.snapshot()
        self.assertEqual(counts["topic_template_fallbacks"], 1)
        self.assertEqual(counts["document_generation_failures"], 1)
        for provider in ACTIVE_PROVIDERS:
            self.assertEqual(counts[f"{provider.value}.attempts"], 1)
            self.assertEqual(counts[f"{provider.value}.failure.network"], 1)
            self.assertEqual(counts[f"{provider.value}.cooldown_skips"], 1)
        self.assertNotIn("Cells", " ".join(logs.output))
        self.assertTrue(all(type(value) is int for value in counts.values()))
        self.state._counters["throttled_requests"] = guards.MAX_COUNTER
        guards.record("throttled_requests")
        self.assertEqual(self.state.snapshot()["throttled_requests"], guards.MAX_COUNTER)
        with self.assertRaises(KeyError):
            guards.record("private unexpected label")

    def test_invalid_output_never_counts_as_validated_success(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value='{"drafts":[]}')):
            self.assertEqual(generate_question_drafts(**integration.TOPIC)[1], "RULE_BASED")
        for provider in ACTIVE_PROVIDERS:
            self.assertEqual(self.state.snapshot()[f"{provider.value}.validated_successes"], 0)
            self.assertEqual(self.state.snapshot()[f"{provider.value}.failure.invalid_schema"], 1)

    def test_application_error_never_affects_cooldown_or_provider_failover(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(side_effect=ValueError("private"))) as provider:
            with self.assertRaises(ValueError):
                asyncio.run(generate_question_batch(GenerationRequest("safe educational topic", 1)))
            provider.assert_awaited_once()
        self.assertTrue(guards.provider_available(Provider.GEMINI))


@override_settings(**SETTINGS)
@mock_topic_pilot_policy()
class SafeguardAPITests(StateFixture, APITestCase):
    @classmethod
    def setUpTestData(cls):
        integration.GenerationAPIIntegrationTests.setUpTestData.__func__(cls)

    def request(self, mode, **kwargs):
        return integration.GenerationAPIIntegrationTests.request(self, mode, **kwargs)

    @override_settings(AI_QUESTION_REQUESTS_PER_WINDOW=2)
    def test_safe_429_shared_topic_document_budget_and_teacher_isolation(self):
        self.client.force_authenticate(self.teacher)
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(VALID_BATCH))) as provider:
            self.assertEqual(self.request("topic").status_code, 200)
            self.assertEqual(self.request("document").status_code, 200)
            result = self.request("topic")
            self.assertEqual(result.status_code, 429)
            self.assertEqual(result["Retry-After"], "60")
            self.assertEqual(result.json(), {"code": guards.RATE_CODE, "detail": guards.RATE_DETAIL, "retry_after": 60})
            self.assertEqual(provider.await_count, 2)
            other = Assessment.objects.create(created_by=self.other, title="Other", curriculum_subject=self.offering)
            self.client.force_authenticate(self.other)
            self.assertEqual(self.request("topic", assessment=other).status_code, 200)
            self.assertEqual(self.request("topic").status_code, 404)
        self.assertEqual(self.state.snapshot()["throttled_requests"], 1)

    def test_duplicate_api_rejection_then_retry(self):
        self.client.force_authenticate(self.teacher)
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(VALID_BATCH))) as provider:
            for mode in ("topic", "document"):
                before = provider.await_count
                with guards.generation_request_guard(self.teacher.pk, self.assessment.pk, mode):
                    result = self.request(mode)
                    self.assertEqual(result.status_code, 409)
                    self.assertEqual(result.json(), {"code": guards.DUPLICATE_CODE, "detail": guards.DUPLICATE_DETAIL})
                    self.assertEqual(provider.await_count, before)
                self.assertEqual(self.request(mode).status_code, 200)

    def test_unauthorized_or_invalid_requests_do_not_consume_budgets(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as provider:
            self.client.force_authenticate(self.student)
            self.assertEqual(self.request("topic").status_code, 403)
            self.client.force_authenticate(self.other)
            self.assertEqual(self.request("document").status_code, 404)
            self.client.force_authenticate(self.teacher)
            self.assertEqual(self.request("topic", invalid=True).status_code, 400)
            self.assertEqual(self.request("document", skill=self.incompatible).status_code, 400)
            provider.assert_not_called()
        self.assertEqual(self.state._teachers, {})
        self.assertEqual(sum(self.state.snapshot().values()), 0)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False, AI_QUESTION_REQUESTS_PER_WINDOW=1)
    def test_flag_off_preserves_legacy_calls_without_guards_or_tracking(self):
        self.client.force_authenticate(self.teacher)
        with patch("assessments.ai_question_drafts.generate_with_gemini", return_value=(VALID_BATCH["drafts"], None)), patch(
            "assessments.document_question_drafts.generate_validated_batch_with_gemini",
            return_value=(VALID_BATCH["drafts"], None),
        ):
            for mode in ("topic", "document") * 2:
                with guards.generation_request_guard(self.teacher.pk, self.assessment.pk, mode):
                    self.assertEqual(self.request(mode).status_code, 200)
        self.assertEqual(self.state._teachers, {})
        self.assertEqual(sum(self.state.snapshot().values()), 0)
