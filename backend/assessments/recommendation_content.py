"""Reusable validator for the ``ResultRecommendation`` content schema.

The same ``validate_recommendation_content`` function is the single place
that decides whether a ``generated_content``/``final_content`` payload is
well-formed. It is used for: Gemini output, the deterministic rule-based
fallback's own output, teacher-submitted API input (edit-and-approve), and
persisted-content serialization. Nothing else may accept or store content
that has not passed through here.
"""

import re

MAX_SUMMARY_LENGTH = 400
MAX_ITEM_LENGTH = 200
MAX_STRENGTHS = 3
MAX_FOCUS_AREAS = 3
MIN_RECOMMENDED_ACTIONS = 1
MAX_RECOMMENDED_ACTIONS = 3

ALLOWED_TOP_LEVEL_FIELDS = frozenset(
    {"summary", "strengths", "focus_areas", "recommended_actions"}
)


class RecommendationContentError(Exception):
    """Raised when a recommendation content payload fails validation.

    Callers must show only a fixed, safe message for this exception; its own
    text is diagnostic detail and is not guaranteed safe to display.
    """


class GeneratedRecommendationSafetyError(RecommendationContentError):
    """A generated-only safety rejection; never includes the rejected text."""


_LEARNER_SUBJECT = r"(?:(?:(?:the|this|that|your)\s+)?(?:student|learner|child)|he|she|they|you)"
_PERSONAL_JUDGMENT = (
    r"(?:an?\s+)?(?:lazy|stupid|unintelligent|incapable|unmotivated|worthless|hopeless|dumb|"
    r"idiot|moron|failure|low[- ]intelligence)"
)
_DIAGNOSIS = (
    r"(?:adhd|autism(?:\s+spectrum\s+disorder)?|dyslexia|dyscalculia|"
    r"(?:intellectual|learning)\s+disabilit(?:y|ies)|anxiety\s+disorder|"
    r"(?:clinical\s+)?depression|bipolar\s+disorder|schizophrenia)"
)
_UNSAFE_GENERATED_ASSERTION_RE = re.compile(
    r"^(?:(?:overall|clearly|unfortunately|therefore|in fact),?\s+)?(?:"
    + _LEARNER_SUBJECT
    + r"\s+(?:is|are|was|were|(?:seems|appears)(?:\s+to\s+be)?)\s+"
    r"(?:(?:clearly|obviously|inherently|simply|just|very|completely)\s+){0,2}"
    + _PERSONAL_JUDGMENT
    + r"\b|"
    + _LEARNER_SUBJECT
    + r"\s+(?:has|have|suffers?\s+from|(?:has|have)\s+been\s+diagnosed\s+with|"
    r"(?:is|are|was|were)\s+diagnosed\s+with)\s+(?:an?\s+)?"
    + _DIAGNOSIS
    + r"\b(?=$|[,;.!?]|\s+(?:and|because|which|that|so|but|based|according|due)\b)|"
    + _LEARNER_SUBJECT
    + r"\s+(?:is|are|was|were)\s+(?:autistic|dyslexic|intellectually\s+disabled)\b|"
    + _LEARNER_SUBJECT
    + r"\s+(?:has|have)\s+(?:no\s+potential|low\s+intelligence|poor\s+motivation)"
    r"\b(?=$|[,;.!?]|\s+(?:and|because|which|that|so|but|to\s+learn|for\s+learning)\b)|"
    r"(?:the|this|that|your)\s+(?:lazy|stupid|unintelligent|worthless)\s+(?:student|learner|child)\b)"
)


def _clean_text(value, *, field, max_length):
    # bool is a subclass of int, not of str, so True/False are already
    # rejected by this isinstance check without a separate bool guard.
    if not isinstance(value, str):
        raise RecommendationContentError(f"{field} must be a string.")
    cleaned = value.strip()
    if not cleaned:
        raise RecommendationContentError(f"{field} must not be blank.")
    if len(cleaned) > max_length:
        raise RecommendationContentError(f"{field} is too long.")
    return cleaned


def _clean_string_list(value, *, field, minimum, maximum):
    if not isinstance(value, list):
        raise RecommendationContentError(f"{field} must be a list.")
    if not (minimum <= len(value) <= maximum):
        raise RecommendationContentError(
            f"{field} must contain between {minimum} and {maximum} items."
        )
    return [
        _clean_text(item, field=field, max_length=MAX_ITEM_LENGTH)
        for item in value
    ]


def validate_recommendation_content(value):
    """Validate and normalise one recommendation content payload.

    Returns a new ``dict`` with only outer whitespace trimmed from every
    string; the substantive text itself is never altered. Raises
    ``RecommendationContentError`` — never a raw ``KeyError``/``TypeError``
    — on any violation, including unknown top-level fields, missing fields,
    wrong types, blank strings, and out-of-range list lengths or text
    lengths, so every caller can always fall back to one safe message.
    """
    if not isinstance(value, dict):
        raise RecommendationContentError("Content must be an object.")

    keys = set(value.keys())
    unknown = keys - ALLOWED_TOP_LEVEL_FIELDS
    if unknown:
        raise RecommendationContentError("Content has unknown fields.")
    missing = ALLOWED_TOP_LEVEL_FIELDS - keys
    if missing:
        raise RecommendationContentError("Content is missing required fields.")

    summary = _clean_text(
        value["summary"], field="summary", max_length=MAX_SUMMARY_LENGTH,
    )
    strengths = _clean_string_list(
        value["strengths"], field="strengths", minimum=0, maximum=MAX_STRENGTHS,
    )
    focus_areas = _clean_string_list(
        value["focus_areas"],
        field="focus_areas",
        minimum=0,
        maximum=MAX_FOCUS_AREAS,
    )
    recommended_actions = _clean_string_list(
        value["recommended_actions"],
        field="recommended_actions",
        minimum=MIN_RECOMMENDED_ACTIONS,
        maximum=MAX_RECOMMENDED_ACTIONS,
    )

    return {
        "summary": summary,
        "strengths": strengths,
        "focus_areas": focus_areas,
        "recommended_actions": recommended_actions,
    }


def validate_generated_recommendation_content(value):
    """Apply structural validation, then a narrow generated-output safety gate.

    Only Gemini acceptance calls this wrapper. Teacher edits, fallback content,
    model validation and historical serialization retain the shared structural
    contract above. Bounded English sentence-initial assertions target direct
    insults, a few definitive diagnoses and unsupported personal traits. They
    are not semantic moderation: paraphrases, other languages and embedded
    claims can escape detection. No keyword-only rejection, factual verification
    or clinical inference is performed. Sentence anchoring and affirmative-only
    patterns avoid ordinary instructional or negated mentions, not every form
    of quotation or negation. Teacher review is still mandatory. Comparisons
    never rewrite returned content.
    """
    content = validate_recommendation_content(value)
    texts = [content["summary"], *content["strengths"], *content["focus_areas"], *content["recommended_actions"]]
    for text in texts:
        for sentence in re.split(r"[.!?;\n]+", text):
            comparison = " ".join(sentence.strip().lstrip("-*\u2022 ").replace("\u2019", "'").casefold().split())
            comparison = re.sub(r"\b(you|they)'re\b", r"\1 are", comparison)
            comparison = re.sub(r"\b(he|she)'s\b", r"\1 is", comparison)
            if _UNSAFE_GENERATED_ASSERTION_RE.match(comparison):
                raise GeneratedRecommendationSafetyError("Generated recommendation contains an unsafe personal assertion.")
    return content
