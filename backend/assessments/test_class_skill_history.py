"""Retrospective history privacy, exact scoring, page bounds and read races.

In the validated local process environment, run from backend/:
  .venv/Scripts/python.exe -B -m assessments.test_class_skill_history
  .venv/Scripts/python.exe -B -m assessments.test_class_skill_history --profile
This reuses Area 7A's guarded fresh-database launcher, never application data.
"""

if __name__ == "__main__":
    import argparse
    import os
    import runpy
    import sys
    from unittest.mock import patch as runner_patch
    from django.test.runner import DiscoverRunner

    original_run = DiscoverRunner.run_tests
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("--profile", action="store_true", help="Run only the opt-in scored history PostgreSQL profiling probe.")
    profile = arguments.parse_args().profile
    os.environ["SKILLTRACK_7D_PROFILE"] = "1" if profile else "0"

    def run_history_and_regressions(runner, labels, **kwargs):
        if profile:
            return original_run(runner, [
                "assessments.test_class_skill_history.ClassSkillHistoryPostgreSQLTests.test_scored_history_query_plans",
            ], **kwargs)
        return original_run(runner, [
            "assessments.test_class_skill_history",
            "assessments.test_class_skill_performance",
            "assessments.test_class_skill_performance_postgresql.ClassSkillPerformancePostgreSQLTests",
            "assessments.test_api_retakes", "assessments.test_api_lifecycle",
            "academics.test_api_teacher_my_classes",
        ], **kwargs)

    # Consume our flag: never activate the unrelated Area 7A profiling probe.
    # Its existing preflight and fresh-database safeguards remain unchanged.
    sys.argv = [sys.argv[0]]
    with runner_patch.object(DiscoverRunner, "run_tests", run_history_and_regressions):
        runpy.run_module("assessments.test_class_skill_performance_postgresql", run_name="__main__")

from concurrent.futures import ThreadPoolExecutor
import json
import os
from statistics import median
from time import perf_counter
import tracemalloc
from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import connection, close_old_connections, transaction
from django.db.models.query import QuerySet
from django.test.utils import CaptureQueriesContext
from django.test import SimpleTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase, APITransactionTestCase

from academics.models import Skill, TeacherClassAssignment
from .models import Assessment, AssessmentClassAssignment, Question, QuestionSkill
from .models import StudentAnswer, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import compute_skill_breakdown, _class_analytics_result_candidates, _ClassAnalyticsSubmissionIds
from .test_class_assignments import ClassAssignmentFixtures
from . import test_class_skill_performance as performance_fixtures


class ClassSkillHistoryIdTransportTests(SimpleTestCase):
    def test_postgresql_100000_ids_compile_to_one_bigint_array_parameter(self):
        from django.db.backends.postgresql.base import DatabaseWrapper
        self.assertEqual(Submission._meta.pk.get_internal_type(), "BigAutoField")
        ids = list(range(1, 100001))
        # Compiler only: never establish a PostgreSQL connection.
        pg = DatabaseWrapper({"NAME": "compile-only"}, alias="compile-only")
        query = StudentAnswer.objects.filter(submission_id__in=_ClassAnalyticsSubmissionIds(ids)).values("pk").query
        sql, params = query.get_compiler(connection=pg).as_sql()
        self.assertIn("SELECT unnest(%s::bigint[])", sql)
        self.assertEqual(sql.count("%s"), 1)
        self.assertEqual(params, (ids,))
        self.assertIsNone(pg.connection)

    def test_sqlite_uses_the_same_ids_in_one_parameter(self):
        ids = [1, 9223372036854775807]
        sql, params = _ClassAnalyticsSubmissionIds(ids).as_sqlite(None, None)
        self.assertEqual(sql, "SELECT CAST(value AS integer) FROM json_each(%s)")
        self.assertEqual(json.loads(params[0]), ids)
        self.assertEqual(len(params), 1)

    def test_empty_id_sets_remain_empty_for_both_backends(self):
        expression = _ClassAnalyticsSubmissionIds([])
        self.assertEqual(expression.as_postgresql(None, None)[1], [[]])
        self.assertEqual(json.loads(expression.as_sqlite(None, None)[1][0]), [])

    def test_invalid_and_over_bound_id_sets_are_rejected(self):
        for value in (0, -1, True, 1.5, "1", 9223372036854775808):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    _ClassAnalyticsSubmissionIds([value])
        with self.assertRaises(ValueError):
            _ClassAnalyticsSubmissionIds(range(1, 100002))


class ClassSkillHistoryTests(ClassAssignmentFixtures, APITestCase):
    make_context = performance_fixtures.ClassSkillPerformanceTests.make_context
    recipient = performance_fixtures.ClassSkillPerformanceTests.recipient
    result = performance_fixtures.ClassSkillPerformanceTests.result

    def setUp(self):
        self.make_data()
        self.now = timezone.now()
        for target, value in (("localdate", self.today), ("now", self.now)):
            clock = patch(f"assessments.services.timezone.{target}", return_value=value)
            clock.start()
            self.addCleanup(clock.stop)
        self.context = self.make_context()
        self.question = Question.objects.create(assessment=self.assessment, prompt="Question", points=5, position=1)
        self.skill = Skill.objects.create(name="Arithmetic")
        QuestionSkill.objects.create(question=self.question, skill=self.skill)
        self.client.force_authenticate(self.teacher)
        self.url = reverse("assessments:class-skill-history")

    def history(self, **params):
        return self.client.get(self.url, {"teaching_class_id": self.item.pk, "skill_id": self.skill.pk, **params})

    def report(self, **params):
        response = self.history(**params)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response["Cache-Control"], "no-store")
        return response.data

    def add_context(self, title="Second", points=10, earned=7):
        assessment = Assessment.objects.create(created_by=self.teacher, title=title, status="PUBLISHED")
        context = self.make_context(assessment=assessment)
        question = Question.objects.create(assessment=assessment, prompt="Other", points=points, position=1)
        QuestionSkill.objects.create(question=question, skill=self.skill)
        submission = Submission.objects.create(assignment=self.recipient(context=context), status="SCORED", earned_points=earned, total_points=points)
        StudentAnswer.objects.create(submission=submission, question=question, text_response="Saved answer", points_awarded=earned, is_correct=True)
        return context

    def test_exact_contract_and_valid_result(self):
        submission = self.result(self.recipient())
        data = self.report()
        self.assertEqual(set(data), {"as_of", "page", "page_size", "total", "skill_id", "calculation_mode", "ordering", "results"})
        self.assertEqual(data["calculation_mode"], "RETROSPECTIVE_CURRENT_RESULTS")
        self.assertEqual(data["ordering"], "CREATED_AT_ASC_ID_ASC")
        self.assertEqual((data["page"], data["page_size"], data["total"]), (1, 25, 1))
        self.assertIn("T", data["as_of"])
        row = data["results"][0]
        self.assertEqual(set(row), {"context", "assigned_recipients", "submitted_recipients", "eligible_scored_recipients", "skill_state", "skill_performance"})
        reference = compute_skill_breakdown(submission)[0]
        self.assertEqual(row["skill_performance"], {"earned": reference.earned, "possible": reference.possible, "percentage": reference.percentage, "level": reference.level})
        self.assertEqual(row["skill_state"], "AVAILABLE")

    def test_roles_unauthenticated_and_inactive(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.history().status_code, 401)
        for role in ("ADMIN", "STUDENT", "PARENT"):
            self.client.force_authenticate(get_user_model().objects.create_user(username=role, role=role))
            self.assertEqual(self.history().status_code, 403)
        self.client.force_authenticate(self.teacher)
        get_user_model().objects.filter(pk=self.teacher.pk).update(is_active=False)
        self.assertEqual(self.history().status_code, 403)

    def test_foreign_class_and_context_ownership(self):
        item = self.make_class("Foreign", teacher=self.other_teacher)
        self.assertEqual(self.history(teaching_class_id=item.pk).status_code, 404)
        TeacherClassAssignment.objects.create(teaching_class=self.item, teacher=self.other_teacher, role="CO_TEACHER", start_date=self.year.starts_on)
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.report()["results"], [])
        self.client.force_authenticate(self.teacher)
        Assessment.objects.filter(pk=self.assessment.pk).update(created_by=self.other_teacher)
        self.assertEqual(self.report()["results"], [])

    def test_revoked_expired_upcoming_and_inactive_class_deny_historical_access(self):
        staffing = TeacherClassAssignment.objects.get(teaching_class=self.item)
        for values in ({"start_date": self.today + timedelta(days=1)}, {"end_date": self.today - timedelta(days=1)}):
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(**values)
            self.assertEqual(self.history().status_code, 404)
            TeacherClassAssignment.objects.filter(pk=staffing.pk).update(start_date=self.year.starts_on, end_date=None)
        self.year.is_active = False
        self.year.save()
        self.assertEqual(self.history().status_code, 404)
        self.year.is_active = True
        self.year.save()
        staffing.delete()
        self.assertEqual(self.history().status_code, 404)

    def test_required_duplicate_unknown_and_invalid_query(self):
        base = f"teaching_class_id={self.item.pk}&skill_id={self.skill.pk}"
        for query in ("", f"teaching_class_id={self.item.pk}", f"skill_id={self.skill.pk}",
                      base + "&extra=1", base + "&skill_id=1", base + "&page=1&page=2",
                      base + "&page_size=51", base + "&page_size=0", base + "&page=-1",
                      base + "&page=9007199254740992", "teaching_class_id=abc&skill_id=1",
                      "teaching_class_id=1&skill_id=0", "teaching_class_id=1&skill_id=1.5"):
            with self.subTest(query=query):
                response = self.client.get(self.url + "?" + query)
                self.assertEqual(response.status_code, 400)
                self.assertEqual(response.data["code"], "class_analytics.invalid_request")
        self.assertEqual(self.report(page_size=50)["page_size"], 50)

    def test_methods_are_get_only(self):
        for method in ("post", "put", "patch", "delete"):
            self.assertEqual(getattr(self.client, method)(self.url, {}).status_code, 405)

    def test_empty_contexts_and_later_pages(self):
        self.assertEqual(self.report(page=2)["results"], [])
        self.context.delete()
        data = self.report()
        self.assertEqual(data["total"], 0)
        self.assertEqual(data["results"], [])

    def test_pagination_order_and_only_page_is_aggregated(self):
        contexts = [self.context] + [self.add_context(str(index)) for index in range(26)]
        # The patched clock gives ties at creation without mutating immutable provenance.
        self.assertEqual({item.created_at for item in contexts}, {self.now})
        data = self.report(page=2)
        self.assertEqual([row["context"]["id"] for row in data["results"]], [item.pk for item in contexts[25:]])
        with patch("assessments.services._class_analytics_result_candidates", wraps=_class_analytics_result_candidates) as helper:
            self.report(page_size=1)
        recipients = helper.call_args.args[0]
        self.assertEqual(set(recipients.values_list("class_assignment_id", flat=True)), set())

    def test_retained_provenance_transfer_unassignment_and_null(self):
        recipient = self.recipient()
        self.result(recipient)
        self.enrollment.delete()
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 1)
        student = get_user_model().objects.create_user(username="unsubmitted", role="STUDENT")
        unsubmitted = self.recipient(student=student)
        self.assertEqual(self.report()["results"][0]["assigned_recipients"], 2)
        unsubmitted.delete()
        self.result(self.recipient(student=student, legacy=True))
        self.assertEqual(self.report()["results"][0]["assigned_recipients"], 1)

    def test_distinct_snapshots_and_totals_not_combined(self):
        self.result(self.recipient())
        self.item.section.name = "Renamed"
        self.item.section.save()
        self.add_context()
        rows = self.report()["results"]
        self.assertEqual([row["context"]["section"]["name"] for row in rows], ["Rizal", "Renamed"])
        self.assertEqual([row["skill_performance"]["possible"] for row in rows], [5, 10])
        self.assertEqual([row["skill_performance"]["percentage"] for row in rows], [60, 70])

    def test_missing_and_inactive_skill_states_are_not_zero(self):
        row = self.report()["results"][0]
        self.assertEqual(row["skill_state"], "NO_ELIGIBLE_RESULTS")
        self.assertIsNone(row["skill_performance"])
        self.result(self.recipient())
        self.assertEqual(self.report(skill_id=999999)["results"][0]["skill_state"], "SKILL_NOT_COVERED")
        Skill.objects.filter(pk=self.skill.pk).update(is_active=False)
        row = self.report()["results"][0]
        self.assertEqual(row["skill_state"], "PERFORMANCE_UNAVAILABLE")
        self.assertIsNone(row["skill_performance"])

    def test_missing_answers_zero_and_multi_tag_full_denominator(self):
        second_skill = Skill.objects.create(name="Other tag")
        QuestionSkill.objects.create(question=self.question, skill=second_skill)
        second = Question.objects.create(assessment=self.assessment, prompt="Missing", points=5, position=2)
        QuestionSkill.objects.create(question=second, skill=self.skill)
        self.result(self.recipient(), total=10)
        row = self.report()["results"][0]["skill_performance"]
        self.assertEqual((row["earned"], row["possible"], row["percentage"]), (3, 10, 30))
        self.assertEqual(self.report(skill_id=second_skill.pk)["results"][0]["skill_performance"]["possible"], 5)

    def test_exact_rounding_and_real_zero_score_remain_available(self):
        Question.objects.filter(pk=self.question.pk).update(points=8)
        submission = self.result(self.recipient(), earned=1, total=8)
        row = self.report()["results"][0]
        self.assertEqual(row["skill_performance"]["percentage"], 12)
        self.assertEqual(row["skill_performance"]["level"], "Needs Improvement")
        StudentAnswer.objects.filter(submission=submission).update(points_awarded=0, is_correct=False)
        Submission.objects.filter(pk=submission.pk).update(earned_points=0)
        row = self.report()["results"][0]
        self.assertEqual(row["skill_state"], "AVAILABLE")
        self.assertEqual(row["skill_performance"]["percentage"], 0)

    def test_multiple_recipients_unequal_points_and_multi_tag_parity(self):
        second = Question.objects.create(assessment=self.assessment, prompt="Second", points=3, position=2)
        QuestionSkill.objects.create(question=second, skill=self.skill)
        other_skill = Skill.objects.create(name="Multi tag")
        QuestionSkill.objects.create(question=self.question, skill=other_skill)
        first = self.result(self.recipient(), earned=3, total=8)  # Missing second answer.
        student = get_user_model().objects.create_user(username="parity-second", role="STUDENT")
        second_result = self.result(self.recipient(student=student), earned=2, total=8)
        StudentAnswer.objects.create(submission=second_result, question=second, text_response="Second", points_awarded=3, is_correct=True)
        Submission.objects.filter(pk=second_result.pk).update(earned_points=5)
        second_result.refresh_from_db()
        rows = [next(item for item in compute_skill_breakdown(result) if item.skill_id == self.skill.pk) for result in (first, second_result)]
        value = self.report()["results"][0]["skill_performance"]
        self.assertEqual((value["earned"], value["possible"]), (sum(item.earned for item in rows), sum(item.possible for item in rows)))
        self.assertEqual((value["earned"], value["possible"], value["percentage"]), (8, 16, 50))
        other = self.report(skill_id=other_skill.pk)["results"][0]["skill_performance"]
        self.assertEqual((other["earned"], other["possible"]), (5, 10))

    def test_snapshot_join_excludes_foreign_and_lower_ranked_results(self):
        recipient = self.recipient()
        self.result(recipient, earned=2)
        self.result(recipient, earned=4, number=2)
        self.add_context()  # Separate assessment; must not contaminate this one.
        foreign = self.make_context(item=self.make_class("Foreign cohort"))
        student = get_user_model().objects.create_user(username="foreign-cohort", role="STUDENT")
        self.result(self.recipient(student=student, context=foreign), earned=5)
        row = self.report()["results"][0]
        self.assertEqual(row["eligible_scored_recipients"], 1)
        self.assertEqual(row["skill_performance"]["earned"], 4)

    def test_skill_queries_do_not_embed_live_eligibility(self):
        self.result(self.recipient())
        with CaptureQueriesContext(connection) as captured:
            self.report()
        skill_queries = [query["sql"] for query in captured if 'FROM "assessments_questionskill"' in query["sql"]]
        self.assertEqual(len(skill_queries), 2)
        for sql in skill_queries:
            self.assertIn("unnest(" if connection.vendor == "postgresql" else "json_each(", sql)
            self.assertNotIn('"_eligible_id"', sql)
            self.assertNotIn('"assessments_studentassessmentattempt"', sql)
            self.assertNotIn('FROM "assessments_submission"', sql)

    def test_membership_growth_before_snapshot_fails_before_id_transport(self):
        self.result(self.recipient())
        def add_before_selection(recipients, at, total_points, invalid_structure):
            student = get_user_model().objects.create_user(username="after-history-preflight", role="STUDENT")
            self.recipient(student=student)
            return _class_analytics_result_candidates(recipients, at, total_points, invalid_structure)
        with patch("assessments.services.CLASS_ANALYTICS_LIMIT", 1), \
             patch("assessments.services._class_analytics_result_candidates", side_effect=add_before_selection), \
             patch("assessments.services._ClassAnalyticsSubmissionIds") as transport:
            response = self.history(page_size=50)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")
        transport.assert_not_called()

    def test_live_eligibility_is_rechecked_after_final_skill_read(self):
        recipient = self.recipient()
        submission = self.result(recipient)
        original = QuerySet._fetch_all
        skill_reads = 0
        changed = False
        def mutate(queryset):
            nonlocal skill_reads, changed
            fresh = queryset._result_cache is None
            original(queryset)
            if fresh and queryset.model is QuestionSkill and "earned" in queryset.query.annotations:
                skill_reads += 1
                if skill_reads == 2:
                    changed = True
                    Submission.objects.filter(pk=submission.pk).update(status="SUBMITTED")
        with patch.object(QuerySet, "_fetch_all", mutate):
            response = self.history()
        self.assertTrue(changed)
        self.assertEqual(response.status_code, 409)

    def test_tied_official_result_remains_first_attempt(self):
        recipient = self.recipient()
        first = self.result(recipient, earned=3)
        second = self.result(recipient, earned=3, number=2)
        # A tied, lower-ranked malformed answer must not displace Attempt 1.
        StudentAnswer.objects.filter(submission=second).update(points_awarded=6)
        self.assertEqual(self.report()["results"][0]["skill_performance"]["earned"], 3)
        self.assertEqual(first.attempt.attempt_number, 1)

    def test_retake_selection_pending_and_reconciliation(self):
        recipient = self.recipient()
        self.result(recipient, earned=4)
        second = self.result(recipient, earned=2, number=2)
        self.assertEqual(self.report()["results"][0]["skill_performance"]["earned"], 4)
        Submission.objects.filter(pk=second.pk).update(status="SUBMITTED")
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)
        Submission.objects.filter(pk=second.pk).update(status="SCORED")
        Assessment.objects.filter(pk=self.assessment.pk).update(duration_minutes=10)
        attempt_id = second.attempt_id
        second.delete()
        StudentAssessmentAttempt.objects.filter(pk=attempt_id).update(status="ACTIVE", started_at=self.now - timedelta(minutes=20), expires_at=self.now - timedelta(minutes=10))
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)

    def test_active_retake_blocks_and_closed_archived_remain_authorized(self):
        recipient = self.recipient()
        self.result(recipient)
        StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="READY")
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)
        for lifecycle in ("CLOSED", "ARCHIVED"):
            Assessment.objects.filter(pk=self.assessment.pk).update(status=lifecycle)
            self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 1)
        Assessment.objects.filter(pk=self.assessment.pk).update(status="DRAFT")
        self.assertEqual(self.report()["results"], [])

    def test_malformed_official_never_falls_back(self):
        recipient = self.recipient()
        self.result(recipient, earned=2)
        bad = self.result(recipient, earned=4, number=2)
        StudentAnswer.objects.filter(submission=bad).update(points_awarded=6)
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)

    def test_legacy_null_attempt_and_manual_unreleased_do_not_write(self):
        Assessment.objects.filter(pk=self.assessment.pk).update(result_release_mode="MANUAL")
        self.result(self.recipient(), legacy=True)
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 1)
        self.assertEqual(StudentAssessmentAttempt.objects.count(), 0)
        self.assertTrue(all(query["sql"].lstrip().upper().startswith("SELECT") for query in queries))
        self.assessment.refresh_from_db()
        self.assertIsNone(self.assessment.results_released_at)
        for private in (self.student.username, "Saved answer", "student_id", "teacher_feedback"):
            self.assertNotIn(private, str(self.report()))

    def test_limits_are_per_context_and_checked_before_eligibility(self):
        self.recipient()
        student = get_user_model().objects.create_user(username="second", role="STUDENT")
        self.recipient(student=student)
        with patch("assessments.services.CLASS_ANALYTICS_LIMIT", 2):
            self.assertEqual(self.report()["results"][0]["assigned_recipients"], 2)
        with patch("assessments.services.CLASS_ANALYTICS_LIMIT", 1), patch("assessments.services._class_analytics_result_candidates") as helper:
            response = self.history()
            self.assertEqual(response.status_code, 413)
            self.assertEqual(response.data["code"], "class_analytics.limit_exceeded")
            helper.assert_not_called()

    def test_query_count_does_not_grow_with_contexts(self):
        self.result(self.recipient())
        with CaptureQueriesContext(connection) as small:
            self.report()
        for index in range(5):
            self.add_context(str(index))
        with CaptureQueriesContext(connection) as larger:
            rows = self.report()["results"]
        self.assertEqual(len(rows), 6)
        self.assertEqual(len(small), len(larger))
        self.assertLessEqual(len(larger), 14)

    def test_actual_2000_and_2001_recipient_boundary(self):
        self.recipient()
        users = get_user_model().objects.bulk_create([
            get_user_model()(username=f"limit-{i}", role="STUDENT") for i in range(2000)
        ])
        for user in users[:-1]:
            self.recipient(student=user)
        self.assertEqual(self.report()["results"][0]["assigned_recipients"], 2000)
        self.recipient(student=users[-1])
        with patch("assessments.services._class_analytics_result_candidates") as helper:
            self.assertEqual(self.history().status_code, 413)
            helper.assert_not_called()

    def test_no_skill_or_question_cap_and_only_selected_skill_is_returned(self):
        skills = Skill.objects.bulk_create([Skill(name=f"Skill {i}") for i in range(2000)])
        QuestionSkill.objects.bulk_create([QuestionSkill(question=self.question, skill=skill) for skill in skills])
        Question.objects.bulk_create([Question(assessment=self.assessment, prompt=str(i), points=1, position=i) for i in range(2, 2002)])
        self.result(self.recipient(), total=2005)
        row = self.report()["results"][0]
        self.assertEqual(row["skill_state"], "AVAILABLE")
        self.assertEqual(row["skill_performance"]["possible"], 5)
        self.assertNotIn("skill_name", row["skill_performance"])

    def test_invalid_totals_null_awards_and_foreign_attempt_exclude_selected_result(self):
        recipient = self.recipient()
        submission = self.result(recipient)
        for values in ({"earned_points": 4}, {"total_points": 6}):
            Submission.objects.filter(pk=submission.pk).update(**values)
            self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)
            Submission.objects.filter(pk=submission.pk).update(earned_points=3, total_points=5)
        StudentAnswer.objects.filter(submission=submission).update(points_awarded=None, is_correct=None)
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)
        StudentAnswer.objects.filter(submission=submission).update(points_awarded=3, is_correct=True)
        student = get_user_model().objects.create_user(username="foreign", role="STUDENT")
        foreign = self.recipient(student=student)
        attempt = StudentAssessmentAttempt.objects.create(assignment=foreign, attempt_number=1, status="COMPLETED")
        Submission.objects.filter(pk=submission.pk).update(attempt=attempt)
        self.assertEqual(self.report()["results"][0]["eligible_scored_recipients"], 0)

    def test_concurrent_membership_result_skill_and_authorization_changes(self):
        recipient = self.recipient()
        submission = self.result(recipient)
        original = QuerySet._fetch_all
        for kind in ("membership", "result", "skill", "authorization", "lifecycle"):
            changed = False
            def mutate(queryset):
                nonlocal changed
                original(queryset)
                if not changed and queryset.model is QuestionSkill and "earned" in queryset.query.annotations:
                    changed = True
                    if kind == "membership":
                        student = get_user_model().objects.create_user(username="race-recipient", role="STUDENT")
                        self.recipient(student=student)
                    elif kind == "result":
                        Submission.objects.filter(pk=submission.pk).update(status="SUBMITTED")
                    elif kind == "skill":
                        Skill.objects.filter(pk=self.skill.pk).update(is_active=False)
                    elif kind == "authorization":
                        TeacherClassAssignment.objects.filter(teaching_class=self.item).update(end_date=self.today - timedelta(days=1))
                    else:
                        Assessment.objects.filter(pk=self.assessment.pk).update(status="CLOSED")
            # Each change runs in an isolated savepoint, rolled back afterward.
            from django.db import transaction
            with transaction.atomic():
                with patch.object(QuerySet, "_fetch_all", mutate):
                    response = self.history()
                self.assertTrue(changed)
                self.assertEqual(response.status_code, 404 if kind == "authorization" else 409)
                transaction.set_rollback(True)


class ClassSkillHistoryPostgreSQLTests(ClassAssignmentFixtures, APITransactionTestCase):
    make_context = ClassSkillHistoryTests.make_context
    recipient = ClassSkillHistoryTests.recipient
    result = ClassSkillHistoryTests.result
    history = ClassSkillHistoryTests.history

    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Separate-connection history verification requires isolated PostgreSQL.")
        ClassSkillHistoryTests.setUp(self)

    def concurrent_change(self, kind):
        recipient = self.recipient()
        submission = self.result(recipient)
        original = QuerySet._fetch_all
        changed = False
        main_pid = None
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_backend_pid()")
            main_pid = cursor.fetchone()[0]

        def writer():
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid()")
                    writer_pid = cursor.fetchone()[0]
                if kind == "authorization":
                    TeacherClassAssignment.objects.filter(teaching_class=self.item).update(end_date=self.today - timedelta(days=1))
                elif kind == "skill":
                    Skill.objects.filter(pk=self.skill.pk).update(is_active=False)
                elif kind == "membership":
                    student = get_user_model().objects.create_user(username="concurrent-recipient", role="STUDENT")
                    self.recipient(student=student)
                elif kind == "retake":
                    StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="READY")
                else:
                    Submission.objects.filter(pk=submission.pk).update(status="SUBMITTED")
                return writer_pid
            finally:
                connection.close()

        def mutate(queryset):
            nonlocal changed
            original(queryset)
            if not changed and queryset.model is QuestionSkill and "earned" in queryset.query.annotations:
                changed = True
                # Synchronize at the completed aggregate, not an arbitrary sleep.
                with ThreadPoolExecutor(max_workers=1) as pool:
                    self.assertNotEqual(pool.submit(writer).result(timeout=15), main_pid)

        with patch.object(QuerySet, "_fetch_all", mutate):
            response = self.history()
        self.assertTrue(changed)
        self.assertEqual(response.status_code, 404 if kind == "authorization" else 409)

    def test_separate_connection_authorization_revocation(self):
        self.concurrent_change("authorization")

    def test_separate_connection_skill_deactivation(self):
        self.concurrent_change("skill")

    def test_separate_connection_membership_change(self):
        self.concurrent_change("membership")

    def test_separate_connection_retake_changes_eligibility(self):
        self.concurrent_change("retake")

    def test_separate_connection_grading_status_change(self):
        self.concurrent_change("grading")

    def concurrent_change_after_skill_recheck(self, kind):
        recipient = self.recipient()
        submission = self.result(recipient)
        original = QuerySet._fetch_all
        reads = 0
        changed = False
        with connection.cursor() as cursor:
            cursor.execute("SELECT pg_backend_pid()")
            main_pid = cursor.fetchone()[0]

        def writer():
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT pg_backend_pid()")
                    pid = cursor.fetchone()[0]
                if kind == "retake":
                    StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=2, status="READY")
                elif kind == "answer":
                    with transaction.atomic():
                        StudentAnswer.objects.filter(submission=submission).update(points_awarded=2)
                        Submission.objects.filter(pk=submission.pk).update(earned_points=2)
                else:
                    Submission.objects.filter(pk=submission.pk).update(status="SUBMITTED")
                return pid
            finally:
                connection.close()

        def mutate(queryset):
            nonlocal reads, changed
            fresh = queryset._result_cache is None
            original(queryset)
            if fresh and queryset.model is QuestionSkill and "earned" in queryset.query.annotations:
                reads += 1
                if reads == 2:
                    changed = True
                    with ThreadPoolExecutor(max_workers=1) as pool:
                        self.assertNotEqual(pool.submit(writer).result(timeout=15), main_pid)
        with patch.object(QuerySet, "_fetch_all", mutate):
            response = self.history()
        self.assertTrue(changed)
        self.assertEqual(response.status_code, 409)

    def test_separate_connection_grading_after_skill_revalidation(self):
        self.concurrent_change_after_skill_recheck("grading")

    def test_separate_connection_retake_after_skill_revalidation(self):
        self.concurrent_change_after_skill_recheck("retake")

    def test_separate_connection_award_change_after_skill_revalidation(self):
        self.concurrent_change_after_skill_recheck("answer")

    def test_scored_history_query_plans(self):
        if os.environ.get("SKILLTRACK_7D_PROFILE") != "1":
            self.skipTest("Opt-in history scale/EXPLAIN probe: run the guarded history entry point with --profile.")
        # Even opt-in activation cannot profile a non-guarded/application DB.
        db = connection.settings_dict
        self.assertEqual((db["HOST"], str(db["PORT"]), db["USER"]),
                         ("127.0.0.1", "5432", "skilltrack_8a_test"))
        self.assertRegex(db["NAME"], r"^test_skilltrack_7a_verify_[0-9a-f]{32}$")
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_database(), current_user, host(inet_server_addr()), inet_server_port()")
            self.assertEqual(cursor.fetchone(), (db["NAME"], "skilltrack_8a_test", "127.0.0.1", 5432))

        fixture_started = perf_counter()
        users = get_user_model().objects.bulk_create([
            get_user_model()(username=f"history-profile-{index}", role="STUDENT", password="!")
            for index in range(2000)
        ], batch_size=200)
        skills = [self.skill] + Skill.objects.bulk_create([
            Skill(name=f"Synthetic history skill {index}") for index in range(1, 40)
        ])

        def build_context(teaching_class, index, recipients_count, question_count, points, award, near_limit=False):
            assessment = Assessment.objects.create(created_by=self.teacher, title=f"Synthetic history {teaching_class.pk}-{index}", status="PUBLISHED")
            context = self.make_context(assessment=assessment, item=teaching_class)
            questions = Question.objects.bulk_create([
                Question(assessment=assessment, prompt=f"Synthetic question {position}", question_type="ESSAY", points=points, position=position)
                for position in range(1, question_count + 1)
            ])
            tags, selected_questions = [], 0
            for number, question in enumerate(questions):
                # Near-limit fixture: two tags/question across 40 skills.
                # Other fixtures: selected skill covers half of the questions.
                indexes = (number % 40, (number + 1) % 40) if near_limit else (
                    (0, 1 + number % 39) if number % 2 == 0 else (1 + number % 39,)
                )
                selected_questions += int(0 in indexes)
                tags.extend(QuestionSkill(question=question, skill=skills[tag]) for tag in indexes)
            QuestionSkill.objects.bulk_create(tags, batch_size=500)
            recipients = []
            for user in users[:recipients_count]:
                recipient = StudentAssessmentAssignment(assessment=assessment, student=user, class_assignment=context)
                recipient.full_clean()
                recipient.save()
                recipients.append(recipient)
            attempts = StudentAssessmentAttempt.objects.bulk_create([
                StudentAssessmentAttempt(assignment=recipient, attempt_number=1, status="COMPLETED")
                for recipient in recipients
            ], batch_size=200)
            submissions = Submission.objects.bulk_create([
                Submission(assignment=recipient, attempt=attempt, status="SCORED",
                           earned_points=question_count * award, total_points=question_count * points)
                for recipient, attempt in zip(recipients, attempts)
            ], batch_size=200)
            for start in range(0, len(submissions), 20):
                StudentAnswer.objects.bulk_create([
                    StudentAnswer(submission=submission, question=question, text_response="Synthetic response",
                                  points_awarded=award, is_correct=False)
                    for submission in submissions[start:start + 20] for question in questions
                ], batch_size=500)
            return {"id": context.pk, "assessment_id": assessment.pk, "recipients": recipients_count,
                    "questions": question_count, "answers": recipients_count * question_count,
                    "earned": selected_questions * award * recipients_count,
                    "possible": selected_questions * points * recipients_count}

        scenarios = []
        for name, size in (("near_limit", 1), ("multi_context", 6), ("maximum_page", 50)):
            started = perf_counter()
            teaching_class = self.make_class(f"Synthetic history {name}")
            expected = []
            for index in range(size):
                near_limit = name == "near_limit"
                expected.append(build_context(teaching_class, index,
                    2000 if near_limit else 25,
                    100 if near_limit else (20 + 2 * index if name == "multi_context" else 20),
                    5 if near_limit else 2 + index % 5,
                    3 if near_limit else 1 + index % 5,
                    near_limit=near_limit))
            print("HISTORY_FIXTURE " + json.dumps({"scenario": name, "contexts": size,
                "recipients": sum(row["recipients"] for row in expected),
                "questions": sum(row["questions"] for row in expected),
                "answers": sum(row["answers"] for row in expected),
                "skills": 40, "setup_ms": round((perf_counter() - started) * 1000, 3)}))
            scenarios.append((name, teaching_class.pk, expected, 50 if size == 50 else 25))
        # Refresh statistics only for synthetic tables in this fresh test DB.
        with connection.cursor() as cursor:
            for model in (get_user_model(), Assessment, AssessmentClassAssignment, StudentAssessmentAssignment,
                          StudentAssessmentAttempt, Submission, StudentAnswer, Question, QuestionSkill, Skill):
                cursor.execute("ANALYZE " + connection.ops.quote_name(model._meta.db_table))
        print(f"HISTORY_FIXTURE total_setup_ms={(perf_counter() - fixture_started) * 1000:.3f}; excluded from GET measurements")

        query_counts = []
        for name, teaching_class_id, expected, page_size in scenarios:
            def check(response):
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response["Cache-Control"], "no-store")
                data = response.data
                self.assertEqual(set(data), {"as_of", "page", "page_size", "total", "skill_id", "calculation_mode", "ordering", "results"})
                self.assertEqual((data["page"], data["page_size"], data["total"]), (1, page_size, len(expected)))
                self.assertEqual(data["skill_id"], self.skill.pk)
                self.assertEqual(data["calculation_mode"], "RETROSPECTIVE_CURRENT_RESULTS")
                self.assertEqual(data["ordering"], "CREATED_AT_ASC_ID_ASC")
                self.assertEqual([row["context"]["id"] for row in data["results"]], [row["id"] for row in expected])
                from .services import _percentage_for, _level_for
                for row, fixture in zip(data["results"], expected):
                    self.assertEqual(set(row), {"context", "assigned_recipients", "submitted_recipients", "eligible_scored_recipients", "skill_state", "skill_performance"})
                    self.assertEqual(row["context"]["teaching_class_id"], teaching_class_id)
                    self.assertEqual(row["context"]["assessment"]["id"], fixture["assessment_id"])
                    self.assertEqual((row["assigned_recipients"], row["submitted_recipients"], row["eligible_scored_recipients"]), (fixture["recipients"],) * 3)
                    self.assertEqual(row["skill_state"], "AVAILABLE")
                    percentage = _percentage_for(fixture["earned"], fixture["possible"])
                    self.assertEqual(row["skill_performance"], {"earned": fixture["earned"], "possible": fixture["possible"], "percentage": percentage, "level": _level_for(percentage)})

            statements = []
            request_started = 0.0
            def capture(execute, sql, params, many, context):
                self.assertTrue(sql.lstrip().upper().startswith("SELECT"), "Profiled GET must be SELECT-only")
                if perf_counter() - request_started > 180:
                    raise TimeoutError("History GET profiling safety deadline exceeded (180 seconds).")
                statements.append((sql, params))
                result = execute(sql, params, many, context)
                if perf_counter() - request_started > 180:
                    raise TimeoutError("History GET profiling safety deadline exceeded (180 seconds).")
                return result

            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '90s'")
                # One warm-up, then three untraced warmed requests. These are
                # observed warm timings, not claims about production cold starts.
                warm_times, counts = [], []
                for iteration in range(4):
                    statements.clear()
                    request_started = perf_counter()
                    with connection.execute_wrapper(capture):
                        response = self.history(teaching_class_id=teaching_class_id, page_size=page_size)
                    elapsed = (perf_counter() - request_started) * 1000
                    check(response)
                    counts.append(len(statements))
                    if iteration:
                        warm_times.append(round(elapsed, 3))
                self.assertEqual(len(set(counts)), 1)
                query_counts.append(counts[0])
                # Allocation tracing is a separate run: never fold its overhead
                # into the untraced warm-latency median or call it process RSS.
                statements.clear()
                tracemalloc.start()
                try:
                    request_started = perf_counter()
                    with connection.execute_wrapper(capture):
                        response = self.history(teaching_class_id=teaching_class_id, page_size=page_size)
                    instrumented_ms = (perf_counter() - request_started) * 1000
                    _, peak = tracemalloc.get_traced_memory()
                finally:
                    tracemalloc.stop()
                check(response)
                self.assertEqual(len(statements), counts[0])
                print("HISTORY_PROFILE " + json.dumps({"scenario": name, "http_status": response.status_code,
                    "returned_contexts": len(response.data["results"]), "page": response.data["page"],
                    "page_size": response.data["page_size"], "total": response.data["total"],
                    "exact_aggregation_verified": True, "queries": counts[0],
                    "warm_ms": warm_times, "warm_median_ms": median(warm_times),
                    "instrumented_ms": round(instrumented_ms, 3), "python_allocation_peak_KiB": round(peak / 1024, 1)}))

                kinds = {"eligibility": 0, "selected_skill": 0}
                with connection.cursor() as cursor:
                    for index, (sql, params) in enumerate(statements):
                        kind = ("selected_skill" if 'FROM "assessments_questionskill"' in sql
                                else "eligibility" if '"_eligible_id"' in sql else None)
                        if kind is None:
                            continue
                        self.assertTrue(sql.lstrip().upper().startswith("SELECT"))
                        kinds[kind] += 1
                        cursor.execute("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) " + sql, params)
                        raw = cursor.fetchone()[0]
                        plan = (json.loads(raw) if isinstance(raw, str) else raw)[0]
                        root = plan["Plan"]
                        nodes = []
                        def collect(node):
                            nodes.append(node)
                            for child in node.get("Plans", []):
                                collect(child)
                        collect(root)
                        expensive = sorted(nodes, key=lambda node: node.get("Actual Loops", 0) * node.get("Actual Rows", 0), reverse=True)[:5]
                        repeated = sorted(nodes, key=lambda node: node.get("Actual Loops", 0), reverse=True)[:5]
                        fields = ("Node Type", "Actual Rows", "Actual Loops", "Shared Hit Blocks", "Shared Read Blocks", "Temp Read Blocks", "Temp Written Blocks", "Sort Method", "Sort Space Type", "Hash Batches", "Peak Memory Usage")
                        print("HISTORY_PLAN " + json.dumps({"scenario": name, "query": index + 1,
                            "kind": f"{kind}_{kinds[kind]}", "execution_ms": plan["Execution Time"],
                            "planning_ms": plan["Planning Time"],
                            "root": {key: root[key] for key in fields if key in root},
                            "spill_nodes": sum(bool(node.get("Temp Read Blocks", 0) or node.get("Temp Written Blocks", 0) or node.get("Sort Space Type") == "Disk" or node.get("Hash Batches", 1) > 1) for node in nodes),
                            "highest_row_loop_nodes": [{key: node[key] for key in fields if key in node} for node in expensive],
                            "highest_loop_nodes": [{key: node[key] for key in fields if key in node} for node in repeated]}))
                self.assertEqual(kinds, {"eligibility": 2, "selected_skill": 2})
        self.assertEqual(len(set(query_counts)), 1, "SQL query count must not grow with context count")
