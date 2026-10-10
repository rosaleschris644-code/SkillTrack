import json
from types import SimpleNamespace
from unittest.mock import patch

from django.urls import reverse
from rest_framework import status

from .models import Assessment
from .models import StudentAnswerRubricScore
from .models import Submission
from .services import submit_assessment_answers
from .test_essay_grading import EssayFixtureMixin
from rest_framework.test import APITestCase


class EssayGradingSuggestionAPITests(EssayFixtureMixin, APITestCase):
    def setUp(self):
        self.assessment, self.assignment, self.question, self.criteria = (
            self.make_essay()
        )
        self.submission = submit_assessment_answers(
            self.assignment.pk,
            self.student,
            [{"question_id": self.question.pk, "text_response": "My explanation."}],
        )
        self.answer = self.submission.answers.get()
        self.url = reverse(
            "assessments:teacher-essay-suggestion",
            kwargs={
                "assessment_id": self.assessment.pk,
                "submission_id": self.submission.pk,
                "answer_id": self.answer.pk,
            },
        )

    def provider(self, payload):
        client = SimpleNamespace(
            models=SimpleNamespace(
                generate_content=lambda **_kwargs: SimpleNamespace(
                    text=json.dumps(payload)
                )
            )
        )
        return patch(
            "assessments.essay_grading_suggestions._gemini_client",
            return_value=(client, "test-model"),
        )

    def valid_payload(self):
        return {
            "criterion_suggestions": [
                {
                    "criterion_id": self.criteria[0].pk,
                    "points_awarded": 5,
                    "justification": "The reasoning is mostly complete.",
                },
                {
                    "criterion_id": self.criteria[1].pk,
                    "points_awarded": 3,
                    "justification": "The explanation is clear.",
                },
            ],
            "overall_feedback": "Strong response with room for more detail.",
        }

    def test_valid_suggestion_is_advisory_and_total_is_server_calculated(self):
        self.client.force_authenticate(self.teacher)
        with self.provider(self.valid_payload()):
            response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["suggested_total"], 8)
        self.answer.refresh_from_db()
        self.submission.refresh_from_db()
        self.assertIsNone(self.answer.points_awarded)
        self.assertIsNone(self.answer.is_correct)
        self.assertEqual(self.submission.status, Submission.Status.SUBMITTED)
        self.assertFalse(StudentAnswerRubricScore.objects.exists())

    def test_prompt_contains_only_required_grading_context(self):
        captured = {}

        def generate_content(**kwargs):
            captured.update(kwargs)
            return SimpleNamespace(text=json.dumps(self.valid_payload()))

        client = SimpleNamespace(
            models=SimpleNamespace(generate_content=generate_content)
        )
        self.client.force_authenticate(self.teacher)
        with patch(
            "assessments.essay_grading_suggestions._gemini_client",
            return_value=(client, "test-model"),
        ):
            response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        prompt = captured["contents"]
        self.assertIn(self.question.prompt, prompt)
        self.assertIn(self.answer.text_response, prompt)
        self.assertNotIn(self.student.username, prompt)
        self.assertNotIn(self.teacher.username, prompt)

    def test_missing_configuration_and_provider_failure_are_safe_503(self):
        self.client.force_authenticate(self.teacher)
        with patch(
            "assessments.essay_grading_suggestions._gemini_client",
            return_value=(None, None),
        ):
            missing = self.client.post(self.url, {}, format="json")
        failing_client = SimpleNamespace(
            models=SimpleNamespace(
                generate_content=lambda **_kwargs: (_ for _ in ()).throw(
                    TimeoutError("private provider detail")
                )
            )
        )
        with self.assertLogs(
            "assessments.essay_grading_suggestions",
            level="WARNING",
        ) as captured_logs, patch(
            "assessments.essay_grading_suggestions._gemini_client",
            return_value=(failing_client, "test-model"),
        ):
            failed = self.client.post(self.url, {}, format="json")

        for response in (missing, failed):
            self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
            self.assertEqual(response.data["code"], "essay_grading.ai_unavailable")
            self.assertNotIn("private", str(response.data))
        log_output = " ".join(captured_logs.output)
        self.assertIn("category=timeout", log_output)
        self.assertNotIn("private provider detail", log_output)
        self.assertNotIn(self.answer.text_response, log_output)
        self.assertNotIn(self.teacher.username, log_output)

    def test_cross_owner_archived_and_finalized_answers_are_rejected(self):
        self.client.force_authenticate(self.student)
        self.assertEqual(
            self.client.post(self.url, {}, format="json").status_code,
            status.HTTP_403_FORBIDDEN,
        )

        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(
            self.client.post(self.url, {}, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )

        self.client.force_authenticate(self.teacher)
        Assessment.objects.filter(pk=self.assessment.pk).update(
            status=Assessment.Status.ARCHIVED
        )
        self.assertEqual(
            self.client.post(self.url, {}, format="json").status_code,
            status.HTTP_409_CONFLICT,
        )
        Assessment.objects.filter(pk=self.assessment.pk).update(
            status=Assessment.Status.PUBLISHED
        )
        self.answer.is_correct = False
        self.answer.points_awarded = 0
        self.answer.save(update_fields=("is_correct", "points_awarded"))
        self.submission.status = Submission.Status.SCORED
        self.submission.save(update_fields=("status",))
        self.assertEqual(
            self.client.post(self.url, {}, format="json").status_code,
            status.HTTP_409_CONFLICT,
        )

    def test_answer_question_must_belong_to_the_submission_assessment(self):
        other_assessment, _assignment, other_question, _criteria = self.make_essay()
        self.assertNotEqual(other_assessment.pk, self.assessment.pk)
        self.answer.question = other_question
        self.answer.save(update_fields=("question",))
        self.client.force_authenticate(self.teacher)

        with patch(
            "assessments.essay_grading_suggestions._gemini_client"
        ) as provider:
            response = self.client.post(self.url, {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        provider.assert_not_called()

    def test_invalid_provider_schemas_fail_closed(self):
        base = self.valid_payload()
        invalid_payloads = [
            {
                **base,
                "criterion_suggestions": base["criterion_suggestions"][:1],
            },
            {
                **base,
                "criterion_suggestions": [
                    base["criterion_suggestions"][0],
                    base["criterion_suggestions"][0],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    *base["criterion_suggestions"],
                    {
                        "criterion_id": 999999,
                        "points_awarded": 0,
                        "justification": "Extra.",
                    },
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "points_awarded": 1.5},
                    base["criterion_suggestions"][1],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "points_awarded": True},
                    base["criterion_suggestions"][1],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "points_awarded": -1},
                    base["criterion_suggestions"][1],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "points_awarded": 7},
                    base["criterion_suggestions"][1],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "criterion_id": []},
                    base["criterion_suggestions"][1],
                ],
            },
            {
                **base,
                "criterion_suggestions": [
                    {**base["criterion_suggestions"][0], "criterion_id": {}},
                    base["criterion_suggestions"][1],
                ],
            },
            {**base, "unexpected": "field"},
        ]
        self.client.force_authenticate(self.teacher)
        for payload in invalid_payloads:
            with self.subTest(payload=payload), self.provider(payload):
                response = self.client.post(self.url, {}, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_502_BAD_GATEWAY,
                )
                self.assertEqual(
                    response.data["code"],
                    "essay_grading.ai_invalid_response",
                )
        self.answer.refresh_from_db()
        self.submission.refresh_from_db()
        self.assertIsNone(self.answer.points_awarded)
        self.assertIsNone(self.answer.is_correct)
        self.assertEqual(self.submission.status, Submission.Status.SUBMITTED)
        self.assertFalse(StudentAnswerRubricScore.objects.exists())

    def test_nonempty_request_body_is_rejected_without_provider_call(self):
        self.client.force_authenticate(self.teacher)
        with patch(
            "assessments.essay_grading_suggestions._gemini_client"
        ) as provider:
            response = self.client.post(self.url, {"auto_finalize": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        provider.assert_not_called()
