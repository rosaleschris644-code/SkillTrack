from uuid import uuid4

from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class QuestionBankFoundationMigrationTests(TransactionTestCase):
    migrate_from = ("assessments", "0013_assessment_randomize_delivery_order")
    migrate_to = (
        "assessments",
        "0014_questionbankitem_questionbankitemskill_and_more",
    )

    def setUp(self):
        super().setUp()
        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps

        User = old_apps.get_model("accounts", "User")
        Assessment = old_apps.get_model("assessments", "Assessment")
        Question = old_apps.get_model("assessments", "Question")

        teacher = User.objects.create(
            username="question-bank-migration-teacher",
            role="TEACHER",
        )
        assessment = Assessment.objects.create(
            created_by_id=teacher.pk,
            title="Existing assessment",
            subject="Science",
            status="DRAFT",
            result_release_mode="IMMEDIATE",
        )
        self.question_id = Question.objects.create(
            assessment_id=assessment.pk,
            prompt="Existing operational question",
            position=1,
            points=1,
        ).pk

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_to])
        self.apps = executor.loader.project_state([self.migrate_to]).apps
        self.teacher_id = teacher.pk

    def tearDown(self):
        executor = MigrationExecutor(connection)
        executor.migrate(executor.loader.graph.leaf_nodes())
        super().tearDown()

    def test_forward_starts_empty_and_reverse_drops_only_question_bank_tables(self):
        CurriculumFramework = self.apps.get_model(
            "academics",
            "CurriculumFramework",
        )
        CurriculumSubject = self.apps.get_model("academics", "CurriculumSubject")
        GradeLevel = self.apps.get_model("academics", "GradeLevel")
        Skill = self.apps.get_model("academics", "Skill")
        Subject = self.apps.get_model("academics", "Subject")
        Question = self.apps.get_model("assessments", "Question")
        QuestionBankItem = self.apps.get_model("assessments", "QuestionBankItem")
        QuestionBankChoice = self.apps.get_model(
            "assessments",
            "QuestionBankChoice",
        )
        QuestionBankItemSkill = self.apps.get_model(
            "assessments",
            "QuestionBankItemSkill",
        )

        self.assertEqual(QuestionBankItem.objects.count(), 0)
        self.assertTrue(Question.objects.filter(pk=self.question_id).exists())

        framework = CurriculumFramework.objects.create(
            code="QB-MIG",
            name="Question Bank Migration Framework",
        )
        grade = GradeLevel.objects.create(
            name="Question Bank Migration Grade",
            position=99,
        )
        subject = Subject.objects.create(name="Question Bank Migration Subject")
        curriculum_subject = CurriculumSubject.objects.create(
            framework_id=framework.pk,
            subject_id=subject.pk,
            grade_level_id=grade.pk,
        )
        skill = Skill.objects.create(name="Question Bank Migration Skill")
        item = QuestionBankItem.objects.create(
            owner_id=self.teacher_id,
            curriculum_subject_id=curriculum_subject.pk,
            question_type="MCQ",
            difficulty="easy",
            prompt="Migration item",
            explanation="Migration explanation",
            points=1,
            creation_request_id=uuid4(),
        )
        QuestionBankChoice.objects.create(
            bank_item_id=item.pk,
            text="Correct",
            position=1,
            is_correct=True,
        )
        QuestionBankChoice.objects.create(
            bank_item_id=item.pk,
            text="Incorrect",
            position=2,
            is_correct=False,
        )
        QuestionBankItemSkill.objects.create(
            bank_item_id=item.pk,
            skill_id=skill.pk,
        )

        executor = MigrationExecutor(connection)
        executor.migrate([self.migrate_from])
        old_apps = executor.loader.project_state([self.migrate_from]).apps
        OldQuestion = old_apps.get_model("assessments", "Question")

        self.assertTrue(OldQuestion.objects.filter(pk=self.question_id).exists())
        for model_name in (
            "QuestionBankItem",
            "QuestionBankChoice",
            "QuestionBankItemSkill",
        ):
            with self.subTest(model_name=model_name):
                with self.assertRaises(LookupError):
                    old_apps.get_model("assessments", model_name)
