"""Real-service integration for the eight Area 18B events (no live services)."""

from datetime import timedelta, timezone as datetime_timezone
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, connection, transaction
from django.http import Http404
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from assessments.models import (
    AcceptedAnswerAlternative, AcceptedAnswerGroup, Assessment, Choice, Question,
    QuestionRubricCriterion, StudentAssessmentAssignment, StudentAssessmentAttempt,
    StudentAssessmentDraft, StudentAssessmentDraftAnswer, Submission,
)
from assessments.services import (
    archive_assessment, assign_assessment_classes, assign_student, close_assessment,
    finalize_expired_assessment_attempt, grant_assessment_retake, release_assessment_results,
    official_result_is_visible,
    review_pending_student_answer, start_timed_assessment_assignment, submit_assessment_answers,
    unassign_student,
)
from assessments.test_class_assignments import ClassAssignmentFixtures
from parent_portal.models import ParentReportRequest, ParentStudentLink
from parent_portal.services import approve_report_request, create_report_request, reject_report_request
from .events import assignments_created
from .models import Notification
from .services import create_notification, visible_notifications


K = Notification.Kind


class AcademicEventTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.teacher = User.objects.create_user(username="event-teacher", role="TEACHER")
        cls.student = User.objects.create_user(username="event-student", role="STUDENT")
        cls.parent = User.objects.create_user(username="event-parent", role="PARENT")
        cls.other = User.objects.create_user(username="event-other", role="STUDENT")
        cls.link = ParentStudentLink.objects.create(parent=cls.parent, student=cls.student, is_verified=True)

    def setUp(self):
        self.now = timezone.now()
        self.new_assessment()

    def new_assessment(self):
        self.assessment = Assessment.objects.create(created_by=self.teacher, title="PRIVATE ASSESSMENT",
                                                    subject="Science", status="PUBLISHED")
        self.question = Question.objects.create(assessment=self.assessment, prompt="PRIVATE QUESTION", points=5, position=1)
        self.choice = Choice.objects.create(question=self.question, text="PRIVATE CHOICE", is_correct=True, position=1)

    def assign(self, student=None, **kwargs):
        return assign_student(self.assessment.pk, self.teacher, (student or self.student).pk, **kwargs)

    def submit(self, assignment, *, response=None, correct=True):
        if response is None:
            answer = {"question_id": self.question.pk, "choice_id": self.choice.pk}
            if not correct:
                wrong = Choice.objects.create(question=self.question, text="Wrong", position=2)
                answer["choice_id"] = wrong.pk
        elif self.question.question_type == "ENUMERATION":
            answer = {"question_id": self.question.pk, "enumeration_response": response}
        else:
            answer = {"question_id": self.question.pk, "text_response": response}
        return submit_assessment_answers(assignment.pk, assignment.student, [answer])

    def kinds(self, user, *, at=None):
        return list(visible_notifications(user, at=at).values_list("kind", flat=True))

    def result_notes(self):
        return Notification.objects.filter(kind=K.STUDENT_RESULT)

    def text_question(self, kind="SHORT_ANSWER"):
        self.question.question_type = kind
        self.question.save()
        if kind == "ESSAY":
            return QuestionRubricCriterion.objects.create(question=self.question, position=1, title="Reasoning",
                                                         description="Clear supporting reasoning", max_points=5)
        group = AcceptedAnswerGroup.objects.create(question=self.question, position=1)
        AcceptedAnswerAlternative.objects.create(group=group, text="Expected")

    def test_direct_assignment_exact_source_time_and_no_due(self):
        assignment = self.assign()
        note = Notification.objects.get(kind=K.STUDENT_ASSIGNED)
        self.assertEqual((note.recipient_id, note.assignment_id, note.occurred_at),
                         (self.student.pk, assignment.pk, assignment.assigned_at))
        self.assertIsNone(note.not_before)
        self.assertEqual(Notification.objects.count(), 1)
        self.assertEqual(self.kinds(self.other), [])
        with self.assertRaises(ValidationError):
            self.assign()
        self.assertEqual(Notification.objects.count(), 1)

    def test_failed_assignment_and_ineligible_student_have_no_events(self):
        for actor, student_id in ((self.parent, self.student.pk), (self.teacher, self.parent.pk)):
            with self.subTest(actor=actor.pk), self.assertRaises((ValidationError, Http404, PermissionDenied)):
                assign_student(self.assessment.pk, actor, student_id)
        self.assertEqual(Notification.objects.count(), 0)
        self.assertEqual(StudentAssessmentAssignment.objects.count(), 0)

    def test_unassignment_hides_assignment_and_due_notifications(self):
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        self.assertIn(K.STUDENT_DUE, self.kinds(self.student))
        unassign_student(self.assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(self.kinds(self.student), [])
        self.assertEqual(self.kinds(self.teacher), [])

    def test_assignment_notification_insert_failure_rolls_back_source(self):
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic failure")):
            with self.assertRaises(IntegrityError):
                self.assign()
        self.assertFalse(StudentAssessmentAssignment.objects.exists())
        self.assertFalse(StudentAssessmentAttempt.objects.exists())
        self.assertFalse(Notification.objects.exists())

    def test_outer_transaction_rollback_removes_source_and_notifications(self):
        with self.assertRaises(RuntimeError), transaction.atomic():
            self.assign(due_at=self.now + timedelta(hours=12))
            raise RuntimeError("abort")
        self.assertFalse(Notification.objects.exists())
        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_due_reminders_are_preseeded_and_only_visible_in_window(self):
        assignment = self.assign(due_at=self.now + timedelta(days=3))
        note = Notification.objects.get(kind=K.STUDENT_DUE)
        self.assertEqual(note.not_before, assignment.due_at - timedelta(hours=24))
        self.assertEqual(note.occurred_at, note.not_before)
        self.assertGreater(note.created_at, assignment.assigned_at)
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student, at=self.now))
        self.assertIn(K.STUDENT_DUE, self.kinds(self.student, at=note.not_before))
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student, at=assignment.due_at))

    def test_due_inside_window_and_already_passed(self):
        self.assign(due_at=self.now + timedelta(hours=12))
        self.assertIn(K.STUDENT_DUE, self.kinds(self.student))
        # A valid legacy-style past schedule can still be assigned by the
        # existing service; notification integration must not alter that rule.
        self.assign(self.other, due_at=self.now - timedelta(hours=1))
        self.assertFalse(Notification.objects.filter(recipient=self.other, kind=K.STUDENT_DUE).exists())

    def test_due_revalidates_reschedule_lifecycle_and_attempt(self):
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        original = assignment.due_at
        assignment.due_at += timedelta(hours=1)
        assignment.save()
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student))
        assignment.due_at = original
        assignment.save()
        attempt = assignment.attempts.get()
        for status in ("EXPIRED", "CANCELLED", "COMPLETED"):
            attempt.status = status
            attempt.save()
            self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student))
        attempt.status = "READY"
        attempt.save()
        close_assessment(self.assessment.pk, self.teacher)
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student))
        self.assertNotIn(K.TEACHER_DEADLINE, self.kinds(self.teacher))

    def test_due_is_not_actionable_before_opening(self):
        self.assign(available_from=self.now + timedelta(hours=1), due_at=self.now + timedelta(hours=12))
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student))
        self.assertNotIn(K.TEACHER_DEADLINE, self.kinds(self.teacher))
        self.assertIn(K.STUDENT_DUE, self.kinds(self.student, at=self.now + timedelta(hours=2)))

    def test_due_checks_effective_timer_cutoff(self):
        self.assessment.duration_minutes = 10
        self.assessment.save()
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        start_timed_assessment_assignment(assignment.pk, self.student)
        attempt = assignment.attempts.get()
        self.assertNotIn(K.STUDENT_DUE, self.kinds(self.student, at=attempt.expires_at))

    def test_teacher_group_deduplicates_equivalent_utc_deadlines(self):
        due = self.now + timedelta(hours=12)
        self.assign(due_at=due)
        self.assign(self.other, due_at=due.astimezone(datetime_timezone(timedelta(hours=8))))
        note = Notification.objects.get(kind=K.TEACHER_DEADLINE)
        self.assertEqual(note.assessment_id, self.assessment.pk)
        self.assertIsNone(note.assignment_id)
        self.assertIsNone(note.attempt_id)
        self.assertEqual(self.kinds(self.teacher), [K.TEACHER_DEADLINE])

    def test_teacher_group_survives_representative_submission_until_all_complete(self):
        first = self.assign(due_at=self.now + timedelta(hours=12))
        second = self.assign(self.other, due_at=first.due_at)
        self.submit(first)
        self.assertIn(K.TEACHER_DEADLINE, self.kinds(self.teacher))
        self.submit(second)
        self.assertNotIn(K.TEACHER_DEADLINE, self.kinds(self.teacher))

    def test_teacher_different_deadlines_are_distinct_and_ownership_is_current(self):
        self.assign(due_at=self.now + timedelta(hours=10))
        self.assign(self.other, due_at=self.now + timedelta(hours=11))
        self.assertEqual(Notification.objects.filter(kind=K.TEACHER_DEADLINE).count(), 2)
        self.assessment.created_by = self.parent
        self.assessment.save()
        self.assertNotIn(K.TEACHER_DEADLINE, self.kinds(self.teacher))

    def test_auto_scoring_notifies_student_not_teacher_and_double_submit_has_no_event(self):
        assignment = self.assign()
        submission = self.submit(assignment)
        note = self.result_notes().get()
        self.assertEqual(note.submission_id, submission.pk)
        self.assertEqual(note.occurred_at, submission.submitted_at)
        self.assertIn(K.STUDENT_RESULT, self.kinds(self.student))
        self.assertNotIn(K.TEACHER_REVIEW, self.kinds(self.teacher))
        with self.assertRaises(ValidationError):
            self.submit(assignment)
        self.assertEqual(self.result_notes().count(), 1)

    def test_submission_notification_failure_rolls_back_answers_and_attempt(self):
        assignment = self.assign()
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                self.submit(assignment)
        self.assertFalse(Submission.objects.exists())
        self.assertEqual(assignment.attempts.get().status, "READY")
        self.assertFalse(self.result_notes().exists())

    def test_final_grading_notification_failure_rolls_back_grading(self):
        self.text_question()
        assignment = self.assign()
        submission = self.submit(assignment, response="uncertain")
        answer = submission.answers.get()
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                review_pending_student_answer(self.assessment.pk, submission.pk, answer.pk, self.teacher, accepted=True)
        submission.refresh_from_db()
        answer.refresh_from_db()
        self.assertEqual(submission.status, "SUBMITTED")
        self.assertIsNone(answer.reviewed_at)
        self.assertIsNone(answer.points_awarded)
        self.assertIn(K.TEACHER_REVIEW, self.kinds(self.teacher))

    def test_closed_assessment_can_finish_manual_grading_and_publish_result(self):
        self.text_question()
        submission = self.submit(self.assign(), response="uncertain")
        close_assessment(self.assessment.pk, self.teacher)
        answer = submission.answers.get()
        review_pending_student_answer(self.assessment.pk, submission.pk, answer.pk, self.teacher, accepted=False)
        self.assertIn(K.STUDENT_RESULT, self.kinds(self.student))
        archive_assessment(self.assessment.pk, self.teacher)
        self.assertEqual(self.result_notes().count(), 1)

    def test_all_manual_question_types_notify_review_then_final_result(self):
        for kind in ("SHORT_ANSWER", "ENUMERATION", "ESSAY"):
            with self.subTest(kind=kind):
                # Each subcase uses the real submission/review transaction.
                if kind != "SHORT_ANSWER":
                    self.new_assessment()
                criterion = self.text_question(kind)
                assignment = self.assign()
                submission = self.submit(assignment, response=["uncertain"] if kind == "ENUMERATION" else "uncertain")
                self.assertEqual(submission.status, "SUBMITTED")
                note = Notification.objects.get(kind=K.TEACHER_REVIEW, submission=submission)
                self.assertEqual(note.occurred_at, submission.submitted_at)
                self.assertFalse(self.result_notes().filter(submission=submission).exists())
                answer = submission.answers.get()
                kwargs = {"accepted": True} if criterion is None else {
                    "rubric_scores": [{"criterion_id": criterion.pk, "points_awarded": 4}], "feedback": "PRIVATE FEEDBACK"}
                review_pending_student_answer(self.assessment.pk, submission.pk, answer.pk, self.teacher, **kwargs)
                self.assertFalse(visible_notifications(self.teacher).filter(pk=note.pk).exists())
                result = self.result_notes().get(submission=submission)
                answer.refresh_from_db()
                self.assertEqual(result.occurred_at, answer.reviewed_at)
                review_pending_student_answer(self.assessment.pk, submission.pk, answer.pk, self.teacher, **kwargs)
                self.assertEqual(self.result_notes().filter(submission=submission).count(), 1)

    def test_partial_manual_grading_does_not_publish_a_result(self):
        self.text_question()
        second = Question.objects.create(assessment=self.assessment, question_type="ESSAY", prompt="Second", position=2, points=1)
        QuestionRubricCriterion.objects.create(question=second, title="One", description="Clear answer", position=1, max_points=1)
        assignment = self.assign()
        submission = submit_assessment_answers(assignment.pk, self.student, [
            {"question_id": self.question.pk, "text_response": "uncertain"},
            {"question_id": second.pk, "text_response": "uncertain"},
        ])
        answer = submission.answers.get(question=self.question)
        review_pending_student_answer(self.assessment.pk, submission.pk, answer.pk, self.teacher, accepted=True)
        self.assertFalse(self.result_notes().exists())
        self.assertIn(K.TEACHER_REVIEW, self.kinds(self.teacher))

    def test_manual_release_only_after_close_and_retry_is_idempotent(self):
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        assignment = self.assign()
        submission = self.submit(assignment)
        self.assertFalse(self.result_notes().exists())
        with self.assertRaises(ValidationError):
            release_assessment_results(self.assessment.pk, self.teacher)
        close_assessment(self.assessment.pk, self.teacher)
        self.assertFalse(self.result_notes().exists())
        released = release_assessment_results(self.assessment.pk, self.teacher)
        note = self.result_notes().get()
        self.assertEqual((note.submission_id, note.occurred_at), (submission.pk, released.results_released_at))
        release_assessment_results(self.assessment.pk, self.teacher)
        archive_assessment(self.assessment.pk, self.teacher)
        self.assertEqual(self.result_notes().count(), 1)
        self.assertIn(K.STUDENT_RESULT, self.kinds(self.student))

    def test_manual_release_failure_rolls_back_release_state(self):
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        self.submit(self.assign())
        close_assessment(self.assessment.pk, self.teacher)
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                release_assessment_results(self.assessment.pk, self.teacher)
        self.assessment.refresh_from_db()
        self.assertIsNone(self.assessment.results_released_at)
        self.assertFalse(self.result_notes().exists())

    def test_retake_new_attempt_due_identity_and_official_result_dedup(self):
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        first = self.submit(assignment)
        retake = grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertNotIn(K.STUDENT_RESULT, self.kinds(self.student))
        self.assertEqual(set(Notification.objects.filter(kind=K.STUDENT_DUE).values_list("attempt_id", flat=True)),
                         {first.attempt_id, retake.pk})
        self.assertEqual(Notification.objects.filter(kind=K.TEACHER_DEADLINE).count(), 1)
        before = Notification.objects.count()
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(Notification.objects.count(), before)
        second = self.submit(assignment, correct=False)
        self.assertEqual(self.result_notes().count(), 1)  # first remains official
        self.assertTrue(visible_notifications(self.student).filter(submission=first).exists())
        self.assertFalse(self.result_notes().filter(submission=second).exists())

    def test_better_retake_notifies_only_new_official_submission(self):
        assignment = self.assign()
        first = self.submit(assignment, correct=False)
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        second = self.submit(assignment)
        self.assertEqual(self.result_notes().count(), 2)
        visible = visible_notifications(self.student).filter(kind=K.STUDENT_RESULT)
        self.assertEqual(list(visible.values_list("submission_id", flat=True)), [second.pk])
        self.assertNotEqual(first.pk, second.pk)

    def test_retake_failure_rolls_back_new_attempt_and_reminder(self):
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        self.submit(assignment)
        original = Notification.objects.count()
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(assignment.attempts.count(), 1)
        self.assertEqual(Notification.objects.count(), original)

    def test_inactive_student_does_not_change_existing_retake_grant_rules(self):
        assignment = self.assign()
        self.submit(assignment)
        original = Notification.objects.count()
        get_user_model().objects.filter(pk=self.student.pk).update(is_active=False)
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(assignment.attempts.count(), 2)
        self.assertEqual(Notification.objects.count(), original)

    def legacy_result(self, *, due=None):
        assignment = StudentAssessmentAssignment.objects.create(assessment=self.assessment, student=self.student, due_at=due)
        attempt = StudentAssessmentAttempt.objects.create(assignment=assignment, attempt_number=1, status="COMPLETED")
        submission = Submission.objects.create(assignment=assignment, attempt=attempt, status="SCORED", earned_points=4, total_points=5)
        return assignment, submission

    def test_new_retake_preseeds_expiry_availability_without_get_writes(self):
        assignment, submission = self.legacy_result(due=self.now + timedelta(hours=12))
        self.assertEqual(Notification.objects.count(), 0)
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        note = self.result_notes().get()
        self.assertEqual((note.submission_id, note.not_before, note.occurred_at),
                         (submission.pk, assignment.due_at, assignment.due_at))
        self.assertNotIn(K.STUDENT_RESULT, self.kinds(self.student))
        with CaptureQueriesContext(connection) as queries:
            self.assertIn(K.STUDENT_RESULT, self.kinds(self.student, at=assignment.due_at))
        self.assertTrue(all(q["sql"].lstrip().upper().startswith("SELECT") for q in queries))
        self.assertEqual(Submission.objects.count(), 1)

    def test_close_can_advance_scheduled_result_without_backfilling_old_results(self):
        assignment, submission = self.legacy_result(due=self.now + timedelta(hours=12))
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        close_assessment(self.assessment.pk, self.teacher)
        note = self.result_notes().get()
        self.assertIsNone(note.not_before)
        self.assertEqual(note.submission_id, submission.pk)
        self.assertIn(K.STUDENT_RESULT, self.kinds(self.student))

    def test_close_and_archive_do_not_backfill_already_available_legacy_results(self):
        self.legacy_result()
        close_assessment(self.assessment.pk, self.teacher)
        archive_assessment(self.assessment.pk, self.teacher)
        self.assertFalse(Notification.objects.exists())

    def test_close_without_due_makes_unstable_legacy_result_newly_accessible(self):
        assignment, submission = self.legacy_result()
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertFalse(self.result_notes().exists())
        closed = close_assessment(self.assessment.pk, self.teacher)
        note = self.result_notes().get()
        self.assertEqual((note.submission_id, note.occurred_at), (submission.pk, closed.updated_at))
        close_assessment(self.assessment.pk, self.teacher)
        self.assertEqual(self.result_notes().count(), 1)

    def test_timed_retake_never_exposes_preseeded_result_before_reconciliation(self):
        self.assessment.duration_minutes = 10
        self.assessment.save()
        assignment, first = self.legacy_result(due=self.now + timedelta(hours=12))
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        start_timed_assessment_assignment(assignment.pk, self.student)
        attempt = assignment.attempts.get(attempt_number=2)
        with patch("django.utils.timezone.now", return_value=assignment.due_at + timedelta(seconds=1)):
            self.assertNotIn(K.STUDENT_RESULT, self.kinds(self.student))
            second = finalize_expired_assessment_attempt(assignment.pk, self.student)
            self.assertEqual(self.result_notes().get().submission_id, first.pk)
            self.assertIn(K.STUDENT_RESULT, self.kinds(self.student))
        self.assertNotEqual(first.pk, second.pk)
        self.assertIsNone(self.result_notes().get().not_before)

    def started_timed_retake(self, *, release_mode="IMMEDIATE"):
        """Both Attempts use real assignment, start, submission and grant services."""
        self.assessment.duration_minutes = 10
        self.assessment.result_release_mode = release_mode
        self.assessment.save()
        with patch("django.utils.timezone.now", return_value=self.now):
            assignment = self.assign(due_at=self.now + timedelta(hours=12))
            start_timed_assessment_assignment(assignment.pk, self.student)
            first = self.submit(assignment)
            retake = grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
            start_timed_assessment_assignment(assignment.pk, self.student)
        retake.refresh_from_db()
        return assignment, first, retake

    def assert_official_result_notification(self, assignment, submission):
        # Refresh the cached Assessment after lifecycle/release transitions.
        assignment.refresh_from_db()
        self.assertTrue(official_result_is_visible(assignment))
        self.client.force_authenticate(self.student)
        response = self.client.get("/api/notifications/?page_size=50")
        self.assertEqual(response.status_code, 200)
        expected = self.result_notes().get(submission=submission)
        self.assertEqual([item["id"] for item in response.data["results"]
                          if item["kind"] == K.STUDENT_RESULT], [expected.pk])

    def test_closed_timed_retake_result_stays_visible_after_expiry(self):
        assignment, first, retake = self.started_timed_retake()
        note = self.result_notes().get()
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(minutes=1)):
            close_assessment(self.assessment.pk, self.teacher)
            self.assert_official_result_notification(assignment, first)
        with patch("django.utils.timezone.now", return_value=retake.expires_at + timedelta(seconds=1)):
            self.assert_official_result_notification(assignment, first)
            with self.assertRaises(Http404):
                finalize_expired_assessment_attempt(assignment.pk, self.student)
        self.assertEqual(self.result_notes().count(), 1)
        note.refresh_from_db()
        self.assertEqual(note.occurred_at, first.submitted_at)
        retake.refresh_from_db()
        self.assertEqual(retake.status, "ACTIVE")
        self.assertEqual(assignment.submissions.count(), 1)

    def test_manual_release_after_closed_timed_retake_expiry_notifies_once(self):
        assignment, first, retake = self.started_timed_retake(release_mode="MANUAL")
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(minutes=1)):
            close_assessment(self.assessment.pk, self.teacher)
        release_at = retake.expires_at + timedelta(seconds=1)
        with patch("django.utils.timezone.now", return_value=release_at):
            self.assertFalse(self.result_notes().exists())
            self.assertNotIn(K.STUDENT_RESULT, self.kinds(self.student))
            released = release_assessment_results(self.assessment.pk, self.teacher)
            self.assert_official_result_notification(assignment, first)
            note = self.result_notes().get()
            self.assertEqual((note.submission_id, note.recipient_id, note.occurred_at),
                             (first.pk, self.student.pk, released.results_released_at))
            self.assertEqual(note.occurred_at, release_at)
            self.assertIsNone(note.not_before)
        with patch("django.utils.timezone.now", return_value=release_at + timedelta(minutes=1)):
            release_assessment_results(self.assessment.pk, self.teacher)
        self.assertEqual(self.result_notes().count(), 1)
        note.refresh_from_db()
        self.assertEqual(note.occurred_at, release_at)

    def test_archive_preserves_closed_timed_retake_result_without_new_event(self):
        for mode in ("IMMEDIATE", "MANUAL"):
            with self.subTest(mode=mode):
                if mode == "MANUAL":
                    self.new_assessment()
                assignment, first, retake = self.started_timed_retake(release_mode=mode)
                with patch("django.utils.timezone.now", return_value=self.now + timedelta(minutes=1)):
                    close_assessment(self.assessment.pk, self.teacher)
                with patch("django.utils.timezone.now", return_value=retake.expires_at + timedelta(seconds=1)):
                    if mode == "MANUAL":
                        release_assessment_results(self.assessment.pk, self.teacher)
                    before = list(self.result_notes().filter(submission=first).values())
                    self.assertEqual(len(before), 1)
                    archive_assessment(self.assessment.pk, self.teacher)
                    archive_assessment(self.assessment.pk, self.teacher)
                    if mode == "MANUAL":
                        release_assessment_results(self.assessment.pk, self.teacher)
                    assignment.refresh_from_db()
                    self.assertEqual(assignment.assessment.status, "ARCHIVED")
                    self.assertTrue(official_result_is_visible(assignment))
                    visible = visible_notifications(self.student).filter(kind=K.STUDENT_RESULT,
                                                                           submission=first)
                    self.assertEqual(visible.count(), 1)
                    self.assertEqual(list(self.result_notes().filter(submission=first).values()), before)

    def test_published_timed_retakes_still_hide_results_before_and_after_expiry(self):
        from .events import results_available
        for mode in ("IMMEDIATE", "MANUAL"):
            with self.subTest(mode=mode):
                if mode == "MANUAL":
                    self.new_assessment()
                assignment, first, retake = self.started_timed_retake(release_mode=mode)
                original_count = self.result_notes().filter(submission=first).count()
                self.assertEqual(original_count, 1 if mode == "IMMEDIATE" else 0)
                for moment in (self.now + timedelta(minutes=1), retake.expires_at + timedelta(seconds=1)):
                    with patch("django.utils.timezone.now", return_value=moment):
                        self.assertFalse(visible_notifications(self.student).filter(
                            kind=K.STUDENT_RESULT, submission=first,
                        ).exists())
                        # Exercise the producer's guard too, without creating
                        # a source transition that would reconcile the timer.
                        results_available(self.assessment, at=moment, assignment_ids=[assignment.pk])
                        self.assertEqual(self.result_notes().filter(submission=first).count(), original_count)
                retake.refresh_from_db()
                self.assertEqual(retake.status, "ACTIVE")
                self.assertEqual(assignment.submissions.count(), 1)

    def test_closed_expired_retake_get_is_read_only_and_filters_before_pagination(self):
        assignment, first, retake = self.started_timed_retake()
        # An unrelated result is deliberately put ahead of the valid event.
        # Its source must be rejected in SQL, not after the one-item LIMIT.
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(seconds=30)):
            other_assignment = self.assign(self.other)
            start_timed_assessment_assignment(other_assignment.pk, self.other)
            other_result = self.submit(other_assignment)
            create_notification(recipient=self.student, kind=K.STUDENT_RESULT,
                submission=other_result, occurred_at=self.now + timedelta(hours=1))
            legacy_student = get_user_model().objects.create_user(username="unstarted-legacy-event", role="STUDENT")
            legacy = StudentAssessmentAssignment.objects.create(assessment=self.assessment, student=legacy_student)
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(minutes=1)):
            close_assessment(self.assessment.pk, self.teacher)
        attempts_before = list(StudentAssessmentAttempt.objects.order_by("pk").values())
        submissions_before = list(Submission.objects.order_by("pk").values())
        notifications_before = list(Notification.objects.order_by("pk").values())
        self.client.force_authenticate(self.student)
        with patch("django.utils.timezone.now", return_value=retake.expires_at + timedelta(seconds=1)):
            with CaptureQueriesContext(connection) as queries:
                response = self.client.get("/api/notifications/?page_size=1")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([item["id"] for item in response.data["results"]],
                         [self.result_notes().get(submission=first).pk])
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(len(queries), 1)
        self.assertTrue(queries[0]["sql"].lstrip().upper().startswith("SELECT"))
        self.assertEqual(list(StudentAssessmentAttempt.objects.order_by("pk").values()), attempts_before)
        self.assertEqual(list(Submission.objects.order_by("pk").values()), submissions_before)
        self.assertEqual(list(Notification.objects.order_by("pk").values()), notifications_before)
        self.assertFalse(legacy.attempts.exists())

    def test_closed_expired_retake_release_rolls_back_if_notification_insert_fails(self):
        assignment, first, retake = self.started_timed_retake(release_mode="MANUAL")
        with patch("django.utils.timezone.now", return_value=self.now + timedelta(minutes=1)):
            close_assessment(self.assessment.pk, self.teacher)
        with patch("django.utils.timezone.now", return_value=retake.expires_at + timedelta(seconds=1)):
            with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
                with self.assertRaises(IntegrityError):
                    release_assessment_results(self.assessment.pk, self.teacher)
        assignment.refresh_from_db()
        self.assertIsNone(assignment.assessment.results_released_at)
        self.assertFalse(self.result_notes().filter(submission=first).exists())

    def test_timed_finalization_is_idempotent_and_notifies_exact_result(self):
        self.assessment.duration_minutes = 10
        self.assessment.save()
        assignment = self.assign()
        start_timed_assessment_assignment(assignment.pk, self.student)
        attempt = assignment.attempts.get()
        with patch("django.utils.timezone.now", return_value=attempt.expires_at + timedelta(seconds=1)):
            submission = finalize_expired_assessment_attempt(assignment.pk, self.student)
            again = finalize_expired_assessment_attempt(assignment.pk, self.student)
        self.assertEqual(submission.pk, again.pk)
        self.assertEqual(self.result_notes().get().submission_id, submission.pk)
        self.assertNotIn(K.TEACHER_REVIEW, self.kinds(self.teacher))

    def test_timeout_with_saved_essay_notifies_review_instead_of_final_result(self):
        self.text_question("ESSAY")
        self.assessment.duration_minutes = 10
        self.assessment.save()
        assignment = self.assign()
        start_timed_assessment_assignment(assignment.pk, self.student)
        attempt = assignment.attempts.get()
        draft = StudentAssessmentDraft.objects.create(assignment=assignment, attempt=attempt, revision=1)
        StudentAssessmentDraftAnswer.objects.create(draft=draft, question=self.question, text_response="Pending essay")
        with patch("django.utils.timezone.now", return_value=attempt.expires_at + timedelta(seconds=1)):
            submission = finalize_expired_assessment_attempt(assignment.pk, self.student)
        self.assertEqual(submission.status, "SUBMITTED")
        self.assertTrue(Notification.objects.filter(kind=K.TEACHER_REVIEW, submission=submission).exists())
        self.assertFalse(self.result_notes().exists())

    def test_invalid_legacy_scores_cannot_generate_result_on_new_close(self):
        assignment, submission = self.legacy_result()
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        Submission.objects.filter(pk=submission.pk).update(earned_points=6)
        close_assessment(self.assessment.pk, self.teacher)
        self.assertFalse(self.result_notes().exists())

    def test_inactive_or_non_teacher_owner_never_receives_teacher_events(self):
        self.text_question()
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        Notification.objects.all().delete()
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.submit(assignment, response="uncertain")
        self.assertFalse(Notification.objects.filter(recipient=self.teacher).exists())

    def test_parent_request_and_approval_have_one_exact_event_each(self):
        submission = self.submit(self.assign())
        request = create_report_request(self.parent, submission.pk)
        note = Notification.objects.get(kind=K.TEACHER_PARENT_REQUEST)
        self.assertEqual((note.report_request_id, note.recipient_id, note.occurred_at),
                         (request.pk, self.teacher.pk, request.created_at))
        with self.assertRaises(ValidationError):
            create_report_request(self.parent, submission.pk)
        approve_report_request(request.pk, self.teacher)
        request.refresh_from_db()
        approved = Notification.objects.get(kind=K.PARENT_APPROVED)
        self.assertEqual((approved.report_request_id, approved.recipient_id, approved.occurred_at),
                         (request.pk, self.parent.pk, request.reviewed_at))
        self.assertNotIn(K.TEACHER_PARENT_REQUEST, self.kinds(self.teacher))
        self.assertEqual(self.kinds(self.parent), [K.PARENT_APPROVED])
        with self.assertRaises(ValidationError):
            approve_report_request(request.pk, self.teacher)
        self.assertEqual(Notification.objects.filter(recipient=self.parent).count(), 1)

    def test_unrelated_parent_and_cross_owner_decision_do_not_notify(self):
        unrelated = get_user_model().objects.create_user(username="unrelated-parent", role="PARENT")
        teacher = get_user_model().objects.create_user(username="unrelated-teacher", role="TEACHER")
        submission = self.submit(self.assign())
        with self.assertRaises(Http404):
            create_report_request(unrelated, submission.pk)
        request = create_report_request(self.parent, submission.pk)
        for decide in (approve_report_request, reject_report_request):
            with self.assertRaises(Http404):
                decide(request.pk, teacher)
        self.assertFalse(Notification.objects.filter(recipient__in=[self.parent, unrelated, teacher]).exists())

    def test_parent_rejection_is_not_report_ready_and_double_decision_rejected(self):
        request = create_report_request(self.parent, self.submit(self.assign()).pk)
        reject_report_request(request.pk, self.teacher)
        self.assertEqual(self.kinds(self.parent), [K.PARENT_REJECTED])
        with self.assertRaises(ValidationError):
            reject_report_request(request.pk, self.teacher)
        self.assertEqual(Notification.objects.filter(recipient=self.parent).count(), 1)

    def test_parent_unverified_cross_owner_and_unreleased_requests_create_nothing(self):
        submission = self.submit(self.assign())
        before = Notification.objects.count()
        self.link.is_verified = False
        self.link.save()
        with self.assertRaises(Http404):
            create_report_request(self.parent, submission.pk)
        self.link.is_verified = True
        self.link.save()
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        with self.assertRaises(Http404):
            create_report_request(self.parent, submission.pk)
        self.assertEqual(Notification.objects.count(), before)
        self.assertFalse(ParentReportRequest.objects.exists())

    def test_parent_decisions_revalidate_link_and_preserve_historical_approved_access(self):
        assignment = self.assign()
        request = create_report_request(self.parent, self.submit(assignment).pk)
        approve_report_request(request.pk, self.teacher)
        grant_assessment_retake(self.assessment.pk, self.teacher, assignment.pk)
        self.assertEqual(self.kinds(self.parent), [K.PARENT_APPROVED])
        self.link.is_verified = False
        self.link.save()
        self.assertEqual(self.kinds(self.parent), [])

    def test_revoked_link_at_rejection_does_not_create_inaccessible_parent_event(self):
        request = create_report_request(self.parent, self.submit(self.assign()).pk)
        self.link.is_verified = False
        self.link.save()
        reject_report_request(request.pk, self.teacher)
        self.assertFalse(Notification.objects.filter(recipient=self.parent).exists())

    def test_parent_request_notification_failure_rolls_back_request_and_propagates(self):
        submission = self.submit(self.assign())
        with patch("notifications.events.create_notification", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                create_report_request(self.parent, submission.pk)
        self.assertFalse(ParentReportRequest.objects.exists())

    def test_parent_decision_notification_failure_rolls_back_decision(self):
        request = create_report_request(self.parent, self.submit(self.assign()).pk)
        for decide in (approve_report_request, reject_report_request):
            with self.subTest(decide=decide.__name__):
                with patch("notifications.events.create_notification", side_effect=IntegrityError("synthetic")):
                    with self.assertRaises(IntegrityError):
                        decide(request.pk, self.teacher)
                request.refresh_from_db()
                self.assertEqual(request.status, "PENDING")
        self.assertFalse(Notification.objects.filter(recipient=self.parent).exists())

    def test_list_api_retains_exact_private_contract_without_writes(self):
        assignment = self.assign(due_at=self.now + timedelta(hours=12))
        self.submit(assignment)
        self.client.force_authenticate(self.student)
        with CaptureQueriesContext(connection) as queries:
            response = self.client.get("/api/notifications/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(queries), 1)
        self.assertTrue(queries[0]["sql"].lstrip().upper().startswith("SELECT"))
        for item in response.data["results"]:
            self.assertEqual(set(item), {"id", "kind", "occurred_at", "title", "detail", "href", "read_at"})
        self.assertNotIn("PRIVATE", str(response.data))
        self.assertNotIn("earned_points", str(response.data))
        self.assertFalse(Notification.objects.filter(kind__startswith="ADMIN_").exists())


class ClassEventTests(ClassAssignmentFixtures, TestCase):
    def setUp(self):
        self.make_data()
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)
        self.due = timezone.now() + timedelta(hours=12)

    def class_request(self, *classes):
        return [dict(teaching_class_id=item.pk, due_at=self.due) for item in classes or (self.item,)]

    def test_two_class_rosters_same_deadline_create_one_teacher_group(self):
        from academics.models import StudentEnrollment
        second_class = self.make_class("Other")
        other = get_user_model().objects.create_user(username="event-class-other", role="STUDENT")
        StudentEnrollment.objects.create(student=other, section=second_class.section, start_date=self.year.starts_on)
        outsider = get_user_model().objects.create_user(username="not-rostered", role="STUDENT")
        result = assign_assessment_classes(self.assessment.pk, self.teacher, self.class_request(self.item, second_class))
        self.assertEqual(result["student_assignments_created"], 2)
        self.assertEqual(Notification.objects.filter(kind=K.TEACHER_DEADLINE).count(), 1)
        assigned = Notification.objects.filter(kind=K.STUDENT_ASSIGNED)
        self.assertEqual(set(assigned.values_list("recipient_id", flat=True)), {self.student.pk, other.pk})
        self.assertFalse(Notification.objects.filter(recipient=outsider).exists())
        for note in assigned:
            self.assertEqual(note.assignment.student_id, note.recipient_id)
            self.assertIsNotNone(note.assignment.class_assignment_id)

    def test_class_notification_failure_rolls_back_every_academic_write(self):
        from assessments.models import AssessmentClassAssignment
        with patch("notifications.events._persist_batch", side_effect=IntegrityError("synthetic")):
            with self.assertRaises(IntegrityError):
                assign_assessment_classes(self.assessment.pk, self.teacher, self.class_request())
        self.assertFalse(AssessmentClassAssignment.objects.exists())
        self.assert_no_assignments()
        self.assertFalse(Notification.objects.exists())

    def test_2000_recipient_fanout_is_complete_batched_and_idempotent(self):
        from academics.models import StudentEnrollment
        User = get_user_model()
        # Account/enrollment setup is outside the measured fan-out; actual
        # assignments still use the authoritative validated class service.
        users = User.objects.bulk_create([User(username=f"event-roster-{index}", role="STUDENT") for index in range(1999)])
        StudentEnrollment.objects.bulk_create([StudentEnrollment(student=user, section=self.item.section,
                                                                 start_date=self.year.starts_on) for user in users])
        from .events import assignments_created as producer
        fanout_queries = []

        def measure(*args):
            with CaptureQueriesContext(connection) as queries:
                producer(*args)
            fanout_queries.extend(queries.captured_queries)

        with patch("notifications.events.assignments_created", side_effect=measure):
            result = assign_assessment_classes(self.assessment.pk, self.teacher, self.class_request())
        self.assertEqual(result["student_assignments_created"], 2000)
        self.assertEqual(Notification.objects.filter(kind=K.STUDENT_ASSIGNED).count(), 2000)
        self.assertEqual(Notification.objects.filter(kind=K.STUDENT_DUE).count(), 2000)
        self.assertEqual(Notification.objects.filter(kind=K.TEACHER_DEADLINE).count(), 1)
        self.assertLess(len(fanout_queries), 200)
        sources = list(StudentAssessmentAssignment.objects.select_related("student").order_by("pk"))
        attempts = {item.assignment_id: item for item in StudentAssessmentAttempt.objects.all()}
        students = {item.student_id: item.student for item in sources}
        with CaptureQueriesContext(connection) as queries:
            assignments_created(self.assessment, [(item, attempts[item.pk], True) for item in sources], students)
        self.assertEqual(Notification.objects.count(), 4001)
        # Retries are bounded batches, not per-recipient FK/validation queries.
        self.assertLess(len(queries), 100)

    def test_duplicate_class_request_does_not_create_more_events(self):
        from assessments.services import ClassAssignmentError
        assign_assessment_classes(self.assessment.pk, self.teacher, self.class_request())
        count = Notification.objects.count()
        with self.assertRaises(ClassAssignmentError):
            assign_assessment_classes(self.assessment.pk, self.teacher, self.class_request())
        self.assertEqual(Notification.objects.count(), count)
