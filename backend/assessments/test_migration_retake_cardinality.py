from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.db.migrations.exceptions import IrreversibleError
from django.test import TransactionTestCase


class RetakeCardinalityMigrationTests(TransactionTestCase):
    migrate_from = ("assessments", "0011_studentassessmentattempt")
    migrate_to = ("assessments", "0012_retake_attempt_cardinality")

    def setUp(self):
        super().setUp()
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        User = old_apps.get_model("accounts", "User")
        Assessment = old_apps.get_model("assessments", "Assessment")
        Assignment = old_apps.get_model(
            "assessments", "StudentAssessmentAssignment"
        )
        Attempt = old_apps.get_model("assessments", "StudentAssessmentAttempt")
        Draft = old_apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = old_apps.get_model("assessments", "Submission")

        teacher = User.objects.create(username="retake-migration-teacher", role="TEACHER")
        student = User.objects.create(username="retake-migration-student", role="STUDENT")
        assessment = Assessment.objects.create(
            created_by_id=teacher.pk,
            title="Retake migration",
            subject="Science",
            status="PUBLISHED",
            result_release_mode="IMMEDIATE",
        )
        assignment = Assignment.objects.create(
            assessment_id=assessment.pk,
            student_id=student.pk,
        )
        attempt = Attempt.objects.create(
            assignment_id=assignment.pk,
            attempt_number=1,
            status="COMPLETED",
        )
        self.assignment_id = assignment.pk
        self.draft_id = Draft.objects.create(
            assignment_id=assignment.pk,
            attempt_id=attempt.pk,
            revision=1,
        ).pk
        self.submission_id = Submission.objects.create(
            assignment_id=assignment.pk,
            attempt_id=attempt.pk,
            status="SCORED",
            earned_points=1,
            total_points=1,
        ).pk

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_to])
        self.apps = executor.loader.project_state([self.migrate_to]).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_forward_preserves_attempt_one_and_allows_attempt_two_rows(self):
        Attempt = self.apps.get_model("assessments", "StudentAssessmentAttempt")
        Draft = self.apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = self.apps.get_model("assessments", "Submission")

        first_draft = Draft.objects.get(pk=self.draft_id)
        first_submission = Submission.objects.get(pk=self.submission_id)
        attempt_two = Attempt.objects.create(
            assignment_id=self.assignment_id,
            attempt_number=2,
            status="READY",
        )
        second_draft = Draft.objects.create(
            assignment_id=self.assignment_id,
            attempt_id=attempt_two.pk,
            revision=0,
        )
        second_submission = Submission.objects.create(
            assignment_id=self.assignment_id,
            attempt_id=attempt_two.pk,
            status="SCORED",
            earned_points=1,
            total_points=1,
        )

        self.assertEqual(first_draft.attempt.attempt_number, 1)
        self.assertEqual(first_submission.attempt.attempt_number, 1)
        self.assertNotEqual(first_draft.pk, second_draft.pk)
        self.assertNotEqual(first_submission.pk, second_submission.pk)
        self.assertEqual(
            Submission.objects.filter(assignment_id=self.assignment_id).count(),
            2,
        )

    def test_reverse_preserves_legacy_rows_before_attempt_two_is_used(self):
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        Draft = old_apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = old_apps.get_model("assessments", "Submission")

        self.assertTrue(Draft.objects.filter(pk=self.draft_id).exists())
        self.assertTrue(Submission.objects.filter(pk=self.submission_id).exists())

    def test_reverse_refuses_data_loss_after_attempt_two_is_used(self):
        Attempt = self.apps.get_model("assessments", "StudentAssessmentAttempt")
        Draft = self.apps.get_model("assessments", "StudentAssessmentDraft")
        Submission = self.apps.get_model("assessments", "Submission")
        attempt_two = Attempt.objects.create(
            assignment_id=self.assignment_id,
            attempt_number=2,
            status="COMPLETED",
        )
        Draft.objects.create(
            assignment_id=self.assignment_id,
            attempt_id=attempt_two.pk,
            revision=0,
        )
        Submission.objects.create(
            assignment_id=self.assignment_id,
            attempt_id=attempt_two.pk,
            status="SCORED",
            earned_points=1,
            total_points=1,
        )

        executor = MigrationExecutor(connection)
        with self.assertRaisesMessage(
            IrreversibleError,
            "Cannot restore one-row-per-assignment cardinality",
        ):
            executor.migrate([self.migrate_from])

        self.assertEqual(
            Submission.objects.filter(assignment_id=self.assignment_id).count(),
            2,
        )
