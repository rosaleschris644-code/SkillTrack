"""Reusable validator for AI-generated (or rule-based) question draft content.

Mirrors ``recommendation_content.py``'s role for recommendations: this is
the single place that decides whether a question-draft payload — from
Gemini or from the deterministic fallback — is well-formed. Nothing else may
accept or return draft content that has not passed through here.
"""

import re

MAX_PROMPT_LENGTH = 500
MAX_EXPLANATION_LENGTH = 400
MAX_CHOICE_LENGTH = 200
REQUIRED_CHOICE_COUNT = 4

ALLOWED_BATCH_FIELDS = frozenset({"drafts"})
REQUIRED_DRAFT_FIELDS = frozenset({"prompt", "explanation", "choices"})
ALLOWED_DRAFT_FIELDS = REQUIRED_DRAFT_FIELDS | {"thinking_level"}
THINKING_LEVELS = ("remember", "understand", "apply", "analyze", "evaluate", "create")
ALLOWED_CHOICE_FIELDS = frozenset({"text", "is_correct"})

_ANSWER_LABEL_RE = re.compile(r"(?<!\S)(?:\(([A-D])\)|([A-D])[.):])(?=\s)", re.IGNORECASE)
_STIMULUS_REFERENCE_RE = re.compile(
    r"\b(?:list|quotation|quote|quoted|formula|equation|table|diagram|labels?)\b", re.IGNORECASE,
)


class AiQuestionDraftContentError(Exception):
    """Raised when a question-draft content payload fails validation.

    Callers must show only a fixed, safe message for this exception; its own
    text is diagnostic detail and is not guaranteed safe to display.
    """


def _clean_text(value, *, field, max_length):
    # bool is a subclass of int, not of str, so True/False are already
    # rejected by this isinstance check without a separate bool guard.
    if not isinstance(value, str):
        raise AiQuestionDraftContentError(f"{field} must be a string.")
    cleaned = value.strip()
    if not cleaned:
        raise AiQuestionDraftContentError(f"{field} must not be blank.")
    if len(cleaned) > max_length:
        raise AiQuestionDraftContentError(f"{field} is too long.")
    return cleaned


def _clean_choice(value):
    if not isinstance(value, dict):
        raise AiQuestionDraftContentError("Each choice must be an object.")

    keys = set(value.keys())
    unknown = keys - ALLOWED_CHOICE_FIELDS
    if unknown:
        raise AiQuestionDraftContentError("A choice has unknown fields.")
    missing = ALLOWED_CHOICE_FIELDS - keys
    if missing:
        raise AiQuestionDraftContentError("A choice is missing required fields.")

    text = _clean_text(value["text"], field="choice text", max_length=MAX_CHOICE_LENGTH)
    is_correct = value["is_correct"]
    if not isinstance(is_correct, bool):
        raise AiQuestionDraftContentError("is_correct must be a boolean.")
    return {"text": text, "is_correct": is_correct}


def _clean_choices(value):
    if not isinstance(value, list):
        raise AiQuestionDraftContentError("choices must be a list.")
    if len(value) != REQUIRED_CHOICE_COUNT:
        raise AiQuestionDraftContentError("Exactly four choices are required.")

    cleaned = [_clean_choice(item) for item in value]

    correct_count = sum(1 for choice in cleaned if choice["is_correct"])
    if correct_count != 1:
        raise AiQuestionDraftContentError(
            "Exactly one choice must be marked correct."
        )

    seen = set()
    for choice in cleaned:
        key = choice["text"].casefold()
        if key in seen:
            raise AiQuestionDraftContentError(
                "Choices must not duplicate each other."
            )
        seen.add(key)

    return cleaned


def _has_duplicated_answer_block(prompt, choices):
    """Recognize only a terminal A-D block immediately following a question.

    All four labeled texts must exactly repeat the structured choices, allowing
    case/whitespace differences and reordering. Punctuation is significant.
    Comparison never rewrites returned text. Length limits apply before this
    bounded scan. Partial/nonterminal blocks, prose after D, and stems without
    a question-mark boundary are deliberately left for Teacher review. Explicit
    references to lists, quotations, formulas, or labeled stimuli are also
    ambiguous; this is not a semantic classifier for educational content.
    """
    labels = list(_ANSWER_LABEL_RE.finditer(prompt))
    if len(labels) < REQUIRED_CHOICE_COUNT:
        return False
    block = labels[-REQUIRED_CHOICE_COUNT:]
    if [(match.group(1) or match.group(2)).upper() for match in block] != list("ABCD"):
        return False
    stem = prompt[:block[0].start()].rstrip()
    if not stem.endswith("?") or _STIMULUS_REFERENCE_RE.search(stem):
        return False
    expected = [" ".join(choice["text"].split()).casefold() for choice in choices]
    # Whitespace-equivalent choices are ambiguous; do not broaden uniqueness rules.
    if len(set(expected)) != REQUIRED_CHOICE_COUNT:
        return False
    embedded = []
    for index, match in enumerate(block):
        end = block[index + 1].start() if index + 1 < len(block) else len(prompt)
        embedded.append(" ".join(prompt[match.end():end].split()).casefold())
    return sorted(embedded) == sorted(expected)


def validate_question_draft(value):
    """Validate and normalise one question draft.

    Returns a new ``dict`` with only outer whitespace trimmed from every
    string. Raises ``AiQuestionDraftContentError`` — never a raw
    ``KeyError``/``TypeError`` — on any violation: unknown top-level fields,
    missing fields, wrong types, blank/oversized text, a choice count other
    than exactly four, zero or multiple correct choices, and duplicate
    choices (compared trimmed and case-insensitively), or an unmistakable
    repeated answer-option block in the stem.
    """
    if not isinstance(value, dict):
        raise AiQuestionDraftContentError("Each draft must be an object.")

    keys = set(value.keys())
    unknown = keys - ALLOWED_DRAFT_FIELDS
    if unknown:
        raise AiQuestionDraftContentError("A draft has unknown fields.")
    missing = REQUIRED_DRAFT_FIELDS - keys
    if missing:
        raise AiQuestionDraftContentError("A draft is missing required fields.")

    prompt = _clean_text(value["prompt"], field="prompt", max_length=MAX_PROMPT_LENGTH)
    explanation = _clean_text(
        value["explanation"], field="explanation", max_length=MAX_EXPLANATION_LENGTH,
    )
    choices = _clean_choices(value["choices"])
    if _has_duplicated_answer_block(prompt, choices):
        raise AiQuestionDraftContentError("Answer choices must not be repeated in the question stem.")

    result = {"prompt": prompt, "explanation": explanation, "choices": choices}
    thinking = value.get("thinking_level")
    if isinstance(thinking, str) and thinking in THINKING_LEVELS:
        result["thinking_level"] = thinking
    return result


def validate_question_draft_batch(value, *, expected_count):
    """Validate a full provider payload: exact top-level keys and draft count.

    ``expected_count`` enforces "the number of drafts exactly equals the
    requested count" — a batch with too many, too few, or zero drafts is
    rejected in full, never partially accepted.
    """
    if not isinstance(value, dict):
        raise AiQuestionDraftContentError("Content must be an object.")

    keys = set(value.keys())
    unknown = keys - ALLOWED_BATCH_FIELDS
    if unknown:
        raise AiQuestionDraftContentError("Content has unknown fields.")
    missing = ALLOWED_BATCH_FIELDS - keys
    if missing:
        raise AiQuestionDraftContentError("Content is missing required fields.")

    drafts = value["drafts"]
    if not isinstance(drafts, list):
        raise AiQuestionDraftContentError("drafts must be a list.")
    if len(drafts) != expected_count:
        raise AiQuestionDraftContentError(
            "Batch count does not match the requested count."
        )

    return [validate_question_draft(draft) for draft in drafts]
