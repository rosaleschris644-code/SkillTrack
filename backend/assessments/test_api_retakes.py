from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import close_old_connections
from django.db import connection
from django.db import IntegrityError
from django.db import transaction
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from parent_portal.models import ParentReportRequest
from parent_portal.models import ParentStudentLink
from parent_portal.services import list_parent_reportable_submissions

from .models import Assessment
from .models import Choice
from .models import Question
from .models import ResultRecommendation
from .models import StudentAssessmentAttempt
from .models import StudentAssessmentAssignment
from .models import StudentAssessmentDraft
from .models import Submission
from .services import assign_student
from .services import close_assessment
from .services import grant_assessment_retake
from .services import load_student_assessment_draft
from .services import save_student_assessment_draft
from .services import submit_assessment_answers


class RetakeGrantAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="retake-owner",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="retake-other-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin = user_model.objects.create_user(
            username="retake-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="retake-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="retake-other-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="retake-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def make_assessment(
        self,
        *,
        owner=None,
        status_value=Assessment.Status.PUBLISHED,
        **overrides,
    ):
        values = {
            "created_by": owner or self.teacher,
            "title": "Retake assessment",
            "subject": "Science",
            "status": status_value,
        }
        values.update(overrides)
        assessment = Assessment.objects.create(
            **values,
        )
        question = Question.objects.create(
            assessment=assessment,
            prompt="Which change is chemical?",
            position=1,
            points=1,
        )
        correct = Choice.objects.create(
            question=question,
            text="Burning paper",
            position=1,
            is_correct=True,
        )
        Choice.objects.create(
            question=question,
            text="Melting ice",
            position=2,
            is_correct=False,
        )
        return assessment, question, correct

    def make_assignment(self, assessment, *, student=None):
        return assign_student(
            assessment.pk,
            assessment.created_by,
            (student or self.student).pk,
        )

    def complete_attempt_one(self, assignment, question, choice):
        return submit_assessment_answers(
            assignment.pk,
            assignment.student,
            [{"question_id": question.pk, "choice_id": choice.pk}],
        )

    def url(self, assessment, assignment):
        return reverse(
            "assessments:assignment-grant-retake",
            kwargs={
                "assessment_id": assessment.pk,
                "assignment_id": assignment.pk,
            },
        )

    def grant(self, assessment, assignment, *, actor=None, body=None):
        self.client.force_authenticate(actor or self.teacher)
        return self.client.post(
            self.url(assessment, assignment),
            {} if body is None else body,
            format="json",
        )

    def test_owner_grants_attempt_two_after_completed_attempt(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)

        response = self.grant(assessment, assignment)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data),
            {"id", "assignment_id", "attempt_number", "status", "granted_at"},
        )
        self.assertEqual(response.data["assignment_id"], assignment.pk)
        self.assertEqual(response.data["attempt_number"], 2)
        self.assertEqual(response.data["status"], StudentAssessmentAttempt.Status.READY)
        attempt_two = assignment.attempts.get(attempt_number=2)
        self.assertEqual(attempt_two.granted_by, self.teacher)
        self.assertTrue(Submission.objects.filter(pk=first_submission.pk).exists())

    def test_teacher_assignment_list_exposes_bounded_grant_eligibility(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)
        self.client.force_authenticate(self.teacher)

        before = self.client.get(
            reverse(
                "assessments:assignment-list-create",
                kwargs={"assessment_id": assessment.pk},
            )
        )
        self.grant(assessment, assignment)
        self.client.force_authenticate(self.teacher)
        after = self.client.get(
            reverse(
                "assessments:assignment-list-create",
                kwargs={"assessment_id": assessment.pk},
            )
        )

        self.assertTrue(before.data[0]["can_grant_retake"])
        self.assertEqual(before.data[0]["current_attempt_number"], 1)
        self.assertEqual(before.data[0]["current_attempt_status"], "COMPLETED")
        self.assertTrue(before.data[0]["has_submission_history"])
        self.assertFalse(after.data[0]["can_grant_retake"])
        self.assertEqual(after.data[0]["current_attempt_number"], 2)
        self.assertEqual(after.data[0]["current_attempt_status"], "READY")
        self.assertFalse(after.data[0]["is_submitted"])
        self.assertTrue(after.data[0]["has_submission_history"])

    def test_owner_grants_after_effectively_expired_attempt(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        attempt_one = assignment.attempts.get(attempt_number=1)
        assignment.due_at = timezone.now() - timedelta(minutes=1)
        assignment.save(update_fields=("due_at",))
        save = StudentAssessmentDraft.objects.create(
            assignment=assignment,
            attempt=attempt_one,
            revision=1,
        )

        response = self.grant(assessment, assignment)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        attempt_one.refresh_from_db()
        self.assertEqual(attempt_one.status, StudentAssessmentAttempt.Status.EXPIRED)
        self.assertTrue(StudentAssessmentDraft.objects.filter(pk=save.pk).exists())
        attempt_two = assignment.attempts.get(attempt_number=2)
        self.assertFalse(
            StudentAssessmentDraft.objects.filter(attempt=attempt_two).exists()
        )

    def test_ready_and_active_attempts_reject_grant(self):
        for attempt_status in (
            StudentAssessmentAttempt.Status.READY,
            StudentAssessmentAttempt.Status.ACTIVE,
        ):
            with self.subTest(attempt_status=attempt_status):
                assessment, _question, _correct = self.make_assessment()
                assignment = self.make_assignment(assessment, student=self.other_student)
                attempt = assignment.attempts.get(attempt_number=1)
                attempt.status = attempt_status
                attempt.save(update_fields=("status",))

                response = self.grant(assessment, assignment)

                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertEqual(
                    response.data["code"],
                    "assignment.retake_invalid_transition",
                )
                self.assertEqual(assignment.attempts.count(), 1)

    def test_closed_and_archived_assessments_reject_grant(self):
        for lifecycle_status in (Assessment.Status.CLOSED, Assessment.Status.ARCHIVED):
            with self.subTest(lifecycle_status=lifecycle_status):
                assessment, _question, _correct = self.make_assessment(
                    status_value=lifecycle_status,
                )
                # Direct fixture creation mirrors preserved historical data.
                assignment = StudentAssessmentAssignment.objects.create(
                    assessment=assessment,
                    student=self.other_student,
                )
                StudentAssessmentAttempt.objects.create(
                    assignment=assignment,
                    attempt_number=1,
                    status=StudentAssessmentAttempt.Status.EXPIRED,
                )

                response = self.grant(assessment, assignment)

                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertEqual(assignment.attempts.count(), 1)

    def test_cross_owner_wrong_assignment_and_missing_targets_are_safe_404(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)
        other_assessment, _question, _choice = self.make_assessment(owner=self.other_teacher)
        wrong_assignment = self.make_assignment(other_assessment, student=self.other_student)

        self.client.force_authenticate(self.other_teacher)
        cross_owner = self.client.post(self.url(assessment, assignment), {}, format="json")
        wrong = self.client.post(self.url(assessment, wrong_assignment), {}, format="json")
        missing = self.client.post(
            reverse(
                "assessments:assignment-grant-retake",
                kwargs={"assessment_id": assessment.pk, "assignment_id": 999999},
            ),
            {},
            format="json",
        )

        self.assertEqual(cross_owner.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(wrong.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(missing.status_code, status.HTTP_404_NOT_FOUND)

    def test_student_parent_and_anonymous_are_denied(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)
        for actor in (self.student, self.parent):
            with self.subTest(role=actor.role):
                self.client.force_authenticate(actor)
                response = self.client.post(self.url(assessment, assignment), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.client.force_authenticate(user=None)
        response = self.client.post(self.url(assessment, assignment), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_can_grant_owned_assessment_retake(self):
        assessment, question, correct = self.make_assessment(owner=self.admin)
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)

        response = self.grant(assessment, assignment, actor=self.admin)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(assignment.attempts.get(attempt_number=2).granted_by, self.admin)

    def test_non_empty_body_is_rejected_without_granting(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)

        response = self.grant(assessment, assignment, body={"attempt": 2})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(assignment.attempts.count(), 1)

    def test_grant_endpoint_does_not_expose_read_update_or_revoke_methods(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)
        self.client.force_authenticate(self.teacher)

        for method in (self.client.get, self.client.patch, self.client.delete):
            with self.subTest(method=method.__name__):
                response = method(self.url(assessment, assignment), format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )

    def test_duplicate_grant_is_idempotent_and_never_creates_attempt_three(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)

        first = self.grant(assessment, assignment)
        second = self.grant(assessment, assignment)

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data, second.data)
        self.assertEqual(
            list(assignment.attempts.values_list("attempt_number", flat=True)),
            [1, 2],
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            StudentAssessmentAttempt.objects.create(
                assignment=assignment,
                attempt_number=3,
            )

    def test_delayed_duplicate_grant_rejects_after_attempt_two_starts(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        self.complete_attempt_one(assignment, question, correct)
        self.grant(assessment, assignment)
        attempt_two = assignment.attempts.get(attempt_number=2)
        attempt_two.status = StudentAssessmentAttempt.Status.ACTIVE
        attempt_two.save(update_fields=("status",))

        response = self.grant(assessment, assignment)

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            response.data["code"],
            "assignment.retake_invalid_transition",
        )
        self.assertEqual(assignment.attempts.count(), 2)

    def test_attempt_two_uses_clean_draft_and_second_submission(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)
        self.grant(assessment, assignment)

        initial = load_student_assessment_draft(assignment.pk, self.student)
        saved = save_student_assessment_draft(
            assignment.pk,
            self.student,
            revision=initial.revision,
            answers=[{"question_id": question.pk, "choice_id": correct.pk}],
        )
        second_submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "choice_id": correct.pk}],
        )

        self.assertEqual(initial.revision, 0)
        self.assertEqual(saved.revision, 1)
        self.assertNotEqual(first_submission.pk, second_submission.pk)
        self.assertEqual(first_submission.attempt.attempt_number, 1)
        self.assertEqual(second_submission.attempt.attempt_number, 2)
        self.assertEqual(Submission.objects.filter(assignment=assignment).count(), 2)
        self.assertEqual(second_submission.earned_points, 1)

    def test_student_assignment_routes_follow_attempt_two_without_reusing_attempt_one(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)
        self.grant(assessment, assignment)
        self.client.force_authenticate(self.student)

        assigned = self.client.get(reverse("assessments:assigned-list"))
        result_before = self.client.get(
            reverse(
                "assessments:assigned-result",
                kwargs={"assignment_id": assignment.pk},
            )
        )
        draft_before = self.client.get(
            reverse(
                "assessments:assigned-draft",
                kwargs={"assignment_id": assignment.pk},
            )
        )
        submitted = self.client.post(
            reverse(
                "assessments:assigned-submit",
                kwargs={"assignment_id": assignment.pk},
            ),
            {
                "answers": [
                    {"question_id": question.pk, "choice_id": correct.pk},
                ]
            },
            format="json",
        )

        self.assertEqual(assigned.status_code, status.HTTP_200_OK)
        self.assertFalse(assigned.data[0]["is_submitted"])
        self.assertIsNone(assigned.data[0]["submitted_at"])
        self.assertEqual(result_before.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(result_before.data["code"], "submission.not_found")
        self.assertEqual(draft_before.status_code, status.HTTP_200_OK)
        self.assertEqual(draft_before.data["answers"], [])
        self.assertEqual(submitted.status_code, status.HTTP_200_OK)
        self.assertNotEqual(submitted.data["id"], first_submission.pk)
        self.assertEqual(Submission.objects.filter(assignment=assignment).count(), 2)

    def test_timed_attempt_two_gets_a_fresh_authoritative_start(self):
        assessment, _question, _correct = self.make_assessment(duration_minutes=10)
        assignment = self.make_assignment(assessment)
        attempt_one = assignment.attempts.get(attempt_number=1)
        old_start = timezone.now() - timedelta(hours=1)
        assignment.started_at = old_start
        assignment.expires_at = old_start + timedelta(minutes=10)
        assignment.save(update_fields=("started_at", "expires_at"))
        attempt_one.started_at = assignment.started_at
        attempt_one.expires_at = assignment.expires_at
        attempt_one.status = StudentAssessmentAttempt.Status.EXPIRED
        attempt_one.save(update_fields=("started_at", "expires_at", "status"))
        self.grant(assessment, assignment)
        self.client.force_authenticate(self.student)

        response = self.client.post(
            reverse(
                "assessments:assigned-start",
                kwargs={"assignment_id": assignment.pk},
            ),
            {},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        attempt_two = assignment.attempts.get(attempt_number=2)
        self.assertGreater(attempt_two.started_at, old_start)
        self.assertEqual(
            attempt_two.expires_at,
            attempt_two.started_at + timedelta(minutes=10),
        )
        attempt_one.refresh_from_db()
        self.assertEqual(attempt_one.started_at, old_start)

    def test_attempt_one_recommendation_is_not_exposed_during_attempt_two(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)
        ResultRecommendation.objects.create(
            submission=first_submission,
            status=ResultRecommendation.Status.APPROVED,
            source=ResultRecommendation.Source.RULE_BASED,
            generated_content="Review the first attempt.",
            final_content="Review the first attempt.",
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        self.grant(assessment, assignment)
        self.client.force_authenticate(self.student)

        response = self.client.get(
            reverse(
                "assessments:assigned-recommendation",
                kwargs={"assignment_id": assignment.pk},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_parent_candidate_list_selects_only_the_latest_submitted_attempt(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)
        self.grant(assessment, assignment)
        second_submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "choice_id": correct.pk}],
        )
        close_assessment(assessment.pk, self.teacher)
        ParentStudentLink.objects.create(
            parent=self.parent,
            student=self.student,
            is_verified=True,
        )

        candidates = list(list_parent_reportable_submissions(self.parent))

        self.assertEqual([item.pk for item in candidates], [second_submission.pk])
        self.assertTrue(Submission.objects.filter(pk=first_submission.pk).exists())

    def test_parent_can_request_only_latest_submission_while_historical_report_remains(self):
        assessment, question, correct = self.make_assessment()
        assignment = self.make_assignment(assessment)
        first_submission = self.complete_attempt_one(assignment, question, correct)
        ParentStudentLink.objects.create(
            parent=self.parent,
            student=self.student,
            is_verified=True,
        )
        historical_request = ParentReportRequest.objects.create(
            parent=self.parent,
            submission=first_submission,
            status=ParentReportRequest.Status.APPROVED,
            reviewed_by=self.teacher,
            reviewed_at=timezone.now(),
        )
        self.grant(assessment, assignment)
        incorrect = question.choices.get(is_correct=False)
        second_submission = submit_assessment_answers(
            assignment.pk,
            self.student,
            [{"question_id": question.pk, "choice_id": incorrect.pk}],
        )
        close_assessment(assessment.pk, self.teacher)
        self.client.force_authenticate(self.parent)

        old_request_response = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": first_submission.pk},
            format="json",
        )
        historical_response = self.client.get(
            reverse(
                "parent_portal:request-detail",
                kwargs={"request_id": historical_request.pk},
            )
        )
        latest_request_response = self.client.post(
            reverse("parent_portal:request-list-create"),
            {"submission_id": second_submission.pk},
            format="json",
        )

        self.assertEqual(old_request_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(historical_response.status_code, status.HTTP_200_OK)
        self.assertEqual(historical_response.data["status"], "APPROVED")
        self.assertEqual(historical_response.data["submission_id"], first_submission.pk)
        self.assertEqual(historical_response.data["report"]["earned_points"], 1)
        self.assertEqual(latest_request_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            latest_request_response.data["submission_id"],
            second_submission.pk,
        )
        self.assertEqual(
            ParentReportRequest.objects.filter(
                parent=self.parent,
                submission=first_submission,
            ).count(),
            1,
        )


class RetakeGrantConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.teacher = user_model.objects.create_user(
            username="retake-concurrency-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        self.student = user_model.objects.create_user(
            username="retake-concurrency-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="Concurrent retake",
            subject="Science",
            status=Assessment.Status.PUBLISHED,
        )
        self.assignment = assign_student(
            self.assessment.pk,
            self.teacher,
            self.student.pk,
        )
        attempt = self.assignment.attempts.get(attempt_number=1)
        attempt.status = StudentAssessmentAttempt.Status.COMPLETED
        attempt.save(update_fields=("status",))

    def grant_in_thread(self, barrier):
        close_old_connections()
        try:
            teacher = type(self.teacher).objects.get(pk=self.teacher.pk)
            barrier.wait()
            attempt = grant_assessment_retake(
                self.assessment.pk,
                teacher,
                self.assignment.pk,
            )
            return attempt.pk
        finally:
            close_old_connections()

    def test_concurrent_duplicate_grant_creates_one_attempt_two(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-lock concurrency contract requires PostgreSQL.")
        barrier = Barrier(2)
        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(self.grant_in_thread, barrier),
                executor.submit(self.grant_in_thread, barrier),
            ]
            attempt_ids = [future.result(timeout=10) for future in futures]

        self.assertEqual(attempt_ids[0], attempt_ids[1])
        self.assertEqual(
            self.assignment.attempts.filter(attempt_number=2).count(),
            1,
        )
