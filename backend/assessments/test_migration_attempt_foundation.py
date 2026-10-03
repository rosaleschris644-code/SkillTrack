from datetime import timedelta

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from django.utils import timezone


class AttemptFoundationMigrationTests(TransactionTestCase):
    migrate_from = ("assessments", "0010_assessment_result_release")
    migrate_to = ("assessments", "0011_studentassessmentattempt")

    def setUp(self):
        super().setUp()

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        User = old_apps.get_model("accounts", "User")
        Assessment = old_apps.get_model("assessments", "Assessment")
        Assignment = old_apps.get_model(
            "assessments",
            "StudentAssessmentAssignment",
        )
        Draft = old_apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = old_apps.get_model("assessments", "Submission")

        teacher = User.objects.create(
            username="attempt-migration-teacher",
            role="TEACHER",
        )
        student = User.objects.create(
            username="attempt-migration-student",
            role="STUDENT",
        )
        now = timezone.now()

        def assessment(title, status="PUBLISHED"):
            return Assessment.objects.create(
                created_by_id=teacher.pk,
                title=title,
                subject="Science",
                status=status,
                result_release_mode="IMMEDIATE",
            )

        completed_assessment = assessment("Completed")
        self.completed_assignment_id = Assignment.objects.create(
            assessment_id=completed_assessment.pk,
            student_id=student.pk,
        ).pk
        self.submission_id = Submission.objects.create(
            assignment_id=self.completed_assignment_id,
            status="SCORED",
            earned_points=2,
            total_points=3,
        ).pk

        expired_assessment = assessment("Expired")
        self.expired_assignment_id = Assignment.objects.create(
            assessment_id=expired_assessment.pk,
            student_id=student.pk,
            due_at=now - timedelta(minutes=1),
        ).pk

        cancelled_assessment = assessment("Cancelled", status="CLOSED")
        self.cancelled_assignment_id = Assignment.objects.create(
            assessment_id=cancelled_assessment.pk,
            student_id=student.pk,
        ).pk

        active_started_assessment = assessment("Active started")
        self.started_at = now - timedelta(minutes=5)
        self.expires_at = now + timedelta(minutes=25)
        self.active_started_assignment_id = Assignment.objects.create(
            assessment_id=active_started_assessment.pk,
            student_id=student.pk,
            started_at=self.started_at,
            expires_at=self.expires_at,
        ).pk

        active_draft_assessment = assessment("Active draft")
        self.active_draft_assignment_id = Assignment.objects.create(
            assessment_id=active_draft_assessment.pk,
            student_id=student.pk,
        ).pk
        self.draft_id = Draft.objects.create(
            assignment_id=self.active_draft_assignment_id,
            revision=1,
        ).pk

        ready_assessment = assessment("Ready")
        self.ready_assignment_id = Assignment.objects.create(
            assessment_id=ready_assessment.pk,
            student_id=student.pk,
        ).pk

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_to])
        self.apps = executor.loader.project_state([self.migrate_to]).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_existing_assignments_are_backfilled_and_linked_to_attempt_one(self):
        Attempt = self.apps.get_model(
            "assessments",
            "StudentAssessmentAttempt",
        )
        Draft = self.apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = self.apps.get_model("assessments", "Submission")

        expected_statuses = {
            self.completed_assignment_id: "COMPLETED",
            self.expired_assignment_id: "EXPIRED",
            self.cancelled_assignment_id: "CANCELLED",
            self.active_started_assignment_id: "ACTIVE",
            self.active_draft_assignment_id: "ACTIVE",
            self.ready_assignment_id: "READY",
        }

        attempts = {
            attempt.assignment_id: attempt
            for attempt in Attempt.objects.order_by("assignment_id")
        }

        self.assertEqual(set(attempts), set(expected_statuses))

        for assignment_id, expected_status in expected_statuses.items():
            attempt = attempts[assignment_id]
            self.assertEqual(attempt.attempt_number, 1)
            self.assertEqual(attempt.status, expected_status)
            self.assertIsNotNone(attempt.granted_at)
            self.assertIsNone(attempt.granted_by_id)

        started_attempt = attempts[self.active_started_assignment_id]
        self.assertEqual(started_attempt.started_at, self.started_at)
        self.assertEqual(started_attempt.expires_at, self.expires_at)

        submission = Submission.objects.get(pk=self.submission_id)
        self.assertEqual(
            submission.attempt_id,
            attempts[self.completed_assignment_id].pk,
        )

        draft = Draft.objects.get(pk=self.draft_id)
        self.assertEqual(
            draft.attempt_id,
            attempts[self.active_draft_assignment_id].pk,
        )

    def test_reverse_preserves_legacy_assignment_draft_and_submission_rows(self):
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        Assignment = old_apps.get_model(
            "assessments",
            "StudentAssessmentAssignment",
        )
        Draft = old_apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = old_apps.get_model("assessments", "Submission")

        self.assertEqual(Assignment.objects.count(), 6)
        self.assertTrue(
            Draft.objects.filter(pk=self.draft_id).exists()
        )
        self.assertTrue(
            Submission.objects.filter(pk=self.submission_id).exists()
        )
        with self.assertRaises(LookupError):
            old_apps.get_model("assessments", "StudentAssessmentAttempt")
