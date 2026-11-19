"""CI-only migration rehearsal and focused tests. Never imports config.settings/.env.

Only the disposable postgres:18 service created by the dedicated workflow is
authorized. These credentials are synthetic, public test values, not secrets.
Local execution fails before configuring or opening a database connection.
"""
import os
import sys
from datetime import date, datetime, timedelta, timezone
from unittest.mock import patch

BRANCH = "refs/heads/qa/migration-0022-0025"
DATABASE = "skilltrack_migration_qa"
TEST_DATABASE = "test_skilltrack_migration_qa"
MIGRATIONS = (
    "0022_assignment_allow_late_submissions", "0023_recommendation_provider_sources",
    "0024_recommendation_cloudflare_source", "0025_student_assignment_overrides",
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def configure():
    from django.conf import settings
    if settings.configured:
        return
    # Entire settings object is explicit. No DATABASE_URL or env-file loading.
    settings.configure(
        SECRET_KEY="synthetic-ci-only-signing-key-not-for-production", DEBUG=False,
        ALLOWED_HOSTS=["testserver", "localhost", "127.0.0.1"],
        ROOT_URLCONF="config.urls", AUTH_USER_MODEL="accounts.User",
        INSTALLED_APPS=[
            "django.contrib.admin", "django.contrib.auth", "django.contrib.contenttypes",
            "django.contrib.sessions", "django.contrib.messages", "django.contrib.staticfiles",
            "rest_framework", "rest_framework_simplejwt.token_blacklist", "corsheaders",
            "accounts", "academics", "assessments", "parent_portal", "audit_logs", "notifications",
        ],
        MIDDLEWARE=["django.contrib.sessions.middleware.SessionMiddleware",
                    "django.contrib.auth.middleware.AuthenticationMiddleware",
                    "django.contrib.messages.middleware.MessageMiddleware"],
        TEMPLATES=[{"BACKEND": "django.template.backends.django.DjangoTemplates", "APP_DIRS": True,
                    "OPTIONS": {"context_processors": ["django.template.context_processors.request",
                        "django.contrib.auth.context_processors.auth", "django.contrib.messages.context_processors.messages"]}}],
        DATABASES={"default": {"ENGINE": "django.db.backends.postgresql", "HOST": "127.0.0.1",
            "PORT": "5432", "NAME": DATABASE, "USER": "skilltrack_ci",
            "PASSWORD": "synthetic-ci-only-not-for-production", "CONN_MAX_AGE": 0,
            "OPTIONS": {"connect_timeout": 5}, "TEST": {"NAME": TEST_DATABASE}}},
        DEFAULT_AUTO_FIELD="django.db.models.BigAutoField", USE_TZ=True, TIME_ZONE="UTC",
        STATIC_URL="/static/", EMAIL_BACKEND="django.core.mail.backends.dummy.EmailBackend",
        REST_FRAMEWORK={"DEFAULT_AUTHENTICATION_CLASSES": (
            "rest_framework_simplejwt.authentication.JWTAuthentication",),
            "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",)},
        GEMINI_API_KEY="", GEMINI_MODEL="", GROQ_API_KEY="", GROQ_MODEL="",
        CEREBRAS_API_KEY="", CEREBRAS_MODEL="", CLOUDFLARE_API_TOKEN="",
        CLOUDFLARE_ACCOUNT_ID="", CLOUDFLARE_AI_MODEL="", AI_QUESTION_MULTI_PROVIDER_ENABLED=False,
    )


def identity(*, fresh=False):
    from django.conf import settings
    from django.db import connection
    db = settings.DATABASES["default"]
    require((db["ENGINE"], db["HOST"], str(db["PORT"]), db["NAME"], db["USER"]) == (
        "django.db.backends.postgresql", "127.0.0.1", "5432", DATABASE, "skilltrack_ci"), "CI target mismatch")
    with connection.cursor() as cursor:
        cursor.execute("SELECT current_database(), current_user, inet_server_port(), current_setting('server_version_num')::int")
        actual = cursor.fetchone()
        require(actual[:3] == (DATABASE, "skilltrack_ci", 5432) and 180000 <= actual[3] < 190000, "CI identity/version mismatch")
        cursor.execute("SELECT system_identifier::text FROM pg_control_system()")
        system_id = cursor.fetchone()[0]
        cursor.execute("SELECT datname FROM pg_database")
        require({row[0] for row in cursor.fetchall()} <= {DATABASE, "postgres", "template0", "template1"}, "Unexpected database in CI cluster")
        if fresh:
            cursor.execute("SELECT count(*) FROM pg_tables WHERE schemaname='public'")
            require(cursor.fetchone()[0] == 0, "Rehearsal database is not empty")
    print(f"CI identity verified: PostgreSQL 18, {DATABASE}, loopback service, cluster {system_id}")
    return system_id


def rehearsal():
    from django.core.management import call_command
    from django.db import connection, IntegrityError, transaction
    from django.db.migrations.executor import MigrationExecutor
    system_id = identity(fresh=True)
    with open(os.environ["GITHUB_ENV"], "a", encoding="utf-8") as output:
        output.write(f"QA_PG_SYSTEM_ID={system_id}\n")
    executor = MigrationExecutor(connection)
    target = ("assessments", "0021_assessment_answer_review_policy")
    executor.migrate([target])
    apps = executor.loader.project_state([target]).apps
    model = lambda name: apps.get_model("assessments", name)
    User = apps.get_model("accounts", "User")
    teacher = User.objects.create(username="migration-qa-teacher", role="TEACHER", password="!")
    assessment = model("Assessment").objects.create(created_by_id=teacher.pk, title="Synthetic legacy QA",
        subject="Science", status="PUBLISHED", duration_minutes=30)
    subject = apps.get_model("academics", "Subject").objects.create(name="Synthetic QA Science")
    grade = apps.get_model("academics", "GradeLevel").objects.create(name="Synthetic QA Grade", position=7)
    year = apps.get_model("academics", "AcademicYear").objects.create(name="Synthetic QA year",
        starts_on=date(2026, 1, 1), ends_on=date(2026, 12, 31))
    section = apps.get_model("academics", "Section").objects.create(name="Synthetic QA section", academic_year_id=year.pk, grade_level_id=grade.pk)
    teaching_class = apps.get_model("academics", "TeachingClass").objects.create(section_id=section.pk, subject_id=subject.pk)
    opened = datetime(2026, 1, 1, tzinfo=timezone.utc)
    context = model("AssessmentClassAssignment").objects.create(assessment_id=assessment.pk,
        teaching_class_id=teaching_class.pk, assigned_by_id=teacher.pk, roster_reference_date=date(2026, 1, 1),
        available_from=opened, due_at=opened + timedelta(days=1),
        academic_year_id_snapshot=year.pk, academic_year_name_snapshot=year.name,
        section_id_snapshot=section.pk, section_name_snapshot=section.name,
        grade_level_id_snapshot=grade.pk, grade_level_name_snapshot=grade.name,
        subject_id_snapshot=subject.pk, subject_name_snapshot=subject.name)
    for index, source in enumerate(("GEMINI", "RULE_BASED")):
        student = User.objects.create(username=f"migration-qa-student-{index}", role="STUDENT", password="!")
        assignment = model("StudentAssessmentAssignment").objects.create(assessment_id=assessment.pk,
            student_id=student.pk, class_assignment_id=context.pk if index else None,
            available_from=opened, due_at=opened + timedelta(days=1))
        attempt = model("StudentAssessmentAttempt").objects.create(assignment_id=assignment.pk,
            attempt_number=1, status="COMPLETED")
        submission = model("Submission").objects.create(assignment_id=assignment.pk, attempt_id=attempt.pk,
            status="SCORED", earned_points=1, total_points=2)
        model("ResultRecommendation").objects.create(submission_id=submission.pk, source=source,
            generated_content={"summary": "Synthetic", "strengths": [], "focus_areas": [], "recommended_actions": ["Practise."]})
    names = ("Assessment", "AssessmentClassAssignment", "StudentAssessmentAssignment", "StudentAssessmentAttempt", "Submission", "ResultRecommendation")
    before = {}
    for name in names:
        cls = model(name)
        fields = [field.attname for field in cls._meta.concrete_fields]
        before[name] = (fields, list(cls.objects.order_by("pk").values(*fields)))
    for migration in MIGRATIONS:
        executor = MigrationExecutor(connection)
        target = ("assessments", migration)
        print(f"Plan: {migration} ({len(executor.migration_plan([target]))} step(s))")
        executor.migrate([target])
        print(f"PASS: {migration}")
    from assessments.models import (Assessment, AssessmentClassAssignment, StudentAssessmentAssignment,
        StudentAssessmentAttempt, Submission, ResultRecommendation)
    for cls in (Assessment, AssessmentClassAssignment, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission, ResultRecommendation):
        fields, expected = before[cls.__name__]
        assert list(cls.objects.order_by("pk").values(*fields)) == expected, "Historical record changed"
    assert not StudentAssessmentAssignment.objects.exclude(allow_late_submissions=False).exists()
    assert not AssessmentClassAssignment.objects.exclude(allow_late_submissions=False).exists()
    for field in ("due_at_override", "duration_minutes_override", "attempt_limit_override"):
        assert not StudentAssessmentAssignment.objects.filter(**{field + "__isnull": False}).exists()
    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, StudentAssessmentAssignment._meta.db_table)
        assert {"student_override_duration_range", "student_override_attempt_range", "student_override_schedule_order"} <= set(constraints)
        foreign_keys = {tuple(value["columns"]) for value in constraints.values() if value["foreign_key"]}
        assert {("assessment_id",), ("student_id",), ("class_assignment_id",)} <= foreign_keys, "Assignment FK constraints missing"
        attempt_constraints = connection.introspection.get_constraints(cursor, StudentAssessmentAttempt._meta.db_table)
        assert "stu_attempt_number_range" in attempt_constraints, "Existing two-attempt constraint missing"
        columns = {col.name: col for col in connection.introspection.get_table_description(cursor, StudentAssessmentAssignment._meta.db_table)}
        assert all(columns[field].null_ok for field in ("due_at_override", "duration_minutes_override", "attempt_limit_override"))
    row = StudentAssessmentAssignment.objects.order_by("pk").first()
    for invalid in ({"duration_minutes_override": 0}, {"duration_minutes_override": 601},
                    {"attempt_limit_override": 3}, {"due_at_override": opened - timedelta(seconds=1)}):
        try:
            with transaction.atomic():
                StudentAssessmentAssignment.objects.filter(pk=row.pk).update(**invalid)
                raise AssertionError("Invalid override accepted by PostgreSQL")
        except IntegrityError:
            pass
    applied = MigrationExecutor(connection).loader.applied_migrations
    assert all(("assessments", name) in applied for name in MIGRATIONS)
    call_command("makemigrations", "assessments", check=True, dry_run=True, verbosity=1)
    print("PASS: legacy preservation, defaults, nullable overrides, constraints and migration history")


def tests():
    from django.db import connection
    from django.test.runner import DiscoverRunner
    require(identity() == os.environ.get("QA_PG_SYSTEM_ID"), "Rehearsal cluster identity changed")
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1 FROM pg_database WHERE datname=%s", [TEST_DATABASE])
        require(cursor.fetchone() is None, "Test database already exists; refusing reuse/deletion")
    labels = ["assessments.test_late_submissions", "assessments.test_recommendations_provider",
              "assessments.test_recommendations_multi_provider", "assessments.test_assignment_overrides",
              "assessments.test_api_retakes.RetakeGrantAPITests", "ci_migration_qa.OverrideDatabaseTests"]
    failures = DiscoverRunner(verbosity=1, interactive=False, keepdb=False).run_tests(labels)
    assert not failures, "Focused PostgreSQL regressions failed"
    print("PASS: focused PostgreSQL regressions (exact counts above)")


# Loaded only by Django's test discovery after isolated settings are configured.
if __name__ != "__main__":
    from django.test import TestCase
    from assessments.test_class_assignments import ClassAssignmentFixtures

    class OverrideDatabaseTests(ClassAssignmentFixtures, TestCase):
        def setUp(self):
            from django.conf import settings
            from django.db import connection
            self.assertEqual(connection.vendor, "postgresql")
            self.assertEqual(connection.settings_dict["NAME"], TEST_DATABASE)
            self.assertEqual(settings.DATABASES["default"]["HOST"], "127.0.0.1")
            self.make_data()
            clock = patch("assessments.services.timezone.localdate", return_value=self.today)
            clock.start(); self.addCleanup(clock.stop)

        def test_direct_override_round_trip_and_teacher_authorization(self):
            from assessments.services import assign_student
            from assessments.assignment_overrides import update_assignment_overrides
            from django.utils import timezone as tz
            from django.http import Http404
            assignment = assign_student(self.assessment.pk, self.teacher, self.student.pk)
            due = tz.now() + timedelta(days=2)
            update_assignment_overrides(self.assessment.pk, assignment.pk, self.teacher,
                {"due_at_override": due, "duration_minutes_override": 45, "attempt_limit_override": 1})
            assignment.refresh_from_db()
            self.assertEqual((assignment.due_at_override, assignment.duration_minutes_override, assignment.attempt_limit_override), (due, 45, 1))
            with self.assertRaises(Http404):
                update_assignment_overrides(self.assessment.pk, assignment.pk, self.other_teacher, {"attempt_limit_override": 2})
            update_assignment_overrides(self.assessment.pk, assignment.pk, self.teacher,
                {"due_at_override": None, "duration_minutes_override": None, "attempt_limit_override": None})
            assignment.refresh_from_db()
            self.assertIsNone(assignment.duration_minutes_override)

        def test_class_override_and_revoked_enrollment(self):
            from assessments.services import assign_assessment_classes
            from assessments.assignment_overrides import update_assignment_overrides
            from assessments.models import StudentAssessmentAssignment
            from django.core.exceptions import ValidationError
            assign_assessment_classes(self.assessment.pk, self.teacher, self.request())
            assignment = StudentAssessmentAssignment.objects.get()
            update_assignment_overrides(self.assessment.pk, assignment.pk, self.teacher, {"attempt_limit_override": 1})
            assignment.refresh_from_db()
            self.assertEqual(assignment.attempt_limit_override, 1)
            self.enrollment.end_date = self.today - timedelta(days=1)
            self.enrollment.save()
            with self.assertRaises(ValidationError):
                update_assignment_overrides(self.assessment.pk, assignment.pk, self.teacher, {"attempt_limit_override": 2})
            assignment.refresh_from_db()
            self.assertEqual(assignment.attempt_limit_override, 1)

        def test_provider_provenance_and_pending_review_are_persisted(self):
            from assessments.models import ResultRecommendation, Submission
            from assessments.services import assign_student, current_assessment_attempt
            assignment = assign_student(self.assessment.pk, self.teacher, self.student.pk)
            submission = Submission.objects.create(assignment=assignment, attempt=current_assessment_attempt(assignment),
                status="SCORED", earned_points=1, total_points=2)
            for source in ("GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE", "RULE_BASED"):
                recommendation, _ = ResultRecommendation.objects.update_or_create(submission=submission,
                    defaults={"source": source, "generated_content": {"summary": "Synthetic", "strengths": [], "focus_areas": [], "recommended_actions": ["Practise."]}})
                recommendation.refresh_from_db()
                self.assertEqual(recommendation.source, source)
                self.assertEqual(recommendation.status, "PENDING_TEACHER_REVIEW")
                self.assertIsNone(recommendation.reviewed_by_id)


def main():
    require(__debug__, "Run QA with assertions enabled")
    require(os.environ.get("GITHUB_ACTIONS") == "true", "GitHub Actions only")
    require(os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted", "Disposable GitHub-hosted runner required")
    require(os.environ.get("GITHUB_REF") == BRANCH, "Dedicated QA branch required")
    require(os.environ.get("GITHUB_EVENT_NAME") == "push", "Push-only QA")
    require(len(sys.argv) == 2 and sys.argv[1] in ("rehearsal", "tests"), "Unknown QA mode")
    configure()
    import django
    django.setup()
    (rehearsal if sys.argv[1] == "rehearsal" else tests)()


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # Never dump environment, DSNs, exception payloads or private service logs.
        print(f"FAIL: migration QA stopped ({type(exc).__name__}); see the last completed phase/test above.")
        sys.exit(1)
