"""Question-draft generation service boundary.

Mirrors ``recommendations.py``'s Gemini/rule-based-fallback contract for a
structurally different, ephemeral artifact: multiple-choice question drafts
that a teacher reviews before any database write occurs. Deliberately a
separate module rather than an extension of ``recommendations.py``: this
never reads a submission, an answer, a score, or any student data at all —
only teacher-supplied topic/skill/difficulty input.
"""

import json
import logging
import re

from django.conf import settings

from .ai_question_draft_content import AiQuestionDraftContentError
from .ai_question_draft_content import validate_question_draft
from .ai_question_draft_content import validate_question_draft_batch
from .legacy_ai_observations import LegacyPath, Outcome, observe, observe_unusable_sdk
from .question_generation import GenerationRequest
from .question_generation import QuestionGenerationUnavailable
from .question_generation import generate_question_batch
from .question_generation_providers import FailureReason
from .question_generation_runtime import GenerationCapacityUnavailable
from .question_generation_runtime import run_generation_sync
from .question_generation_safeguards import record as record_generation_usage
from . import question_generation_safeguards as safeguards

logger = logging.getLogger(__name__)

GEMINI_REQUEST_TIMEOUT_MS = 15_000

# Fixed, safe fallback-reason categories. Never derived from the provider's
# own exception message or raw response, so a fallback_reason can always be
# shown to a teacher without risk of leaking provider internals.
FALLBACK_REASON_NOT_CONFIGURED = "provider_not_configured"
FALLBACK_REASON_UNAVAILABLE = "provider_unavailable"
FALLBACK_REASON_REQUEST_FAILED = "provider_request_failed"
FALLBACK_REASON_EMPTY_RESPONSE = "provider_empty_response"
FALLBACK_REASON_INVALID_JSON = "provider_invalid_json"
FALLBACK_REASON_INVALID_SCHEMA = "provider_invalid_schema"

GEMINI_PROMPT_INSTRUCTIONS = (
    "You are an academic assistant helping a teacher draft multiple-choice "
    "questions for a classroom assessment. Using only the structured "
    "generation input below, write exactly {count} independent "
    "multiple-choice question draft(s). The selected skill_name is the primary "
    "learning objective for every question. Each question must require the "
    "learner to demonstrate that Skill, not merely mention its name. Use the "
    "topic only as supporting context: a broad topic must not override the "
    "selected Skill, and you must not silently substitute another Skill. "
    "Respect the requested learner_level, difficulty, and curriculum context "
    "when supplied. The explanation must describe how the question assesses "
    "the selected Skill and why the correct answer is correct. "
    "The prompt field must contain only the question stem, never answer choices "
    "or labeled A-D options. Put answer options only in the choices array "
    "and explanations only in the explanation field. "
    "Optionally suggest thinking_level as remember, understand, apply, analyze, evaluate, or create. "
    "Omit it when uncertain; it is editable Teacher guidance, not a verified classification. "
    "Each draft must have exactly four "
    "answer choices, exactly one of which is correct, and no two choices "
    "within the same draft may duplicate each other. Do not reference any "
    "student, teacher, or other real person, and do not include any "
    "identifying information. Respond with strict JSON and nothing else — "
    "no markdown code fences, no prose before or after — matching exactly "
    "this shape, allowing only thinking_level as an optional additional field: "
    '{{"drafts": [{{"prompt": "string", "explanation": "string", '
    '"choices": [{{"text": "string", "is_correct": true}}, '
    '{{"text": "string", "is_correct": false}}, '
    '{{"text": "string", "is_correct": false}}, '
    '{{"text": "string", "is_correct": false}}]}}]}}. '
    "Keep every prompt under 500 characters, every explanation under 400 "
    "characters, and every choice under 200 characters."
)


class AiQuestionDraftGenerationError(Exception):
    """Raised only if even the deterministic fallback cannot produce a
    valid batch. Never expected in practice — the fallback template is
    always schema-valid by construction — but this exists so a bug there
    can never surface as a raw, unsafe exception at the API boundary.
    """


def _provider_failure_diagnostic(exc):
    """Return a safe category and optional HTTP status for provider logs.

    Provider imports remain lazy so an unavailable SDK still follows the
    existing provider-unavailable fallback. Only trusted exception types and
    the SDK's numeric HTTP status are inspected; exception text and response
    details are deliberately ignored.
    """
    if isinstance(exc, TimeoutError):
        return "timeout", None

    try:
        import httpx
    except ImportError:  # pragma: no cover - google-genai installs httpx
        httpx = None

    if httpx is not None:
        if isinstance(exc, httpx.TimeoutException):
            return "timeout", None
        if isinstance(exc, httpx.TransportError):
            return "network", None

    try:
        from google.genai import errors as genai_errors
    except ImportError:  # pragma: no cover - handled by _gemini_client
        genai_errors = None

    if genai_errors is not None and isinstance(exc, genai_errors.APIError):
        status = (
            exc.code
            if type(exc.code) is int and 100 <= exc.code <= 599
            else None
        )
        if status in (401, 403):
            return "authentication", status
        if status == 400:
            return "invalid_request_or_model", status
        if status == 404:
            return "model_not_found", status
        if status == 429:
            return "rate_limited", status
        if status == 408:
            return "timeout", status
        if status is not None and 500 <= status <= 599:
            return "provider_server_error", status

    return "unexpected", None


def is_observable_sdk_failure(exc, *, category=None):
    if category is None:
        category, _ = _provider_failure_diagnostic(exc)
    if category != "invalid_request_or_model":
        return category != "unexpected"

    # The SDK keeps the decoded response in details. An ErrorInfo reason can
    # distinguish a rejected key from an otherwise ambiguous HTTP 400.
    payload = getattr(exc, "details", None)
    if not isinstance(payload, dict):
        return False
    error = payload.get("error", payload)
    details = error.get("details") if isinstance(error, dict) else None
    return isinstance(details, list) and any(
        isinstance(item, dict)
        and item.get("@type") == "type.googleapis.com/google.rpc.ErrorInfo"
        and item.get("domain") == "googleapis.com"
        and item.get("reason") == "API_KEY_INVALID"
        for item in details[:16]
    )


def _log_provider_request_failure(exc):
    category, status = _provider_failure_diagnostic(exc)
    if status is None:
        logger.warning(
            "ai_question_draft.provider_request_failed category=%s",
            category,
        )
        return
    logger.warning(
        "ai_question_draft.provider_request_failed category=%s status=%d",
        category,
        status,
    )


def skill_code_for(skill_name: str) -> str:
    """A short, non-numeric, display-safe label derived from a skill's name.

    The ``Skill`` model has no dedicated code field and this milestone may
    not add one (no migrations, no schema changes); this is a pure,
    non-persisted derivation used only for API/prompt display so a raw
    database id is never required or sent to the provider.
    """
    slug = re.sub(r"[^A-Za-z0-9]+", "_", skill_name.strip()).strip("_").upper()
    return (slug or "SKILL")[:40]


def build_generation_prompt(
    *, topic, learner_level, skill_name, skill_code, difficulty, count,
    curriculum_context=None,
):
    """The minimum, non-identifying structured input for question generation.

    Deliberately carries no database id of any kind (assessment, skill, or
    otherwise), no student data, and no teacher identity — only the
    already-validated topic/learner-level/difficulty text the teacher
    supplied, plus the chosen skill's name and a derived, non-numeric code.
    """
    instructions = GEMINI_PROMPT_INSTRUCTIONS.format(count=count)
    if curriculum_context:
        instructions += (
            " Align every generated question with the configured Subject, "
            "Grade Level, and compatible Skill in the curriculum context."
        )
    generation_input = {
        "topic": topic,
        "learner_level": learner_level or None,
        "skill_name": skill_name,
        "skill_code": skill_code,
        "difficulty": difficulty,
        "count": count,
    }
    if curriculum_context:
        generation_input["curriculum_context"] = curriculum_context
    return f"{instructions}\n\nGeneration input:\n{json.dumps(generation_input)}"


def _gemini_client():
    """Build a Gemini client, or ``(None, None)`` if not usable.

    Mirrors ``recommendations.py``'s ``_gemini_client`` exactly: a missing
    API key, a missing model name, and an unavailable/unimportable provider
    package are all treated identically as "not configured," which the
    caller must fall back from rather than error on. Deliberately
    duplicated rather than imported from ``recommendations.py`` so this
    module stays fully independent of the recommendation feature.
    """
    api_key = getattr(settings, "GEMINI_API_KEY", "") or ""
    model = getattr(settings, "GEMINI_MODEL", "") or ""
    if not api_key or not model:
        return None, None

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        logger.warning("ai_question_draft.provider_unavailable")
        return None, None

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=GEMINI_REQUEST_TIMEOUT_MS),
        )
    except Exception:  # noqa: BLE001 - any provider init failure means fall back
        logger.warning("ai_question_draft.provider_init_failed")
        return None, None
    return client, model


def generate_validated_batch_with_gemini(*, prompt, count):
    """Attempt one bounded Gemini request and strictly validate its batch.

    Returns ``(drafts, None)`` on success, or ``(None, failure_reason)`` on
    any failure — missing configuration, an unavailable provider package, a
    network/timeout/quota error, an empty response, malformed JSON, or a
    schema-validation failure. Callers decide whether fallback is appropriate;
    the document-grounded path deliberately fails instead. Never raises or logs
    the prompt, the topic, the API key, or the raw provider response; only a
    generic failure category is ever recorded.
    """
    client, model = _gemini_client()
    if client is None:
        observe_unusable_sdk(LegacyPath.MCQ_BATCH)
        return None, FALLBACK_REASON_NOT_CONFIGURED

    try:
        from google.genai import types

        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )
    except Exception as exc:  # noqa: BLE001 - every provider failure falls back
        _log_provider_request_failure(exc)
        if is_observable_sdk_failure(exc):
            observe(LegacyPath.MCQ_BATCH, Outcome.REQUEST_FAILED)
        return None, FALLBACK_REASON_REQUEST_FAILED

    raw_text = getattr(response, "text", None)
    if not raw_text:
        observe(LegacyPath.MCQ_BATCH, Outcome.INVALID_OUTPUT)
        logger.warning("ai_question_draft.provider_empty_response")
        return None, FALLBACK_REASON_EMPTY_RESPONSE

    try:
        parsed = json.loads(raw_text)
    except (TypeError, ValueError):
        observe(LegacyPath.MCQ_BATCH, Outcome.INVALID_OUTPUT)
        logger.warning("ai_question_draft.provider_invalid_json")
        return None, FALLBACK_REASON_INVALID_JSON

    # A JSON MIME type or a schema hint given to the provider is never
    # trusted on its own; the shared validator is authoritative either way.
    # Any invalid draft in the batch discards the *entire* Gemini batch —
    # never a partial accept — so the caller always falls back in full.
    try:
        drafts = validate_question_draft_batch(parsed, expected_count=count)
    except AiQuestionDraftContentError:
        observe(LegacyPath.MCQ_BATCH, Outcome.INVALID_OUTPUT)
        logger.warning("ai_question_draft.provider_invalid_schema")
        return None, FALLBACK_REASON_INVALID_SCHEMA

    observe(LegacyPath.MCQ_BATCH, Outcome.VALIDATED)
    return drafts, None


def generate_with_gemini(
    *, topic, learner_level, skill_name, skill_code, difficulty, count,
    curriculum_context=None,
):
    """Generate a normal topic-based batch through the shared provider path."""
    prompt = build_generation_prompt(
        topic=topic,
        learner_level=learner_level,
        skill_name=skill_name,
        skill_code=skill_code,
        difficulty=difficulty,
        count=count,
        curriculum_context=curriculum_context,
    )
    return generate_validated_batch_with_gemini(prompt=prompt, count=count)


def generate_with_configured_providers(*, prompt, count, flow="topic", teacher_id=None):
    """Bridge the reviewed async coordinator into synchronous authoring services.

    Callers validate authorization/input first. Only provider exhaustion or
    bounded execution overload maps to safe categories; input, permission and
    programming errors are not swallowed or used to request another provider.
    """
    try:
        batch = run_generation_sync(generate_question_batch, GenerationRequest(prompt, count, flow, teacher_id))
    except GenerationCapacityUnavailable:
        return None, None, FALLBACK_REASON_REQUEST_FAILED
    except QuestionGenerationUnavailable as exc:
        if exc.deadline_exhausted:
            reason = FALLBACK_REASON_REQUEST_FAILED
        elif not exc.failures:
            reason = FALLBACK_REASON_NOT_CONFIGURED
        else:
            reason = {
                FailureReason.NOT_CONFIGURED: FALLBACK_REASON_NOT_CONFIGURED,
                FailureReason.INVALID_JSON: FALLBACK_REASON_INVALID_JSON,
                FailureReason.INVALID_SCHEMA: FALLBACK_REASON_INVALID_SCHEMA,
                FailureReason.INVALID_RESPONSE: FALLBACK_REASON_INVALID_SCHEMA,
                FailureReason.RESPONSE_TOO_LARGE: FALLBACK_REASON_INVALID_SCHEMA,
            }.get(exc.failures[-1].reason, FALLBACK_REASON_REQUEST_FAILED)
        return None, None, reason
    return batch.drafts, batch.source.value, None


_RULE_BASED_DISTRACTOR_TEMPLATES = (
    "A common misconception about {topic}.",
    "A partially correct but incomplete answer about {topic}.",
    "An unrelated statement about {topic}.",
)


def _rule_based_draft(*, topic, learner_level, skill_name, difficulty, index):
    level_phrase = f" for {learner_level} learners" if learner_level else ""
    prompt = (
        f"Question {index} ({difficulty} difficulty): Which statement best "
        f"demonstrates understanding of {skill_name} within the topic "
        f'"{topic}"{level_phrase}?'
    )
    explanation = (
        f"This is a template draft covering {skill_name} for \"{topic}\"; "
        "review and edit it before adding it to the assessment."
    )
    choices = [{"text": f"The correct application of {skill_name} to {topic}.", "is_correct": True}]
    choices.extend(
        {"text": template.format(topic=topic), "is_correct": False}
        for template in _RULE_BASED_DISTRACTOR_TEMPLATES
    )
    return {"prompt": prompt, "explanation": explanation, "choices": choices}


def generate_rule_based(*, topic, learner_level, skill_name, difficulty, count):
    """Public entry point for the deterministic fallback provider.

    Always produces exactly ``count`` drafts, each with exactly four unique
    choices and exactly one correct choice, and — like
    ``recommendations.generate_rule_based`` — is still passed through the
    same shared validator used for Gemini output, so a future template
    change can never silently drift out of the approved schema.
    """
    drafts = [
        _rule_based_draft(
            topic=topic,
            learner_level=learner_level,
            skill_name=skill_name,
            difficulty=difficulty,
            index=index,
        )
        for index in range(1, count + 1)
    ]
    return [validate_question_draft(draft) for draft in drafts]


def generate_question_drafts(
    *, topic, learner_level, skill_name, skill_code, difficulty, count,
    curriculum_context=None, teacher_id=None,
):
    """Generate ``count`` question drafts for one teacher-supplied topic/skill.

    Uses legacy Gemini by default, or the reviewed sequential coordinator
    when enabled. Provider exhaustion falls back to templates, never a
    partially accepted provider batch. Returns
    ``(drafts, source, fallback_reason)`` where ``source`` always honestly
    reflects which path produced the returned content and
    ``fallback_reason`` is ``None`` unless ``source`` is ``"RULE_BASED"``.
    """
    if safeguards.topic_pilot_enabled(teacher_id):
        prompt = build_generation_prompt(
            topic=topic, learner_level=learner_level, skill_name=skill_name,
            skill_code=skill_code, difficulty=difficulty, count=count,
            curriculum_context=curriculum_context,
        )
        drafts, source, fallback_reason = generate_with_configured_providers(
            prompt=prompt, count=count, teacher_id=teacher_id,
        )
    else:
        drafts, fallback_reason = generate_with_gemini(
            topic=topic,
            learner_level=learner_level,
            skill_name=skill_name,
            skill_code=skill_code,
            difficulty=difficulty,
            count=count,
            curriculum_context=curriculum_context,
        )
        source = "GEMINI"
    if drafts is not None:
        return drafts, source, None

    try:
        fallback_drafts = generate_rule_based(
            topic=topic,
            learner_level=learner_level,
            skill_name=skill_name,
            difficulty=difficulty,
            count=count,
        )
    except AiQuestionDraftContentError as exc:
        # The deterministic template is exercised by dedicated tests and is
        # always schema-valid; this is a last-resort safety net only, never
        # expected to trigger in practice.
        raise AiQuestionDraftGenerationError(str(exc)) from exc

    record_generation_usage("topic_template_fallbacks")
    return fallback_drafts, "RULE_BASED", fallback_reason
