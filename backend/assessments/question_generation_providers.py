"""Thin, bounded REST adapters for question drafts and recommendation text, not grades.

No models, users, database lookups, prompt rewriting, retries, tools, or uploads.
Only a prebuilt minimal-context prompt reaches a fixed HTTPS provider endpoint.
All returned text is still untrusted; the coordinator owns batch validation.
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass, field
from enum import Enum
from urllib.parse import quote

import httpx


class Provider(str, Enum):
    GEMINI = "GEMINI"
    GROQ = "GROQ"
    CEREBRAS = "CEREBRAS"
    CLOUDFLARE = "CLOUDFLARE"


ACTIVE_PROVIDERS = (Provider.GEMINI, Provider.GROQ, Provider.CLOUDFLARE)


class FailureReason(str, Enum):
    NOT_CONFIGURED = "not_configured"
    TIMEOUT = "timeout"
    NETWORK = "network"
    RATE_LIMITED = "rate_limited"
    UNAVAILABLE = "unavailable"
    INVALID_RESPONSE = "invalid_response"
    INVALID_JSON = "invalid_json"
    INVALID_SCHEMA = "invalid_schema"
    RESPONSE_TOO_LARGE = "response_too_large"


class ProviderFailure(Exception):
    """Only these fixed categories may trigger failover or enter logs."""

    def __init__(self, reason: FailureReason):
        if not isinstance(reason, FailureReason):
            raise ValueError("Invalid provider failure category.")
        self.reason = reason
        super().__init__(reason.value)


def bounded_number(value, *, minimum, maximum):
    if (
        type(value) not in (int, float)
        or not math.isfinite(value)
        or not minimum <= value <= maximum
    ):
        raise ValueError("Invalid question generation limit.")
    return value


@dataclass(frozen=True)
class ProviderConfig:
    provider: Provider
    api_key: str = field(repr=False)
    model: str = field(repr=False)
    timeout_seconds: float = 6
    account_id: str = field(default="", repr=False)

    def __post_init__(self):
        if not isinstance(self.provider, Provider):
            raise ValueError("Invalid question generation provider.")
        for value in (self.api_key, self.model):
            if not isinstance(value, str) or len(value) > 512 or any(
                ord(char) < 33 or ord(char) > 126 for char in value
            ):
                raise ValueError("Invalid question generation configuration.")
        bounded_number(self.timeout_seconds, minimum=0.01, maximum=30)
        if not isinstance(self.account_id, str) or (self.account_id and not re.fullmatch(r"[a-fA-F0-9]{32}", self.account_id)):
            raise ValueError("Invalid Cloudflare account configuration.")

    @property
    def configured(self):
        return bool(self.api_key and self.model and (
            self.provider is not Provider.CLOUDFLARE or self.account_id
        ))


@dataclass(frozen=True)
class GenerationLimits:
    overall_seconds: float = 20
    max_output_tokens: int = 4096
    max_response_bytes: int = 131_072

    def __post_init__(self):
        bounded_number(self.overall_seconds, minimum=0.01, maximum=25)
        for value, minimum, maximum in (
            (self.max_output_tokens, 256, 16_384),
            (self.max_response_bytes, 1024, 1_048_576),
        ):
            if type(value) is not int or not minimum <= value <= maximum:
                raise ValueError("Invalid question generation limit.")


def _unique_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Duplicate JSON key.")
        result[key] = value
    return result


def _invalid_constant(_value):
    raise ValueError("Nonstandard JSON constant.")


def parse_provider_json(value):
    try:
        return json.loads(
            value, object_pairs_hook=_unique_object, parse_constant=_invalid_constant,
        )
    except (ValueError, TypeError, RecursionError):
        raise ProviderFailure(FailureReason.INVALID_JSON) from None


def _candidate_text(payload, provider):
    if not isinstance(payload, dict):
        raise ProviderFailure(FailureReason.INVALID_RESPONSE)
    if provider is Provider.GEMINI:
        feedback = payload.get("promptFeedback")
        if feedback is not None and (
            not isinstance(feedback, dict) or feedback.get("blockReason")
        ):
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        candidates = payload.get("candidates")
        if not isinstance(candidates, list) or len(candidates) != 1:
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        candidate = candidates[0]
        if not isinstance(candidate, dict) or candidate.get("finishReason") != "STOP":
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        content = candidate.get("content")
        parts = content.get("parts") if isinstance(content, dict) else None
        if not isinstance(parts, list) or not parts:
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        text_parts = []
        for part in parts:
            if not isinstance(part, dict):
                raise ProviderFailure(FailureReason.INVALID_RESPONSE)
            if part.get("thought") is True:
                continue  # Never expose reasoning as a candidate.
            if (
                set(part) - {"text", "thought", "thoughtSignature"}
                or not isinstance(part.get("text"), str)
            ):
                raise ProviderFailure(FailureReason.INVALID_RESPONSE)
            text_parts.append(part["text"])
        text = "".join(text_parts)
    else:
        choices = payload.get("choices")
        if not isinstance(choices, list) or len(choices) != 1:
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        choice = choices[0]
        if not isinstance(choice, dict) or choice.get("finish_reason") != "stop":
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        message = choice.get("message")
        if (
            not isinstance(message, dict)
            or message.get("refusal")
            or message.get("tool_calls")
            or message.get("function_call")
        ):
            raise ProviderFailure(FailureReason.INVALID_RESPONSE)
        text = message.get("content")
    if not isinstance(text, str) or not text.strip():
        raise ProviderFailure(FailureReason.INVALID_RESPONSE)
    return text


@dataclass(frozen=True)
class QuestionProviderAdapter:
    config: ProviderConfig

    def _request(self, prompt, limits):
        config = self.config
        headers = {"Accept": "application/json", "Accept-Encoding": "identity"}
        if config.provider is Provider.GEMINI:
            # Model is a path component, never an arbitrary URL or credential query.
            model = config.model.removeprefix("models/")
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{quote(model, safe='')}:generateContent"
            )
            headers["x-goog-api-key"] = config.api_key
            body = {
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "maxOutputTokens": limits.max_output_tokens,
                    "candidateCount": 1,
                },
            }
        else:
            url = {
                Provider.GROQ: "https://api.groq.com/openai/v1/chat/completions",
                Provider.CEREBRAS: "https://api.cerebras.ai/v1/chat/completions",
                Provider.CLOUDFLARE: (
                    f"https://api.cloudflare.com/client/v4/accounts/{config.account_id}"
                    "/ai/v1/chat/completions"
                ),
            }[config.provider]
            headers["Authorization"] = f"Bearer {config.api_key}"
            body = {
                "model": config.model,
                "messages": [{"role": "user", "content": prompt}],
                "response_format": {"type": "json_object"},
                "max_completion_tokens": limits.max_output_tokens,
                "stream": False,
            }
            if config.provider is Provider.CLOUDFLARE:
                body["max_tokens"] = body.pop("max_completion_tokens")
                body["reasoning_effort"] = "low"
        return url, headers, body

    async def generate(self, *, prompt, limits, timeout_seconds):
        """Return raw candidate text; only known transport failures are caught.

        The coordinator's asyncio timeout bounds the whole operation, including
        connection setup and slow/trickling bodies, not just read inactivity.
        Redirects, proxy environment variables, and HTTP retries are disabled.
        """
        if not self.config.configured:
            raise ProviderFailure(FailureReason.NOT_CONFIGURED)
        url, headers, body = self._request(prompt, limits)
        try:
            async with httpx.AsyncClient(
                transport=httpx.AsyncHTTPTransport(retries=0),
                timeout=timeout_seconds,
                follow_redirects=False,
                trust_env=False,
            ) as client:
                async with client.stream(
                    "POST", url, headers=headers, json=body,
                ) as response:
                    if response.status_code == 429:
                        raise ProviderFailure(FailureReason.RATE_LIMITED)
                    if response.status_code in (408, 504):
                        raise ProviderFailure(FailureReason.TIMEOUT)
                    if response.status_code != 200:
                        raise ProviderFailure(FailureReason.UNAVAILABLE)
                    media_type = (
                        response.headers.get("content-type", "")
                        .split(";", 1)[0].strip().lower()
                    )
                    if media_type != "application/json" and not media_type.endswith("+json"):
                        raise ProviderFailure(FailureReason.INVALID_RESPONSE)
                    # Raw streaming plus identity encoding bounds memory even for
                    # malicious compressed responses; do not decompress a zip bomb.
                    if response.headers.get("content-encoding", "identity").lower() != "identity":
                        raise ProviderFailure(FailureReason.INVALID_RESPONSE)
                    raw = bytearray()
                    async for chunk in response.aiter_raw(chunk_size=8192):
                        if len(raw) + len(chunk) > limits.max_response_bytes:
                            raise ProviderFailure(FailureReason.RESPONSE_TOO_LARGE)
                        raw.extend(chunk)
        except httpx.TimeoutException:
            raise ProviderFailure(FailureReason.TIMEOUT) from None
        except httpx.TransportError:
            raise ProviderFailure(FailureReason.NETWORK) from None
        return _candidate_text(parse_provider_json(raw), self.config.provider)
