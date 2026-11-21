import json
from copy import deepcopy
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from django.test import SimpleTestCase, override_settings
from rest_framework.exceptions import ValidationError

from .document_typed_drafts import validate_question_data, validate_typed_batch, insert_typed_question
from .document_question_drafts import generate_document_question_draft_batch, DocumentQuestionDraftGenerationError
from .serializers import AiQuestionBatchDraftSerializer, AiQuestionDraftApproveRequestSerializer


DATA = {
    "TRUE_FALSE": {"question_type": "TRUE_FALSE", "correct_answer": True},
    "SHORT_ANSWER": {"question_type": "SHORT_ANSWER", "accepted_answer_groups": [{"alternatives": ["cells"]}]},
    "ENUMERATION": {"question_type": "ENUMERATION", "accepted_answer_groups": [{"alternatives": ["cells"]}, {"alternatives": ["tissue"]}]},
    "ESSAY": {"question_type": "ESSAY", "rubric_criteria": [{"title": "Accuracy", "description": "Explains the source correctly.", "max_points": 1}]},
}
SOURCE = "Cells form tissue."


def draft(kind):
    return {"prompt": "Explain the source concept.", "explanation": "Assesses Cells using source material.",
            "source_quote": SOURCE, "question_data": deepcopy(DATA[kind])}


class TypedDocumentTests(SimpleTestCase):
    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                       GEMINI_API_KEY="dummy", GEMINI_MODEL="dummy",
                       GROQ_API_KEY="dummy", GROQ_MODEL="dummy",
                       CLOUDFLARE_API_TOKEN="dummy", CLOUDFLARE_AI_MODEL="dummy",
                       CLOUDFLARE_ACCOUNT_ID="a" * 32, AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
    def test_all_typed_documents_follow_active_provider_order_and_grounding(self):
        from .question_generation_providers import FailureReason, ProviderFailure
        for kind in DATA:
            for index, expected in enumerate(("GEMINI", "GROQ", "CLOUDFLARE")):
                providers = []

                async def generate(adapter, **kwargs):
                    providers.append(adapter.config.provider.value)
                    self.assertIn(SOURCE, kwargs["prompt"])
                    if len(providers) <= index:
                        raise ProviderFailure(FailureReason.TIMEOUT)
                    return json.dumps({"drafts": [draft(kind)]})

                with self.subTest(kind=kind, provider=expected), patch(
                    "assessments.question_generation.QuestionProviderAdapter.generate", generate,
                ):
                    result = generate_document_question_draft_batch(
                        SimpleNamespace(text=SOURCE, segments=[]), skill_name="Cells", skill_code="CELLS",
                        difficulty="medium", count=1, subject="Science", grade_level="9", question_type=kind,
                    )
                    self.assertEqual(result.source, expected)
                    self.assertEqual(result.drafts[0]["question_data"], DATA[kind])
                    self.assertEqual(providers, ["GEMINI", "GROQ", "CLOUDFLARE"][:index + 1])

    def test_document_request_selection_and_legacy_default(self):
        from django.core.files.uploadedfile import SimpleUploadedFile
        from .serializers import DocumentQuestionDraftGenerateRequestSerializer
        for kind in ("MCQ", *DATA):
            with self.subTest(kind=kind), patch("assessments.serializers.Skill.objects.filter") as skills:
                skills.return_value.exists.return_value = True
                serializer = DocumentQuestionDraftGenerateRequestSerializer(data={
                    "file": SimpleUploadedFile("lesson.pdf", b"synthetic"),
                    "skill_id": "1", "count": "1", "difficulty": "medium",
                    **({"question_type": kind} if kind != "MCQ" else {}),
                })
                self.assertTrue(serializer.is_valid(), serializer.errors)
                self.assertEqual(serializer.validated_data["question_type"], kind)
    def test_all_constructed_types_use_native_validation(self):
        for kind, data in DATA.items():
            with self.subTest(kind=kind):
                self.assertEqual(validate_question_data(data, points=1), data)
                result = validate_typed_batch({"drafts": [draft(kind)]}, kind=kind, count=1, source=SOURCE)
                self.assertEqual(result[0]["question_data"], data)
                self.assertEqual(result[0]["choices"], [])

    def test_malformed_answers_and_rubrics_rejected(self):
        invalid = [
            {"question_type": "TRUE_FALSE", "correct_answer": "true"},
            {"question_type": "SHORT_ANSWER", "accepted_answer_groups": []},
            {"question_type": "ENUMERATION", "accepted_answer_groups": [{"alternatives": ["cells"]}, {"alternatives": ["cells"]}]},
            {"question_type": "ESSAY", "rubric_criteria": []},
            {"question_type": "ESSAY", "rubric_criteria": [{"title": "Accuracy", "description": "Details", "max_points": 2}]},
        ]
        for data in invalid:
            with self.subTest(data=data), self.assertRaises(ValidationError):
                validate_question_data(data, points=1)

    def test_grounding_type_count_and_unknown_fields_fail_closed(self):
        for change in ({"source_quote": "Fabricated source"}, {"question_data": DATA["ESSAY"]}, {"answer": "secret"}):
            with self.subTest(change=change), self.assertRaises(ValidationError):
                validate_typed_batch({"drafts": [{**draft("TRUE_FALSE"), **change}]}, kind="TRUE_FALSE", count=1, source=SOURCE)

    def test_single_and_batch_approval_validate_every_type_without_database(self):
        for kind, data in DATA.items():
            payload = {"draft_id": "draft-1", "prompt": "Explain.", "points": 1,
                       "skill_id": 1, "choices": [], "question_data": data}
            for cls in (AiQuestionDraftApproveRequestSerializer, AiQuestionBatchDraftSerializer):
                with self.subTest(kind=kind, serializer=cls.__name__):
                    serializer = cls(data=payload)
                    self.assertTrue(serializer.is_valid(), serializer.errors)
                    self.assertEqual(serializer.validated_data["question_data"], data)

    def test_insertion_uses_existing_authoring_serializer(self):
        for kind, data in DATA.items():
            with self.subTest(kind=kind), patch("assessments.serializers.QuestionWriteSerializer") as writer:
                question = writer.return_value.save.return_value
                assessment = object()
                result = insert_typed_question(assessment, {"question_data": data, "prompt": "Explain.", "points": 1, "skill_id": 3}, 2)
                self.assertIs(result, question)
                writer.return_value.is_valid.assert_called_once_with(raise_exception=True)
                self.assertEqual(writer.call_args.kwargs["data"]["question_type"], kind)
                writer.return_value.save.assert_called_once_with(assessment=assessment)
                if kind == "TRUE_FALSE":
                    question.choices.filter.assert_called_once_with(text="True")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True, GEMINI_API_KEY="dummy", GEMINI_MODEL="dummy", GROQ_API_KEY="", CLOUDFLARE_API_TOKEN="", AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
    def test_provider_generation_and_no_template_fallback(self):
        document = SimpleNamespace(text=SOURCE, segments=[])
        for kind in DATA:
            with self.subTest(kind=kind), patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock, return_value=json.dumps({"drafts": [draft(kind)]})) as provider:
                result = generate_document_question_draft_batch(document, skill_name="Cells", skill_code="CELLS", difficulty="medium", count=1, subject="Science", grade_level="9", question_type=kind)
                self.assertEqual(result.drafts[0]["question_data"]["question_type"], kind)
                self.assertIn(SOURCE, provider.call_args.kwargs["prompt"])
        with patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock, return_value='{"drafts":[]}'):
            with self.assertRaises(DocumentQuestionDraftGenerationError):
                generate_document_question_draft_batch(document, skill_name="Cells", skill_code="CELLS", difficulty="medium", count=1, subject="Science", grade_level="9", question_type="ESSAY")

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False, GEMINI_API_KEY="dummy", GEMINI_MODEL="dummy")
    def test_legacy_mode_stays_gemini_only_and_keeps_timeout_category(self):
        from .question_generation_providers import FailureReason, ProviderFailure
        with patch("assessments.question_generation_providers.QuestionProviderAdapter.generate",
                   new_callable=AsyncMock, side_effect=ProviderFailure(FailureReason.TIMEOUT)) as provider:
            with self.assertRaises(DocumentQuestionDraftGenerationError) as raised:
                generate_document_question_draft_batch(SimpleNamespace(text=SOURCE, segments=[]),
                    skill_name="Cells", skill_code="CELLS", difficulty="medium", count=1,
                    subject="Science", grade_level="9", question_type="ESSAY")
            self.assertEqual(raised.exception.reason, "request_failed")
            self.assertEqual(provider.call_count, 1)
