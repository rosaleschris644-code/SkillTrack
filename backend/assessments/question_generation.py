"""Provider-independent MCQ coordinator, feature-gated by authoring services.

Call only AFTER authoritative Teacher/input/ownership/Skill/lifecycle checks.
Supply the existing topic or document prompt unchanged: this module never
fetches identities, grades, documents, or credentials from a request. Uploaded
material must already be approved for external processing; this is not a PII
redactor or a semantic grounding verifier. No template fallback or persistence.

Async to allow request-wide network cancellation. Synchronous authoring
services use a private loop with bounded DNS execution at their service
boundary only when AI_QUESTION_MULTI_PROVIDER_ENABLED is enabled server-side.
"""

from __future__ import annotations

import asyncio
import logging
from dataclasses import dataclass, field

from django.conf import settings

from .ai_question_draft_content import AiQuestionDraftContentError
from .ai_question_draft_content import validate_question_draft_batch
from .question_generation_providers import FailureReason
from .question_generation_providers import GenerationLimits
from .question_generation_providers import Provider
from .question_generation_providers import ProviderConfig
from .question_generation_providers import ProviderFailure
from .question_generation_providers import QuestionProviderAdapter
from .question_generation_providers import parse_provider_json
from . import question_generation_safeguards as safeguards


logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GenerationRequest:
    prompt: str = field(repr=False)
    count: int
    flow: str = "topic"
    teacher_id: int | None = field(default=None, repr=False)

    def __post_init__(self):
        if (
            not isinstance(self.prompt, str)
            or not self.prompt.strip()
            # Existing document prompts contain up to 24k source characters;
            # allow JSON escaping plus trusted instructions/context overhead.
            or len(self.prompt) > 64_000
            or type(self.count) is not int
            or not 1 <= self.count <= 3
        ):
            raise ValueError("Invalid question generation input.")


@dataclass(frozen=True)
class AttemptFailure:
    provider: Provider
    reason: FailureReason


@dataclass(frozen=True)
class GeneratedQuestionBatch:
    source: Provider
    drafts: list[dict] = field(repr=False)


class QuestionGenerationUnavailable(Exception):
    def __init__(self, failures, *, deadline_exhausted=False):
        self.failures = tuple(failures)
        self.deadline_exhausted = deadline_exhausted
        super().__init__("Question generation is temporarily unavailable.")


def provider_configuration(provider):
    return ProviderConfig(
            provider,
            getattr(settings, "CLOUDFLARE_API_TOKEN" if provider is Provider.CLOUDFLARE else f"{provider.value}_API_KEY", ""),
            getattr(settings, "CLOUDFLARE_AI_MODEL" if provider is Provider.CLOUDFLARE else f"{provider.value}_MODEL", ""),
            getattr(settings, f"AI_QUESTION_{provider.value}_TIMEOUT_SECONDS", 6),
            account_id=getattr(settings, "CLOUDFLARE_ACCOUNT_ID", "") if provider is Provider.CLOUDFLARE else "",
        )


def _configuration(flow, teacher_id):
    providers = safeguards.rollout_eligibility().get(flow, ())
    if flow == "topic" and not safeguards.topic_pilot_enabled(teacher_id):
        providers = ()
    configs = tuple(provider_configuration(provider) for provider in providers)
    limits = GenerationLimits(
        overall_seconds=getattr(settings, "AI_QUESTION_GENERATION_DEADLINE_SECONDS", 20),
        max_output_tokens=getattr(settings, "AI_QUESTION_MAX_OUTPUT_TOKENS", 4096),
        max_response_bytes=getattr(settings, "AI_QUESTION_MAX_RESPONSE_BYTES", 131_072),
    )
    return configs, limits


async def generate_question_batch(request: GenerationRequest) -> GeneratedQuestionBatch:
    """Try Gemini, Groq, Cloudflare once each, sequentially, within one budget.

    Only ProviderFailure and authoritative output-schema errors trigger failover.
    Caller validation/permission errors and programming errors propagate: they
    must never become an excuse to transmit data to another provider.
    Cancellation propagates and is never treated as a request for more work.
    """
    if not isinstance(request, GenerationRequest):
        raise ValueError("Invalid question generation input.")

    def validate(candidate):
        try:
            return validate_question_draft_batch(candidate, expected_count=request.count)
        except AiQuestionDraftContentError:
            raise ProviderFailure(FailureReason.INVALID_SCHEMA) from None

    source, drafts = await generate_validated_content(
        request.prompt, validate, flow=request.flow, teacher_id=request.teacher_id,
    )
    return GeneratedQuestionBatch(source=source, drafts=drafts)


async def generate_validated_content(prompt, validate, *, flow, teacher_id=None):
    """Shared bounded transport/failover; caller owns domain output validation.

    Validators translate only known untrusted-output errors to ProviderFailure.
    Input, permission, programming errors and cancellation propagate unchanged.
    """
    configs, limits = _configuration(flow, teacher_id)
    loop = asyncio.get_running_loop()
    deadline = loop.time() + limits.overall_seconds
    failures = []
    for config in configs:
        if not config.configured:
            continue
        if not safeguards.provider_available(config.provider):
            failures.append(AttemptFailure(config.provider, FailureReason.UNAVAILABLE))
            continue
        remaining = deadline - loop.time()
        if remaining <= 0:
            raise QuestionGenerationUnavailable(failures, deadline_exhausted=True)
        try:
            safeguards.record("attempts", config.provider)
            async with asyncio.timeout(min(config.timeout_seconds, remaining)):
                raw = await QuestionProviderAdapter(config).generate(
                    prompt=prompt, limits=limits,
                    timeout_seconds=min(config.timeout_seconds, remaining),
                )
            candidate = parse_provider_json(raw)
            content = validate(candidate)
            # Include parsing/validation in the acceptance deadline too.
            if loop.time() >= deadline:
                raise QuestionGenerationUnavailable(failures, deadline_exhausted=True)
            safeguards.record("validated_successes", config.provider)
            return config.provider, content
        except TimeoutError:
            reason = FailureReason.TIMEOUT
        except ProviderFailure as exc:
            reason = exc.reason
        failures.append(AttemptFailure(config.provider, reason))
        safeguards.provider_failed(config.provider, reason)
        logger.warning(
            "question_generation.provider_failed provider=%s reason=%s",
            config.provider.value, reason.value,
        )
    raise QuestionGenerationUnavailable(failures, deadline_exhausted=loop.time() >= deadline)
