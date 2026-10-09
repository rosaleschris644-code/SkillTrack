from django.core.exceptions import FieldDoesNotExist
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class RandomizationMigrationTests(TransactionTestCase):
    migrate_from = ("assessments", "0012_retake_attempt_cardinality")
    migrate_to = ("assessments", "0013_assessment_randomize_delivery_order")

    def setUp(self):
        super().setUp()
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        User = old_apps.get_model("accounts", "User")
        Assessment = old_apps.get_model("assessments", "Assessment")
        teacher = User.objects.create(
            username="randomization-migration-teacher",
            role="TEACHER",
        )
        self.assessment_id = Assessment.objects.create(
            created_by_id=teacher.pk,
            title="Existing assessment",
            subject="Science",
            status="DRAFT",
        ).pk

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_to])
        self.apps = executor.loader.project_state([self.migrate_to]).apps

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_forward_defaults_existing_and_new_assessments_to_false(self):
        Assessment = self.apps.get_model("assessments", "Assessment")

        existing = Assessment.objects.get(pk=self.assessment_id)
        created = Assessment.objects.create(
            created_by_id=existing.created_by_id,
            title="New assessment",
            subject="Science",
            status="DRAFT",
        )

        self.assertFalse(existing.randomize_delivery_order)
        self.assertFalse(created.randomize_delivery_order)

    def test_reverse_removes_only_the_additive_field_and_preserves_rows(self):
        Assessment = self.apps.get_model("assessments", "Assessment")
        Assessment.objects.filter(pk=self.assessment_id).update(
            randomize_delivery_order=True,
        )

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps
        OldAssessment = old_apps.get_model("assessments", "Assessment")

        self.assertTrue(OldAssessment.objects.filter(pk=self.assessment_id).exists())
        with self.assertRaises(FieldDoesNotExist):
            OldAssessment._meta.get_field("randomize_delivery_order")
