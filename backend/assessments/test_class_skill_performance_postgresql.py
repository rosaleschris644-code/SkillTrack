"""Separate-connection checks and opt-in profiling on a fresh disposable DB.

From backend/, in the already validated process environment:
  .venv/Scripts/python.exe -B -m assessments.test_class_skill_performance_postgresql
  .venv/Scripts/python.exe -B -m assessments.test_class_skill_performance_postgresql --profile

The guarded entry point never connects to the rehearsal application database,
reads environment files, reuses a database, or grants database permissions.
"""


def _run_isolated_verification():
    import argparse
    import os
    import sys
    from unittest.mock import patch
    from uuid import uuid4

    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--profile", action="store_true")
    profile = args.parse_args().profile
    expected = {"DB_NAME": "skilltrack_8a_rehearsal", "DB_USER": "skilltrack_8a_test",
                "DB_HOST": "127.0.0.1", "DB_PORT": "5432"}
    if (any(os.environ.get(key) != value for key, value in expected.items())
        or not os.environ.get("DB_PASSWORD") or not os.environ.get("DJANGO_SECRET_KEY")):
        sys.exit("STOP: validated local PostgreSQL process environment unavailable; no database accessed.")

    import dotenv
    dotenv.load_dotenv = lambda *args, **kwargs: False
    os.environ["DJANGO_SETTINGS_MODULE"] = "config.settings"
    import config.settings as config

    db = config.DATABASES["default"]
    if (set(config.DATABASES) != {"default"} or db["ENGINE"] != "django.db.backends.postgresql"
        or any(str(db.get(field)) != expected[env] for field, env in
               (("NAME", "DB_NAME"), ("USER", "DB_USER"), ("HOST", "DB_HOST"), ("PORT", "DB_PORT")))):
        sys.exit("STOP: effective database configuration does not match the approved local target.")
    test_name = "test_skilltrack_7a_verify_" + uuid4().hex
    db["NAME"] = test_name  # Even Django's fallback must never target application data.
    db["TEST"] = {"NAME": test_name, "MIRROR": None, "TEMPLATE": "template0"}
    config.SECURE_SSL_REDIRECT = False
    config.ALLOWED_HOSTS = ["testserver", "localhost"]
    os.environ["SKILLTRACK_7A_PROFILE"] = "1" if profile else "0"
    import django
    django.setup()
    from django.db import connection
    from django.db.backends.postgresql.base import DatabaseWrapper
    from django.db.backends.postgresql.creation import DatabaseCreation
    from django.db.backends.base.creation import BaseDatabaseCreation
    from django.test.runner import DiscoverRunner

    maintenance = DatabaseWrapper({**connection.settings_dict, "NAME": "postgres"}, alias="7a_preflight")
    try:
        with maintenance.cursor() as cursor:
            cursor.execute("SELECT current_database(), current_user, host(inet_server_addr()), inet_server_port()")
            if cursor.fetchone() != ("postgres", "skilltrack_8a_test", "127.0.0.1", 5432):
                sys.exit("STOP: unexpected PostgreSQL connection identity.")
            cursor.execute("SELECT rolcreatedb FROM pg_roles WHERE rolname = current_user")
            if cursor.fetchone() != (True,):
                sys.exit("STOP: role lacks CREATEDB; no permission changes will be attempted.")
            cursor.execute("SELECT EXISTS(SELECT 1 FROM pg_database WHERE datname = %s)", [test_name])
            if cursor.fetchone() != (False,):
                sys.exit("STOP: temporary database already exists; it will not be reused or deleted.")
            cursor.execute("SHOW server_version")
            print("Verified loopback PostgreSQL version:", cursor.fetchone()[0])
    except Exception:
        sys.exit("STOP: local database safety preflight failed; no database creation attempted.")
    finally:
        maintenance.close()

    created = False
    original_destroy = DatabaseCreation._destroy_test_db

    def create_only_new(creation, cursor, parameters, keepdb=False):
        nonlocal created
        if created or keepdb or parameters["dbname"] != creation.connection.ops.quote_name(test_name):
            sys.exit("STOP: unexpected database creation/reuse request.")
        try:
            # Bypass Django's drop-and-recreate recovery, including a duplicate
            # database race after the preflight. SystemExit cannot be caught by
            # Django's `except Exception` autoclobber path.
            BaseDatabaseCreation._execute_create_test_db(creation, cursor, parameters, False)
        except Exception:
            sys.exit("STOP: fresh database creation failed; no existing database will be deleted.")
        created = True

    def destroy_only_owned(creation, name, verbosity):
        if not created or name != test_name:
            sys.exit("STOP: refusing deletion of a database not created by this run.")
        return original_destroy(creation, name, verbosity)

    label = "assessments.test_class_skill_performance_postgresql"
    if profile:
        label += ".ClassSkillPerformancePostgreSQLTests.test_near_recipient_limit_query_plans"
    print("Fresh disposable test database:", test_name)
    with patch.object(DatabaseCreation, "_execute_create_test_db", create_only_new), \
         patch.object(DatabaseCreation, "_destroy_test_db", destroy_only_owned):
        failures = DiscoverRunner(verbosity=2, interactive=False, keepdb=False, parallel=0).run_tests([label])
    sys.exit(bool(failures))


if __name__ == "__main__":
    _run_isolated_verification()


import json
import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event
from time import perf_counter
import tracemalloc
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import close_old_connections, connection, transaction
from django.db.models.query import QuerySet
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from rest_framework.test import APITransactionTestCase

from academics.models import Skill, TeacherClassAssignment
from .models import AssessmentClassAssignment, Question, QuestionRubricCriterion, QuestionSkill
from .models import StudentAnswer, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from .services import grant_assessment_retake, review_pending_student_answer, submit_assessment_answers
from .test_class_assignments import ClassAssignmentFixtures


class ClassSkillPerformancePostgreSQLTests(ClassAssignmentFixtures, APITransactionTestCase):
    def setUp(self):
        if connection.vendor != "postgresql":
            self.skipTest("Real separate-connection verification requires isolated PostgreSQL.")
        if not connection.settings_dict["NAME"].startswith("test_skilltrack_7a_verify_"):
            self.skipTest("Use the guarded module entry point and a fresh temporary database.")
        self.assert_connection_identity()
        self.make_data()
        clock = patch("assessments.services.timezone.localdate", return_value=self.today)
        clock.start()
        self.addCleanup(clock.stop)
        self.context = AssessmentClassAssignment.objects.create(
            assessment=self.assessment, teaching_class=self.item, assigned_by=self.teacher,
            roster_reference_date=self.today,
        )
        self.question = Question.objects.create(
            assessment=self.assessment, prompt="Synthetic essay", question_type="ESSAY", points=5, position=1,
        )
        self.criterion = QuestionRubricCriterion.objects.create(
            question=self.question, title="Reasoning", description="Synthetic rubric", max_points=5, position=1,
        )
        self.skill = Skill.objects.create(name="Arithmetic")
        QuestionSkill.objects.create(question=self.question, skill=self.skill)
        self.client.force_authenticate(self.teacher)
        self.url = reverse("assessments:class-skill-performance", args=[self.context.pk])

    def assert_connection_identity(self):
        with connection.cursor() as cursor:
            cursor.execute("SELECT current_database(), current_user, host(inet_server_addr()), inet_server_port(), pg_backend_pid()")
            database, user, host, port, pid = cursor.fetchone()
            self.assertEqual(database, connection.settings_dict["NAME"])
            self.assertTrue(database.startswith("test_skilltrack_7a_verify_"))
            self.assertEqual((user, host, port), ("skilltrack_8a_test", "127.0.0.1", 5432))
            cursor.execute("SHOW transaction_isolation")
            self.assertEqual(cursor.fetchone()[0], "read committed")
        return pid

    def recipient(self, student=None):
        return StudentAssessmentAssignment.objects.create(
            assessment=self.assessment, student=student or self.student, class_assignment=self.context,
        )

    def result(self, recipient):
        attempt = StudentAssessmentAttempt.objects.create(assignment=recipient, attempt_number=1, status="COMPLETED")
        submission = Submission.objects.create(assignment=recipient, attempt=attempt, status="SCORED",
                                               earned_points=3, total_points=5)
        StudentAnswer.objects.create(submission=submission, question=self.question, text_response="Synthetic response",
                                     points_awarded=3, is_correct=False)
        return submission

    def interleaved_get(self, boundary, mutation):
        """Commit a writer on another backend PID at an exact reader boundary."""
        reader_pid = self.assert_connection_identity()
        reached, committed = Event(), Event()
        original_fetch = QuerySet._fetch_all
        paused = False

        def writer():
            close_old_connections()
            try:
                writer_pid = self.assert_connection_identity()
                self.assertNotEqual(reader_pid, writer_pid)
                self.assertTrue(reached.wait(timeout=15), "Reader boundary was not reached.")
                with transaction.atomic():
                    with connection.cursor() as cursor:
                        cursor.execute("SET LOCAL lock_timeout = '5s'")
                        cursor.execute("SET LOCAL statement_timeout = '15s'")
                    mutation()
                return writer_pid
            finally:
                committed.set()
                connection.close()

        def pause_after_read(queryset):
            nonlocal paused
            original_fetch(queryset)
            if not paused and boundary(queryset):
                paused = True
                reached.set()
                self.assertTrue(committed.wait(timeout=20), "Writer did not commit.")

        with ThreadPoolExecutor(max_workers=1) as executor:
            writing = executor.submit(writer)
            try:
                with patch.object(QuerySet, "_fetch_all", pause_after_read), CaptureQueriesContext(connection) as queries:
                    response = self.client.get(self.url)
            finally:
                reached.set()
            writing.result(timeout=20)
        self.assertTrue(paused, "The production query boundary must actually be exercised.")
        self.assertTrue(all(row["sql"].lstrip().upper().startswith("SELECT") for row in queries),
                        "GET must perform no writes; the simulated writer uses another connection.")
        self.assertEqual(response["Cache-Control"], "no-store")
        return response

    @staticmethod
    def skill_boundary(queryset):
        return queryset.model is QuestionSkill and "points" in queryset.query.annotations

    def test_skill_deactivation_on_separate_connection_preserves_coherent_totals(self):
        self.result(self.recipient())
        response = self.interleaved_get(self.skill_boundary,
            lambda: Skill.objects.filter(pk=self.skill.pk).update(is_active=False))
        self.assertEqual(response.status_code, 200)
        row = response.data["skill_performance"][0]
        self.assertEqual((row["earned"], row["possible"], row["percentage"]), (3, 5, 60))
        self.assertEqual(self.client.get(self.url).data["skill_performance"], [])

    def test_cohort_unassignment_after_preflight_fails_closed(self):
        self.result(self.recipient())
        student = get_user_model().objects.create_user(username="synthetic-unassigned", role="STUDENT")
        empty = self.recipient(student)

        def preflight(queryset):
            return (queryset.model is StudentAssessmentAssignment and not queryset.query.annotations
                    and queryset.query.values_select == ("pk",))

        response = self.interleaved_get(preflight, lambda: StudentAssessmentAssignment.objects.filter(pk=empty.pk).delete())
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")
        self.assertEqual(self.client.get(self.url).data["assigned_recipients"], 1)

    def test_staffing_revocation_after_aggregation_returns_generic_404(self):
        self.result(self.recipient())
        response = self.interleaved_get(self.skill_boundary,
            lambda: TeacherClassAssignment.objects.filter(teaching_class=self.item).update(end_date=self.today - timedelta(days=1)))
        self.assertEqual(response.status_code, 404)
        self.assertNotIn("skill_performance", response.data)
        self.assertEqual(self.client.get(self.url).status_code, 404)

    def grant(self):
        return grant_assessment_retake(self.assessment.pk,
            get_user_model().objects.get(pk=self.teacher.pk), self.assignment.pk)

    def test_retake_grant_during_read_invalidates_previous_official_result(self):
        self.assignment = self.recipient()
        self.result(self.assignment)
        response = self.interleaved_get(self.skill_boundary, self.grant)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")
        self.assertEqual(self.client.get(self.url).data["eligible_scored_recipients"], 0)

    def test_pending_retake_grading_during_read_withholds_performance(self):
        self.assignment = self.recipient()
        self.result(self.assignment)

        def pending_submission():
            self.grant()
            submit_assessment_answers(self.assignment.pk, get_user_model().objects.get(pk=self.student.pk),
                                      [{"question_id": self.question.pk, "text_response": "Synthetic pending essay"}])

        response = self.interleaved_get(self.skill_boundary, pending_submission)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")
        data = self.client.get(self.url).data
        self.assertEqual(data["eligible_scored_recipients"], 0)
        self.assertEqual(data["skill_performance"], [])

    def test_grading_finalization_during_read_requires_fresh_official_result(self):
        self.assignment = self.recipient()
        self.result(self.assignment)
        self.grant()
        pending = submit_assessment_answers(self.assignment.pk, self.student,
            [{"question_id": self.question.pk, "text_response": "Synthetic pending essay"}])
        answer = pending.answers.get()

        def finalize():
            review_pending_student_answer(self.assessment.pk, pending.pk, answer.pk,
                get_user_model().objects.get(pk=self.teacher.pk),
                rubric_scores=[{"criterion_id": self.criterion.pk, "points_awarded": 5}], feedback="Reviewed")

        def eligibility(queryset):
            return queryset.model is StudentAssessmentAssignment and "_eligible_id" in queryset.query.annotations

        response = self.interleaved_get(eligibility, finalize)
        self.assertEqual(response.status_code, 409)
        self.assertEqual(response.data["code"], "class_analytics.changed")
        data = self.client.get(self.url).data
        self.assertEqual(data["eligible_scored_recipients"], 1)
        self.assertEqual((data["skill_performance"][0]["earned"], data["skill_performance"][0]["possible"]), (5, 5))

    def test_near_recipient_limit_query_plans(self):
        if os.environ.get("SKILLTRACK_7A_PROFILE") != "1":
            self.skipTest("Opt-in scale/EXPLAIN probe: run the guarded entry point with --profile.")
        questions = [self.question] + Question.objects.bulk_create([
            Question(assessment=self.assessment, prompt=f"Synthetic question {position}", question_type="ESSAY", points=5, position=position)
            for position in range(2, 101)
        ])
        skills = [self.skill] + Skill.objects.bulk_create([Skill(name=f"Synthetic skill {index}") for index in range(1, 40)])
        QuestionSkill.objects.bulk_create([
            QuestionSkill(question=question, skill=skills[index])
            for number, question in enumerate(questions)
            for index in (number % 40, (number + 1) % 40)
            if not (question.pk == self.question.pk and index == 0)
        ])
        recipients = []
        for target in (25, 2000):
            fixture_started = perf_counter()
            users = get_user_model().objects.bulk_create([
                get_user_model()(username=f"synthetic-profile-{index}", role="STUDENT", password="!")
                for index in range(len(recipients), target)
            ])
            # This context already exists and grows between profile samples;
            # the class-assignment service correctly rejects reassigning it.
            # Keep the model's individual creation/provenance validation.
            added = []
            for user in users:
                recipient = StudentAssessmentAssignment(
                    assessment=self.assessment, student=user, class_assignment=self.context,
                    available_from=self.context.available_from, due_at=self.context.due_at,
                )
                recipient.full_clean()
                recipient.save()
                added.append(recipient)
            attempts = StudentAssessmentAttempt.objects.bulk_create([
                StudentAssessmentAttempt(assignment=recipient, attempt_number=1, status="COMPLETED") for recipient in added
            ])
            submissions = Submission.objects.bulk_create([
                Submission(assignment=recipient, attempt=attempt, status="SCORED", earned_points=300, total_points=500)
                for recipient, attempt in zip(added, attempts)
            ])
            for start in range(0, len(submissions), 20):
                StudentAnswer.objects.bulk_create([
                    StudentAnswer(submission=submission, question=question, text_response="Synthetic response",
                                  points_awarded=3, is_correct=False)
                    for submission in submissions[start:start + 20] for question in questions
                ])
            recipients.extend(added)
            # Fresh synthetic data needs planner statistics; this touches only
            # tables owned by this newly created disposable test database.
            with connection.cursor() as cursor:
                for model in (get_user_model(), StudentAssessmentAssignment, StudentAssessmentAttempt,
                              Submission, StudentAnswer, Question, QuestionSkill, Skill):
                    cursor.execute("ANALYZE " + connection.ops.quote_name(model._meta.db_table))
            print(f"FIXTURE recipients={target} added={len(added)} "
                  f"incremental_setup_ms={(perf_counter() - fixture_started) * 1000:.3f}")
            statements = []

            def capture(execute, sql, params, many, context):
                self.assertTrue(sql.lstrip().upper().startswith("SELECT"), "GET must be read-only.")
                statements.append((sql, params))
                return execute(sql, params, many, context)

            with transaction.atomic():
                with connection.cursor() as cursor:
                    cursor.execute("SET TRANSACTION READ ONLY")
                    cursor.execute("SET LOCAL statement_timeout = '90s'")
                tracemalloc.start()
                try:
                    started = perf_counter()
                    with connection.execute_wrapper(capture):
                        response = self.client.get(self.url)
                    elapsed = (perf_counter() - started) * 1000
                    _, peak = tracemalloc.get_traced_memory()
                finally:
                    tracemalloc.stop()
                self.assertEqual(response.status_code, 200)
                data = response.data
                self.assertEqual(data["assigned_recipients"], target)
                self.assertEqual(data["submitted_recipients"], target)
                self.assertEqual(data["eligible_scored_recipients"], target)
                self.assertEqual(len(data["skill_performance"]), 40)
                self.assertTrue(all(row["earned"] * 5 == row["possible"] * 3 for row in data["skill_performance"]))
                self.assertLessEqual(len(statements), 12)
                self.assertEqual(sum('FROM "assessments_questionskill"' in sql for sql, _ in statements), 1)
                warm_statements = []

                def capture_warm(execute, sql, params, many, context):
                    self.assertTrue(sql.lstrip().upper().startswith("SELECT"), "Warm GET must also be read-only.")
                    warm_statements.append(sql)
                    return execute(sql, params, many, context)

                # This is a separate warm run without allocation tracing. It
                # is not interchangeable with the instrumented baseline.
                warm_started = perf_counter()
                with connection.execute_wrapper(capture_warm):
                    warm_response = self.client.get(self.url)
                warm_elapsed = (perf_counter() - warm_started) * 1000
                self.assertEqual(warm_response.status_code, 200)
                self.assertEqual(warm_response.data, data)
                self.assertEqual(len(warm_statements), len(statements))
                print(f"PROFILE recipients={target} questions=100 skills=40 answers={target * 100} "
                      f"GET_ms={elapsed:.3f} uninstrumented_warm_GET_ms={warm_elapsed:.3f} "
                      f"python_peak_KiB={peak / 1024:.1f} queries={len(statements)} "
                      f"uninstrumented_queries={len(warm_statements)}")
                eligibility_reads = 0
                with connection.cursor() as cursor:
                    for index, (sql, params) in enumerate(statements):
                        cursor.execute("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON, TIMING OFF) " + sql, params)
                        raw_plan = cursor.fetchone()[0]
                        report = (json.loads(raw_plan) if isinstance(raw_plan, str) else raw_plan)[0]
                        if 'FROM "assessments_questionskill"' in sql:
                            kind = "skill_totals"
                        elif '"_eligible_id"' in sql:
                            kind = "eligibility_initial" if eligibility_reads == 0 else "eligibility_recheck"
                            eligibility_reads += 1
                        else:
                            kind = "metadata_or_cardinality"
                        print(f"PLAN query={index + 1} kind={kind} execution_ms={report['Execution Time']:.3f} "
                              f"planning_ms={report['Planning Time']:.3f}")

                        def node_summary(node, depth=0):
                            fields = ("Node Type", "Actual Rows", "Actual Loops", "Rows Removed by Filter",
                                      "Shared Hit Blocks", "Shared Read Blocks", "Temp Read Blocks", "Temp Written Blocks",
                                      "Sort Method", "Sort Space Used", "Peak Memory Usage")
                            print("  " * depth + str({key: node[key] for key in fields if key in node}))
                            for child in node.get("Plans", []):
                                node_summary(child, depth + 1)

                        node_summary(report["Plan"])
