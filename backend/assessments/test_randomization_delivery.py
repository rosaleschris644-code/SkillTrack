import json
from unittest.mock import patch

from django.urls import reverse
from rest_framework import status

from .models import Choice
from .models import StudentAssessmentAttempt
from .models import Submission
from .serializers import StudentAssessmentDetailSerializer
from .services import choice_delivery_rank
from .services import current_assessment_attempt
from .services import current_submission_for_assignment
from .services import deterministic_choice_order
from .services import deterministic_question_order
from .services import grant_assessment_retake
from .services import question_delivery_rank
from .services import start_timed_assessment_assignment
from .test_api_student import StudentDeliveryAPITestCase


class RandomizedStudentDeliveryTests(StudentDeliveryAPITestCase):
    def make_delivery(self, *, randomized, duration_minutes=None):
        assessment = self.make_assessment(
            randomize_delivery_order=randomized,
            duration_minutes=duration_minutes,
        )
        questions = []
        for position in range(1, 4):
            question = self.add_question(assessment, position=position)
            Choice.objects.create(
                question=question,
                text=f"Another choice {position}",
                position=3,
                is_correct=False,
            )
            questions.append(question)
        return assessment, self.assign(assessment), questions

    def draft_url(self, assignment):
        return reverse(
            "assessments:assigned-draft",
            kwargs={"assignment_id": assignment.pk},
        )

    def detail(self, assignment):
        response = self.client.get(self.detail_url(assignment))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.data

    @staticmethod
    def question_ids(payload):
        return tuple(question["id"] for question in payload["questions"])

    @staticmethod
    def choice_ids(question):
        return tuple(choice["id"] for choice in question["choices"])

    def test_disabled_delivery_preserves_canonical_question_and_choice_order(self):
        assessment, assignment, questions = self.make_delivery(randomized=False)
        self.authenticate()

        payload = self.detail(assignment)

        self.assertEqual(
            self.question_ids(payload),
            tuple(question.pk for question in questions),
        )
        self.assertEqual(
            [question["position"] for question in payload["questions"]],
            [1, 2, 3],
        )
        for question, serialized in zip(
            questions,
            payload["questions"],
            strict=True,
        ):
            self.assertEqual(
                self.choice_ids(serialized),
                tuple(question.choices.values_list("pk", flat=True)),
            )
            self.assertEqual(
                [choice["position"] for choice in serialized["choices"]],
                [1, 2, 3],
            )
        self.assertFalse(assessment.randomize_delivery_order)

    def test_enabled_delivery_is_stable_reindexed_and_private(self):
        assessment, assignment, questions = self.make_delivery(randomized=True)
        self.authenticate()

        first = self.detail(assignment)
        repeated = self.detail(assignment)
        attempt = current_assessment_attempt(assignment)
        expected_question_ids = deterministic_question_order(
            (question.pk for question in questions),
            attempt_id=attempt.pk,
        )

        self.assertEqual(first, repeated)
        self.assertEqual(
            set(first),
            {
                "id",
                "title",
                "description",
                "instructions",
                "status",
                "duration_minutes",
                "total_points",
                "questions",
            },
        )
        self.assertEqual(self.question_ids(first), expected_question_ids)
        self.assertCountEqual(
            self.question_ids(first),
            [question.pk for question in questions],
        )
        self.assertEqual(
            [question["position"] for question in first["questions"]],
            [1, 2, 3],
        )
        for serialized in first["questions"]:
            self.assertEqual(
                set(serialized),
                {
                    "id",
                    "question_type",
                    "prompt",
                    "position",
                    "points",
                    "choices",
                    "response_item_count",
                },
            )
            question = next(
                item for item in questions if item.pk == serialized["id"]
            )
            expected_choice_ids = deterministic_choice_order(
                question.choices.values_list("pk", flat=True),
                attempt_id=attempt.pk,
                question_id=question.pk,
            )
            self.assertEqual(self.choice_ids(serialized), expected_choice_ids)
            self.assertCountEqual(
                self.choice_ids(serialized),
                list(question.choices.values_list("pk", flat=True)),
            )
            self.assertEqual(
                [choice["position"] for choice in serialized["choices"]],
                [1, 2, 3],
            )
            for choice in serialized["choices"]:
                self.assertEqual(set(choice), {"id", "text", "position"})

        assessment.refresh_from_db()
        self.assertTrue(assessment.randomize_delivery_order)
        self.assertEqual(
            list(assessment.questions.values_list("position", flat=True)),
            [1, 2, 3],
        )
        for question in questions:
            self.assertEqual(
                list(question.choices.values_list("position", flat=True)),
                [1, 2, 3],
            )

        body = json.dumps(first)
        for private_field in (
            "is_correct",
            "explanation",
            "skills",
            "randomize_delivery_order",
            "seed",
            "rank",
            "canonical",
        ):
            with self.subTest(private_field=private_field):
                self.assertNotIn(private_field, body)

    def test_randomized_ids_continue_to_drive_draft_save_and_submission_scoring(
        self,
    ):
        assessment, assignment, questions = self.make_delivery(randomized=True)
        self.authenticate()
        payload = self.detail(assignment)
        first_question = payload["questions"][0]
        selected_choice_id = first_question["choices"][0]["id"]

        saved = self.client.put(
            self.draft_url(assignment),
            {
                "revision": 0,
                "answers": [
                    {
                        "question_id": first_question["id"],
                        "choice_id": selected_choice_id,
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        self.assertEqual(
            saved.data["answers"],
            [
                {
                    "question_id": first_question["id"],
                    "choice_id": selected_choice_id,
                }
            ],
        )
        loaded = self.client.get(self.draft_url(assignment))
        self.assertEqual(loaded.status_code, status.HTTP_200_OK)
        self.assertEqual(loaded.data["answers"], saved.data["answers"])

        correct_choice_by_question = {
            question.pk: question.choices.get(is_correct=True).pk
            for question in questions
        }
        answers = [
            {
                "question_id": question["id"],
                "choice_id": correct_choice_by_question[question["id"]],
            }
            for question in payload["questions"]
        ]
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": answers},
            format="json",
        )

        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.data["earned_points"], 3)
        self.assertEqual(submitted.data["total_points"], 3)
        historical = self.detail(assignment)
        self.assertEqual(self.question_ids(historical), self.question_ids(payload))
        self.assertEqual(Submission.objects.get().attempt.attempt_number, 1)
        for lifecycle_status in (
            assessment.Status.CLOSED,
            assessment.Status.ARCHIVED,
        ):
            with self.subTest(lifecycle_status=lifecycle_status):
                assessment.status = lifecycle_status
                assessment.save(update_fields=("status",))
                historical = self.detail(assignment)
                self.assertEqual(
                    self.question_ids(historical),
                    self.question_ids(payload),
                )

    def test_randomized_delivery_keeps_choice_question_validation_authoritative(
        self,
    ):
        _assessment, assignment, questions = self.make_delivery(randomized=True)
        self.authenticate()
        payload = self.detail(assignment)
        first, second = payload["questions"][:2]
        correct_choice_by_question = {
            question.pk: question.choices.get(is_correct=True).pk
            for question in questions
        }
        answers = [
            {
                "question_id": question["id"],
                "choice_id": correct_choice_by_question[question["id"]],
            }
            for question in payload["questions"]
        ]
        answers[0]["choice_id"] = second["choices"][0]["id"]

        response = self.client.post(
            self.submit_url(assignment),
            {"answers": answers},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["code"], "answers.choice_question_mismatch")

    def test_submission_lookup_rejects_a_supplied_attempt_from_another_assignment(
        self,
    ):
        _assessment_a, assignment_a, _questions_a = self.make_delivery(
            randomized=True,
        )
        _assessment_b, assignment_b, questions_b = self.make_delivery(
            randomized=True,
        )
        self.authenticate()
        attempt_a = current_assessment_attempt(assignment_a)
        submitted = self.client.post(
            self.submit_url(assignment_b),
            {"answers": [self.answer(question) for question in questions_b]},
            format="json",
        )
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        attempt_b = current_assessment_attempt(assignment_b)
        submission_b = Submission.objects.get(assignment=assignment_b)

        self.assertIsNone(
            current_submission_for_assignment(
                assignment_a,
                attempt=attempt_b,
            )
        )
        self.assertEqual(
            current_submission_for_assignment(
                assignment_b,
                attempt=attempt_b,
            ),
            submission_b,
        )
        self.assertIsNone(
            current_submission_for_assignment(
                assignment_a,
                attempt=attempt_a,
            )
        )

    def test_active_attempt_two_uses_its_own_stable_derivation(self):
        assessment, assignment, questions = self.make_delivery(
            randomized=True,
            duration_minutes=30,
        )
        self.authenticate()
        start_timed_assessment_assignment(assignment.pk, self.student)
        first_payload = self.detail(assignment)
        first_attempt = current_assessment_attempt(assignment)
        answers = [self.answer(question) for question in questions]
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": answers},
            format="json",
        )
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

        second_attempt = grant_assessment_retake(
            assessment.pk,
            self.teacher,
            assignment.pk,
        )
        start_timed_assessment_assignment(assignment.pk, self.student)
        second_payload = self.detail(assignment)

        self.assertEqual(
            second_attempt.status,
            StudentAssessmentAttempt.Status.READY,
        )
        second_attempt.refresh_from_db()
        self.assertEqual(
            second_attempt.status,
            StudentAssessmentAttempt.Status.ACTIVE,
        )
        self.assertEqual(
            self.question_ids(first_payload),
            deterministic_question_order(
                (question.pk for question in questions),
                attempt_id=first_attempt.pk,
            ),
        )
        self.assertEqual(
            self.question_ids(second_payload),
            deterministic_question_order(
                (question.pk for question in questions),
                attempt_id=second_attempt.pk,
            ),
        )
        for serialized in second_payload["questions"]:
            question = next(
                item for item in questions if item.pk == serialized["id"]
            )
            self.assertEqual(
                self.choice_ids(serialized),
                deterministic_choice_order(
                    question.choices.values_list("pk", flat=True),
                    attempt_id=second_attempt.pk,
                    question_id=question.pk,
                ),
            )
        self.assertNotEqual(
            question_delivery_rank(
                attempt_id=first_attempt.pk,
                question_id=questions[0].pk,
            ),
            question_delivery_rank(
                attempt_id=second_attempt.pk,
                question_id=questions[0].pk,
            ),
        )

    def test_detail_keeps_the_submitted_attempt_when_a_retake_is_granted_mid_request(
        self,
    ):
        assessment, assignment, questions = self.make_delivery(
            randomized=True,
            duration_minutes=30,
        )
        self.authenticate()
        start_timed_assessment_assignment(assignment.pk, self.student)
        first_attempt = current_assessment_attempt(assignment)
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": [self.answer(question) for question in questions]},
            format="json",
        )
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

        serializer_attempt_ids = []
        def grant_after_submission_lookup(*args, **kwargs):
            submission = current_submission_for_assignment(*args, **kwargs)
            grant_assessment_retake(
                assessment.pk,
                self.teacher,
                assignment.pk,
            )
            return submission

        def capture_serializer(*args, **kwargs):
            serializer_attempt_ids.append(kwargs["context"]["attempt"].pk)
            return StudentAssessmentDetailSerializer(*args, **kwargs)

        with (
            patch(
                "assessments.views.current_submission_for_assignment",
                side_effect=grant_after_submission_lookup,
            ),
            patch(
                "assessments.views.StudentAssessmentDetailSerializer",
                side_effect=capture_serializer,
            ),
        ):
            payload = self.detail(assignment)

        second_attempt = current_assessment_attempt(assignment)
        self.assertEqual(second_attempt.attempt_number, 2)
        self.assertEqual(second_attempt.status, StudentAssessmentAttempt.Status.READY)
        self.assertIsNone(second_attempt.started_at)
        self.assertEqual(serializer_attempt_ids, [first_attempt.pk])
        self.assertEqual(
            self.question_ids(payload),
            deterministic_question_order(
                (question.pk for question in questions),
                attempt_id=first_attempt.pk,
            ),
        )
        self.assertNotEqual(
            choice_delivery_rank(
                attempt_id=first_attempt.pk,
                question_id=questions[0].pk,
                choice_id=questions[0].choices.first().pk,
            ),
            choice_delivery_rank(
                attempt_id=second_attempt.pk,
                question_id=questions[0].pk,
                choice_id=questions[0].choices.first().pk,
            ),
        )
