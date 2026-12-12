"""Recommendation generation service boundary.

Deliberately separate from ``services.py``'s deterministic scoring
functions: this module only ever *reads* an authoritative submission's
score and skill breakdown (via ``compute_skill_breakdown``) to build
AI/rule-based recommendation text. It must never write to ``Submission``,
``StudentAnswer``, ``Question``, ``Choice``, ``QuestionSkill``, or
assignment ownership, and it never imports anything that would let it do so.
"""

import json
import logging

from django.conf import settings

from .ai_question_drafts import is_observable_sdk_failure
from .legacy_ai_observations import LegacyPath, Outcome, observe, observe_unusable_sdk
from .models import ResultRecommendation
from .recommendation_content import RecommendationContentError
from .recommendation_content import GeneratedRecommendationSafetyError
from .recommendation_content import validate_generated_recommendation_content
from .recommendation_content import validate_recommendation_content
from .services import _percentage_for
from .services import compute_skill_breakdown
from .question_generation import generate_validated_content, QuestionGenerationUnavailable
from .question_generation_providers import FailureReason, ProviderFailure
from .question_generation_runtime import run_generation_sync, GenerationCapacityUnavailable
from . import question_generation_safeguards as safeguards

logger = logging.getLogger(__name__)

GEMINI_REQUEST_TIMEOUT_MS = 15_000

GEMINI_PROMPT_INSTRUCTIONS = (
    "You are an academic assistant helping a teacher review one student's "
    "assessment result. Using only the structured result data below, write "
    "a short, cautious, encouraging academic recommendation about the "
    "assessed skills only. Ground observations in the supplied earned and "
    "possible points, percentages and skill-performance labels; preserve "
    "those values and labels. Describe performance on this assessment only. "
    "Do not infer broader understanding, mastery, consistency or progress "
    "without supplied evidence, or invent item-level evidence. "
    "Never infer how many assessment items or questions there were from "
    "earned or possible points; describe item counts only if explicitly supplied. "
    "Do not infer the number of attempts or assessment history. When "
    "positive skill evidence is insufficient, return strengths: [] rather "
    "than inventing student achievements. If no scored skill evidence is "
    "supplied, state that it is insufficient for skill-specific conclusions; "
    "do not treat missing evidence as failure. Recommend specific, constructive, "
    "actionable practice activities tied to the assessed skills, framed as "
    "next steps rather than achievements. Teacher review remains required. "
    "Do not diagnose, and do not make any claim "
    "about disability, medical conditions, behavior, motivation, or "
    "personality. Never describe the student as lazy, unintelligent, "
    "unmotivated, or incapable. Respond with strict JSON and nothing else, "
    "matching exactly this shape: "
    '{"summary": "string", "strengths": ["string", "..."], '
    '"focus_areas": ["string", "..."], '
    '"recommended_actions": ["string", "..."]}. '
    "\"strengths\" and \"focus_areas\" may hold zero to three items each; "
    "\"recommended_actions\" must hold one to three items. Keep every list "
    "item well under 200 characters and the summary under 400 characters."
)


def build_generation_input(submission):
    """The minimum anonymized structured input for recommendation generation.

    Deliberately carries no student name, username, email, ID, assignment
    ID, submission ID, or answer text — only the assessment's own title and
    subject, plus the already-computed, authoritative score and skill
    breakdown.
    """
    assessment = submission.assignment.assessment
    breakdown = compute_skill_breakdown(submission)
    return {
        "assessment": {
            "title": assessment.title,
            "subject": assessment.subject,
        },
        "overall_result": {
            "earned_points": submission.earned_points,
            "total_points": submission.total_points,
            "percentage": _percentage_for(
                submission.earned_points,
                submission.total_points,
            ),
        },
        "skills": [
            {
                "name": entry.skill_name,
                "earned_points": entry.earned,
                "possible_points": entry.possible,
                "percentage": entry.percentage,
                "level": entry.level,
            }
            for entry in breakdown
        ],
    }


def _rule_based_content(generation_input):
    """Build the deterministic, template-based recommendation content.

    Uses only the authoritative overall result and skill breakdown already
    present in ``generation_input``; identical input always produces
    identical output.
    """
    overall = generation_input["overall_result"]
    skills = generation_input["skills"]
    assessment_title = generation_input["assessment"]["title"]

    proficient = [skill["name"] for skill in skills if skill["level"] == "Proficient"]
    needs_work = [skill["name"] for skill in skills if skill["level"] != "Proficient"]

    summary = (
        f'On "{assessment_title}", the student earned '
        f"{overall['earned_points']} of {overall['total_points']} points "
        f"({overall['percentage']}%)."
    )

    strengths = [f"Assessment: {name} — Proficient." for name in proficient[:3]]
    focus_areas = [f"Needs more practice on {name}." for name in needs_work[:3]]

    if needs_work:
        recommended_actions = [
            f"Review {name} with targeted practice questions before the "
            "next assessment."
            for name in needs_work[:3]
        ]
    else:
        recommended_actions = [
            "Continue with the next assessment; consider slightly more "
            "challenging practice to maintain this level of performance."
        ]

    return {
        "summary": summary,
        "strengths": strengths,
        "focus_areas": focus_areas,
        "recommended_actions": recommended_actions,
    }


def generate_rule_based(generation_input):
    """Public entry point for the deterministic fallback provider.

    The template above is already schema-shaped and within every bound, but
    it is still passed through the one shared validator so a future template
    change can never silently drift out of the approved schema.
    """
    return validate_recommendation_content(_rule_based_content(generation_input))


def _gemini_client():
    """Build a Gemini client, or ``(None, None)`` if not usable.

    Treats a missing API key, a missing model name, and an unavailable/
    unimportable provider package identically: all three mean "not
    configured," which the caller must fall back from rather than error on.
    """
    api_key = getattr(settings, "GEMINI_API_KEY", "") or ""
    model = getattr(settings, "GEMINI_MODEL", "") or ""
    if not api_key or not model:
        return None, None

    try:
        from google import genai
        from google.genai import types
    except ImportError:
        logger.warning("recommendation.provider_unavailable")
        return None, None

    try:
        client = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=GEMINI_REQUEST_TIMEOUT_MS),
        )
    except Exception:  # noqa: BLE001 - any provider init failure means fall back
        logger.warning("recommendation.provider_init_failed")
        return None, None
    return client, model


def generate_with_gemini(generation_input):
    """Attempt exactly one bounded, non-retried Gemini request.

    Returns validated content on success, or ``None`` on *any* failure —
    missing configuration, an unavailable provider package, a network or
    timeout error, a quota/rate-limit error, an empty response, malformed
    JSON, or a schema-validation failure — so the caller always has one
    uniform "fall back" signal. Never raises. Never logs the prompt, the
    academic payload, the API key, or the raw provider response; only a
    generic failure category is ever recorded.
    """
    client, model = _gemini_client()
    if client is None:
        observe_unusable_sdk(LegacyPath.RECOMMENDATION)
        return None

    prompt = f"{GEMINI_PROMPT_INSTRUCTIONS}\n\nResult data:\n{json.dumps(generation_input)}"

    try:
        from google.genai import types

        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
            ),
        )
    except Exception as exc:  # noqa: BLE001 - network/timeout/quota/provider errors all fall back
        if is_observable_sdk_failure(exc):
            observe(LegacyPath.RECOMMENDATION, Outcome.REQUEST_FAILED)
        logger.warning("recommendation.provider_request_failed")
        return None

    raw_text = getattr(response, "text", None)
    if not raw_text:
        observe(LegacyPath.RECOMMENDATION, Outcome.INVALID_OUTPUT)
        logger.warning("recommendation.provider_empty_response")
        return None

    try:
        parsed = json.loads(raw_text)
    except (TypeError, ValueError):
        observe(LegacyPath.RECOMMENDATION, Outcome.INVALID_OUTPUT)
        logger.warning("recommendation.provider_invalid_json")
        return None

    # A JSON MIME type or a schema hint given to the provider is never
    # trusted on its own; the shared validator is authoritative either way.
    try:
        content = validate_generated_recommendation_content(parsed)
    except GeneratedRecommendationSafetyError:
        observe(LegacyPath.RECOMMENDATION, Outcome.INVALID_OUTPUT)
        logger.warning("recommendation.provider_unsafe_content")
        return None
    except RecommendationContentError:
        observe(LegacyPath.RECOMMENDATION, Outcome.INVALID_OUTPUT)
        logger.warning("recommendation.provider_invalid_schema")
        return None
    observe(LegacyPath.RECOMMENDATION, Outcome.VALIDATED)
    return content


def generate_recommendation_content(submission):
    """Generate recommendation content for one submission.

    With AI_QUESTION_MULTI_PROVIDER_ENABLED, share bounded sequential providers
    and process-local safeguards with question generation. Otherwise preserve
    the legacy Gemini path. Provider exhaustion uses deterministic templates.
    Returns
    ``(content, source)`` where ``source`` is a
    ``ResultRecommendation.Source`` value that always honestly reflects
    which path actually produced the returned content.
    """
    generation_input = build_generation_input(submission)

    if safeguards.enabled("recommendation"):
        # No assessment title, learner/parent identity, answers or request data.
        context = {key: generation_input[key] for key in ("overall_result", "skills")}
        prompt = f"{GEMINI_PROMPT_INSTRUCTIONS}\n\nResult data:\n{json.dumps(context)}"
        assessment = submission.assignment.assessment
        try:
            with safeguards.generation_request_guard(
                assessment.created_by_id, assessment.pk, "recommendation",
            ):
                try:
                    source, content = run_generation_sync(_generate_multi_provider, prompt)
                    return content, ResultRecommendation.Source(source.value)
                except (QuestionGenerationUnavailable, GenerationCapacityUnavailable):
                    pass  # Only known provider exhaustion/capacity uses templates.
        except safeguards.GenerationRequestRejected as exc:
            from rest_framework.exceptions import Throttled

            raise Throttled(
                wait=exc.retry_after,
                detail="Recommendation generation is busy. Please try again later.",
            ) from None
        return generate_rule_based(generation_input), ResultRecommendation.Source.RULE_BASED

    gemini_content = generate_with_gemini(generation_input)
    if gemini_content is not None:
        return gemini_content, ResultRecommendation.Source.GEMINI

    return (
        generate_rule_based(generation_input),
        ResultRecommendation.Source.RULE_BASED,
    )


async def _generate_multi_provider(prompt):
    def validate(candidate):
        try:
            return validate_generated_recommendation_content(candidate)
        except RecommendationContentError:
            raise ProviderFailure(FailureReason.INVALID_SCHEMA) from None

    return await generate_validated_content(prompt, validate, flow="recommendation")
