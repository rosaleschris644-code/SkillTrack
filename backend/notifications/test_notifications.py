from datetime import timedelta
from unittest.mock import patch
from uuid import uuid4

from django.contrib.auth import get_user_model
from django.core import signing
from django.core.exceptions import ValidationError
from django.db import IntegrityError, connection, transaction
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from assessments.models import Assessment, StudentAssessmentAssignment, StudentAssessmentAttempt, Submission
from parent_portal.models import ParentReportRequest, ParentStudentLink
from .models import Notification
from .services import CURSOR_SALT, create_notification


K = Notification.Kind


class NotificationTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.users = {role: get_user_model().objects.create_user(username=f"notice-{role}", role=role)
                     for role in ("ADMIN", "TEACHER", "STUDENT", "PARENT")}
        cls.other = get_user_model().objects.create_user(username="other-student", role="STUDENT")
        cls.assessment = Assessment.objects.create(created_by=cls.users["TEACHER"], title="PRIVATE TITLE",
                                                   subject="Science", status="PUBLISHED")
        cls.assignment = StudentAssessmentAssignment.objects.create(assessment=cls.assessment, student=cls.users["STUDENT"])
        cls.attempt = StudentAssessmentAttempt.objects.create(assignment=cls.assignment, attempt_number=1, status="COMPLETED")
        cls.submission = Submission.objects.create(assignment=cls.assignment, attempt=cls.attempt,
                                                   status="SCORED", earned_points=4, total_points=5)
        cls.link = ParentStudentLink.objects.create(parent=cls.users["PARENT"], student=cls.users["STUDENT"], is_verified=True)
        cls.request = ParentReportRequest.objects.create(parent=cls.users["PARENT"], submission=cls.submission)

    def setUp(self):
        self.now = timezone.now()
        self.client.force_authenticate(self.users["STUDENT"])

    def make(self, kind=K.STUDENT_ASSIGNED, **kwargs):
        values = {"recipient": self.users[kind.split("_", 1)[0]], "kind": kind, "occurred_at": self.now}
        if kind in (K.TEACHER_PARENT_REQUEST, K.PARENT_APPROVED, K.PARENT_REJECTED):
            values["report_request"] = self.request
        elif kind in (K.TEACHER_REVIEW, K.STUDENT_RESULT):
            values["submission"] = self.submission
        elif kind.startswith("ADMIN_"):
            values["operation_id"] = uuid4()
        elif kind == K.TEACHER_DEADLINE:
            values["assessment"] = self.assessment
        else:
            values["assignment"] = self.assignment
        if kind == K.STUDENT_DUE:
            values.update(attempt=self.attempt, deadline_at=self.assignment.due_at)
        elif kind == K.TEACHER_DEADLINE:
            values["deadline_at"] = self.assignment.due_at
        values.update(kwargs)
        return create_notification(**values)

    def get_page(self, query=""):
        return self.client.get("/api/notifications/" + query)

    def test_all_roles_receive_only_their_authorized_kinds(self):
        self.make()
        self.make(K.TEACHER_PARENT_REQUEST)
        self.make(K.ADMIN_IMPORT_FAILED)
        self.request.status = "APPROVED"
        self.request.reviewed_by = self.users["TEACHER"]
        self.request.reviewed_at = self.now
        self.request.save()
        self.make(K.PARENT_APPROVED)
        for role, count in (("ADMIN", 1), ("TEACHER", 0), ("STUDENT", 1), ("PARENT", 1)):
            with self.subTest(role=role):
                self.client.force_authenticate(self.users[role])
                result = self.get_page()
                self.assertEqual(result.status_code, 200)
                self.assertEqual(len(result.data["results"]), count)
                self.assertEqual(result["Cache-Control"], "no-store")

    def test_empty_contract_and_no_writes_or_attempt_repair(self):
        legacy = StudentAssessmentAssignment.objects.create(assessment=self.assessment, student=self.other)
        self.make(assignment=legacy, recipient=self.other)
        self.client.force_authenticate(self.other)
        with CaptureQueriesContext(connection) as queries:
            result = self.get_page()
        self.assertEqual(result.status_code, 200)
        self.assertFalse(legacy.attempts.exists())
        self.assertFalse(legacy.submissions.exists())
        self.assertTrue(all(q["sql"].lstrip().upper().startswith("SELECT") for q in queries))
        self.assertEqual(set(result.data), {"results", "next_cursor"})

    def test_event_identity_is_idempotent_and_unique_in_database(self):
        first = self.make()
        second = self.make(occurred_at=self.now + timedelta(seconds=2))
        self.assertEqual(first.pk, second.pk)
        self.assertEqual(second.occurred_at, first.occurred_at)
        with self.assertRaises(IntegrityError), transaction.atomic():
            Notification.objects.create(recipient=first.recipient, event_key=first.event_key,
                                        kind=first.kind, occurred_at=self.now, assignment=self.assignment)

    def test_rollback_removes_notification_and_unrelated_database_errors_propagate(self):
        with self.assertRaises(RuntimeError):
            with transaction.atomic():
                self.make()
                raise RuntimeError("controlled rollback")
        self.assertEqual(Notification.objects.count(), 0)
        with patch.object(Notification.objects, "get_or_create", side_effect=IntegrityError("other constraint")):
            with self.assertRaises(IntegrityError):
                self.make()

    def test_internal_service_rejects_unknown_kind_wrong_role_and_incomplete_source(self):
        with self.assertRaises(ValidationError):
            create_notification(recipient=self.users["STUDENT"], kind="UNKNOWN", occurred_at=self.now)
        for kwargs in ({"recipient": self.users["PARENT"]}, {"assignment": None},
                       {"occurred_at": self.now.replace(tzinfo=None)}):
            with self.subTest(kwargs=kwargs), self.assertRaises(ValidationError):
                self.make(**kwargs)
        with self.assertRaises(ValidationError):
            self.make(K.ADMIN_IMPORT_FAILED, operation_id=None)

    def test_database_rejects_unknown_kind_and_mixed_source(self):
        for kwargs in ({"kind": "UNKNOWN"}, {"kind": K.STUDENT_ASSIGNED, "submission": self.submission}):
            with self.subTest(kwargs=kwargs), self.assertRaises(IntegrityError), transaction.atomic():
                Notification.objects.create(recipient=self.users["STUDENT"], event_key=str(uuid4()),
                                            occurred_at=self.now, **kwargs)

    def test_cross_user_and_cross_role_sources_are_hidden(self):
        self.make()
        self.client.force_authenticate(self.other)
        self.assertEqual(self.get_page().data["results"], [])
        Notification.objects.create(recipient=self.other, kind=K.STUDENT_ASSIGNED, event_key="bad-owner",
                                    occurred_at=self.now, assignment=self.assignment)
        Notification.objects.create(recipient=self.other, kind=K.TEACHER_PARENT_REQUEST, event_key="bad-role",
                                    occurred_at=self.now, report_request=self.request)
        self.assertEqual(self.get_page().data["results"], [])

    def test_missing_or_deleted_source_is_hidden(self):
        row = self.make()
        Notification.objects.filter(pk=row.pk).update(assignment=None)
        self.assertEqual(self.get_page().data["results"], [])
        empty = StudentAssessmentAssignment.objects.create(assessment=self.assessment, student=self.other)
        note = self.make(assignment=empty, recipient=self.other)
        empty.delete()
        note.refresh_from_db()
        self.assertIsNone(note.assignment_id)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.get_page().data["results"], [])

    def test_parent_revocation_unreleased_and_historical_report_rules(self):
        self.request.status = "APPROVED"
        self.request.reviewed_by = self.users["TEACHER"]
        self.request.reviewed_at = self.now
        self.request.save()
        self.make(K.PARENT_APPROVED)
        self.client.force_authenticate(self.users["PARENT"])
        self.assertEqual(len(self.get_page().data["results"]), 1)
        # Later active retake does not invalidate historically approved report access.
        StudentAssessmentAttempt.objects.create(assignment=self.assignment, attempt_number=2, status="ACTIVE")
        self.assertEqual(len(self.get_page().data["results"]), 1)
        self.link.is_verified = False
        self.link.save()
        self.assertEqual(self.get_page().data["results"], [])
        self.link.is_verified = True
        self.link.save()
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        self.assertEqual(self.get_page().data["results"], [])

    def test_parent_rejection_is_single_status_message_without_report_data(self):
        self.request.status = "REJECTED"
        self.request.reviewed_by = self.users["TEACHER"]
        self.request.reviewed_at = self.now
        self.request.save()
        self.make(K.PARENT_REJECTED)
        self.client.force_authenticate(self.users["PARENT"])
        row = self.get_page().data["results"][0]
        self.assertEqual(row["href"], f"/workspace/reports/{self.request.pk}")
        self.assertEqual(row["kind"], K.PARENT_REJECTED)
        self.assertNotIn("report", row)

    def test_official_result_excludes_pending_unreleased_and_active_retakes(self):
        note = self.make(K.STUDENT_RESULT)
        self.assertEqual(len(self.get_page().data["results"]), 1)
        self.submission.status = "SUBMITTED"
        self.submission.save()
        self.assertEqual(self.get_page().data["results"], [])
        self.submission.status = "SCORED"
        self.submission.save()
        self.assessment.result_release_mode = "MANUAL"
        self.assessment.save()
        self.assertEqual(self.get_page().data["results"], [])
        self.assessment.result_release_mode = "IMMEDIATE"
        self.assessment.save()
        second = StudentAssessmentAttempt.objects.create(assignment=self.assignment, attempt_number=2, status="READY")
        self.assertEqual(self.get_page().data["results"], [])
        second.status = "COMPLETED"
        second.save()
        new = Submission.objects.create(assignment=self.assignment, attempt=second, status="SCORED", earned_points=5, total_points=5)
        self.assertEqual(self.get_page().data["results"], [])
        new_note = self.make(K.STUDENT_RESULT, submission=new)
        self.assertNotEqual(note.pk, new_note.pk)
        self.assertEqual([x["id"] for x in self.get_page().data["results"]], [new_note.pk])

    def test_review_notification_follows_authoritative_pending_status(self):
        self.submission.status = "SUBMITTED"
        self.submission.save()
        self.make(K.TEACHER_REVIEW)
        self.client.force_authenticate(self.users["TEACHER"])
        self.assertEqual(len(self.get_page().data["results"]), 1)
        self.submission.status = "SCORED"
        self.submission.save()
        self.assertEqual(self.get_page().data["results"], [])

    def test_invalid_score_and_unfinalized_expired_retake_never_show_result(self):
        self.make(K.STUDENT_RESULT)
        self.submission.earned_points = 6
        self.submission.save()
        self.assertEqual(self.get_page().data["results"], [])
        self.submission.earned_points = 4
        self.submission.save()
        self.assessment.duration_minutes = 10
        self.assessment.save()
        StudentAssessmentAttempt.objects.create(assignment=self.assignment, attempt_number=2, status="ACTIVE",
            started_at=self.now - timedelta(minutes=20), expires_at=self.now - timedelta(minutes=10))
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(self.get_page().data["results"], [])
        self.assertEqual(Submission.objects.count(), 1)
        self.assertTrue(all(q["sql"].lstrip().upper().startswith("SELECT") for q in queries))

    def test_teacher_deadline_and_inactive_recipient_fail_closed(self):
        self.assignment.due_at = self.now + timedelta(hours=10)
        self.assignment.save()
        second = StudentAssessmentAttempt.objects.create(assignment=self.assignment, attempt_number=2, status="READY")
        self.make(K.TEACHER_DEADLINE)
        self.client.force_authenticate(self.users["TEACHER"])
        result = self.get_page()
        self.assertEqual(result.data["results"][0]["href"], f"/workspace/assessments/assign/{self.assessment.pk}")
        self.users["TEACHER"].is_active = False
        self.assertEqual(self.get_page().status_code, 403)

    def test_50_recipient_sources_stay_one_select_and_exact_page_is_terminal(self):
        self.client.force_authenticate(self.users["ADMIN"])
        for _ in range(50):
            self.make(K.ADMIN_SETUP_FAILED)
        with CaptureQueriesContext(connection) as queries:
            response = self.get_page("?page_size=50")
        self.assertEqual(len(response.data["results"]), 50)
        self.assertIsNone(response.data["next_cursor"])
        self.assertEqual(len(queries), 1)

    def test_reminder_identity_normalizes_equivalent_timezones(self):
        from datetime import timezone as datetime_timezone
        self.assignment.due_at = self.now + timedelta(hours=12)
        self.assignment.save()
        a = self.make(K.STUDENT_DUE)
        b = self.make(K.STUDENT_DUE, deadline_at=self.assignment.due_at.astimezone(datetime_timezone(timedelta(hours=8))))
        self.assertEqual(a.pk, b.pk)

    def test_reminders_revalidate_schedule_attempt_cutoff_and_not_before(self):
        self.assignment.due_at = self.now + timedelta(hours=12)
        self.assignment.save()
        second = StudentAssessmentAttempt.objects.create(assignment=self.assignment, attempt_number=2, status="READY")
        row = self.make(K.STUDENT_DUE, attempt=second)
        self.assertEqual(row.not_before, self.assignment.due_at - timedelta(hours=24))
        self.assertEqual(len(self.get_page().data["results"]), 1)
        self.assignment.due_at += timedelta(hours=1)
        self.assignment.save()
        self.assertEqual(self.get_page().data["results"], [])
        self.assignment.due_at = row.deadline_at
        self.assignment.save()
        Notification.objects.filter(pk=row.pk).update(not_before=self.now + timedelta(hours=1))
        self.assertEqual(self.get_page().data["results"], [])

    def test_pagination_filters_before_limit_and_preserves_identical_timestamp_boundaries(self):
        self.client.force_authenticate(self.users["ADMIN"])
        ids = [self.make(K.ADMIN_IMPORT_FAILED).pk for _ in range(51)]
        # Invalid source rows sort ahead of all valid rows and must not consume a page.
        for _ in range(60):
            Notification.objects.create(recipient=self.users["ADMIN"], kind=K.STUDENT_ASSIGNED,
                                        occurred_at=self.now + timedelta(seconds=1), event_key=str(uuid4()))
        first = self.get_page()
        self.assertEqual(len(first.data["results"]), 25)
        second = self.get_page("?cursor=" + first.data["next_cursor"])
        third = self.get_page("?cursor=" + second.data["next_cursor"])
        combined = [x["id"] for page in (first, second, third) for x in page.data["results"]]
        self.assertEqual(combined, list(reversed(ids)))
        self.assertIsNone(third.data["next_cursor"])
        self.assertEqual(len(self.get_page("?page_size=50").data["results"]), 50)

    def test_invalid_queries_and_foreign_or_tampered_cursors(self):
        for query in ("?page_size=0", "?page_size=01", "?page_size=51", "?page_size=x", "?page_size=1&page_size=2",
                      "?recipient_id=1", "?cursor=", "?cursor=forged", "?cursor=x&cursor=y"):
            with self.subTest(query=query):
                self.assertEqual(self.get_page(query).status_code, 400)
        token = signing.dumps({"user": self.other.pk, "at": self.now.isoformat(), "id": 1}, salt=CURSOR_SALT)
        self.assertEqual(self.get_page("?cursor=" + token).status_code, 400)

    def test_read_receipt_is_owned_authorized_and_idempotent(self):
        row = self.make()
        url = f"/api/notifications/{row.pk}/read/"
        first = self.client.post(url, {}, format="json")
        self.assertEqual(first.status_code, 200)
        self.assertIsNotNone(first.data["read_at"])
        second = self.client.post(url, {}, format="json")
        self.assertEqual(first.data["read_at"], second.data["read_at"])
        self.assertEqual(second["Cache-Control"], "no-store")
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 404)
        self.assertEqual(self.client.post("/api/notifications/999999/read/", {}, format="json").status_code, 404)

    def test_read_rechecks_revoked_source_and_rejects_nonempty_bodies(self):
        row = self.make()
        url = f"/api/notifications/{row.pk}/read/"
        for body in ({"read_at": "2026-01-01"}, [], None, "x"):
            with self.subTest(body=body):
                self.assertEqual(self.client.post(url, body, format="json").status_code, 400)
        Notification.objects.filter(pk=row.pk).update(assignment=None)
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 404)
        row.refresh_from_db()
        self.assertIsNone(row.read_at)

    def test_no_sensitive_payload_no_mark_on_get_and_bounded_queries(self):
        self.make()
        with CaptureQueriesContext(connection) as queries:
            response = self.get_page()
        self.assertLessEqual(len(queries), 2)
        item = response.data["results"][0]
        self.assertEqual(set(item), {"id", "kind", "occurred_at", "title", "detail", "href", "read_at"})
        self.assertIsNone(item["read_at"])
        for private in ("PRIVATE TITLE", "earned_points", "password", "token", "event_key", "student_id"):
            self.assertNotIn(private, str(response.data))

    def test_authentication_methods_and_no_public_creation(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.get_page().status_code, 401)
        self.client.force_authenticate(self.users["STUDENT"])
        self.assertEqual(self.client.post("/api/notifications/", {}, format="json").status_code, 405)
        self.assertEqual(self.client.get("/api/notifications/1/read/").status_code, 405)
        self.assertEqual(Notification.objects.count(), 0)


class NotificationMigrationTests(TestCase):
    def test_grouped_migration_preserves_18a_rows_and_reverses_in_private_sqlite(self):
        from importlib import import_module
        from django.apps import apps
        from django.contrib.postgres.constraints import ExclusionConstraint
        from django.db import connections
        from django.db.backends.sqlite3.base import DatabaseWrapper
        from django.db.migrations.state import ProjectState

        before = ProjectState.from_apps(apps)
        before.remove_model("notifications", "notification")
        initial = import_module("notifications.migrations.0001_initial").Migration.operations[0]
        initial.state_forwards("notifications", before)
        config = {**connection.settings_dict, "ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:",
                  "OPTIONS": {}, "USER": "", "PASSWORD": "", "HOST": "", "PORT": "", "TIME_ZONE": None}
        isolated = DatabaseWrapper(config, alias="grouped_notification_migration_memory")
        connections[isolated.alias] = isolated
        try:
            # Historical models belong to this private state, not the live app
            # registry. Only the existing PostgreSQL exclusion is omitted here.
            with isolated.schema_editor(atomic=False) as editor:
                for model in before.apps.get_models():
                    model._meta.constraints = [item for item in model._meta.constraints
                                               if not isinstance(item, ExclusionConstraint)]
                    editor.create_model(model)
            User = before.apps.get_model("accounts", "User")
            teacher = User.objects.using(isolated.alias).create(username="migration-teacher", role="TEACHER")
            student = User.objects.using(isolated.alias).create(username="migration-student", role="STUDENT")
            Assessment = before.apps.get_model("assessments", "Assessment")
            assessment = Assessment.objects.using(isolated.alias).create(created_by_id=teacher.pk, title="Controlled", subject="Science")
            Assignment = before.apps.get_model("assessments", "StudentAssessmentAssignment")
            assignment = Assignment.objects.using(isolated.alias).create(assessment_id=assessment.pk, student_id=student.pk)
            Attempt = before.apps.get_model("assessments", "StudentAssessmentAttempt")
            attempt = Attempt.objects.using(isolated.alias).create(assignment_id=assignment.pk, attempt_number=1)
            Old = before.apps.get_model("notifications", "Notification")
            due = timezone.now() + timedelta(hours=12)
            Old.objects.using(isolated.alias).create(recipient_id=student.pk, kind=K.STUDENT_ASSIGNED,
                assignment_id=assignment.pk, event_key="assignment", occurred_at=timezone.now())
            # An old, individually sourced Teacher reminder must not break the
            # additive migration or be silently rewritten into a group event.
            Old.objects.using(isolated.alias).create(recipient_id=teacher.pk, kind=K.TEACHER_DEADLINE,
                assignment_id=assignment.pk, attempt_id=attempt.pk, deadline_at=due,
                event_key="legacy-teacher", occurred_at=timezone.now())
            original = list(Old.objects.using(isolated.alias).order_by("pk").values())
            operations = import_module("notifications.migrations.0002_grouped_teacher_deadlines").Migration.operations
            states = [before]
            for operation in operations:
                after = states[-1].clone()
                operation.state_forwards("notifications", after)
                with isolated.schema_editor(atomic=False) as editor:
                    operation.database_forwards("notifications", editor, states[-1], after)
                states.append(after)
            New = states[-1].apps.get_model("notifications", "Notification")
            rows = list(New.objects.using(isolated.alias).order_by("pk").values())
            self.assertEqual([{key: value for key, value in row.items() if key != "assessment_id"}
                              for row in rows], original)
            self.assertTrue(all(row["assessment_id"] is None for row in rows))
            New.objects.using(isolated.alias).create(recipient_id=teacher.pk, kind=K.TEACHER_DEADLINE,
                assessment_id=assessment.pk, deadline_at=due, event_key="group", occurred_at=timezone.now())
            with isolated.cursor() as cursor:
                constraints = isolated.introspection.get_constraints(cursor, "notifications_notification")
            self.assertTrue(constraints["notif_source_shape"]["check"])
            self.assertTrue(constraints["notif_recipient_event_uniq"]["unique"])
            for index in reversed(range(len(operations))):
                with isolated.schema_editor(atomic=False) as editor:
                    operations[index].database_backwards("notifications", editor, states[index + 1], states[index])
            self.assertEqual(Old.objects.using(isolated.alias).count(), 3)
            # Reversal drops only the new FK; reapply must preserve all rows.
            for index, operation in enumerate(operations):
                with isolated.schema_editor(atomic=False) as editor:
                    operation.database_forwards("notifications", editor, states[index], states[index + 1])
            self.assertEqual(New.objects.using(isolated.alias).count(), 3)
            self.assertTrue(all(value is None for value in New.objects.using(isolated.alias)
                                .values_list("assessment_id", flat=True)))
        finally:
            isolated.close()
            del connections[isolated.alias]

    def test_initial_migration_creates_only_notification_table(self):
        from importlib import import_module
        migration = import_module("notifications.migrations.0001_initial").Migration
        self.assertEqual([op.name for op in migration.operations], ["Notification"])
        self.assertTrue(migration.initial)
        self.assertIn("notifications_notification", connection.introspection.table_names())

    def test_actual_initial_migration_forward_and_reverse_on_private_sqlite_connection(self):
        from importlib import import_module
        from django.apps import apps
        from django.db.backends.sqlite3.base import DatabaseWrapper
        from django.db import connections
        from django.db.migrations.state import ProjectState
        operation = import_module("notifications.migrations.0001_initial").Migration.operations[0]
        before = ProjectState.from_apps(apps)
        before.remove_model("notifications", "notification")
        after = before.clone()
        operation.state_forwards("notifications", after)
        config = {**connection.settings_dict, "ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:",
                  "OPTIONS": {}, "USER": "", "PASSWORD": "", "HOST": "", "PORT": "", "TIME_ZONE": None}
        isolated = DatabaseWrapper(config, alias="notifications_migration_memory")
        # Django schema operations resolve their alias through the connection
        # handler. Register only this private in-memory connection temporarily.
        connections[isolated.alias] = isolated
        try:
            with isolated.schema_editor(atomic=False) as editor:
                operation.database_forwards("notifications", editor, before, after)
            self.assertEqual(isolated.introspection.table_names(), ["notifications_notification"])
            with isolated.cursor() as cursor:
                constraints = isolated.introspection.get_constraints(cursor, "notifications_notification")
            self.assertTrue(constraints["notif_recipient_event_uniq"]["unique"])
            self.assertTrue(constraints["notif_recipient_order_idx"]["index"])
            with isolated.schema_editor(atomic=False) as editor:
                operation.database_backwards("notifications", editor, after, before)
            self.assertEqual(isolated.introspection.table_names(), [])
        finally:
            isolated.close()
            del connections[isolated.alias]
