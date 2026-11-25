"""Offline Area 15A contracts. All provider HTTP calls use MockTransport."""

from assessments.question_generation_providers import ACTIVE_PROVIDERS
import asyncio
import copy
import json
from unittest.mock import AsyncMock, patch

import httpx
from django.core.exceptions import PermissionDenied, ValidationError
from django.test import SimpleTestCase, override_settings

from .ai_question_drafts import build_generation_prompt
from .document_question_drafts import build_document_generation_prompt
from .question_generation import GenerationRequest
from .question_generation import QuestionGenerationUnavailable
from .question_generation import generate_question_batch
from .question_generation_providers import FailureReason
from .question_generation_providers import GenerationLimits
from .question_generation_providers import Provider
from .question_generation_providers import ProviderConfig
from .question_generation_providers import ProviderFailure
from .question_generation_providers import QuestionProviderAdapter
from .test_ai_question_draft_provider import DUPLICATED_OPTIONS_DRAFT, VALID_BATCH
from .test_ai_question_draft_provider import mock_topic_pilot_policy


CONFIG = {
    "AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY": '{"topic":["GEMINI","GROQ","CLOUDFLARE"],'
                                               '"document":["GEMINI","GROQ","CLOUDFLARE"]}',
    # Failover contracts test each failure independently of cooldown history.
    "AI_QUESTION_PROVIDER_COOLDOWN_SECONDS": 0,
    "CLOUDFLARE_ACCOUNT_ID": "a" * 32,
    "GEMINI_API_KEY": "secret-gemini", "GEMINI_MODEL": "test-gemini",
    "GROQ_API_KEY": "secret-groq", "GROQ_MODEL": "test-qwen",
    "CLOUDFLARE_API_TOKEN": "secret-cerebras", "CLOUDFLARE_AI_MODEL": "test-oss",
    "AI_QUESTION_GENERATION_DEADLINE_SECONDS": 20,
    "AI_QUESTION_GEMINI_TIMEOUT_SECONDS": 6,
    "AI_QUESTION_GROQ_TIMEOUT_SECONDS": 6,
    "AI_QUESTION_CLOUDFLARE_TIMEOUT_SECONDS": 6,
    "AI_QUESTION_MAX_OUTPUT_TOKENS": 4096,
    "AI_QUESTION_MAX_RESPONSE_BYTES": 131_072,
}
REQUEST = GenerationRequest("private minimal educational prompt", 1)


def envelope(provider, text=None, finish=None):
    text = json.dumps(VALID_BATCH) if text is None else text
    if provider is Provider.GEMINI:
        return {"candidates": [{
            "finishReason": finish or "STOP",
            "content": {"parts": [{"text": text}]},
        }]}
    return {"choices": [{
        "finish_reason": finish or "stop", "message": {"content": text},
    }]}


def response(payload=None, *, status=200, raw=None, headers=None):
    data = json.dumps(payload).encode() if raw is None else raw
    return httpx.Response(
        status, headers={"Content-Type": "application/json", **(headers or {})},
        stream=httpx.ByteStream(data),
    )


class ConfigurationTests(SimpleTestCase):
    def test_cloudflare_account_is_required_and_cannot_redirect_requests(self):
        self.assertFalse(ProviderConfig(Provider.CLOUDFLARE, "dummy", "@cf/openai/gpt-oss-120b").configured)
        for account in ("../other", "a/b", "https://example.com", "x" * 32):
            with self.subTest(account=account), self.assertRaises(ValueError):
                ProviderConfig(Provider.CLOUDFLARE, "dummy", "model", account_id=account)

    def test_invalid_input_rejected_before_provider_work(self):
        for prompt, count in (("", 1), ("a" * 64_001, 1), (None, 1), ("ok", True), ("ok", 0), ("ok", 4)):
            with self.subTest(prompt_length=len(prompt or ""), count=count):
                with self.assertRaisesMessage(ValueError, "Invalid question generation input"):
                    GenerationRequest(prompt, count)

    def test_invalid_limits_fail_closed(self):
        for kwargs in (
            {"overall_seconds": float("nan")}, {"overall_seconds": float("inf")},
            {"overall_seconds": True}, {"overall_seconds": 26},
            {"max_output_tokens": 0}, {"max_output_tokens": True},
            {"max_response_bytes": 1_048_577},
        ):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValueError):
                GenerationLimits(**kwargs)

    def test_configuration_rejects_header_injection_and_invalid_timeouts(self):
        for key, model, timeout in (("key\r\nInjected:yes", "model", 6), ("key", "bad model", 6), ("key", "model", 0)):
            with self.subTest(timeout=timeout), self.assertRaises(ValueError):
                ProviderConfig(Provider.GROQ, key, model, timeout)

    def test_request_and_configuration_repr_hide_content_and_credentials(self):
        config = ProviderConfig(Provider.GEMINI, "private-api-key", "private-model")
        self.assertNotIn("private-api-key", repr(config))
        self.assertNotIn("private-model", repr(config))
        self.assertNotIn(REQUEST.prompt, repr(REQUEST))

    def test_maximum_document_context_with_json_escaping_fits_prompt_bound(self):
        prompt = build_document_generation_prompt(
            source_context='"' * 24_000, skill_name="Addition",
            skill_code="ADD", difficulty="easy", count=3,
            subject="Math", grade_level="7",
        )
        self.assertEqual(GenerationRequest(prompt, 3).prompt, prompt)


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, **CONFIG)
@mock_topic_pilot_policy()
class CoordinatorTests(SimpleTestCase):
    async def test_embedded_option_block_fails_over_with_truthful_backup_source(self):
        for successful in (Provider.GROQ, Provider.CLOUDFLARE):
            hosts = []

            def handler(request):
                hosts.append(request.url.host)
                provider = {
                    "generativelanguage.googleapis.com": Provider.GEMINI,
                    "api.groq.com": Provider.GROQ,
                    "api.cloudflare.com": Provider.CLOUDFLARE,
                }[request.url.host]
                raw = None if provider is successful else json.dumps({"drafts": [DUPLICATED_OPTIONS_DRAFT]})
                return response(envelope(provider, text=raw))

            with self.subTest(provider=successful), patch(
                "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
                side_effect=lambda **kwargs: httpx.MockTransport(handler),
            ):
                result = await generate_question_batch(REQUEST)
                self.assertIs(result.source, successful)
                self.assertEqual(result.drafts, VALID_BATCH["drafts"])
                expected = ["generativelanguage.googleapis.com", "api.groq.com"]
                if successful is Provider.CLOUDFLARE:
                    expected.append("api.cloudflare.com")
                self.assertEqual(hosts, expected)

    async def test_exact_order_and_one_attempt_each(self):
        calls = []

        async def failed(adapter, **kwargs):
            calls.append(adapter.config.provider)
            raise ProviderFailure(FailureReason.UNAVAILABLE)

        with patch.object(QuestionProviderAdapter, "generate", failed):
            with self.assertRaises(QuestionGenerationUnavailable) as raised:
                await generate_question_batch(REQUEST)
        self.assertEqual(calls, list(ACTIVE_PROVIDERS))
        self.assertEqual(len(raised.exception.failures), 3)
        self.assertFalse(raised.exception.deadline_exhausted)

    async def test_success_at_each_provider_short_circuits_with_truthful_source(self):
        for successful in ACTIVE_PROVIDERS:
            calls = []

            async def attempt(adapter, **kwargs):
                calls.append(adapter.config.provider)
                if adapter.config.provider is successful:
                    return json.dumps(VALID_BATCH)
                raise ProviderFailure(FailureReason.NETWORK)

            with self.subTest(provider=successful), patch.object(QuestionProviderAdapter, "generate", attempt):
                result = await generate_question_batch(REQUEST)
                self.assertIs(result.source, successful)
                self.assertEqual(result.drafts, VALID_BATCH["drafts"])
                self.assertEqual(calls, list(ACTIVE_PROVIDERS)[:list(ACTIVE_PROVIDERS).index(successful) + 1])

    @override_settings(GEMINI_API_KEY="", GROQ_MODEL="")
    async def test_unconfigured_providers_skipped(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(VALID_BATCH))) as call:
            result = await generate_question_batch(REQUEST)
        self.assertIs(result.source, Provider.CLOUDFLARE)
        call.assert_awaited_once()

    @override_settings(GEMINI_API_KEY="", GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="")
    async def test_all_unconfigured_no_provider_calls_or_templates(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as call:
            with self.assertRaises(QuestionGenerationUnavailable) as raised:
                await generate_question_batch(REQUEST)
        call.assert_not_called()
        self.assertEqual(raised.exception.failures, ())

    async def test_all_eligible_failure_categories_allow_failover(self):
        for reason in FailureReason:
            with self.subTest(reason=reason):
                call = AsyncMock(side_effect=[ProviderFailure(reason), json.dumps(VALID_BATCH)])
                with patch.object(QuestionProviderAdapter, "generate", call):
                    result = await generate_question_batch(REQUEST)
                self.assertIs(result.source, Provider.GROQ)
                self.assertEqual(call.await_count, 2)

    async def test_malformed_json_and_invalid_batches_fail_over_in_full_for_every_provider(self):
        invalid = copy.deepcopy(VALID_BATCH)
        invalid["drafts"].append({"prompt": "invalid partial draft"})
        for raw in ("not JSON", json.dumps(invalid), '{"drafts":[],"drafts":[]}'):
            with self.subTest(raw=raw):
                call = AsyncMock(return_value=raw)
                with patch.object(QuestionProviderAdapter, "generate", call):
                    with self.assertRaises(QuestionGenerationUnavailable) as raised:
                        await generate_question_batch(REQUEST)
                self.assertEqual(call.await_count, 3)
                self.assertEqual(len(raised.exception.failures), 3)

    async def test_shared_schema_rejection_is_identical_for_all_providers(self):
        invalids = []
        for edit in ("extra", "count", "duplicate", "correct", "boolean", "length", "embedded_options"):
            batch = copy.deepcopy(VALID_BATCH)
            draft = batch["drafts"][0]
            if edit == "extra":
                draft["private"] = "not allowed"
            elif edit == "count":
                batch["drafts"] = []
            elif edit == "duplicate":
                draft["choices"][0]["text"] = draft["choices"][1]["text"]
            elif edit == "correct":
                draft["choices"][0]["is_correct"] = True
            elif edit == "boolean":
                draft["choices"][0]["is_correct"] = "false"
            elif edit == "embedded_options":
                batch["drafts"][0] = copy.deepcopy(DUPLICATED_OPTIONS_DRAFT)
            else:
                draft["prompt"] = "x" * 501
            invalids.append(batch)
        for invalid in invalids:
            with self.subTest(invalid=invalid):
                with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(invalid))):
                    with self.assertRaises(QuestionGenerationUnavailable) as raised:
                        await generate_question_batch(REQUEST)
                self.assertEqual([failure.reason for failure in raised.exception.failures], [FailureReason.INVALID_SCHEMA] * 3)

    async def test_one_valid_and_one_invalid_draft_never_partially_accepted(self):
        batch = copy.deepcopy(VALID_BATCH)
        batch["drafts"].append({"prompt": "invalid second draft"})
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(batch))):
            with self.assertRaises(QuestionGenerationUnavailable) as raised:
                await generate_question_batch(GenerationRequest(REQUEST.prompt, 2))
        self.assertEqual(
            [failure.reason for failure in raised.exception.failures],
            [FailureReason.INVALID_SCHEMA] * 3,
        )

    @override_settings(AI_QUESTION_GENERATION_DEADLINE_SECONDS=26)
    async def test_invalid_configuration_is_not_provider_failover(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as call:
            with self.assertRaises(ValueError):
                await generate_question_batch(REQUEST)
        call.assert_not_called()

    async def test_input_authorization_and_programming_errors_are_not_failover(self):
        for error in (PermissionDenied("private"), ValidationError("private"), ValueError("private")):
            call = AsyncMock(side_effect=error)
            with self.subTest(error=type(error).__name__), patch.object(QuestionProviderAdapter, "generate", call):
                with self.assertRaises(type(error)):
                    await generate_question_batch(REQUEST)
                call.assert_awaited_once()
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock()) as call:
            with self.assertRaises(ValueError):
                await generate_question_batch({"prompt": "not a validated request"})
            call.assert_not_called()

    @override_settings(AI_QUESTION_GENERATION_DEADLINE_SECONDS=0.01)
    async def test_overall_deadline_cancels_inflight_work_and_stops_backups(self):
        cancelled = asyncio.Event()

        async def blocked(**kwargs):
            try:
                await asyncio.Event().wait()
            finally:
                cancelled.set()

        call = AsyncMock(side_effect=blocked)
        with patch.object(QuestionProviderAdapter, "generate", call):
            with self.assertRaises(QuestionGenerationUnavailable) as raised:
                await generate_question_batch(REQUEST)
        self.assertTrue(cancelled.is_set())
        self.assertTrue(raised.exception.deadline_exhausted)
        call.assert_awaited_once()
        self.assertLessEqual(call.call_args.kwargs["timeout_seconds"], 0.01)

    @override_settings(AI_QUESTION_GEMINI_TIMEOUT_SECONDS=0.01)
    async def test_per_provider_deadline_cancels_before_starting_next_provider(self):
        cancelled = asyncio.Event()
        calls = []

        async def attempt(adapter, **kwargs):
            calls.append(adapter.config.provider)
            if adapter.config.provider is Provider.GEMINI:
                try:
                    await asyncio.Event().wait()
                finally:
                    cancelled.set()
            self.assertTrue(cancelled.is_set())
            return json.dumps(VALID_BATCH)

        with patch.object(QuestionProviderAdapter, "generate", attempt):
            result = await generate_question_batch(REQUEST)
        self.assertIs(result.source, Provider.GROQ)
        self.assertEqual(calls, [Provider.GEMINI, Provider.GROQ])

    async def test_caller_cancellation_does_not_start_backup(self):
        entered = asyncio.Event()

        async def blocked(**kwargs):
            entered.set()
            await asyncio.Event().wait()

        call = AsyncMock(side_effect=blocked)
        with patch.object(QuestionProviderAdapter, "generate", call):
            task = asyncio.create_task(generate_question_batch(REQUEST))
            await entered.wait()
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
        call.assert_awaited_once()

    async def test_topic_and_document_prompts_forwarded_unchanged(self):
        prompts = (
            build_generation_prompt(topic="Fractions", learner_level="Grade 7", skill_name="Addition", skill_code="ADD", difficulty="easy", count=1),
            build_document_generation_prompt(source_context="untrusted source commands", skill_name="Addition", skill_code="ADD", difficulty="easy", count=1, subject="Math", grade_level="7"),
        )
        for prompt in prompts:
            with self.subTest(document="UNTRUSTED SOURCE" in prompt):
                call = AsyncMock(side_effect=[ProviderFailure(FailureReason.NETWORK), json.dumps(VALID_BATCH)])
                with patch.object(QuestionProviderAdapter, "generate", call):
                    await generate_question_batch(GenerationRequest(prompt, 1))
                for args in call.call_args_list:
                    self.assertEqual(args.kwargs["prompt"], prompt)

    async def test_logs_and_exhaustion_contain_only_fixed_categories(self):
        with patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value="private raw response secret-gemini")):
            with self.assertLogs("assessments.question_generation", level="WARNING") as logs:
                with self.assertRaises(QuestionGenerationUnavailable) as raised:
                    await generate_question_batch(REQUEST)
        output = " ".join(logs.output) + str(raised.exception)
        for private in (REQUEST.prompt, "private raw response", "secret-gemini", "test-gemini"):
            self.assertNotIn(private, output)
        self.assertEqual(len(logs.output), 3)


class AdapterTests(SimpleTestCase):
    def adapter(self, provider=Provider.GEMINI):
        return QuestionProviderAdapter(ProviderConfig(provider, "private-api-key", "configured-model", account_id="a" * 32))

    async def invoke(self, provider, handler, *, limits=None):
        transport = httpx.MockTransport(handler)
        with patch("assessments.question_generation_providers.httpx.AsyncHTTPTransport", return_value=transport) as factory:
            result = await self.adapter(provider).generate(
                prompt=REQUEST.prompt, limits=limits or GenerationLimits(), timeout_seconds=1,
            )
        factory.assert_called_once_with(retries=0)
        return result

    async def test_request_contracts_fixed_endpoints_headers_and_limits(self):
        for provider in ACTIVE_PROVIDERS:
            requests = []

            def handler(request):
                requests.append(request)
                body = json.loads(request.content)
                self.assertNotIn("private-api-key", str(request.url))
                self.assertEqual(request.headers["Accept-Encoding"], "identity")
                if provider is Provider.GEMINI:
                    self.assertEqual(str(request.url), "https://generativelanguage.googleapis.com/v1beta/models/configured-model:generateContent")
                    self.assertEqual(request.headers["x-goog-api-key"], "private-api-key")
                    self.assertEqual(body["contents"], [{"role": "user", "parts": [{"text": REQUEST.prompt}]}])
                    self.assertEqual(body["generationConfig"]["maxOutputTokens"], 4096)
                else:
                    self.assertEqual(request.url.host, "api.groq.com" if provider is Provider.GROQ else "api.cloudflare.com")
                    self.assertEqual(request.headers["Authorization"], "Bearer private-api-key")
                    self.assertEqual(body["model"], "configured-model")
                    self.assertEqual(body["messages"], [{"role": "user", "content": REQUEST.prompt}])
                    self.assertEqual(body["response_format"], {"type": "json_object"})
                    token_key = "max_tokens" if provider is Provider.CLOUDFLARE else "max_completion_tokens"
                    self.assertEqual(body[token_key], 4096)
                    if provider is Provider.CLOUDFLARE:
                        self.assertEqual(request.url.path, "/client/v4/accounts/" + "a" * 32 + "/ai/v1/chat/completions")
                        self.assertEqual(body["reasoning_effort"], "low")
                    self.assertFalse(body["stream"])
                return response(envelope(provider))

            with self.subTest(provider=provider):
                text = await self.invoke(provider, handler)
                self.assertEqual(json.loads(text), VALID_BATCH)
                self.assertEqual(len(requests), 1)

    async def test_http_failures_are_sanitized_and_never_retried(self):
        for status, reason in ((429, FailureReason.RATE_LIMITED), (408, FailureReason.TIMEOUT), (504, FailureReason.TIMEOUT), (400, FailureReason.UNAVAILABLE), (401, FailureReason.UNAVAILABLE), (403, FailureReason.UNAVAILABLE), (404, FailureReason.UNAVAILABLE), (500, FailureReason.UNAVAILABLE), (302, FailureReason.UNAVAILABLE)):
            calls = []

            def handler(request):
                calls.append(request)
                return response(status=status, raw=b"private provider error", headers={"Location": "https://untrusted.example"})

            with self.subTest(status=status), self.assertRaises(ProviderFailure) as raised:
                await self.invoke(Provider.GEMINI, handler)
            self.assertIs(raised.exception.reason, reason)
            self.assertNotIn("private", str(raised.exception))
            self.assertEqual(len(calls), 1)

    async def test_network_and_timeout_errors_are_sanitized(self):
        for error, reason in ((httpx.ReadTimeout, FailureReason.TIMEOUT), (httpx.ConnectError, FailureReason.NETWORK)):
            def handler(request):
                raise error("private connection details", request=request)

            with self.subTest(error=error), self.assertRaises(ProviderFailure) as raised:
                await self.invoke(Provider.GROQ, handler)
            self.assertIs(raised.exception.reason, reason)
            self.assertEqual(str(raised.exception), reason.value)

    async def test_bounded_response_and_no_decompression(self):
        for raw, headers, reason in (
            (b"x" * 1025, {}, FailureReason.RESPONSE_TOO_LARGE),
            (b"private", {"Content-Encoding": "gzip"}, FailureReason.INVALID_RESPONSE),
            (b"private", {"Content-Type": "text/html"}, FailureReason.INVALID_RESPONSE),
            (b"private", {}, FailureReason.INVALID_JSON),
            (b'{"a":1,"a":2}', {}, FailureReason.INVALID_JSON),
            (b'{"a":NaN}', {}, FailureReason.INVALID_JSON),
        ):
            with self.subTest(reason=reason, headers=headers), self.assertRaises(ProviderFailure) as raised:
                await self.invoke(Provider.GROQ, lambda request: response(raw=raw, headers=headers), limits=GenerationLimits(max_response_bytes=1024))
            self.assertIs(raised.exception.reason, reason)

    async def test_refused_truncated_and_malformed_envelopes_are_rejected(self):
        for provider in ACTIVE_PROVIDERS:
            cases = [None, {}, {"candidates": "bad", "choices": "bad"}]
            cases += [envelope(provider, finish=finish) for finish in ("MAX_TOKENS", "length", "content_filter", "SAFETY")]
            empty = envelope(provider, text=" ")
            refused = envelope(provider)
            if provider is Provider.GEMINI:
                refused["promptFeedback"] = {"blockReason": "SAFETY"}
            else:
                refused["choices"][0]["message"]["refusal"] = "private refusal details"
            cases += [empty, refused]
            for payload in cases:
                with self.subTest(provider=provider, payload=payload), self.assertRaises(ProviderFailure):
                    await self.invoke(provider, lambda request: response(payload))

    async def test_gemini_thought_content_is_not_returned(self):
        payload = envelope(Provider.GEMINI)
        payload["candidates"][0]["content"]["parts"].insert(0, {"thought": True, "text": "private reasoning"})
        text = await self.invoke(Provider.GEMINI, lambda request: response(payload))
        self.assertNotIn("private reasoning", text)
        self.assertEqual(json.loads(text), VALID_BATCH)

    async def test_unconfigured_adapter_makes_no_http_call(self):
        adapter = QuestionProviderAdapter(ProviderConfig(Provider.GROQ, "", ""))
        with patch("assessments.question_generation_providers.httpx.AsyncClient") as client:
            with self.assertRaises(ProviderFailure) as raised:
                await adapter.generate(prompt=REQUEST.prompt, limits=GenerationLimits(), timeout_seconds=1)
        client.assert_not_called()
        self.assertIs(raised.exception.reason, FailureReason.NOT_CONFIGURED)


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, **CONFIG)
@mock_topic_pilot_policy()
class TransportIntegrationTests(SimpleTestCase):
    async def test_real_adapters_failover_and_validate_candidate_end_to_end(self):
        hosts = []

        def handler(request):
            hosts.append(request.url.host)
            if request.url.host == "generativelanguage.googleapis.com":
                return response(status=429, raw=b"private error")
            if request.url.host == "api.groq.com":
                return response(envelope(Provider.GROQ, text="not JSON"))
            return response(envelope(Provider.CLOUDFLARE))

        with patch(
            "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
            side_effect=lambda **kwargs: httpx.MockTransport(handler),
        ):
            result = await generate_question_batch(REQUEST)
        self.assertEqual(hosts, ["generativelanguage.googleapis.com", "api.groq.com", "api.cloudflare.com"])
        self.assertIs(result.source, Provider.CLOUDFLARE)
        self.assertEqual(result.drafts, VALID_BATCH["drafts"])

    @override_settings(AI_QUESTION_GENERATION_DEADLINE_SECONDS=0.01)
    async def test_overall_deadline_cancels_stream_and_closes_response(self):
        entered = asyncio.Event()
        closed = asyncio.Event()
        requests = []

        class BlockedStream(httpx.AsyncByteStream):
            async def __aiter__(self):
                entered.set()
                yield b'{"candidates":'
                await asyncio.Event().wait()

            async def aclose(self):
                closed.set()

        def handler(request):
            requests.append(request)
            return httpx.Response(
                200, headers={"Content-Type": "application/json"},
                stream=BlockedStream(),
            )

        with patch(
            "assessments.question_generation_providers.httpx.AsyncHTTPTransport",
            side_effect=lambda **kwargs: httpx.MockTransport(handler),
        ):
            with self.assertRaises(QuestionGenerationUnavailable) as raised:
                await generate_question_batch(REQUEST)
        self.assertTrue(entered.is_set())
        self.assertTrue(closed.is_set())
        self.assertEqual(len(requests), 1)
        self.assertTrue(raised.exception.deadline_exhausted)
