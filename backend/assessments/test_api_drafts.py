import json
from datetime import timedelta
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.urls import reverse
from django.utils import timezone
from rest_framework import status

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import Submission
from .test_api_student import StudentDeliveryAPITestCase


class StudentAssessmentDraftAPITests(StudentDeliveryAPITestCase):
    def assert_draft_error(self, response, *, code, detail):
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data, {"code": code, "detail": detail})

    def draft_url(self, assignment):
        return reverse(
            "assessments:assigned-draft",
            kwargs={"assignment_id": assignment.pk},
        )

    def put_draft(self, assignment, *, revision=0, answers=None):
        return self.client.put(
            self.draft_url(assignment),
            {
                "revision": revision,
                "answers": [] if answers is None else answers,
            },
            format="json",
        )

    def test_get_without_a_draft_returns_the_empty_snapshot(self):
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        response = self.client.get(self.draft_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {"revision": 0, "updated_at": None, "answers": []},
        )
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_put_saves_and_get_returns_the_canonical_snapshot(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        answer = self.answer(question, correct=False)
        self.authenticate()

        saved = self.put_draft(assignment, answers=[answer])
        loaded = self.client.get(self.draft_url(assignment))

        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(saved.data),
            {"revision", "updated_at", "answers"},
        )
        self.assertEqual(saved.data["revision"], 1)
        self.assertIsNotNone(saved.data["updated_at"])
        self.assertEqual(saved.data["answers"], [answer])
        self.assertEqual(
            set(saved.data["answers"][0]),
            {"question_id", "choice_id"},
        )
        self.assertEqual(loaded.status_code, status.HTTP_200_OK)
        self.assertEqual(loaded.data, saved.data)
        self.assertFalse(Submission.objects.exists())

    def test_put_replaces_the_complete_snapshot_including_with_empty(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()
        created = self.put_draft(
            assignment,
            answers=[self.answer(first), self.answer(second)],
        )

        cleared = self.put_draft(
            assignment,
            revision=created.data["revision"],
            answers=[],
        )

        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.assertEqual(cleared.data["revision"], 2)
        self.assertEqual(cleared.data["answers"], [])

    def test_stale_changed_snapshot_returns_version_conflict(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()
        saved = self.put_draft(assignment, answers=[self.answer(first)])

        response = self.put_draft(
            assignment,
            revision=0,
            answers=[self.answer(second)],
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "draft.version_conflict")
        self.assertEqual(
            response.data["detail"],
            "This draft has changed. Reload it before saving again.",
        )
        draft = StudentAssessmentDraft.objects.get()
        self.assertEqual(draft.revision, saved.data["revision"])
        self.assertEqual(draft.answers.get().question_id, first.pk)

    def test_identical_retry_is_idempotent_through_the_api(self):
        assessment, assignment = self.make_assigned_assessment()
        answer = self.answer(assessment.questions.first())
        self.authenticate()

        saved = self.put_draft(assignment, answers=[answer])
        retried = self.put_draft(assignment, revision=0, answers=[answer])

        self.assertEqual(retried.status_code, status.HTTP_200_OK)
        self.assertEqual(retried.data, saved.data)
        self.assertEqual(StudentAssessmentDraft.objects.get().revision, 1)

    def test_unauthenticated_requests_are_rejected(self):
        _assessment, assignment = self.make_assigned_assessment()

        for method in ("get", "put"):
            with self.subTest(method=method):
                if method == "get":
                    response = self.client.get(self.draft_url(assignment))
                else:
                    response = self.put_draft(assignment)
                self.assertEqual(
                    response.status_code,
                    status.HTTP_401_UNAUTHORIZED,
                )

    def test_non_student_roles_are_forbidden(self):
        _assessment, assignment = self.make_assigned_assessment()

        for user in (self.teacher, self.admin_user, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                self.assertEqual(
                    self.client.get(self.draft_url(assignment)).status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(
                    self.put_draft(assignment).status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_another_students_assignment_is_safe_not_found(self):
        _assessment, assignment = self.make_assigned_assessment(
            student=self.other_student,
        )
        self.authenticate()

        get_response = self.client.get(self.draft_url(assignment))
        put_response = self.put_draft(assignment)

        self.assertEqual(get_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(put_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_malformed_envelopes_return_structured_400_errors(self):
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        payloads = (
            (
                {"answers": []},
                "draft.invalid_revision",
                "Use a valid draft revision.",
            ),
            (
                {"revision": 0},
                "draft.malformed_answer",
                "Each draft answer must name a question and its selected choice.",
            ),
            (
                {"revision": 0, "answers": "not-a-list"},
                "draft.malformed_answer",
                "Each draft answer must name a question and its selected choice.",
            ),
            (
                {"revision": 0, "answers": [{}]},
                "draft.malformed_answer",
                "Each draft answer must name a question and its selected choice.",
            ),
        )
        for payload, expected_code, expected_detail in payloads:
            with self.subTest(payload=payload, expected_code=expected_code):
                response = self.client.put(
                    self.draft_url(assignment),
                    payload,
                    format="json",
                )
                self.assert_draft_error(
                    response,
                    code=expected_code,
                    detail=expected_detail,
                )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_invalid_revision_uses_the_exact_safe_draft_error(self):
        assessment, assignment = self.make_assigned_assessment()
        answer = self.answer(assessment.questions.first())
        self.authenticate()

        for revision in (True, -1):
            with self.subTest(revision=revision):
                response = self.put_draft(
                    assignment,
                    revision=revision,
                    answers=[answer],
                )
                self.assert_draft_error(
                    response,
                    code="draft.invalid_revision",
                    detail="Use a valid draft revision.",
                )

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_oversized_snapshot_is_rejected_before_nested_validation(self):
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        response = self.put_draft(assignment, answers=[{}] * 201)

        self.assert_draft_error(
            response,
            code="draft.too_many_answers",
            detail="A draft may contain at most 200 answers.",
        )
        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_exactly_two_hundred_answers_are_accepted(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Large API draft assessment",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        questions = Question.objects.bulk_create(
            Question(
                assessment=assessment,
                prompt=f"Question {position}?",
                position=position,
                points=1,
            )
            for position in range(1, 201)
        )
        choices = Choice.objects.bulk_create(
            Choice(
                question=question,
                text="Choice",
                position=1,
                is_correct=False,
            )
            for question in questions
        )
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=self.student,
        )
        answers = [
            {"question_id": question.pk, "choice_id": choice.pk}
            for question, choice in zip(questions, choices, strict=True)
        ]
        self.authenticate()

        response = self.put_draft(assignment, answers=answers)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["revision"], 1)
        self.assertEqual(len(response.data["answers"]), 200)

    def test_strict_identifier_errors_remain_draft_malformed_answer(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        choice_id = question.choices.first().pk
        self.authenticate()
        invalid_pairs = (
            (True, choice_id),
            (question.pk, False),
            (question.pk + 0.5, choice_id),
            (question.pk, choice_id + 0.5),
            (0, choice_id),
            (question.pk, -1),
        )

        for question_id, selected_choice_id in invalid_pairs:
            with self.subTest(
                question_id=question_id,
                choice_id=selected_choice_id,
            ):
                response = self.put_draft(
                    assignment,
                    answers=[
                        {
                            "question_id": question_id,
                            "choice_id": selected_choice_id,
                        }
                    ],
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["code"], "draft.malformed_answer")

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_duplicate_and_invalid_relationship_errors_are_safe(self):
        assessment, assignment = self.make_assigned_assessment()
        first, second = assessment.questions.all()
        self.authenticate()

        cases = (
            (
                "draft.duplicate_questions",
                [self.answer(first), self.answer(first, correct=False)],
            ),
            (
                "draft.unknown_questions",
                [{"question_id": 999_999, "choice_id": 999_999}],
            ),
            (
                "draft.choice_question_mismatch",
                [
                    {
                        "question_id": first.pk,
                        "choice_id": second.choices.first().pk,
                    }
                ],
            ),
        )
        for expected_code, answers in cases:
            with self.subTest(expected_code=expected_code):
                response = self.put_draft(assignment, answers=answers)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["code"], expected_code)
                self.assertIn("question_ids", response.data)

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_opening_and_deadline_restrictions_map_to_403(self):
        now = timezone.now()
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()
        cases = (
            (
                "assignment.not_open",
                {"available_from": now + timedelta(minutes=1), "due_at": None},
            ),
            (
                "assignment.deadline_passed",
                {"available_from": None, "due_at": now},
            ),
        )

        for expected_code, schedule in cases:
            with self.subTest(expected_code=expected_code):
                StudentAssessmentAssignment.objects.filter(pk=assignment.pk).update(
                    **schedule,
                )
                with patch("assessments.services.timezone.now", return_value=now):
                    get_response = self.client.get(self.draft_url(assignment))
                    put_response = self.put_draft(assignment)
                self.assertEqual(
                    get_response.status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(get_response.data["code"], expected_code)
                self.assertEqual(
                    put_response.status_code,
                    status.HTTP_403_FORBIDDEN,
                )
                self.assertEqual(put_response.data["code"], expected_code)

        self.assertFalse(StudentAssessmentDraft.objects.exists())

    def test_closed_and_archived_assessments_are_safe_not_found(self):
        assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        for lifecycle_status in (
            Assessment.Status.CLOSED,
            Assessment.Status.ARCHIVED,
        ):
            with self.subTest(lifecycle_status=lifecycle_status):
                Assessment.objects.filter(pk=assessment.pk).update(
                    status=lifecycle_status,
                )
                self.assertEqual(
                    self.client.get(self.draft_url(assignment)).status_code,
                    status.HTTP_404_NOT_FOUND,
                )
                self.assertEqual(
                    self.put_draft(assignment).status_code,
                    status.HTTP_404_NOT_FOUND,
                )
                Assessment.objects.filter(pk=assessment.pk).update(
                    status=Assessment.Status.PUBLISHED,
                )

    def test_completed_submission_maps_to_409_before_expired_schedule(self):
        now = timezone.now()
        _assessment, assignment = self.make_assigned_assessment()
        StudentAssessmentAssignment.objects.filter(pk=assignment.pk).update(
            due_at=now - timedelta(minutes=1),
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=1,
            total_points=1,
        )
        self.authenticate()

        get_response = self.client.get(self.draft_url(assignment))
        put_response = self.put_draft(assignment)

        for response in (get_response, put_response):
            self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
            self.assertEqual(response.data["code"], "submission.already_submitted")

    def test_snapshot_response_never_exposes_scoring_or_answer_keys(self):
        assessment, assignment = self.make_assigned_assessment()
        question = assessment.questions.first()
        self.authenticate()

        response = self.put_draft(
            assignment,
            answers=[self.answer(question, correct=True)],
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        body = json.dumps(response.data).lower()
        for forbidden in (
            "is_correct",
            "points_awarded",
            "earned_points",
            "total_points",
            "answer_key",
        ):
            self.assertNotIn(forbidden, body)

    def test_unexpected_service_error_is_sanitized(self):
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()

        with patch(
            "assessments.views.load_student_assessment_draft",
            side_effect=ValidationError(
                "private database detail",
                code="draft.unexpected",
            ),
        ):
            response = self.client.get(self.draft_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data,
            {
                "code": "draft.invalid",
                "detail": "The draft request could not be completed.",
            },
        )
        self.assertNotIn("private database detail", json.dumps(response.data))

    def test_only_get_and_put_are_available(self):
        _assessment, assignment = self.make_assigned_assessment()
        self.authenticate()
        url = self.draft_url(assignment)

        for method in ("post", "patch", "delete"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(url, {}, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )
