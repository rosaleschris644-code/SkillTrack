from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class AnswerReviewMigrationTests(TransactionTestCase):
    def test_existing_assessment_and_history_are_preserved_with_after_close_default(self):
        executor = MigrationExecutor(connection)
        leaves = executor.loader.graph.leaf_nodes()
        try:
            old = ("assessments", "0020_ai_question_batch_approval")
            executor.migrate([old])
            apps = executor.loader.project_state([old]).apps
            User = apps.get_model("accounts", "User")
            Assessment = apps.get_model("assessments", "Assessment")
            actor = User.objects.create(username="review-migration", role="TEACHER")
            record = Assessment.objects.create(created_by_id=actor.pk, title="Historical", subject="Science", status="ARCHIVED")
            executor = MigrationExecutor(connection)
            target = ("assessments", "0021_assessment_answer_review_policy")
            executor.migrate([target])
            Assessment = executor.loader.project_state([target]).apps.get_model("assessments", "Assessment")
            retained = Assessment.objects.get(pk=record.pk)
            self.assertEqual((retained.title, retained.status, retained.created_by_id), ("Historical", "ARCHIVED", actor.pk))
            self.assertEqual(retained.answer_review_policy, "AFTER_CLOSE")
        finally:
            MigrationExecutor(connection).migrate(leaves)
