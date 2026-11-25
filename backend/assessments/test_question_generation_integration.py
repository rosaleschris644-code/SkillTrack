"""Area 15B service/API integration, with no live inference or credentials."""

import asyncio
import json
import socket
import ssl
import threading
import time
from contextlib import contextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import SimpleTestCase, override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from academics.models import CurriculumFramework, CurriculumSubject, GradeLevel, Skill, Subject
from .ai_question_drafts import build_generation_prompt, generate_question_drafts
from .document_question_drafts import (
    DocumentQuestionDraftGenerationError,
    build_document_generation_prompt,
    generate_document_question_draft_batch,
    generate_document_question_drafts,
)
from .models import Assessment, Question
from .question_generation_providers import FailureReason, Provider, ProviderFailure, QuestionProviderAdapter
from .question_generation import AttemptFailure, QuestionGenerationUnavailable
from . import question_generation_runtime as runtime
from . import question_generation_safeguards as safeguards
from .serializers import AiQuestionDraftGenerateResponseSerializer
from .test_ai_question_draft_provider import VALID_BATCH, mock_topic_pilot_policy
from .test_api_document_question_drafts import _upload
from .test_question_generation import CONFIG, envelope, response


TOPIC = dict(topic="Cells", learner_level="Grade 7", skill_name="Cells",
             skill_code="CELLS", difficulty="medium", count=1)
DOCUMENT = SimpleNamespace(text="Cells contain genetic material.", segments=())
DOCUMENT_OPTIONS = {key: value for key, value in TOPIC.items() if key not in ("topic", "learner_level")}
DOCUMENT_OPTIONS.update(subject="Science", grade_level="Grade 7")


@contextmanager
def _failing_dns_worker_start(error=None):
    """Exercise the real runtime/HTTP transport without starting DNS/network IO."""
    error = error if error is not None else RuntimeError("can't start new thread")
    real_start = threading.Thread.start
    real_transport = httpx.AsyncHTTPTransport
    real_request = QuestionProviderAdapter._request
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    attempts, starts = [], []

    def start(worker):
        if worker.name == "question-generation-dns":
            starts.append(worker)
            raise error
        return real_start(worker)

    def request(adapter, *args, **kwargs):
        attempts.append(adapter.config.provider)
        return real_request(adapter, *args, **kwargs)

    with patch.object(threading.Thread, "start", start), patch.object(
        QuestionProviderAdapter, "_request", request,
    ), patch(
        "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
        side_effect=lambda **kwargs: real_transport(verify=tls, retries=0, trust_env=False),
    ), patch("socket.getaddrinfo", side_effect=AssertionError("Unexpected DNS call.")) as dns:
        yield SimpleNamespace(attempts=attempts, starts=starts, dns=dns)


def _assert_generation_capacity_available(test):
    for semaphore, limit in (
        (runtime._generation_slots, runtime.MAX_GENERATIONS),
        (runtime._resolver_slots, runtime.MAX_DNS_RESOLVERS),
    ):
        acquired = 0
        try:
            for _ in range(limit):
                test.assertTrue(semaphore.acquire(blocking=False), "Capacity was not released.")
                acquired += 1
            test.assertFalse(semaphore.acquire(blocking=False), "Capacity limit changed.")
        finally:
            for _ in range(acquired):
                semaphore.release()


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, **CONFIG)
@mock_topic_pilot_policy()
class DNSWorkerStartupFailureTests(SimpleTestCase):
    def test_topic_startup_failure_returns_templates_and_capacity_recovers(self):
        for _ in range(runtime.MAX_DNS_RESOLVERS + 1):
            with _failing_dns_worker_start() as failure:
                drafts, source, reason = generate_question_drafts(**TOPIC)
            self.assertEqual((source, reason), ("RULE_BASED", "provider_request_failed"))
            self.assertEqual(len(drafts), 1)
            self.assertNotIn("can't start new thread", str(drafts))
            self.assertEqual(failure.attempts, [Provider.GEMINI])
            self.assertEqual(len(failure.starts), 1)
            failure.dns.assert_not_called()
            _assert_generation_capacity_available(self)
        with patch(
            "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
            return_value=httpx.MockTransport(lambda request: response(envelope(Provider.GEMINI))),
        ):
            self.assertEqual(generate_question_drafts(**TOPIC), (VALID_BATCH["drafts"], "GEMINI", None))

    def test_document_startup_failure_is_typed_and_capacity_recovers(self):
        for _ in range(runtime.MAX_DNS_RESOLVERS + 1):
            with _failing_dns_worker_start() as failure:
                with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
                    generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
            self.assertEqual(raised.exception.reason, "provider_request_failed")
            self.assertNotIn("can't start new thread", str(raised.exception))
            self.assertEqual(failure.attempts, [Provider.GEMINI])
            self.assertEqual(len(failure.starts), 1)
            failure.dns.assert_not_called()
            _assert_generation_capacity_available(self)
        with patch(
            "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
            return_value=httpx.MockTransport(lambda request: response(envelope(Provider.GEMINI))),
        ):
            batch = generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
            self.assertEqual(batch.source, Provider.GEMINI)
            self.assertEqual(batch.drafts, VALID_BATCH["drafts"])

    def test_unrelated_startup_errors_propagate_without_failover_or_permit_leaks(self):
        for error in (ValueError("private programming error"), RuntimeError("threads can only be started once")):
            with self.subTest(error=type(error).__name__), _failing_dns_worker_start(error) as failure:
                with self.assertRaises(type(error)) as raised:
                    generate_question_drafts(**TOPIC)
                self.assertIs(raised.exception, error)
                self.assertEqual(failure.attempts, [Provider.GEMINI])
                self.assertEqual(len(failure.starts), 1)
                failure.dns.assert_not_called()
                _assert_generation_capacity_available(self)


@override_settings(**{**CONFIG, "AI_QUESTION_MULTI_PROVIDER_ENABLED": True,
                      "AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY": '{"topic":["GEMINI","GROQ"]}'})
class RolloutGateTests(SimpleTestCase):
    @override_settings(AI_TOPIC_PILOT_TEACHER_IDS="[7]")
    def test_topic_pilot_orders_eligible_providers_and_preserves_fallback(self):
        for failures, expected_source, expected_calls in (
            ([], "GEMINI", [Provider.GEMINI]),
            ([FailureReason.TIMEOUT], "GROQ", [Provider.GEMINI, Provider.GROQ]),
            ([FailureReason.TIMEOUT, FailureReason.TIMEOUT], "RULE_BASED",
             [Provider.GEMINI, Provider.GROQ]),
        ):
            calls = []

            async def generate(adapter, **kwargs):
                calls.append(adapter.config.provider)
                if len(calls) <= len(failures):
                    raise ProviderFailure(failures[len(calls) - 1])
                return json.dumps(VALID_BATCH)

            with self.subTest(source=expected_source), patch.object(
                QuestionProviderAdapter, "generate", generate,
            ):
                drafts, source, reason = generate_question_drafts(**TOPIC, teacher_id=7)
                self.assertEqual((source, calls), (expected_source, expected_calls))
                self.assertEqual(len(drafts), 1)
                if source == "RULE_BASED":
                    self.assertEqual(reason, "provider_request_failed")
                else:
                    self.assertEqual((drafts, reason), (VALID_BATCH["drafts"], None))

    @override_settings(AI_TOPIC_PILOT_TEACHER_IDS="[7]")
    def test_disabled_empty_invalid_and_topic_only_route_excluded_flows_to_legacy(self):
        from contextlib import ExitStack
        from types import SimpleNamespace
        from . import recommendations, essay_grading_suggestions as essay
        from .test_document_typed_drafts import SOURCE, draft

        pilot = '{"topic":["GEMINI","GROQ"]}'
        for master, eligibility in (
            (False, pilot), (True, ""), (True, "{}"), (True, pilot),
            (True, '{"topic":["GEMINI","GROQ"],"unknown":["GEMINI","GROQ"]}'),
            (True, '{"topic":["GEMINI","GROQ","UNKNOWN"]}'),
            (True, '{"topic":["GEMINI","GROQ"],"topic":["GEMINI","CLOUDFLARE"]}'),
            (True, '{"topic":["GROQ","GEMINI"]}'),
            (True, '{"topic":["GEMINI","GROQ","CLOUDFLARE"]}'),
            (True, '{broken'),
        ):
            with self.subTest(master=master, eligibility=eligibility), ExitStack() as stack:
                stack.enter_context(override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=master,
                    AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY=eligibility))
                def mock(target, **kwargs):
                    return stack.enter_context(patch(target, **kwargs))

                topic = mock("assessments.ai_question_drafts.generate_with_gemini",
                             return_value=(VALID_BATCH["drafts"], None))
                document = mock("assessments.document_question_drafts.generate_validated_batch_with_gemini",
                                return_value=(VALID_BATCH["drafts"], None))
                coordinator = mock("assessments.ai_question_drafts.generate_question_batch")
                typed_calls = []

                async def typed(adapter, **kwargs):
                    typed_calls.append(adapter.config.provider)
                    return json.dumps({"drafts": [draft("TRUE_FALSE")]})

                stack.enter_context(patch.object(QuestionProviderAdapter, "generate", typed))
                typed_coordinator = mock("assessments.question_generation.generate_validated_content",
                                         side_effect=AssertionError("Unexpected coordinator"))
                mock("assessments.recommendations.build_generation_input", return_value={})
                recommendation = mock("assessments.recommendations.generate_with_gemini",
                                      return_value={"summary": "synthetic"})
                answer = SimpleNamespace()
                mock("assessments.essay_grading_suggestions._pending_essay_context",
                     return_value=(None, answer, ()))
                mock("assessments.essay_grading_suggestions._context_signature", return_value="unchanged")
                legacy_essay = mock("assessments.essay_grading_suggestions._generate_legacy_suggestion",
                                    return_value={"suggested_total": 1})
                if not (master and eligibility == pilot):
                    self.assertEqual(generate_question_drafts(**TOPIC, teacher_id=7)[1], "GEMINI")
                    topic.assert_called_once()
                self.assertEqual(generate_document_question_draft_batch(
                    DOCUMENT, **DOCUMENT_OPTIONS).source, Provider.GEMINI)
                typed_doc = SimpleNamespace(text=SOURCE, segments=[])
                self.assertEqual(generate_document_question_draft_batch(
                    typed_doc, **DOCUMENT_OPTIONS, question_type="TRUE_FALSE").source, Provider.GEMINI)
                self.assertEqual(typed_calls, [Provider.GEMINI])
                self.assertEqual(recommendations.generate_recommendation_content(object())[1], "GEMINI")
                self.assertEqual(essay.suggest_essay_rubric_grading(1, 2, 3, object()),
                                 {"suggested_total": 1})
                document.assert_called_once()
                recommendation.assert_called_once()
                legacy_essay.assert_called_once()
                coordinator.assert_not_called()
                typed_coordinator.assert_not_called()

    def test_allowlist_rejects_entire_invalid_configuration(self):
        self.assertFalse(safeguards.topic_pilot_enabled(7))  # Default empty.
        for raw in ("", "[]", "{}", "[7,", "[7,7]", '[7,"8"]', "[7,8.0]", "[7,true]",
                    "[7,0]", "[7,-1]", "[7,9223372036854775808]",
                    json.dumps(list(range(1, 130))), "[7]" + " " * 4096):
            with self.subTest(raw=raw[:30]), override_settings(AI_TOPIC_PILOT_TEACHER_IDS=raw):
                self.assertFalse(safeguards.topic_pilot_enabled(7))
        with override_settings(AI_TOPIC_PILOT_TEACHER_IDS="[7]"):
            self.assertTrue(safeguards.topic_pilot_enabled(7))
            self.assertFalse(safeguards.topic_pilot_enabled(None))
            self.assertFalse(safeguards.topic_pilot_enabled(8))

    @override_settings(AI_TOPIC_PILOT_TEACHER_IDS="[7]")
    def test_coordinator_without_identity_does_not_dispatch(self):
        from .question_generation import GenerationRequest, QuestionGenerationUnavailable, generate_question_batch

        with patch.object(QuestionProviderAdapter, "generate") as adapter:
            with self.assertRaises(QuestionGenerationUnavailable):
                asyncio.run(generate_question_batch(GenerationRequest("Synthetic topic", 1)))
        adapter.assert_not_called()


@override_settings(**CONFIG)
@mock_topic_pilot_policy()
class GenerationServiceIntegrationTests(SimpleTestCase):
    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_optional_thinking_level_flows_through_topic_and_document_services(self):
        payload = {"drafts": [{**VALID_BATCH["drafts"][0], "thinking_level": "apply"}]}
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(payload))):
            self.assertEqual(generate_question_drafts(**TOPIC)[0][0]["thinking_level"], "apply")
            self.assertEqual(generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS).drafts[0]["thinking_level"], "apply")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_disabled_preserves_topic_and_document_legacy_paths(self):
        with patch("assessments.ai_question_drafts.generate_with_gemini", return_value=(VALID_BATCH["drafts"], None)) as topic:
            with patch("assessments.document_question_drafts.generate_validated_batch_with_gemini", return_value=(VALID_BATCH["drafts"], None)) as document:
                with patch("assessments.ai_question_drafts.generate_question_batch", new_callable=AsyncMock) as coordinator:
                    self.assertEqual(generate_question_drafts(**TOPIC)[1], "GEMINI")
                    self.assertEqual(generate_document_question_drafts(DOCUMENT, **DOCUMENT_OPTIONS), VALID_BATCH["drafts"])
        topic.assert_called_once()
        document.assert_called_once()
        coordinator.assert_not_called()

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_disabled_topic_still_returns_truthful_templates(self):
        with patch("assessments.ai_question_drafts.generate_with_gemini", return_value=(None, "provider_request_failed")):
            drafts, source, reason = generate_question_drafts(**TOPIC)
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(reason, "provider_request_failed")
        self.assertEqual(len(drafts), 1)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_each_provider_can_succeed_using_existing_prompts(self):
        for index, source in enumerate(("GEMINI", "GROQ", "CLOUDFLARE")):
            for mode in ("topic", "document"):
                attempts = [ProviderFailure(FailureReason.TIMEOUT) for _ in range(index)]
                attempts.append(json.dumps(VALID_BATCH))
                call = AsyncMock(side_effect=attempts)
                with self.subTest(source=source, mode=mode), patch.object(QuestionProviderAdapter, "generate", call):
                    if mode == "topic":
                        drafts, actual_source, reason = generate_question_drafts(**TOPIC)
                        self.assertIsNone(reason)
                        expected_prompt = build_generation_prompt(**TOPIC)
                    else:
                        batch = generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
                        drafts, actual_source = batch.drafts, batch.source.value
                        expected_prompt = build_document_generation_prompt(source_context=DOCUMENT.text, **DOCUMENT_OPTIONS)
                    self.assertEqual(actual_source, source)
                    self.assertEqual(drafts, VALID_BATCH["drafts"])
                    self.assertEqual(call.await_count, index + 1)
                    self.assertTrue(all(args.kwargs["prompt"] == expected_prompt for args in call.call_args_list))

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_topic_exhaustion_uses_templates_but_document_never_does(self):
        for reason, expected in ((FailureReason.NETWORK, "provider_request_failed"), (FailureReason.INVALID_SCHEMA, "provider_invalid_schema")):
            with self.subTest(reason=reason), patch.object(QuestionProviderAdapter, "generate", AsyncMock(side_effect=ProviderFailure(reason))):
                self.assertEqual(generate_question_drafts(**TOPIC)[1:], ("RULE_BASED", expected))
                with patch("assessments.ai_question_drafts.generate_rule_based") as fallback:
                    with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
                        generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
                    fallback.assert_not_called()
                    self.assertEqual(raised.exception.reason, expected)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_invalid_json_and_schema_are_rejected_before_backup_success(self):
        call = AsyncMock(side_effect=["private malformed JSON", '{"drafts":[]}', json.dumps(VALID_BATCH)])
        with patch.object(QuestionProviderAdapter, "generate", call):
            self.assertEqual(generate_question_drafts(**TOPIC)[1], "CLOUDFLARE")
        self.assertEqual(call.await_count, 3)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, GEMINI_API_KEY="", GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="")
    def test_unconfigured_exhaustion_has_safe_legacy_category(self):
        self.assertEqual(generate_question_drafts(**TOPIC)[1:], ("RULE_BASED", "provider_not_configured"))
        with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
            generate_document_question_drafts(DOCUMENT, **DOCUMENT_OPTIONS)
        self.assertEqual(raised.exception.reason, "provider_not_configured")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_overall_deadline_maps_to_safe_unavailable_contract(self):
        failure = QuestionGenerationUnavailable(
            [AttemptFailure(Provider.GEMINI, FailureReason.INVALID_JSON)],
            deadline_exhausted=True,
        )
        with patch("assessments.ai_question_drafts.generate_question_batch", AsyncMock(side_effect=failure)):
            self.assertEqual(generate_question_drafts(**TOPIC)[1:], ("RULE_BASED", "provider_request_failed"))
            with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
                generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
            self.assertEqual(raised.exception.reason, "provider_request_failed")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    def test_application_errors_never_become_template_or_provider_failover(self):
        for error in (PermissionDenied("private"), ValidationError("private")):
            call = AsyncMock(side_effect=error)
            with self.subTest(error=type(error).__name__), patch.object(QuestionProviderAdapter, "generate", call):
                with self.assertRaises(type(error)):
                    generate_question_drafts(**TOPIC)
                call.assert_awaited_once()

    def test_response_serializer_only_accepts_known_sources(self):
        for source in ("GEMINI", "GROQ", "CEREBRAS", "RULE_BASED"):
            self.assertTrue(AiQuestionDraftGenerateResponseSerializer(data={"source": source, "fallback_reason": None, "drafts": []}).is_valid())
        self.assertFalse(AiQuestionDraftGenerateResponseSerializer(data={"source": "UNKNOWN", "fallback_reason": None, "drafts": []}).is_valid())


@override_settings(
    **{**CONFIG, "AI_QUESTION_MULTI_PROVIDER_ENABLED": True,
       "AI_QUESTION_GENERATION_DEADLINE_SECONDS": 0.05,
       "AI_QUESTION_GEMINI_TIMEOUT_SECONDS": 0.05},
)
@mock_topic_pilot_policy()
class SynchronousDNSTimeoutTests(SimpleTestCase):
    @contextmanager
    def blocked_dns(self):
        """Real HTTP transport, only OS resolution blocked; no live network.

        The old async_to_sync bridge cannot return until release is set:
        asyncio.run's default-executor shutdown joins its blocked DNS thread.
        Always release and join both caller and resolver threads, even on failure.
        """
        entered, release = threading.Event(), threading.Event()
        workers, callers, attempts = [], [], []
        lock = threading.Lock()
        real_transport = httpx.AsyncHTTPTransport
        real_request = QuestionProviderAdapter._request
        # Avoid platform certificate-file loading in this short-budget DNS test.
        # This is still the real transport, not MockTransport/an adapter mock.
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)

        def resolve(*args, **kwargs):
            with lock:
                workers.append(threading.current_thread())
            entered.set()
            release.wait(5)
            raise socket.gaierror(socket.EAI_AGAIN, "Offline DNS failure.")

        def request(adapter, *args, **kwargs):
            attempts.append(adapter.config.provider)
            return real_request(adapter, *args, **kwargs)

        def call(mode):
            done = threading.Event()
            outcome = {}

            def invoke():
                started = time.monotonic()
                try:
                    if mode == "topic":
                        outcome["result"] = generate_question_drafts(**TOPIC)
                    else:
                        outcome["result"] = generate_document_question_draft_batch(
                            DOCUMENT, **DOCUMENT_OPTIONS,
                        )
                except BaseException as exc:
                    outcome["error"] = exc
                finally:
                    outcome["elapsed"] = time.monotonic() - started
                    done.set()

            caller = threading.Thread(target=invoke)
            callers.append(caller)
            caller.start()
            return done, outcome

        with patch("socket.getaddrinfo", resolve), patch.object(
            QuestionProviderAdapter, "_request", request,
        ), patch(
            "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
            side_effect=lambda **kwargs: real_transport(
                verify=tls, retries=0, trust_env=False,
            ),
        ):
            try:
                yield SimpleNamespace(
                    entered=entered, release=release, workers=workers,
                    attempts=attempts, call=call,
                )
            finally:
                release.set()
                for caller in callers:
                    caller.join(2)
                for worker in workers:
                    worker.join(2)
                self.assertFalse(any(caller.is_alive() for caller in callers), "Generation caller leaked.")
                self.assertFalse(any(worker.is_alive() for worker in workers), "DNS worker leaked.")

    def assert_safe_outcome(self, mode, outcome):
        self.assertLess(outcome["elapsed"], 0.8)
        if mode == "topic":
            self.assertNotIn("error", outcome)
            self.assertEqual(outcome["result"][1:], ("RULE_BASED", "provider_request_failed"))
        else:
            self.assertIsInstance(outcome["error"], DocumentQuestionDraftGenerationError)
            self.assertEqual(outcome["error"].reason, "provider_request_failed")

    def assert_deadline_before_dns_release(self, mode):
        with self.blocked_dns() as dns:
            done, outcome = dns.call(mode)
            self.assertTrue(dns.entered.wait(1), "Real transport never reached DNS.")
            self.assertTrue(done.wait(0.8), "Caller waited for blocked DNS shutdown.")
            self.assertFalse(dns.release.is_set())
            self.assert_safe_outcome(mode, outcome)
            self.assertEqual(dns.attempts, [Provider.GEMINI])
        # DNS completion must never revive an abandoned provider/failover task.
        self.assertEqual(dns.attempts, [Provider.GEMINI])

    def test_topic_returns_truthful_fallback_before_blocked_dns_release(self):
        self.assert_deadline_before_dns_release("topic")

    def test_document_fails_safely_before_blocked_dns_release(self):
        self.assert_deadline_before_dns_release("document")

    def test_repeated_blocked_dns_has_bounded_workers_and_no_queue(self):
        with self.blocked_dns() as dns:
            for _ in range(runtime.MAX_DNS_RESOLVERS):
                done, outcome = dns.call("topic")
                self.assertTrue(done.wait(0.8))
                self.assert_safe_outcome("topic", outcome)
            self.assertEqual(len(dns.workers), runtime.MAX_DNS_RESOLVERS)
            self.assertTrue(all(worker.is_alive() and worker.daemon for worker in dns.workers))
            for mode in ("topic", "document") * 4:
                done, outcome = dns.call(mode)
                self.assertTrue(done.wait(0.8))
                self.assert_safe_outcome(mode, outcome)
                self.assertEqual(len(dns.workers), runtime.MAX_DNS_RESOLVERS)
            attempts_at_return = list(dns.attempts)
        self.assertEqual(dns.attempts, attempts_at_return)
        # Actual resolver completion restores capacity, not caller cancellation.
        with self.blocked_dns() as recovered:
            done, outcome = recovered.call("topic")
            self.assertTrue(recovered.entered.wait(1))
            self.assertTrue(done.wait(0.8))
            self.assert_safe_outcome("topic", outcome)

    def test_generation_admission_is_immediate_and_preserves_safe_outcomes(self):
        for _ in range(runtime.MAX_GENERATIONS):
            self.assertTrue(runtime._generation_slots.acquire(blocking=False))
        try:
            with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as provider:
                self.assertEqual(generate_question_drafts(**TOPIC)[1:], ("RULE_BASED", "provider_request_failed"))
                with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
                    generate_document_question_draft_batch(DOCUMENT, **DOCUMENT_OPTIONS)
                self.assertEqual(raised.exception.reason, "provider_request_failed")
                provider.assert_not_called()
        finally:
            for _ in range(runtime.MAX_GENERATIONS):
                runtime._generation_slots.release()

    def test_private_loop_does_not_modify_unrelated_event_loops(self):
        loop = runtime._generation_loop()
        other = asyncio.new_event_loop()
        try:
            self.assertIs(loop.getaddrinfo, runtime._getaddrinfo)
            self.assertIsNot(other.getaddrinfo, runtime._getaddrinfo)
        finally:
            loop.close()
            other.close()

    def test_normal_dns_returns_addresses_without_default_executor(self):
        addresses = [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("127.0.0.1", 443))]
        loops = []

        async def resolve(_request):
            loop = asyncio.get_running_loop()
            loops.append(loop)
            with patch.object(loop, "run_in_executor", side_effect=AssertionError("Default executor used.")):
                return await loop.getaddrinfo(
                    "offline.invalid", 443, family=socket.AF_INET,
                    type=socket.SOCK_STREAM, proto=6, flags=socket.AI_ADDRCONFIG,
                )

        with patch("socket.getaddrinfo", return_value=addresses) as resolver:
            self.assertEqual(runtime.run_generation_sync(resolve, None), addresses)
        resolver.assert_called_once_with(
            "offline.invalid", 443, family=socket.AF_INET,
            type=socket.SOCK_STREAM, proto=6, flags=socket.AI_ADDRCONFIG,
        )
        self.assertTrue(loops[0].is_closed())


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, **CONFIG)
class GenerationAPIIntegrationTests(APITestCase):
    def setUp(self):
        patcher = patch.object(safeguards, "_state", safeguards.LocalSafeguards())
        patcher.start()
        self.addCleanup(patcher.stop)

    @classmethod
    def setUpTestData(cls):
        users = get_user_model()
        cls.teacher = users.objects.create_user(username="integration-teacher", role="TEACHER")
        cls.other = users.objects.create_user(username="integration-other", role="TEACHER")
        cls.student = users.objects.create_user(username="integration-student", role="STUDENT")
        cls.parent = users.objects.create_user(username="integration-parent", role="PARENT")
        cls.admin = users.objects.create_user(username="integration-admin", role="ADMIN")
        cls.skill = Skill.objects.create(name="Cells")
        cls.framework = CurriculumFramework.objects.create(code="INTEGRATION", name="Integration")
        cls.subject = Subject.objects.create(name="Science")
        cls.grade = GradeLevel.objects.create(name="Grade 7", position=1)
        cls.offering = CurriculumSubject.objects.create(framework=cls.framework, subject=cls.subject, grade_level=cls.grade)
        cls.skill.curriculum_subjects.add(cls.offering)
        cls.incompatible = Skill.objects.create(name="Incompatible")
        cls.assessment = Assessment.objects.create(created_by=cls.teacher, title="Draft", subject="Science", curriculum_subject=cls.offering)

    def request(self, mode, *, assessment=None, skill=None, invalid=False, question_type=None):
        target = assessment or self.assessment
        kind = "generate" if mode == "topic" else "generate-from-document"
        url = reverse(f"assessments:ai-question-draft-{kind}", kwargs={"assessment_id": target.pk})
        if mode == "topic":
            payload = {"topic": "Cells", "skill_id": (skill or self.skill).pk, "difficulty": "medium", "count": 1}
            if invalid:
                payload["count"] = 4
            return self.client.post(url, payload, format="json")
        payload = {"file": _upload(), "skill_id": str((skill or self.skill).pk), "difficulty": "medium", "count": "4" if invalid else "1"}
        if question_type is not None:
            payload["question_type"] = question_type
        return self.client.post(url, payload, format="multipart")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}',
                       AI_QUESTION_REQUESTS_PER_WINDOW=3)
    def test_restricted_topic_pilot_dispatch_and_legacy_routing(self):
        own_draft = Assessment.objects.create(created_by=self.other, title="Other draft",
                                               subject="Science", curriculum_subject=self.offering)
        with override_settings(AI_TOPIC_PILOT_TEACHER_IDS=json.dumps([self.teacher.pk])):
            self.client.force_authenticate(self.teacher)
            for failures, source, expected in (
                (0, "GEMINI", ["GEMINI"]), (1, "GROQ", ["GEMINI", "GROQ"]),
                (2, "RULE_BASED", ["GEMINI", "GROQ"]),
            ):
                calls = []

                async def generate(adapter, **kwargs):
                    calls.append(adapter.config.provider.value)
                    if len(calls) <= failures:
                        raise ProviderFailure(FailureReason.TIMEOUT)
                    return json.dumps(VALID_BATCH)

                with self.subTest(source=source), patch.object(QuestionProviderAdapter, "generate", generate):
                    response = self.request("topic")
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.data["source"], source)
                    self.assertEqual(response.data["fallback_reason"],
                                     "provider_request_failed" if failures == 2 else None)
                    self.assertEqual(calls, expected)
            self.client.force_authenticate(self.other)
            with patch("assessments.ai_question_drafts.generate_with_gemini",
                       return_value=(None, "provider_request_failed")) as legacy, patch.object(
                QuestionProviderAdapter, "generate",
            ) as adapter:
                for _ in range(4):
                    response = self.request("topic", assessment=own_draft)
                    self.assertEqual((response.status_code, response.data["source"]), (200, "RULE_BASED"))
                self.assertEqual(legacy.call_count, 4)
                adapter.assert_not_called()
            self.teacher.is_active = False
            self.client.force_authenticate(self.teacher)
            with patch("assessments.views.generate_question_drafts") as generate:
                self.assertEqual(self.request("topic").status_code, 403)
                generate.assert_not_called()
            self.assertEqual(Question.objects.count(), 0)

    @mock_topic_pilot_policy()
    def test_each_source_reaches_authorized_api_without_persistence(self):
        self.client.force_authenticate(self.teacher)
        for index, source in enumerate(("GEMINI", "GROQ", "CLOUDFLARE")):
            for mode in ("topic", "document"):
                call = AsyncMock(side_effect=[ProviderFailure(FailureReason.TIMEOUT)] * index + [json.dumps(VALID_BATCH)])
                with self.subTest(source=source, mode=mode), patch.object(QuestionProviderAdapter, "generate", call):
                    result = self.request(mode)
                    self.assertEqual(result.status_code, 200)
                    self.assertEqual(result.data["source"], source)
                    self.assertIsNone(result.data["fallback_reason"])
                    self.assertEqual(set(result.data), {"source", "fallback_reason", "drafts"})
                    self.assertEqual(result.data["drafts"][0]["skill"]["id"], self.skill.pk)
                    self.assertEqual(call.await_count, index + 1)
                    self.assertEqual(Question.objects.count(), 0)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}')
    def test_typed_document_uses_legacy_gemini_during_topic_pilot(self):
        from .test_document_typed_drafts import draft

        self.client.force_authenticate(self.teacher)
        calls = []

        async def generate(adapter, **kwargs):
            calls.append(adapter.config.provider)
            self.assertEqual(adapter.config.provider, Provider.GEMINI)
            candidate = draft("TRUE_FALSE")
            candidate["prompt"] = "Photosynthesis uses light energy to make glucose."
            candidate["source_quote"] = candidate["prompt"]
            return json.dumps({"drafts": [candidate]})

        with patch.object(QuestionProviderAdapter, "generate", generate), patch(
            "assessments.question_generation.generate_validated_content",
            side_effect=AssertionError("Typed documents must bypass the coordinator"),
        ) as coordinator:
            result = self.request("document", question_type="TRUE_FALSE")
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["source"], "GEMINI")
        self.assertEqual(calls, [Provider.GEMINI])
        coordinator.assert_not_called()

    @override_settings(DEBUG=False)
    @mock_topic_pilot_policy()
    def test_dns_worker_start_failure_has_safe_json_contracts_and_recovers(self):
        self.client.force_authenticate(self.teacher)
        for mode in ("topic", "document"):
            with self.subTest(mode=mode), _failing_dns_worker_start() as failure:
                result = self.request(mode)
                self.assertEqual(result.status_code, 200 if mode == "topic" else 503)
                self.assertTrue(result["Content-Type"].startswith("application/json"))
                payload = result.json()
                if mode == "topic":
                    self.assertEqual(payload["source"], "RULE_BASED")
                    self.assertEqual(payload["fallback_reason"], "provider_request_failed")
                    self.assertEqual(len(payload["drafts"]), 1)
                else:
                    self.assertEqual(payload, {
                        "code": "ai_draft.generation_unavailable",
                        "detail": "Question generation is temporarily unavailable. Please try again.",
                    })
                self.assertNotIn("can't start new thread", result.content.decode())
                self.assertNotIn("Traceback", result.content.decode())
                self.assertEqual(failure.attempts, [Provider.GEMINI])
                self.assertEqual(len(failure.starts), 1)
                failure.dns.assert_not_called()
            _assert_generation_capacity_available(self)
            with patch(
                "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
                return_value=httpx.MockTransport(lambda request: response(envelope(Provider.GEMINI))),
            ):
                recovered = self.request(mode)
            self.assertEqual(recovered.status_code, 200)
            self.assertEqual(recovered.json()["source"], "GEMINI")
            self.assertEqual(Question.objects.count(), 0)

    def test_all_authorization_input_and_skill_failures_precede_any_provider(self):
        self.enterContext(override_settings(
            AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}',
            AI_TOPIC_PILOT_TEACHER_IDS=json.dumps([self.teacher.pk]),
        ))
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as provider:
            for mode in ("topic", "document"):
                for user, expected in ((None, 401), (self.student, 403), (self.parent, 403), (self.admin, 403), (self.other, 404)):
                    self.client.force_authenticate(user)
                    self.assertEqual(self.request(mode).status_code, expected)
                self.client.force_authenticate(self.teacher)
                self.assertEqual(self.request(mode, invalid=True).status_code, 400)
                self.assertEqual(self.request(mode, skill=self.incompatible).status_code, 400)
                for state in (Assessment.Status.PUBLISHED, Assessment.Status.CLOSED, Assessment.Status.ARCHIVED):
                    target = Assessment.objects.create(created_by=self.teacher, title="Not a draft", subject="Science", status=state)
                    self.assertEqual(self.request(mode, assessment=target).status_code, 404)
            provider.assert_not_called()

    @mock_topic_pilot_policy()
    def test_exhaustion_preserves_topic_fallback_and_safe_document_errors(self):
        self.client.force_authenticate(self.teacher)
        for raw, status, code in (("private malformed response", 502, "document_generation.invalid_response"), (ProviderFailure(FailureReason.TIMEOUT), 503, "ai_draft.generation_unavailable")):
            provider = AsyncMock(side_effect=raw) if isinstance(raw, Exception) else AsyncMock(return_value=raw)
            with self.subTest(status=status), patch.object(QuestionProviderAdapter, "generate", provider):
                topic = self.request("topic")
                self.assertEqual(topic.status_code, 200)
                self.assertEqual(topic.data["source"], "RULE_BASED")
                document = self.request("document")
                self.assertEqual(document.status_code, status)
                self.assertEqual(document.data["code"], code)
                self.assertEqual(set(document.data), {"code", "detail"})
                self.assertNotIn("private", str(document.data))
                self.assertEqual(Question.objects.count(), 0)
