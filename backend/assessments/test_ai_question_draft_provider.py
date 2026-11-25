import json
from unittest.mock import AsyncMock
from unittest.mock import MagicMock
from unittest.mock import patch

import httpx

from . import question_generation_safeguards
from django.test import SimpleTestCase
from django.test import override_settings
from google.genai import errors as genai_errors

from .ai_question_draft_content import AiQuestionDraftContentError
from .ai_question_draft_content import validate_question_draft
from .ai_question_draft_content import validate_question_draft_batch
from .ai_question_drafts import FALLBACK_REASON_EMPTY_RESPONSE
from .ai_question_drafts import FALLBACK_REASON_INVALID_JSON
from .ai_question_drafts import FALLBACK_REASON_INVALID_SCHEMA
from .ai_question_drafts import FALLBACK_REASON_NOT_CONFIGURED
from .ai_question_drafts import FALLBACK_REASON_REQUEST_FAILED
from .ai_question_drafts import build_generation_prompt
from .ai_question_drafts import generate_question_drafts
from .ai_question_drafts import generate_rule_based
from .ai_question_drafts import generate_with_gemini
from .ai_question_drafts import skill_code_for

def mock_topic_pilot_policy():
    """Exercise generic three-provider mechanics independently of Topic pilot policy."""
    return patch.object(question_generation_safeguards, "topic_pilot_enabled",
                        new=lambda _: question_generation_safeguards.enabled("topic"))


VALID_DRAFT = {
    "prompt": "Which of these is a prime number?",
    "explanation": "7 is only divisible by 1 and itself.",
    "choices": [
        {"text": "6", "is_correct": False},
        {"text": "7", "is_correct": True},
        {"text": "8", "is_correct": False},
        {"text": "9", "is_correct": False},
    ],
}

VALID_BATCH = {"drafts": [VALID_DRAFT]}

DUPLICATED_OPTIONS_DRAFT = {
    "prompt": "What is 2 + 3? A. 4 B. 5 C. 6 D. 7",
    "explanation": "Adding 2 and 3 gives 5.",
    "choices": [
        {"text": str(value), "is_correct": value == 5} for value in (4, 5, 6, 7)
    ],
}


class QuestionDraftContentValidatorTests(SimpleTestCase):
    def test_optional_thinking_level_never_blocks_valid_draft_content(self):
        for level in ("remember", "understand", "apply", "analyze", "evaluate", "create"):
            self.assertEqual(validate_question_draft({**VALID_DRAFT, "thinking_level": level})["thinking_level"], level)
        for unsupported in (None, "unknown", "APPLY", "", [], {}, 42):
            self.assertEqual(validate_question_draft({**VALID_DRAFT, "thinking_level": unsupported}), VALID_DRAFT)
        self.assertEqual(validate_question_draft(VALID_DRAFT), VALID_DRAFT)

    def test_optional_suggestion_survives_full_batch_and_output_serialization(self):
        from .serializers import AiQuestionDraftItemSerializer
        batch = validate_question_draft_batch({"drafts": [{**VALID_DRAFT, "thinking_level": "apply"}]}, expected_count=1)
        payload = {**batch[0], "draft_id": "temporary", "points": 1, "difficulty": "medium",
                   "skill": {"id": 1, "code": "S1", "name": "Numbers"}}
        self.assertEqual(AiQuestionDraftItemSerializer(payload).data["thinking_level"], "apply")

    def test_repeated_complete_answer_blocks_are_rejected(self):
        prompts = (
            "What is 2 + 3? A. 4 B. 5 C. 6 D. 7",
            "What is 2 + 3?\nA) 4\nB) 5\nC) 6\nD) 7",
            "What is 2 + 3?\n(A) 4\n(B) 5\n(C) 6\n(D) 7",
            "What is 2 + 3? a: 4\tb: 5\nc: 6\nd: 7",
            "What is 2 + 3? A. 7 B. 6 C. 5 D. 4",
        )
        for prompt in prompts:
            with self.subTest(prompt=prompt), self.assertRaises(AiQuestionDraftContentError):
                validate_question_draft({**DUPLICATED_OPTIONS_DRAFT, "prompt": prompt})

    def test_repeated_option_comparison_allows_case_and_whitespace_differences(self):
        draft = {
            **DUPLICATED_OPTIONS_DRAFT,
            "prompt": "What do plants absorb? A) CARBON\n dioxide B) Oxygen C) Water vapor D) Helium",
            "choices": [
                {"text": text, "is_correct": index == 0}
                for index, text in enumerate(("Carbon dioxide", "Oxygen", "Water vapor", "Helium"))
            ],
        }
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(draft)

    def test_educational_references_and_ambiguous_blocks_are_not_rewritten_or_rejected(self):
        prompts = (
            "What is 2 + 3?",
            "Does 5 exceed 4?",
            "If A = 4, B = 5, C = 6, and D = 7, what is B?",
            'Which value appears in the quotation "A. 4 B. 5 C. 6 D. 7"?',
            "A. 4 B. 5 C. 6 D. 7\nWhich value is largest?",
            "Which number in this list is largest? A. 4 B. 5 C. 6 D. 7",
            "Which label has the greatest value? A. 4 B. 5 C. 6 D. 7",
            "What does this formula imply? A. 4 B. 5 C. 6 D. 7",
            "Why are answer choices labeled A-D?",
            "What is 2 + 3? A. 4 B. 5 C. 6",
            "What is 2 + 3? A. 1 B. 2 C. 3 D. 4",
            "What is 2 + 3? A. 4 C. 5 B. 6 D. 7",
            "What is 2 + 3? A. 4 B. 5 C. 6 D. 7. Explain your reasoning.",
            "Consider these measurements: A. 4 B. 5 C. 6 D. 7",
        )
        for prompt in prompts:
            with self.subTest(prompt=prompt):
                draft = {**DUPLICATED_OPTIONS_DRAFT, "prompt": prompt}
                self.assertEqual(validate_question_draft(draft), draft)

    def test_embedded_block_rejects_whole_batch_without_modifying_input(self):
        batch = {"drafts": [VALID_DRAFT, DUPLICATED_OPTIONS_DRAFT]}
        original = json.dumps(batch)
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft_batch(batch, expected_count=2)
        self.assertEqual(json.dumps(batch), original)

    def test_valid_draft_passes(self):
        cleaned = validate_question_draft(VALID_DRAFT)
        self.assertEqual(cleaned["prompt"], VALID_DRAFT["prompt"])
        self.assertEqual(len(cleaned["choices"]), 4)

    def test_unknown_top_level_field_rejected(self):
        payload = {**VALID_DRAFT, "extra": "nope"}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_missing_field_rejected(self):
        payload = {"prompt": "X", "choices": VALID_DRAFT["choices"]}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_blank_prompt_rejected(self):
        payload = {**VALID_DRAFT, "prompt": "   "}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_overlong_prompt_rejected(self):
        payload = {**VALID_DRAFT, "prompt": "x" * 501}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_overlong_explanation_rejected(self):
        payload = {**VALID_DRAFT, "explanation": "x" * 401}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_overlong_choice_rejected(self):
        choices = list(VALID_DRAFT["choices"])
        choices[0] = {"text": "x" * 201, "is_correct": False}
        payload = {**VALID_DRAFT, "choices": choices}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_too_few_choices_rejected(self):
        payload = {**VALID_DRAFT, "choices": VALID_DRAFT["choices"][:2]}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_too_many_choices_rejected(self):
        extra = VALID_DRAFT["choices"] + [{"text": "10", "is_correct": False}]
        payload = {**VALID_DRAFT, "choices": extra}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_zero_correct_choices_rejected(self):
        choices = [{**choice, "is_correct": False} for choice in VALID_DRAFT["choices"]]
        payload = {**VALID_DRAFT, "choices": choices}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_multiple_correct_choices_rejected(self):
        choices = [{**choice, "is_correct": True} for choice in VALID_DRAFT["choices"]]
        payload = {**VALID_DRAFT, "choices": choices}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_duplicate_choices_rejected_case_insensitive_trimmed(self):
        choices = [
            {"text": " Seven ", "is_correct": True},
            {"text": "seven", "is_correct": False},
            {"text": "8", "is_correct": False},
            {"text": "9", "is_correct": False},
        ]
        payload = {**VALID_DRAFT, "choices": choices}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_malformed_is_correct_rejected(self):
        choices = list(VALID_DRAFT["choices"])
        choices[0] = {"text": "6", "is_correct": "true"}
        payload = {**VALID_DRAFT, "choices": choices}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft(payload)

    def test_batch_valid(self):
        drafts = validate_question_draft_batch(VALID_BATCH, expected_count=1)
        self.assertEqual(len(drafts), 1)

    def test_batch_unknown_top_level_field_rejected(self):
        payload = {**VALID_BATCH, "extra": "nope"}
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft_batch(payload, expected_count=1)

    def test_batch_wrong_count_rejected(self):
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft_batch(VALID_BATCH, expected_count=2)

    def test_batch_not_a_dict_rejected(self):
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft_batch([VALID_DRAFT], expected_count=1)

    def test_batch_one_invalid_draft_rejects_whole_batch(self):
        bad_batch = {
            "drafts": [
                VALID_DRAFT,
                {**VALID_DRAFT, "prompt": ""},
            ]
        }
        with self.assertRaises(AiQuestionDraftContentError):
            validate_question_draft_batch(bad_batch, expected_count=2)


class SkillCodeForTests(SimpleTestCase):
    def test_derives_stable_uppercase_slug(self):
        self.assertEqual(skill_code_for("Basic Addition"), "BASIC_ADDITION")

    def test_strips_non_alphanumeric_characters(self):
        self.assertEqual(skill_code_for("Fractions & Decimals!"), "FRACTIONS_DECIMALS")

    def test_falls_back_to_placeholder_for_empty_name(self):
        self.assertEqual(skill_code_for("   "), "SKILL")


@override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ","CLOUDFLARE"]}')
class BuildGenerationPromptTests(SimpleTestCase):
    def test_prompt_requires_stem_only_and_separate_choices_and_explanation(self):
        prompt = build_generation_prompt(
            topic="Arithmetic", learner_level="Grade 7", skill_name="Addition",
            skill_code="ADDITION", difficulty="easy", count=1,
        )
        instructions = prompt.split("\n\nGeneration input:\n")[0]
        self.assertIn("prompt field must contain only the question stem", instructions)
        self.assertIn("never answer choices or labeled A-D options", instructions)
        self.assertIn("answer options only in the choices array", instructions)
        self.assertIn("explanations only in the explanation field", instructions)

    def test_selected_skill_takes_priority_over_broad_topic_with_or_without_curriculum(self):
        for curriculum in (None, {"subject": "Mathematics", "grade_level": "Grade 7"}):
            with self.subTest(curriculum=curriculum):
                prompt = build_generation_prompt(
                    topic="Every topic in Mathematics",
                    learner_level="Grade 7",
                    skill_name="Compare fractions",
                    skill_code="COMPARE_FRACTIONS",
                    difficulty="hard",
                    count=2,
                    curriculum_context=curriculum,
                )
                instructions, raw_input = prompt.split("\n\nGeneration input:\n")
                self.assertIn("selected skill_name is the primary learning objective", instructions)
                self.assertIn("demonstrate that Skill, not merely mention its name", instructions)
                self.assertIn("a broad topic must not override the selected Skill", instructions)
                self.assertIn("must not silently substitute another Skill", instructions)
                self.assertIn("how the question assesses the selected Skill", instructions)
                expected = {
                    "topic": "Every topic in Mathematics", "learner_level": "Grade 7",
                    "skill_name": "Compare fractions", "skill_code": "COMPARE_FRACTIONS",
                    "difficulty": "hard", "count": 2,
                }
                if curriculum:
                    expected["curriculum_context"] = curriculum
                # Exact input keys also guard against adding identities or extra data.
                self.assertEqual(json.loads(raw_input), expected)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    @patch("assessments.ai_question_drafts.generate_with_configured_providers")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_skill_directed_prompt_reaches_legacy_gemini_with_unchanged_batch(self, factory, multi):
        client = MagicMock()
        client.models.generate_content.return_value.text = json.dumps(VALID_BATCH)
        factory.return_value = (client, "test-model")
        options = dict(
            topic="Mathematics", learner_level="Grade 7", skill_name="Identify primes",
            skill_code="IDENTIFY_PRIMES", difficulty="medium", count=1,
        )
        drafts, source, reason = generate_question_drafts(**options)
        self.assertEqual(client.models.generate_content.call_args.kwargs["contents"],
                         build_generation_prompt(**options))
        self.assertEqual((drafts, source, reason), ([VALID_DRAFT], "GEMINI", None))
        multi.assert_not_called()

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True)
    @mock_topic_pilot_policy()
    def test_same_skill_directed_prompt_reaches_each_configured_provider(self):
        from .question_generation_providers import ACTIVE_PROVIDERS, QuestionProviderAdapter
        from .question_generation_safeguards import LocalSafeguards

        options = dict(
            topic="Mathematics", learner_level="Grade 7", skill_name="Identify primes",
            skill_code="IDENTIFY_PRIMES", difficulty="medium", count=1,
            curriculum_context={"framework_code": "QA", "subject": "Mathematics"},
        )
        for provider in ACTIVE_PROVIDERS:
            config = {f"{item.value}_{field}": "" for item in ACTIVE_PROVIDERS for field in ("API_KEY", "MODEL")}
            config.update(CLOUDFLARE_ACCOUNT_ID="", CLOUDFLARE_API_TOKEN="", CLOUDFLARE_AI_MODEL="")
            config.update({f"{provider.value}_API_KEY": "test-key", f"{provider.value}_MODEL": "test-model"})
            if provider.value == "CLOUDFLARE":
                config.update(CLOUDFLARE_ACCOUNT_ID="a" * 32, CLOUDFLARE_API_TOKEN="test-key",
                              CLOUDFLARE_AI_MODEL="test-model")
            with self.subTest(provider=provider), override_settings(**config), patch(
                "assessments.question_generation_safeguards._state", LocalSafeguards(),
            ), patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=json.dumps(VALID_BATCH))) as call:
                drafts, source, reason = generate_question_drafts(**options)
                call.assert_awaited_once()
                self.assertEqual(call.call_args.kwargs["prompt"], build_generation_prompt(**options))
                self.assertEqual((drafts, source, reason), ([VALID_DRAFT], provider.value, None))

    def test_prompt_contains_no_forbidden_data_or_identifiers(self):
        prompt = build_generation_prompt(
            topic="Fractions",
            learner_level="Grade 5",
            skill_name="Fraction addition",
            skill_code="FRACTION_ADDITION",
            difficulty="medium",
            count=2,
        )
        lowered = prompt.lower()

        # build_generation_prompt never receives student identity,
        # submission, answer, score, teacher identity, or credential data as
        # parameters at all, so these concrete sample values could only
        # appear here if a future change accidentally threaded such data
        # into the prompt. Generic role words ("student", "teacher") are
        # deliberately NOT included in this list: the safety instruction
        # legitimately uses them to tell the provider not to reference a
        # real person, and their bare presence is not a privacy violation.
        forbidden_concrete_values = (
            "jamie rivera",  # sample student name
            "jrivera2025",  # sample student username
            "jrivera2025@example.com",  # sample student email
            "stu-00482",  # sample student number
            "the mitochondria is the powerhouse of the cell",  # submission text
            "student selected choice b",  # student answer
            "87%",  # score value
            "earned_points",  # score payload key
            "ms.chen@example.com",  # teacher email
            "ms.chen",  # teacher username
            "eyjhbgcioijiuzi1niisint",  # jwt-like token fragment
            "sessionid=",  # cookie value
            "4471",  # sample assessment database id
            "982",  # sample skill database id
        )
        for forbidden in forbidden_concrete_values:
            self.assertNotIn(forbidden, lowered)

        # No JSON key for either database id ever appears — only the
        # skill's name and a derived, non-numeric code are ever embedded.
        self.assertNotIn("assessment_id", lowered)
        self.assertNotIn("skill_id", lowered)

        # Generic role words remain allowed: the safety instruction
        # deliberately tells the provider not to reference a student,
        # teacher, or other real person by name.
        self.assertIn("student", lowered)
        self.assertIn("teacher", lowered)

        self.assertIn("Fractions", prompt)
        self.assertIn("Fraction addition", prompt)
        self.assertIn("FRACTION_ADDITION", prompt)
        self.assertIn("medium", prompt)

    def test_prompt_requests_exact_count(self):
        prompt = build_generation_prompt(
            topic="Fractions",
            learner_level="",
            skill_name="Fraction addition",
            skill_code="FRACTION_ADDITION",
            difficulty="easy",
            count=3,
        )
        self.assertIn("exactly 3", prompt)


class RuleBasedFallbackTests(SimpleTestCase):
    def test_generates_exact_requested_count(self):
        drafts = generate_rule_based(
            topic="Fractions",
            learner_level="",
            skill_name="Fraction addition",
            difficulty="easy",
            count=3,
        )
        self.assertEqual(len(drafts), 3)

    def test_each_draft_has_four_unique_choices_and_one_correct(self):
        drafts = generate_rule_based(
            topic="Fractions",
            learner_level="Grade 5",
            skill_name="Fraction addition",
            difficulty="hard",
            count=2,
        )
        for draft in drafts:
            self.assertEqual(len(draft["choices"]), 4)
            correct = [choice for choice in draft["choices"] if choice["is_correct"]]
            self.assertEqual(len(correct), 1)
            texts = {choice["text"].casefold() for choice in draft["choices"]}
            self.assertEqual(len(texts), 4)

    def test_is_deterministic_for_identical_input(self):
        kwargs = dict(
            topic="Fractions",
            learner_level="Grade 5",
            skill_name="Fraction addition",
            difficulty="medium",
            count=2,
        )
        self.assertEqual(generate_rule_based(**kwargs), generate_rule_based(**kwargs))

    def test_never_claims_gemini_source(self):
        # generate_rule_based returns only draft content, never a source
        # label; the source label is assigned exclusively by
        # generate_question_drafts, verified in the orchestration tests
        # below.
        drafts = generate_rule_based(
            topic="Fractions", learner_level="", skill_name="Skill",
            difficulty="easy", count=1,
        )
        for draft in drafts:
            self.assertNotIn("source", draft)


class GenerateWithGeminiTests(SimpleTestCase):
    @override_settings(GEMINI_API_KEY="", GEMINI_MODEL="")
    def test_missing_configuration_returns_not_configured(self):
        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_NOT_CONFIGURED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_provider_http_errors_are_safely_categorized(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client_factory.return_value = (mock_client, "test-model")

        cases = (
            (400, "invalid_request_or_model"),
            (401, "authentication"),
            (403, "authentication"),
            (404, "model_not_found"),
            (408, "timeout"),
            (429, "rate_limited"),
            (500, "provider_server_error"),
            (503, "provider_server_error"),
        )
        for status, category in cases:
            with self.subTest(status=status):
                sensitive = f"sensitive-provider-detail-{status}"
                error_class = (
                    genai_errors.ServerError if status >= 500 else genai_errors.ClientError
                )
                mock_client.models.generate_content.side_effect = error_class(
                    status,
                    {"error": {"message": sensitive}},
                )

                with self.assertLogs(
                    "assessments.ai_question_drafts", level="WARNING"
                ) as captured:
                    drafts, reason = generate_with_gemini(
                        topic="Fractions", learner_level="", skill_name="Skill",
                        skill_code="SKILL", difficulty="easy", count=1,
                    )

                self.assertIsNone(drafts)
                self.assertEqual(reason, FALLBACK_REASON_REQUEST_FAILED)
                self.assertEqual(len(captured.output), 1)
                self.assertIn(
                    "ai_question_draft.provider_request_failed "
                    f"category={category} status={status}",
                    captured.output[0],
                )
                self.assertNotIn(sensitive, captured.output[0])

    @override_settings(
        GEMINI_API_KEY="private-api-key",
        GEMINI_MODEL="private-model-id",
    )
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_malformed_provider_statuses_fail_closed(self, mock_client_factory):
        sensitive_prompt = (
            "private-upload.docx extracted-private-text teacher@example.test"
        )
        mock_client = MagicMock()
        mock_client_factory.return_value = (mock_client, "private-model-id")

        for malformed_status in ("429", True, None, 99, 600):
            with self.subTest(status=malformed_status):
                sensitive_detail = f"private-provider-detail-{malformed_status!r}"
                mock_client.models.generate_content.side_effect = (
                    genai_errors.APIError(
                        malformed_status,
                        {
                            "error": {
                                "message": sensitive_detail,
                                "metadata": "private-upstream-metadata",
                            }
                        },
                    )
                )

                with self.assertLogs(
                    "assessments.ai_question_drafts", level="WARNING"
                ) as captured:
                    drafts, reason = generate_with_gemini(
                        topic=sensitive_prompt,
                        learner_level="",
                        skill_name="Skill",
                        skill_code="SKILL",
                        difficulty="easy",
                        count=1,
                    )

                self.assertIsNone(drafts)
                self.assertEqual(reason, FALLBACK_REASON_REQUEST_FAILED)
                self.assertEqual(len(captured.output), 1)
                self.assertIn(
                    "ai_question_draft.provider_request_failed "
                    "category=unexpected",
                    captured.output[0],
                )
                self.assertNotIn("status=", captured.output[0])
                for private_value in (
                    sensitive_detail,
                    "private-upstream-metadata",
                    sensitive_prompt,
                    "private-upload.docx",
                    "teacher@example.test",
                    "private-api-key",
                    "private-model-id",
                ):
                    self.assertNotIn(private_value, captured.output[0])

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_timeout_exceptions_are_safely_categorized(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client_factory.return_value = (mock_client, "test-model")

        for error in (
            TimeoutError("sensitive-built-in-timeout"),
            httpx.ReadTimeout("sensitive-httpx-timeout"),
        ):
            with self.subTest(error_type=type(error).__name__):
                mock_client.models.generate_content.side_effect = error
                with self.assertLogs(
                    "assessments.ai_question_drafts", level="WARNING"
                ) as captured:
                    drafts, reason = generate_with_gemini(
                        topic="Fractions", learner_level="", skill_name="Skill",
                        skill_code="SKILL", difficulty="easy", count=1,
                    )

                self.assertIsNone(drafts)
                self.assertEqual(reason, FALLBACK_REASON_REQUEST_FAILED)
                self.assertIn(
                    "ai_question_draft.provider_request_failed category=timeout",
                    captured.output[0],
                )
                self.assertNotIn(str(error), captured.output[0])

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_transport_errors_are_safely_categorized(self, mock_client_factory):
        mock_client = MagicMock()
        mock_client_factory.return_value = (mock_client, "test-model")

        for error in (
            httpx.ConnectError("sensitive-connect-detail"),
            httpx.ReadError("sensitive-transport-detail"),
        ):
            with self.subTest(error_type=type(error).__name__):
                mock_client.models.generate_content.side_effect = error
                with self.assertLogs(
                    "assessments.ai_question_drafts", level="WARNING"
                ) as captured:
                    drafts, reason = generate_with_gemini(
                        topic="Fractions", learner_level="", skill_name="Skill",
                        skill_code="SKILL", difficulty="easy", count=1,
                    )

                self.assertIsNone(drafts)
                self.assertEqual(reason, FALLBACK_REASON_REQUEST_FAILED)
                self.assertIn(
                    "ai_question_draft.provider_request_failed category=network",
                    captured.output[0],
                )
                self.assertNotIn(str(error), captured.output[0])

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_unexpected_exception_is_safely_categorized(self, mock_client_factory):
        sensitive = "sensitive-unexpected-detail"
        sensitive_prompt_data = "private-upload.docx extracted-private-text teacher@example.test"
        mock_client = MagicMock()
        mock_client.models.generate_content.side_effect = RuntimeError(sensitive)
        mock_client_factory.return_value = (mock_client, "test-model")

        with self.assertLogs(
            "assessments.ai_question_drafts", level="WARNING"
        ) as captured:
            drafts, reason = generate_with_gemini(
                topic=sensitive_prompt_data, learner_level="", skill_name="Skill",
                skill_code="SKILL", difficulty="easy", count=1,
            )

        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_REQUEST_FAILED)
        self.assertIn(
            "ai_question_draft.provider_request_failed category=unexpected",
            captured.output[0],
        )
        for private_value in (
            sensitive,
            sensitive_prompt_data,
            "private-upload.docx",
            "teacher@example.test",
            "test-key",
            "test-model",
        ):
            self.assertNotIn(private_value, captured.output[0])

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_empty_response_returns_empty_response(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = ""
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_EMPTY_RESPONSE)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_malformed_json_returns_invalid_json(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = "not valid json {"
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_JSON)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_missing_keys_returns_invalid_schema(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [{"prompt": "Only a prompt."}]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_unknown_keys_returns_invalid_schema(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [VALID_DRAFT], "extra": "nope"})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_wrong_batch_count_returns_invalid_schema(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [VALID_DRAFT, VALID_DRAFT]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_too_few_or_many_choices_returns_invalid_schema(self, mock_client_factory):
        bad_draft = {**VALID_DRAFT, "choices": VALID_DRAFT["choices"][:2]}
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [bad_draft]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_duplicate_choices_returns_invalid_schema(self, mock_client_factory):
        bad_draft = {
            **VALID_DRAFT,
            "choices": [
                {"text": "7", "is_correct": True},
                {"text": "7", "is_correct": False},
                {"text": "8", "is_correct": False},
                {"text": "9", "is_correct": False},
            ],
        }
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [bad_draft]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_zero_correct_choices_returns_invalid_schema(self, mock_client_factory):
        bad_draft = {
            **VALID_DRAFT,
            "choices": [{**choice, "is_correct": False} for choice in VALID_DRAFT["choices"]],
        }
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [bad_draft]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_multiple_correct_choices_returns_invalid_schema(self, mock_client_factory):
        bad_draft = {
            **VALID_DRAFT,
            "choices": [{**choice, "is_correct": True} for choice in VALID_DRAFT["choices"]],
        }
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [bad_draft]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_overlong_fields_returns_invalid_schema(self, mock_client_factory):
        bad_draft = {**VALID_DRAFT, "prompt": "x" * 501}
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [bad_draft]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNone(drafts)
        self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_valid_response_returns_drafts(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [VALID_DRAFT]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, reason = generate_with_gemini(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertIsNotNone(drafts)
        self.assertIsNone(reason)
        self.assertEqual(drafts[0]["prompt"], VALID_DRAFT["prompt"])


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
@override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ","CLOUDFLARE"]}')
@mock_topic_pilot_policy()
class GenerateQuestionDraftsOrchestrationTests(SimpleTestCase):
    def test_embedded_options_use_validated_topic_fallback_for_both_flags(self):
        from .question_generation_providers import Provider, QuestionProviderAdapter
        from .question_generation_safeguards import LocalSafeguards

        bad_batch = json.dumps({"drafts": [VALID_DRAFT, DUPLICATED_OPTIONS_DRAFT]})
        for enabled in (False, True):
            config = {
                f"{provider.value}_{field}": "test-key" if field == "API_KEY" else "test-model"
                for provider in Provider for field in ("API_KEY", "MODEL")
            }
            client = MagicMock()
            client.models.generate_content.return_value.text = bad_batch
            with self.subTest(enabled=enabled), override_settings(
                AI_QUESTION_MULTI_PROVIDER_ENABLED=enabled, **config,
            ), patch("assessments.question_generation_safeguards._state", LocalSafeguards()), patch(
                "assessments.ai_question_drafts._gemini_client", return_value=(client, "test-model"),
            ), patch.object(QuestionProviderAdapter, "generate", AsyncMock(return_value=bad_batch)):
                drafts, source, reason = generate_question_drafts(
                    topic="Arithmetic", learner_level="Grade 7", skill_name="Addition",
                    skill_code="ADDITION", difficulty="easy", count=2,
                )
                self.assertEqual(source, "RULE_BASED")
                self.assertEqual(reason, FALLBACK_REASON_INVALID_SCHEMA)
                self.assertEqual(validate_question_draft_batch({"drafts": drafts}, expected_count=2), drafts)
                self.assertNotIn(VALID_DRAFT, drafts)
                self.assertNotIn(DUPLICATED_OPTIONS_DRAFT, drafts)

    @override_settings(GEMINI_API_KEY="", GEMINI_MODEL="")
    def test_missing_configuration_falls_back_truthfully(self):
        drafts, source, fallback_reason = generate_question_drafts(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=2,
        )
        self.assertEqual(len(drafts), 2)
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(fallback_reason, FALLBACK_REASON_NOT_CONFIGURED)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_invalid_batch_falls_back_to_full_requested_count(self, mock_client_factory):
        # A wrong batch count from Gemini must never be partially accepted;
        # the entire requested count is regenerated via the deterministic
        # fallback instead.
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [VALID_DRAFT]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, source, fallback_reason = generate_question_drafts(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=3,
        )
        self.assertEqual(len(drafts), 3)
        self.assertEqual(source, "RULE_BASED")
        self.assertEqual(fallback_reason, FALLBACK_REASON_INVALID_SCHEMA)

    @override_settings(GEMINI_API_KEY="test-key", GEMINI_MODEL="test-model")
    @patch("assessments.ai_question_drafts._gemini_client")
    def test_valid_gemini_batch_is_used_as_is(self, mock_client_factory):
        mock_response = MagicMock()
        mock_response.text = json.dumps({"drafts": [VALID_DRAFT]})
        mock_client = MagicMock()
        mock_client.models.generate_content.return_value = mock_response
        mock_client_factory.return_value = (mock_client, "test-model")

        drafts, source, fallback_reason = generate_question_drafts(
            topic="Fractions", learner_level="", skill_name="Skill",
            skill_code="SKILL", difficulty="easy", count=1,
        )
        self.assertEqual(source, "GEMINI")
        self.assertIsNone(fallback_reason)
        self.assertEqual(drafts[0]["prompt"], VALID_DRAFT["prompt"])
