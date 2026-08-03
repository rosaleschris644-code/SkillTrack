"""Reusable validator for the ``ResultRecommendation`` content schema.

The same ``validate_recommendation_content`` function is the single place
that decides whether a ``generated_content``/``final_content`` payload is
well-formed. It is used for: Gemini output, the deterministic rule-based
fallback's own output, teacher-submitted API input (edit-and-approve), and
persisted-content serialization. Nothing else may accept or store content
that has not passed through here.
"""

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
