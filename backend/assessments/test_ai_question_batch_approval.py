"""Atomic reviewed-draft insertion. No test invokes an AI provider."""

from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Barrier, Event
from unittest import skipUnless
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.db import IntegrityError, close_old_connections, connection, transaction
from django.db.migrations.executor import MigrationExecutor
from django.http import Http404
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework.test import APITestCase

from academics.models import CurriculumFramework, CurriculumSubject, GradeLevel, Skill, Subject
from .models import Assessment, AiQuestionBatchApproval, Choice, Question, QuestionSkill
from .services import (
    AiQuestionBatchApprovalError, approve_ai_question_batch, approve_ai_question_draft,
    publish_assessment,
)


class BatchFixtures:
    def make_data(self):
        user = get_user_model()
        self.teacher = user.objects.create_user(username="batch-teacher", role="TEACHER")
        self.other = user.objects.create_user(username="batch-other", role="TEACHER")
        self.assessment = Assessment.objects.create(
            created_by=self.teacher, title="Reviewed batch", subject="Science",
        )
        self.skill = Skill.objects.create(name="Cells")

    def item(self, index=1):
        return {
            "draft_id": f"draft-{index}", "prompt": f"Reviewed question {index}?",
            "points": index, "skill_id": self.skill.pk,
            "choices": [
                {"text": "First", "is_correct": True},
                {"text": "Second", "is_correct": False},
                {"text": "Third", "is_correct": False},
                {"text": "Fourth", "is_correct": False},
            ],
        }

    def payload(self, count=2):
        return {"operation_id": str(uuid4()), "drafts": [self.item(i) for i in range(1, count + 1)]}

    def url(self, assessment=None):
        return reverse("assessments:ai-question-draft-approve-batch", kwargs={
            "assessment_id": (assessment or self.assessment).pk,
        })

    def call(self, payload, actor=None):
        return approve_ai_question_batch(self.assessment.pk, actor or self.teacher, **payload)

    def assert_empty(self):
        for model in (Question, Choice, QuestionSkill, AiQuestionBatchApproval):
            self.assertEqual(model.objects.count(), 0)


class AiQuestionBatchMigrationTests(TransactionTestCase):
    def test_additive_migration_preserves_existing_question_content(self):
        before = [("assessments", "0019_assessment_integrity_signals")]
        after = [("assessments", "0020_ai_question_batch_approval")]
        executor = MigrationExecutor(connection)
        try:
            executor.migrate(before)
            old_apps = executor.loader.project_state(before).apps
            actor = old_apps.get_model("accounts", "User").objects.create(
                username="legacy-batch-migration", role="TEACHER",
            )
            old_assessment = old_apps.get_model("assessments", "Assessment")
            old_question = old_apps.get_model("assessments", "Question")
            old_choice = old_apps.get_model("assessments", "Choice")
            assessment = old_assessment.objects.create(created_by_id=actor.pk, title="Legacy", subject="Science")
            question = old_question.objects.create(assessment_id=assessment.pk, prompt="Legacy prompt", position=2, points=3)
            old_choice.objects.create(question_id=question.pk, text="Legacy answer", position=1, is_correct=True)
            expected = {
                "Assessment": list(old_assessment.objects.values()),
                "Question": list(old_question.objects.values()),
                "Choice": list(old_choice.objects.values()),
            }
            executor = MigrationExecutor(connection)
            executor.migrate(after)
            new_apps = executor.loader.project_state(after).apps
            for name, rows in expected.items():
                self.assertEqual(list(new_apps.get_model("assessments", name).objects.values()), rows)
            self.assertEqual(new_apps.get_model("assessments", "AiQuestionBatchApproval").objects.count(), 0)
            with connection.cursor() as cursor:
                constraints = connection.introspection.get_constraints(cursor, "assessments_aiquestionbatchapproval")
            self.assertTrue(constraints["ai_batch_actor_assess_op_uniq"]["unique"])
        finally:
            MigrationExecutor(connection).migrate(after)


class AiQuestionBatchApprovalTests(BatchFixtures, APITestCase):
    def setUp(self):
        self.make_data()
        self.client.force_authenticate(user=self.teacher)

    def post(self, payload):
        return self.client.post(self.url(), payload, format="json")

    def test_success_response_and_order(self):
        existing = Question.objects.create(assessment=self.assessment, prompt="Existing", position=4)
        response = self.post(self.payload(3))
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.data), {"operation_id", "assessment_id", "questions"})
        self.assertEqual(response.data["assessment_id"], self.assessment.pk)
        self.assertEqual([q["position"] for q in response.data["questions"]], [5, 6, 7])
        self.assertEqual([q["prompt"] for q in response.data["questions"]], [self.item(i)["prompt"] for i in (1, 2, 3)])
        self.assertEqual([q["points"] for q in response.data["questions"]], [1, 2, 3])
        for question in response.data["questions"]:
            self.assertEqual(set(question), {
                "id", "question_type", "prompt", "position", "points", "explanation",
                "choices", "accepted_answer_groups", "rubric_criteria", "skills",
            })
            self.assertEqual(question["question_type"], "MCQ")
            self.assertEqual(question["explanation"], "")
            self.assertEqual([c["position"] for c in question["choices"]], [1, 2, 3, 4])
            self.assertEqual(sum(c["is_correct"] for c in question["choices"]), 1)
            self.assertEqual([s["id"] for s in question["skills"]], [self.skill.pk])
        self.assertEqual(Choice.objects.count(), 12)
        self.assertEqual(QuestionSkill.objects.count(), 3)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)
        existing.refresh_from_db()
        self.assertEqual(existing.position, 4)
        self.assertIn("no-store", response["Cache-Control"])

    def test_one_item_batch(self):
        response = self.post(self.payload(1))
        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(response.data["questions"]), 1)

    def test_invalid_later_item_is_validated_before_any_question_insert(self):
        payload = self.payload()
        payload["drafts"][1]["choices"][1]["is_correct"] = True
        with patch("assessments.services.Question.objects.create") as create:
            self.assertEqual(self.post(payload).status_code, 400)
            create.assert_not_called()
        self.assert_empty()

    def test_strict_invalid_payloads(self):
        mutations = [
            lambda p: p.update(extra=True),
            lambda p: p.update(operation_id="invalid"),
            lambda p: p.update(operation_id=1),
            lambda p: p.pop("operation_id"),
            lambda p: p.update(drafts=[]),
            lambda p: p.update(drafts=[self.item(i) for i in range(1, 5)]),
            lambda p: p["drafts"][1].update(draft_id="draft-1"),
            lambda p: p["drafts"][0].update(prompt=" "),
            lambda p: p["drafts"][0].update(prompt="x" * 501),
            lambda p: p["drafts"][0].update(points=True),
            lambda p: p["drafts"][0].update(points=1.5),
            lambda p: p["drafts"][0].update(points=0),
            lambda p: p["drafts"][0].update(points=101),
            lambda p: p["drafts"][0].update(skill_id=True),
            lambda p: p["drafts"][0].update(skill_id=2**63),
            lambda p: p["drafts"][0].update(extra=True),
            lambda p: p["drafts"][0]["choices"][0].update(extra=True),
            lambda p: p["drafts"][0]["choices"][0].update(text=""),
            lambda p: p["drafts"][0]["choices"][0].update(text=123),
            lambda p: p["drafts"][0]["choices"][0].update(is_correct="true"),
            lambda p: p["drafts"][0]["choices"][0].update(is_correct=False),
            lambda p: p["drafts"][0]["choices"][1].update(text=" FIRST "),
            lambda p: p["drafts"][0].update(choices=p["drafts"][0]["choices"][:3]),
        ]
        for mutate in mutations:
            with self.subTest(mutation=mutate):
                payload = self.payload()
                mutate(payload)
                response = self.post(payload)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "ai_batch.invalid_request")
                self.assert_empty()
        for payload in ([], None, "invalid", {"operation_id": str(uuid4()), "drafts": [None]}):
            with self.subTest(payload=payload):
                self.assertEqual(self.post(payload).status_code, 400)
                self.assert_empty()

    def test_identical_retry_is_durable_and_returns_original_snapshot(self):
        payload = self.payload()
        first = self.post(payload)
        Question.objects.filter(pk=first.data["questions"][0]["id"]).update(prompt="Later edit")
        Question.objects.filter(pk=first.data["questions"][1]["id"]).delete()
        self.skill.is_active = False
        self.skill.save()
        retry = self.post(deepcopy(payload))
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.data, first.data)
        self.assertEqual(Question.objects.count(), 1)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_canonical_whitespace_and_object_key_order_retry(self):
        payload = self.payload()
        first = self.post(payload)
        payload["drafts"][0]["prompt"] = "  " + payload["drafts"][0]["prompt"] + "  "
        payload["drafts"][0]["choices"][0]["text"] = " First "
        payload["drafts"][1] = dict(reversed(list(payload["drafts"][1].items())))
        retry = self.post(payload)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(first.data, retry.data)
        self.assertEqual(Question.objects.count(), 2)

    def test_changed_payload_and_reordered_batch_conflict(self):
        payload = self.payload()
        self.assertEqual(self.post(payload).status_code, 201)
        changed = deepcopy(payload)
        changed["drafts"][0]["prompt"] = "Different question"
        response = self.post(changed)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "ai_batch.idempotency_conflict")
        payload["drafts"].reverse()
        self.assertEqual(self.post(payload).status_code, 409)
        self.assertEqual(Question.objects.count(), 2)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_fresh_uuid_is_a_genuine_new_operation(self):
        payload = self.payload()
        self.assertEqual(self.post(payload).status_code, 201)
        payload["operation_id"] = str(uuid4())
        self.assertEqual(self.post(payload).status_code, 201)
        self.assertEqual(list(Question.objects.values_list("position", flat=True)), [1, 2, 3, 4])

    def test_uuid_scoped_to_assessment_and_actor(self):
        payload = self.payload()
        self.assertEqual(self.post(payload).status_code, 201)
        for owner in (self.teacher, self.other):
            other = Assessment.objects.create(created_by=owner, title="Other", subject="Science")
            self.client.force_authenticate(user=owner)
            self.assertEqual(self.client.post(self.url(other), payload, format="json").status_code, 201)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 3)

    def test_database_unique_receipt_identity(self):
        self.post(self.payload())
        receipt = AiQuestionBatchApproval.objects.get()
        with self.assertRaises(IntegrityError), transaction.atomic():
            AiQuestionBatchApproval.objects.create(
                actor=receipt.actor, assessment=receipt.assessment, operation_id=receipt.operation_id,
                payload_fingerprint=receipt.payload_fingerprint, response_snapshot=receipt.response_snapshot,
            )

    def test_persistence_failure_on_second_question_rolls_back_all(self):
        create = Question.objects.create
        def fail_second(**kwargs):
            if kwargs["position"] == 2:
                raise IntegrityError("private database detail")
            return create(**kwargs)
        with patch("assessments.services.Question.objects.create", side_effect=fail_second):
            response = self.post(self.payload())
        self.assertEqual(response.status_code, 409)
        self.assertNotIn("private", str(response.data))
        self.assert_empty()

    def test_child_failure_rolls_back_all(self):
        with patch("assessments.services.QuestionSkill.objects.create", side_effect=IntegrityError("private")):
            self.assertEqual(self.post(self.payload()).status_code, 409)
        self.assert_empty()

    def test_receipt_failure_rolls_back_all_and_retry_can_succeed(self):
        payload = self.payload()
        with patch("assessments.services.AiQuestionBatchApproval.objects.create", side_effect=IntegrityError("private")):
            self.assertEqual(self.post(payload).status_code, 409)
        self.assert_empty()
        self.assertEqual(self.post(payload).status_code, 201)

    def test_outer_transaction_rollback_removes_receipt_and_questions(self):
        payload = self.payload()
        with self.assertRaises(RuntimeError):
            with transaction.atomic():
                self.call(payload)
                raise RuntimeError("source rollback")
        self.assert_empty()
        self.assertTrue(self.call(payload)[1])

    def test_authentication_roles_and_inactive_teacher(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.post(self.payload()).status_code, 401)
        for role in ("ADMIN", "PARENT", "STUDENT"):
            actor = get_user_model().objects.create_user(username=role, role=role, is_superuser=True)
            self.client.force_authenticate(user=actor)
            self.assertEqual(self.post(self.payload()).status_code, 403)
        self.teacher.is_active = False
        self.teacher.save()
        self.client.force_authenticate(user=self.teacher)
        self.assertEqual(self.post(self.payload()).status_code, 403)
        self.assert_empty()

    def test_cross_owner_and_missing_assessment_are_404(self):
        self.client.force_authenticate(user=self.other)
        self.assertEqual(self.post(self.payload()).status_code, 404)
        response = self.client.post(reverse("assessments:ai-question-draft-approve-batch", kwargs={"assessment_id": 999999}), self.payload(), format="json")
        self.assertEqual(response.status_code, 404)
        self.assert_empty()

    def test_all_non_draft_states_rejected_including_completed_retry(self):
        payload = self.payload()
        self.assertEqual(self.post(payload).status_code, 201)
        for state in Assessment.Status.values:
            if state == Assessment.Status.DRAFT:
                continue
            self.assessment.status = state
            self.assessment.save()
            self.assertEqual(self.post(payload).status_code, 404)
            self.assertEqual(self.post(self.payload()).status_code, 404)
        self.assertEqual(Question.objects.count(), 2)

    def test_inactive_and_nonexistent_skills_reject_before_writes(self):
        for skill_id in (self.skill.pk, 999999):
            self.skill.is_active = False
            self.skill.save()
            payload = self.payload()
            payload["drafts"][1]["skill_id"] = skill_id
            with patch("assessments.services.Question.objects.create") as create:
                response = self.post(payload)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "ai_batch.invalid_skill")
                create.assert_not_called()
            self.assert_empty()

    def test_invalid_skill_in_later_item_prevents_all_inserts(self):
        payload = self.payload()
        invalid = Skill.objects.create(name="Inactive", is_active=False)
        payload["drafts"][1]["skill_id"] = invalid.pk
        with patch("assessments.services.Question.objects.create") as create:
            self.assertEqual(self.post(payload).status_code, 400)
            create.assert_not_called()
        self.assert_empty()

    def test_curriculum_compatibility_and_retained_inactive_offering(self):
        offering = CurriculumSubject.objects.create(
            framework=CurriculumFramework.objects.create(code="BATCH", name="Batch"),
            subject=Subject.objects.create(name="Science"),
            grade_level=GradeLevel.objects.create(name="Grade 7", position=1),
        )
        self.assessment.curriculum_subject = offering
        self.assessment.save()
        self.assertEqual(self.post(self.payload()).status_code, 400)
        self.assert_empty()
        self.skill.curriculum_subjects.add(offering)
        offering.is_active = False
        offering.save()
        self.assertEqual(self.post(self.payload()).status_code, 201)

    def test_service_rejects_invalid_input_and_unauthorized_actor(self):
        payload = self.payload()
        payload["drafts"][1]["choices"][0]["is_correct"] = False
        with self.assertRaises(AiQuestionBatchApprovalError):
            self.call(payload)
        self.teacher.role = "STUDENT"
        self.teacher.save()
        with self.assertRaises(PermissionDenied):
            self.call(self.payload())
        self.assert_empty()

    def test_existing_single_approval_contract_and_next_position(self):
        self.assertEqual(self.post(self.payload()).status_code, 201)
        response = self.client.post(reverse("assessments:ai-question-draft-approve", kwargs={
            "assessment_id": self.assessment.pk,
        }), self.item(3), format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["position"], 3)
        self.assertNotIn("operation_id", response.data)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_post_only_and_no_store_errors(self):
        for method in ("get", "put", "patch", "delete", "head"):
            response = getattr(self.client, method)(self.url())
            self.assertEqual(response.status_code, 405)
            self.assertIn("no-store", response["Cache-Control"])
        response = self.post({})
        self.assertIn("no-store", response["Cache-Control"])
        self.assert_empty()


@skipUnless(connection.vendor == "postgresql", "Requires isolated PostgreSQL row locks")
class AiQuestionBatchConcurrencyTests(BatchFixtures, TransactionTestCase):
    def setUp(self):
        self.make_data()

    def worker(self, barrier, callback):
        close_old_connections()
        try:
            with connection.cursor() as cursor:
                cursor.execute("SET lock_timeout = '5s'")
                cursor.execute("SET statement_timeout = '10s'")
            barrier.wait(timeout=10)
            return callback()
        finally:
            connection.close()

    def race(self, callbacks):
        barrier = Barrier(len(callbacks))
        with ThreadPoolExecutor(max_workers=len(callbacks)) as pool:
            futures = [pool.submit(self.worker, barrier, callback) for callback in callbacks]
            return [future.result(timeout=20) for future in futures]

    def test_duplicate_requests_create_once_and_replay(self):
        payload = self.payload()
        results = self.race([lambda: self.call(payload), lambda: self.call(payload)])
        self.assertCountEqual([created for _, created in results], [True, False])
        self.assertEqual(results[0][0], results[1][0])
        self.assertEqual(Question.objects.count(), 2)
        self.assertEqual(Choice.objects.count(), 8)
        self.assertEqual(QuestionSkill.objects.count(), 2)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_conflicting_duplicate_requests_have_one_winner(self):
        payload = self.payload()
        changed = deepcopy(payload)
        changed["drafts"][0]["prompt"] = "Different"
        def operation(data):
            try:
                return self.call(data)[1]
            except AiQuestionBatchApprovalError as exc:
                return exc.code
        self.assertCountEqual(self.race([lambda: operation(payload), lambda: operation(changed)]), [True, "ai_batch.idempotency_conflict"])
        self.assertEqual(Question.objects.count(), 2)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_batch_and_single_approval_have_unique_contiguous_positions(self):
        payload = self.payload()
        item = self.item(3)
        item.pop("draft_id")
        self.race([
            lambda: self.call(payload),
            lambda: approve_ai_question_draft(self.assessment.pk, self.teacher, **item),
        ])
        self.assertEqual(list(Question.objects.values_list("position", flat=True)), [1, 2, 3])
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1)

    def test_publication_serializes_with_batch(self):
        item = self.item()
        item.pop("draft_id")
        approve_ai_question_draft(self.assessment.pk, self.teacher, **item)
        def add():
            try:
                self.call(self.payload())
                return "created"
            except Http404:
                return "not-draft"
        results = self.race([
            add, lambda: publish_assessment(self.assessment.pk, self.teacher).valid,
        ])
        self.assertIs(results[1], True)
        self.assessment.refresh_from_db()
        self.assertEqual(self.assessment.status, "PUBLISHED")
        self.assertEqual(Question.objects.count(), 3 if results[0] == "created" else 1)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 1 if results[0] == "created" else 0)

    def test_manual_position_race_returns_atomic_conflict_without_fk_deadlock(self):
        batch_ready, manual_done = Event(), Event()
        create = Question.objects.create
        def pause_before_batch_insert(**kwargs):
            batch_ready.set()
            if not manual_done.wait(timeout=10):
                raise AssertionError("Manual FK insert could not finish")
            return create(**kwargs)
        def batch():
            try:
                self.call(self.payload())
                return "created"
            except AiQuestionBatchApprovalError as exc:
                return exc.code
        def manual():
            if not batch_ready.wait(timeout=10):
                raise AssertionError("Batch did not reach insertion")
            with transaction.atomic():
                question = create(assessment=self.assessment, position=1, prompt="Manual question")
            manual_done.set()
            return question.pk
        with patch("assessments.services.Question.objects.create", side_effect=pause_before_batch_insert):
            results = self.race([batch, manual])
        self.assertEqual(results[0], "ai_batch.conflict")
        self.assertEqual(Question.objects.get().pk, results[1])
        self.assertEqual(Question.objects.get().prompt, "Manual question")
        self.assertEqual(Choice.objects.count(), 0)
        self.assertEqual(QuestionSkill.objects.count(), 0)
        self.assertEqual(AiQuestionBatchApproval.objects.count(), 0)
