"""Real ORM/API regressions; only external provider transport is mocked."""
import json
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Assessment, StudentAnswer, StudentAnswerRubricScore, Submission
from .services import submit_assessment_answers, review_pending_student_answer
from .test_essay_grading import EssayFixtureMixin
from .question_generation_providers import FailureReason, ProviderFailure
from . import question_generation_safeguards as safeguards


@override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=True,
                   AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"essay-suggestion":["GEMINI","GROQ","CLOUDFLARE"]}',
                   GEMINI_API_KEY="synthetic", GEMINI_MODEL="synthetic",
                   GROQ_API_KEY="synthetic", GROQ_MODEL="synthetic",
                   CLOUDFLARE_API_TOKEN="synthetic", CLOUDFLARE_AI_MODEL="synthetic",
                   CLOUDFLARE_ACCOUNT_ID="a" * 32, AI_QUESTION_PROVIDER_COOLDOWN_SECONDS=0)
class EssaySuggestionMultiProviderAPITests(EssayFixtureMixin, APITestCase):
    def setUp(self):
        self.assessment, self.assignment, self.question, self.criteria = self.make_essay()
        self.submission = submit_assessment_answers(self.assignment.pk, self.student, [
            {"question_id": self.question.pk, "text_response": "Synthetic explanation."},
        ])
        self.answer = self.submission.answers.get()
        self.url = reverse("assessments:teacher-essay-suggestion", kwargs={
            "assessment_id": self.assessment.pk, "submission_id": self.submission.pk, "answer_id": self.answer.pk})
        self.payload = {"criterion_suggestions": [
            {"criterion_id": criterion.pk, "points_awarded": 1, "justification": "Synthetic rubric justification."}
            for criterion in self.criteria], "overall_feedback": "Explain each step."}
        state = patch.object(safeguards, "_state", safeguards.LocalSafeguards())
        state.start()
        self.addCleanup(state.stop)
        self.client.force_authenticate(self.teacher)

    def snapshot(self):
        return (list(StudentAnswer.objects.values()), list(Submission.objects.values()),
                list(StudentAnswerRubricScore.objects.values()))

    def post(self):
        return self.client.post(self.url, {}, format="json")

    def test_each_provider_success_is_advisory_and_preserves_all_grading_state(self):
        for index, expected in enumerate(("GEMINI", "GROQ", "CLOUDFLARE")):
            calls = []
            async def generate(adapter, **kwargs):
                calls.append(adapter.config.provider.value)
                if len(calls) <= index:
                    raise ProviderFailure(FailureReason.TIMEOUT)
                return json.dumps(self.payload)
            before = self.snapshot()
            with self.subTest(provider=expected), patch("assessments.question_generation.QuestionProviderAdapter.generate", generate):
                response = self.post()
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data, dict(self.payload, suggested_total=2))
                self.assertEqual(calls, ["GEMINI", "GROQ", "CLOUDFLARE"][:index + 1])
                self.assertEqual(self.snapshot(), before)
                self.assertEqual(StudentAnswerRubricScore.objects.count(), 0)

    def test_real_ownership_roles_and_anonymous_are_denied_without_provider_calls(self):
        parent = get_user_model().objects.create_user(username="synthetic-parent", role="PARENT")
        for actor, expected in ((self.other_teacher, 404), (self.student, 403), (parent, 403), (None, 401)):
            self.client.force_authenticate(actor)
            before = self.snapshot()
            with self.subTest(actor=actor), patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
                self.assertEqual(self.post().status_code, expected)
                transport.assert_not_called()
                self.assertEqual(self.snapshot(), before)

    def test_archived_and_finalized_real_records_reject_without_provider_calls(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(status="ARCHIVED")
        with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
            response = self.post()
            self.assertEqual(response.status_code, 409)
            self.assertEqual(response.data["code"], "grading.invalid_transition")
            transport.assert_not_called()
        Assessment.objects.filter(pk=self.assessment.pk).update(status="PUBLISHED")
        self.finalize()
        before = self.snapshot()
        with patch("assessments.question_generation.QuestionProviderAdapter.generate") as transport:
            self.assertEqual(self.post().status_code, 409)
            transport.assert_not_called()
            self.assertEqual(self.snapshot(), before)

    def finalize(self):
        review_pending_student_answer(self.assessment.pk, self.submission.pk, self.answer.pk, self.teacher,
                                     rubric_scores=[{"criterion_id": c.pk, "points_awarded": 1} for c in self.criteria],
                                     feedback="Teacher finalized.")

    def test_real_edit_and_finalization_during_provider_call_are_rejected(self):
        # Inject an actual ORM change immediately before generation returns to
        # the service, on the request thread that owns this test transaction.
        from .question_generation_runtime import run_generation_sync
        from unittest.mock import AsyncMock
        for finalize in (False, True):
            def during_generation(generate, request):
                result = run_generation_sync(generate, request)
                if finalize:
                    self.finalize()
                else:
                    StudentAnswer.objects.filter(pk=self.answer.pk).update(text_response="Changed synthetic essay.")
                return result
            with self.subTest(finalize=finalize), patch("assessments.question_generation.QuestionProviderAdapter.generate", new_callable=AsyncMock, return_value=json.dumps(self.payload)):
                with patch("assessments.essay_grading_suggestions.run_generation_sync", side_effect=during_generation):
                    response = self.post()
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.data["code"], "grading.invalid_transition")

    def test_provider_errors_and_invalid_content_do_not_write_grades(self):
        for raw, expected, code in ((None, 503, "essay_grading.ai_unavailable"),
                                    ("not json", 502, "essay_grading.ai_invalid_response"),
                                    ('{"criterion_suggestions":[],"overall_feedback":"invalid"}', 502, "essay_grading.ai_invalid_response")):
            before = self.snapshot()
            async def generate(adapter, **kwargs):
                if raw is None:
                    raise ProviderFailure(FailureReason.NETWORK)
                return raw
            with self.subTest(raw=raw), patch("assessments.question_generation.QuestionProviderAdapter.generate", generate):
                response = self.post()
                self.assertEqual(response.status_code, expected)
                self.assertEqual(response.data["code"], code)
                self.assertEqual(self.snapshot(), before)

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ENABLED=False)
    def test_flag_off_legacy_remains_advisory(self):
        self.assert_legacy_suggestion()

    @override_settings(AI_QUESTION_MULTI_PROVIDER_ELIGIBILITY='{"topic":["GEMINI","GROQ"]}')
    def test_topic_pilot_legacy_remains_advisory(self):
        self.assert_legacy_suggestion()

    def assert_legacy_suggestion(self):
        from types import SimpleNamespace
        before = self.snapshot()
        client = SimpleNamespace(models=SimpleNamespace(generate_content=lambda **kwargs: SimpleNamespace(text=json.dumps(self.payload))))
        with patch("assessments.essay_grading_suggestions._gemini_client", return_value=(client, "synthetic")) as legacy, patch("assessments.essay_grading_suggestions.run_generation_sync") as multi, patch("assessments.question_generation.QuestionProviderAdapter.generate") as backup:
            response = self.post()
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.data, dict(self.payload, suggested_total=2))
            multi.assert_not_called()
            legacy.assert_called_once()
            backup.assert_not_called()
            self.assertEqual(self.snapshot(), before)
