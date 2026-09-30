from datetime import UTC
from datetime import datetime
from datetime import timedelta
from unittest.mock import patch

from django.urls import reverse
from rest_framework import status

from .models import Assessment
from .models import StudentAnswer
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import StudentAssessmentDraftAnswer
from .models import Submission
from .services import ASSIGNMENT_DEADLINE_PASSED_CODE
from .services import ASSIGNMENT_EXPIRED_CODE
from .services import ASSIGNMENT_EXPIRED_MESSAGE
from .services import ASSIGNMENT_NOT_STARTED_CODE
from .services import ASSIGNMENT_NOT_STARTED_MESSAGE
from .services import enforce_assignment_access
from .test_api_student import StudentDeliveryAPITestCase


TIMER_NOW = datetime(2026, 10, 2, 8, 0, tzinfo=UTC)


class StudentAssessmentTimerEnforcementAPITests(StudentDeliveryAPITestCase):
    def draft_url(self, assignment):
        return reverse(
            "assessments:assigned-draft",
            kwargs={"assignment_id": assignment.pk},
        )

    def make_timed_assignment(
        self,
        *,
        student=None,
        started_at=TIMER_NOW - timedelta(minutes=10),
        expires_at=TIMER_NOW + timedelta(minutes=10),
        due_at=None,
    ):
        assessment = self.make_assessment(duration_minutes=20)
        self.add_question(assessment, position=1, points=3)
        assignment = StudentAssessmentAssignment.objects.create(
            assessment=assessment,
            student=student or self.student,
            started_at=started_at,
            expires_at=expires_at,
            due_at=due_at,
        )
        return assessment, assignment

    def put_draft(self, assignment, *, revision=0, answers=None):
        return self.client.put(
            self.draft_url(assignment),
            {
                "revision": revision,
                "answers": [] if answers is None else answers,
            },
            format="json",
        )

    def assert_gate_error(self, response, *, code, detail):
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(response.data, {"code": code, "detail": detail})

    def test_untimed_delivery_draft_and_submission_remain_compatible(self):
        assessment, assignment = self.make_assigned_assessment()
        answer = self.answer(assessment.questions.first())
        self.authenticate()

        detail = self.client.get(self.detail_url(assignment))
        draft = self.put_draft(assignment, answers=[answer])
        submitted = self.client.post(
            self.submit_url(assignment),
            {"answers": self.answers_for(assessment)},
            format="json",
        )

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(draft.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

    def test_timed_assignment_must_be_started_at_every_answering_gate(self):
        assessment, assignment = self.make_timed_assignment(
            started_at=None,
            expires_at=None,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            responses = (
                self.client.get(self.detail_url(assignment)),
                self.client.get(self.draft_url(assignment)),
                self.put_draft(
                    assignment,
                    answers=[self.answer(assessment.questions.first())],
                ),
                self.client.post(
                    self.submit_url(assignment),
                    {"answers": self.answers_for(assessment)},
                    format="json",
                ),
            )

        for response in responses:
            self.assert_gate_error(
                response,
                code=ASSIGNMENT_NOT_STARTED_CODE,
                detail=ASSIGNMENT_NOT_STARTED_MESSAGE,
            )
        self.assertFalse(StudentAssessmentDraft.objects.exists())
        self.assertFalse(Submission.objects.exists())

    def test_active_timer_allows_delivery_drafts_and_submission(self):
        assessment, assignment = self.make_timed_assignment()
        answer = self.answer(assessment.questions.first())
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            detail = self.client.get(self.detail_url(assignment))
            saved = self.put_draft(assignment, answers=[answer])
            loaded = self.client.get(self.draft_url(assignment))
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": [answer]},
                format="json",
            )

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        self.assertEqual(loaded.status_code, status.HTTP_200_OK)
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)

    def test_exact_timer_expiry_blocks_every_answering_gate_and_preserves_draft(self):
        assessment, assignment = self.make_timed_assignment(expires_at=TIMER_NOW)
        question = assessment.questions.first()
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            revision=1,
        )
        draft_answer = StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=question.choices.first(),
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            responses = (
                self.client.get(self.detail_url(assignment)),
                self.client.get(self.draft_url(assignment)),
                self.put_draft(assignment, revision=1, answers=[]),
                self.client.post(
                    self.submit_url(assignment),
                    {"answers": self.answers_for(assessment)},
                    format="json",
                ),
            )

        for response in responses:
            self.assert_gate_error(
                response,
                code=ASSIGNMENT_EXPIRED_CODE,
                detail=ASSIGNMENT_EXPIRED_MESSAGE,
            )
        draft.refresh_from_db()
        self.assertEqual(draft.revision, 1)
        self.assertTrue(
            StudentAssessmentDraftAnswer.objects.filter(pk=draft_answer.pk).exists()
        )
        self.assertFalse(Submission.objects.exists())

    def test_past_timer_expiry_remains_blocked_without_side_effects(self):
        assessment, assignment = self.make_timed_assignment(
            expires_at=TIMER_NOW - timedelta(seconds=1),
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            responses = (
                self.client.get(self.detail_url(assignment)),
                self.client.get(self.draft_url(assignment)),
                self.put_draft(
                    assignment,
                    answers=[self.answer(assessment.questions.first())],
                ),
                self.client.post(
                    self.submit_url(assignment),
                    {"answers": self.answers_for(assessment)},
                    format="json",
                ),
            )

        for response in responses:
            self.assert_gate_error(
                response,
                code=ASSIGNMENT_EXPIRED_CODE,
                detail=ASSIGNMENT_EXPIRED_MESSAGE,
            )
        self.assertFalse(StudentAssessmentDraft.objects.exists())
        self.assertFalse(Submission.objects.exists())

    def test_client_supplied_timing_values_cannot_bypass_server_time(self):
        assessment, assignment = self.make_timed_assignment(
            expires_at=TIMER_NOW,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            response = self.client.post(
                self.submit_url(assignment),
                {
                    "answers": self.answers_for(assessment),
                    "started_at": (TIMER_NOW - timedelta(minutes=1)).isoformat(),
                    "expires_at": (TIMER_NOW + timedelta(days=1)).isoformat(),
                    "server_now": (TIMER_NOW - timedelta(days=1)).isoformat(),
                },
                format="json",
            )

        self.assert_gate_error(
            response,
            code=ASSIGNMENT_EXPIRED_CODE,
            detail=ASSIGNMENT_EXPIRED_MESSAGE,
        )
        self.assertFalse(Submission.objects.exists())

    def test_earliest_cutoff_selects_deadline_or_timer_error(self):
        cases = (
            (
                TIMER_NOW,
                TIMER_NOW + timedelta(minutes=5),
                ASSIGNMENT_DEADLINE_PASSED_CODE,
            ),
            (
                TIMER_NOW + timedelta(minutes=5),
                TIMER_NOW,
                ASSIGNMENT_EXPIRED_CODE,
            ),
        )
        self.authenticate()

        for due_at, expires_at, expected_code in cases:
            with self.subTest(expected_code=expected_code):
                assessment, assignment = self.make_timed_assignment(
                    due_at=due_at,
                    expires_at=expires_at,
                )
                with patch(
                    "assessments.services.timezone.now",
                    return_value=TIMER_NOW,
                ):
                    responses = (
                        self.client.get(self.detail_url(assignment)),
                        self.client.get(self.draft_url(assignment)),
                        self.put_draft(
                            assignment,
                            answers=[
                                self.answer(assessment.questions.first())
                            ],
                        ),
                        self.client.post(
                            self.submit_url(assignment),
                            {"answers": self.answers_for(assessment)},
                            format="json",
                        ),
                    )

                for response in responses:
                    self.assertEqual(
                        response.status_code,
                        status.HTTP_403_FORBIDDEN,
                    )
                    self.assertEqual(response.data["code"], expected_code)

    def test_submitted_archived_history_precedes_timer_expiry(self):
        assessment, assignment = self.make_timed_assignment(
            expires_at=TIMER_NOW,
        )
        submission = Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=3,
            total_points=3,
        )
        Assessment.objects.filter(pk=assessment.pk).update(
            status=Assessment.Status.ARCHIVED,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            detail = self.client.get(self.detail_url(assignment))
            result = self.client.get(self.result_url(assignment))

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(result.status_code, status.HTTP_200_OK)
        self.assertEqual(result.data["id"], submission.pk)

    def test_already_submitted_precedes_timer_errors_on_mutation_paths(self):
        assessment, assignment = self.make_timed_assignment(
            expires_at=TIMER_NOW,
        )
        Submission.objects.create(
            assignment=assignment,
            status=Submission.Status.SCORED,
            earned_points=3,
            total_points=3,
        )
        self.authenticate()

        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            draft = self.put_draft(assignment)
            submitted = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        for response in (draft, submitted):
            self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
            self.assertEqual(
                response.data["code"],
                "submission.already_submitted",
            )

    def test_timer_enforcement_preserves_safe_assignment_ownership(self):
        assessment, assignment = self.make_timed_assignment(
            student=self.other_student,
            started_at=None,
            expires_at=None,
        )
        self.authenticate()

        responses = (
            self.client.get(self.detail_url(assignment)),
            self.client.get(self.draft_url(assignment)),
            self.put_draft(assignment),
            self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            ),
        )

        for response in responses:
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_draft_save_crossing_timer_expiry_rolls_back_replacement(self):
        assessment, assignment = self.make_timed_assignment()
        question = assessment.questions.first()
        self.authenticate()
        with patch("assessments.services.timezone.now", return_value=TIMER_NOW):
            saved = self.put_draft(
                assignment,
                answers=[self.answer(question, correct=True)],
            )
        draft = StudentAssessmentDraft.objects.get(assignment=assignment)
        original_answer = draft.answers.get()
        before_expiry = assignment.expires_at - timedelta(microseconds=1)

        access_times = iter(
            (before_expiry, before_expiry, assignment.expires_at)
        )

        def enforce_at_test_time(locked_assignment):
            enforce_assignment_access(
                locked_assignment,
                at=next(access_times),
            )

        with patch(
            "assessments.services.enforce_assignment_access",
            side_effect=enforce_at_test_time,
        ):
            response = self.put_draft(
                assignment,
                revision=saved.data["revision"],
                answers=[self.answer(question, correct=False)],
            )

        self.assert_gate_error(
            response,
            code=ASSIGNMENT_EXPIRED_CODE,
            detail=ASSIGNMENT_EXPIRED_MESSAGE,
        )
        draft.refresh_from_db()
        self.assertEqual(draft.revision, saved.data["revision"])
        self.assertTrue(draft.answers.filter(pk=original_answer.pk).exists())

    def test_submission_crossing_timer_expiry_rolls_back_all_writes(self):
        assessment, assignment = self.make_timed_assignment()
        question = assessment.questions.first()
        draft = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            revision=1,
        )
        draft_answer = StudentAssessmentDraftAnswer.objects.create(
            draft=draft,
            question=question,
            selected_choice=question.choices.first(),
        )
        original_revision = draft.revision
        original_updated_at = draft.updated_at
        original_choice_id = draft_answer.selected_choice_id
        before_expiry = assignment.expires_at - timedelta(microseconds=1)
        self.authenticate()

        with patch(
            "assessments.services.timezone.now",
            side_effect=(
                before_expiry,
                before_expiry,
                before_expiry,
                assignment.expires_at,
            ),
        ):
            response = self.client.post(
                self.submit_url(assignment),
                {"answers": self.answers_for(assessment)},
                format="json",
            )

        self.assert_gate_error(
            response,
            code=ASSIGNMENT_EXPIRED_CODE,
            detail=ASSIGNMENT_EXPIRED_MESSAGE,
        )
        self.assertFalse(Submission.objects.exists())
        self.assertFalse(StudentAnswer.objects.exists())
        draft.refresh_from_db()
        self.assertEqual(draft.revision, original_revision)
        self.assertEqual(draft.updated_at, original_updated_at)
        self.assertEqual(draft.answers.count(), 1)
        restored_answer = draft.answers.get()
        self.assertEqual(restored_answer.pk, draft_answer.pk)
        self.assertEqual(restored_answer.question_id, question.pk)
        self.assertEqual(restored_answer.selected_choice_id, original_choice_id)
