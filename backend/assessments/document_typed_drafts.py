"""Type-specific document drafts. No persistence, providers or learner identities."""
from copy import deepcopy

from rest_framework.exceptions import ValidationError

TYPES = ("MCQ", "TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION", "ESSAY")


def validate_question_data(value, *, points):
    from .serializers import QuestionWriteSerializer

    if not isinstance(value, dict) or value.get("question_type") not in TYPES[1:]:
        raise ValidationError("Invalid question type.")
    kind = value["question_type"]
    field = "correct_answer" if kind == "TRUE_FALSE" else "rubric_criteria" if kind == "ESSAY" else "accepted_answer_groups"
    if set(value) != {"question_type", field}:
        raise ValidationError("Invalid type-specific fields.")
    if kind == "TRUE_FALSE":
        if type(value[field]) is not bool:
            raise ValidationError("Provide a boolean answer.")
    else:
        # Reuse authoritative constructed-response and rubric rules, without
        # Skill/position database lookups. Preserve wire format for later edits.
        QuestionWriteSerializer().validate({**deepcopy(value), "points": points})
    return deepcopy(value)


def validate_typed_batch(payload, *, kind, count, source):
    if not isinstance(payload, dict) or set(payload) != {"drafts"}:
        raise ValidationError("Invalid batch.")
    drafts = payload["drafts"]
    if not isinstance(drafts, list) or len(drafts) != count:
        raise ValidationError("Invalid batch count.")
    result = []
    for item in drafts:
        if not isinstance(item, dict) or set(item) != {"prompt", "explanation", "source_quote", "question_data"}:
            raise ValidationError("Invalid draft fields.")
        for field, limit in (("prompt", 500), ("explanation", 400), ("source_quote", 1000)):
            if not isinstance(item[field], str) or not item[field].strip() or len(item[field]) > limit:
                raise ValidationError("Invalid draft text.")
        if item["source_quote"] not in source:
            raise ValidationError("Source evidence is absent.")
        data = validate_question_data(item["question_data"], points=1)
        if data["question_type"] != kind:
            raise ValidationError("Unexpected question type.")
        result.append({**item, "choices": [], "question_data": data})
    if len({item["prompt"].strip().casefold() for item in result}) != count:
        raise ValidationError("Duplicate questions.")
    return result


def insert_typed_question(assessment, item, position):
    from .serializers import QuestionWriteSerializer

    data = deepcopy(item["question_data"])
    answer = data.pop("correct_answer", None)
    serializer = QuestionWriteSerializer(data={
        **data, "prompt": item["prompt"], "points": item["points"],
        "position": position, "skill_ids": [item["skill_id"]],
    }, context={"assessment": assessment})
    serializer.is_valid(raise_exception=True)
    question = serializer.save(assessment=assessment)
    if data["question_type"] == "TRUE_FALSE":
        question.choices.filter(text="True" if answer else "False").update(is_correct=True)
    return question
