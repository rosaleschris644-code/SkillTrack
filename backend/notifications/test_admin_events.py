"""Admin operational failures: real source rollback, independent safe alerts."""

from datetime import date, datetime, timedelta, timezone as datetime_timezone
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import OperationalError, connection, transaction
from django.db.models.query import QuerySet
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase, APITransactionTestCase

from academics.models import AcademicYear
from accounts.imports import _create_imported_user
from accounts.models import AccountSetupToken
from accounts.services import send_account_setup_invitation
from accounts.views import (
    AdminAccountSetupInvitationView, AdminBulkImportConfirmView, AdminPasswordResetView,
)
from academics.views import AcademicYearActivateView
from .admin_events import RETRY_WINDOW_SECONDS, record_admin_failure
from .models import Notification
from .services import create_notification


K = Notification.Kind
AT = datetime(2026, 10, 17, 3, 1, tzinfo=datetime_timezone.utc)
PRIVATE = "private-email@example.invalid reset#token=SECRET private-upload.csv private-row SQL DETAIL"


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   DEFAULT_FROM_EMAIL="test@example.invalid",
                   SKILLTRACK_FRONTEND_BASE_URL="https://test.invalid")
class AdminFailureTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        User = get_user_model()
        cls.admin = User.objects.create_user(username="failure-admin", role="ADMIN")
        cls.other = User.objects.create_user(username="other-admin", role="ADMIN")
        cls.setup_user = User.objects.create_user(username="setup-target", role="TEACHER",
                                                  email="private-email@example.invalid")
        cls.reset_user = User.objects.create_user(username="reset-target", role="STUDENT",
                                                  email="private-email@example.invalid", password="old-password")
        cls.previous = AcademicYear.objects.create(name="previous", starts_on=date(2025, 1, 1),
                                                    ends_on=date(2025, 12, 31), is_active=True)
        cls.target = AcademicYear.objects.create(name="target", starts_on=date(2026, 1, 1),
                                                  ends_on=date(2026, 12, 31))

    def setUp(self):
        self.client.force_authenticate(self.admin)
        cache.clear()
        self.enterContext(patch("notifications.admin_events.timezone.now", return_value=AT))
        # SQLite cannot execute PostgreSQL advisory locks. This fixture adapter
        # changes no source code and makes no concurrency/locking claim.
        if connection.vendor == "sqlite":
            def omit_advisory(execute, sql, params, many, context):
                if sql.startswith("SELECT pg_advisory_xact_lock("):
                    return None
                return execute(sql, params, many, context)
            self.enterContext(connection.execute_wrapper(omit_advisory))

    def import_request(self, *, rows=None, name="private-upload.csv", preview=False, **fields):
        content = "username,first_name,last_name,email\n" + (rows or "new-one,One,User,\nnew-two,Two,User,")
        return self.client.post(reverse("accounts:admin-import-preview" if preview else "accounts:admin-import-confirm"),
                                {"kind": "TEACHER", "file": SimpleUploadedFile(name, content.encode()), **fields},
                                format="multipart")

    def mail_request(self, action="setup_invitation", target=None, data=None):
        name = "admin-user-setup-invitation" if action == "setup_invitation" else "admin-user-password-reset"
        target = target or (self.setup_user if action == "setup_invitation" else self.reset_user)
        return self.client.post(reverse(f"accounts:{name}", args=[target.pk]), data or {}, format="json")

    def activate(self, pk=None):
        return self.client.post(reverse("academics:academic-year-activate", args=[pk or self.target.pk]), {}, format="json")

    def fail_import(self, **kwargs):
        calls = 0

        def create_then_fail(**values):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise OperationalError(PRIVATE)
            return _create_imported_user(**values)

        with patch("accounts.imports._create_imported_user", side_effect=create_then_fail):
            return self.import_request(**kwargs)

    def fail_activation(self):
        original = QuerySet.update

        def fail_after_deactivation(rows, **values):
            if rows.model == AcademicYear and values == {"is_active": True}:
                raise OperationalError(PRIVATE)
            return original(rows, **values)

        with patch.object(QuerySet, "update", fail_after_deactivation):
            return self.activate()

    def assert_alert(self, kind, href):
        row = Notification.objects.get()
        self.assertEqual((row.kind, row.recipient_id, row.occurred_at), (kind, self.admin.pk, AT))
        self.assertTrue(all(getattr(row, field) is None for field in (
            "assessment_id", "assignment_id", "submission_id", "report_request_id", "attempt_id", "deadline_at",
        )))
        result = self.client.get("/api/notifications/")
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result["Cache-Control"], "no-store")
        payload = result.data["results"][0]
        self.assertEqual(payload["href"], href)
        self.assertEqual(set(payload), {"id", "kind", "occurred_at", "title", "detail", "href", "read_at"})
        self.assertNotIn("private", str(payload).lower())
        self.assertNotIn("SECRET", str(row.__dict__))
        return row

    def test_import_partial_writes_rollback_before_alert(self):
        observed = []

        def observe(**values):
            observed.append(get_user_model().objects.filter(username__in=("new-one", "new-two")).count())
            self.assertFalse(connection.needs_rollback)
            return create_notification(**values)

        with patch("notifications.admin_events.create_notification", side_effect=observe):
            result = self.fail_import()
        self.assertEqual(result.status_code, 503)
        self.assertEqual(result.data, {"detail": "The import could not be completed. No records were created."})
        self.assertEqual(observed, [0])
        self.assert_alert(K.ADMIN_IMPORT_FAILED, "/workspace/users/import")

    def test_import_same_content_retry_and_renaming_deduplicate(self):
        for name in ("one.csv", "two.csv"):
            self.assertEqual(self.fail_import(name=name).status_code, 503)
        self.assertEqual(Notification.objects.count(), 1)

    def test_import_different_content_is_distinct(self):
        self.fail_import()
        self.fail_import(rows="new-three,Three,User,\nnew-four,Four,User,")
        self.assertEqual(Notification.objects.count(), 2)

    def test_import_identity_includes_context_and_preserves_cursor(self):
        upload = SimpleUploadedFile("private.csv", b"identical synthetic upload")
        upload.seek(4)
        for section in ("1", "2"):
            record_admin_failure(actor=self.admin, operation="import_confirm", error=OperationalError(PRIVATE),
                                 import_data={"file": upload, "kind": "STUDENT_ROSTER", "section_id": section})
            self.assertEqual(upload.tell(), 4)
        self.assertEqual(Notification.objects.count(), 2)

    def test_import_invalid_file_and_preview_never_notify(self):
        for preview in (False, True):
            result = self.import_request(name="bad.exe", preview=preview)
            self.assertEqual(result.status_code, 400)
        self.assertFalse(Notification.objects.exists())

    def test_import_stale_preview_conflict_never_notifies(self):
        result = self.import_request(rows="reset-target,Wrong,Identity,")
        self.assertEqual(result.status_code, 409)
        self.assertFalse(Notification.objects.exists())

    def test_import_success_never_notifies(self):
        self.assertEqual(self.import_request().status_code, 201)
        self.assertFalse(Notification.objects.exists())

    def seed_token(self, target, purpose):
        return AccountSetupToken.objects.create(user=target, token_digest="a" * 64, purpose=purpose,
                                                 issued_by=self.admin, expires_at=AT + timedelta(hours=1))

    def test_setup_delivery_failure_rolls_back_tokens_and_alerts(self):
        token = self.seed_token(self.setup_user, "ACCOUNT_SETUP")
        with patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)):
            result = self.mail_request()
        self.assertEqual(result.status_code, 503)
        token.refresh_from_db()
        self.assertIsNone(token.invalidated_at)
        self.assertEqual(AccountSetupToken.objects.count(), 1)
        self.assert_alert(K.ADMIN_ACCOUNT_FAILED, "/workspace/users")

    def test_reset_delivery_failure_rolls_back_tokens_and_alerts(self):
        token = self.seed_token(self.reset_user, "PASSWORD_RESET")
        with patch("accounts.services.send_mail", return_value=0):
            result = self.mail_request("password_reset")
        self.assertEqual(result.status_code, 503)
        token.refresh_from_db()
        self.assertIsNone(token.invalidated_at)
        self.assertEqual(AccountSetupToken.objects.count(), 1)
        self.assert_alert(K.ADMIN_ACCOUNT_FAILED, "/workspace/users")

    def test_account_retries_deduplicate_but_actions_and_targets_do_not(self):
        with patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)):
            for _ in range(2):
                self.mail_request()
        record_admin_failure(actor=self.admin, operation="password_reset", target_id=self.setup_user.pk,
                             error=OperationalError(PRIVATE))
        record_admin_failure(actor=self.admin, operation="setup_invitation", target_id=self.reset_user.pk,
                             error=OperationalError(PRIVATE))
        self.assertEqual(Notification.objects.count(), 3)

    def test_account_invalid_email_never_notifies(self):
        for action, target in (("setup_invitation", self.setup_user), ("password_reset", self.reset_user)):
            get_user_model().objects.filter(pk=target.pk).update(email="not-an-email")
            self.assertEqual(self.mail_request(action, target).status_code, 400)
        self.assertFalse(Notification.objects.exists())

    def test_account_success_never_notifies(self):
        with patch("accounts.services.send_mail", return_value=1):
            self.assertEqual(self.mail_request().status_code, 201)
            self.assertEqual(self.mail_request("password_reset").status_code, 201)
        self.assertFalse(Notification.objects.exists())

    def test_other_synchronous_mail_failure_forms_also_notify(self):
        with patch("accounts.services.send_mail", return_value=0):
            self.assertEqual(self.mail_request().status_code, 503)
        with patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)):
            self.assertEqual(self.mail_request("password_reset").status_code, 503)
        self.assertEqual(Notification.objects.filter(kind=K.ADMIN_ACCOUNT_FAILED).count(), 2)
        self.assertFalse(AccountSetupToken.objects.exists())

    def test_raw_token_issuance_does_not_create_a_delivery_alert(self):
        result = self.client.post(reverse("accounts:admin-user-setup-token", args=[self.setup_user.pk]), {}, format="json")
        self.assertEqual(result.status_code, 201)
        self.assertFalse(Notification.objects.exists())

    def test_account_not_found_or_invalid_request_never_notifies(self):
        self.assertEqual(self.mail_request(target=self.admin).status_code, 404)
        self.assertEqual(self.mail_request(data={"extra": True}).status_code, 400)
        self.assertFalse(Notification.objects.exists())

    def test_public_reset_never_notifies_even_for_authenticated_admin(self):
        for actor in (self.admin, None):
            self.client.force_authenticate(actor)
            with patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)):
                result = self.client.post(reverse("accounts:password-reset-request"), {
                    "username": self.reset_user.username, "email": self.reset_user.email,
                }, format="json")
            self.assertEqual(result.status_code, 204)
        self.assertFalse(Notification.objects.exists())

    def test_activation_partial_deactivation_rolls_back_and_alerts(self):
        result = self.fail_activation()
        self.assertEqual(result.status_code, 503)
        self.previous.refresh_from_db()
        self.target.refresh_from_db()
        self.assertTrue(self.previous.is_active)
        self.assertFalse(self.target.is_active)
        self.assert_alert(K.ADMIN_SETUP_FAILED, "/workspace/school-setup")

    @skipUnless(connection.vendor == "sqlite", "Missing-table SQL is OperationalError only on SQLite.")
    def test_actual_sqlite_failure_rolls_back_before_independent_alert(self):
        original = QuerySet.update

        def broken_sql_after_deactivation(rows, **values):
            if rows.model == AcademicYear and values == {"is_active": True}:
                with connection.cursor() as cursor:
                    cursor.execute("SELECT * FROM notification_test_deliberately_missing_table")
            return original(rows, **values)

        with patch.object(QuerySet, "update", broken_sql_after_deactivation):
            self.assertEqual(self.activate().status_code, 503)
        self.previous.refresh_from_db()
        self.target.refresh_from_db()
        self.assertTrue(self.previous.is_active)
        self.assertFalse(self.target.is_active)
        self.assertFalse(connection.needs_rollback)
        self.assertEqual(Notification.objects.get().kind, K.ADMIN_SETUP_FAILED)

    def test_activation_retry_deduplicates(self):
        for _ in range(2):
            self.assertEqual(self.fail_activation().status_code, 503)
        self.assertEqual(Notification.objects.count(), 1)

    def test_activation_success_and_missing_target_never_notify(self):
        self.assertEqual(self.activate().status_code, 200)
        self.assertEqual(self.activate(999999).status_code, 404)
        self.assertFalse(Notification.objects.exists())

    def test_setup_validation_and_business_errors_are_not_reclassified(self):
        from django.core.exceptions import ValidationError
        from rest_framework.exceptions import ValidationError as APIValidationError
        for error in (ValidationError("business restriction"), RuntimeError("unexpected programming error")):
            with patch("academics.views.activate_academic_year", side_effect=error):
                with self.assertRaises(type(error)):
                    self.activate()
        with patch("academics.views.activate_academic_year", side_effect=APIValidationError("business restriction")):
            self.assertEqual(self.activate().status_code, 400)
        result = self.client.post(reverse("academics:academic-year-list"), {"name": "invalid"}, format="json")
        self.assertEqual(result.status_code, 400)
        self.assertFalse(Notification.objects.exists())

    def test_all_producers_reject_non_admin_callers(self):
        User = get_user_model()
        for role in ("TEACHER", "STUDENT", "PARENT"):
            actor = User.objects.create_user(username=f"denied-{role}", role=role)
            self.client.force_authenticate(actor)
            for call in (self.import_request, self.mail_request, lambda: self.mail_request("password_reset"), self.activate):
                self.assertEqual(call().status_code, 403)
        self.client.force_authenticate(None)
        for call in (self.import_request, self.mail_request, self.activate):
            self.assertEqual(call().status_code, 401)
        self.assertFalse(Notification.objects.exists())

    def test_fresh_recipient_status_and_role_are_enforced(self):
        for values in ({"is_active": False}, {"is_active": True, "role": "TEACHER"}):
            get_user_model().objects.filter(pk=self.admin.pk).update(**values)
            record_admin_failure(actor=self.admin, operation="year_activation", target_id=self.target.pk,
                                 error=OperationalError(PRIVATE))
        self.assertFalse(Notification.objects.exists())

    def test_deactivated_or_demoted_recipient_cannot_read_admin_events(self):
        self.fail_activation()
        for values in ({"is_active": False}, {"is_active": True, "role": "TEACHER"}):
            get_user_model().objects.filter(pk=self.admin.pk).update(**values)
            actor = get_user_model().objects.get(pk=self.admin.pk)
            self.client.force_authenticate(actor)
            result = self.client.get("/api/notifications/")
            if not actor.is_active:
                self.assertEqual(result.status_code, 403)
            else:
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.data["results"], [])

    def test_superuser_of_other_role_does_not_receive_admin_alert(self):
        actor = get_user_model().objects.create_user(username="super-teacher", role="TEACHER", is_superuser=True)
        self.client.force_authenticate(actor)
        self.assertEqual(self.fail_activation().status_code, 503)
        self.assertFalse(Notification.objects.exists())

    def test_admins_are_not_broadcast_or_collapsed(self):
        for actor in (self.admin, self.other):
            self.client.force_authenticate(actor)
            self.fail_activation()
        self.assertEqual(Notification.objects.count(), 2)
        result = self.client.get("/api/notifications/")
        self.assertEqual(len(result.data["results"]), 1)
        own_id = result.data["results"][0]["id"]
        other_id = Notification.objects.exclude(pk=own_id).get().pk
        self.assertEqual(self.client.post(f"/api/notifications/{other_id}/read/", {}, format="json").status_code, 404)
        for _ in range(2):
            self.assertEqual(self.client.post(f"/api/notifications/{own_id}/read/", {}, format="json").status_code, 200)

    def test_retry_window_expiry_allows_a_new_alert_without_claiming_exact_idempotency(self):
        self.fail_activation()
        with patch("notifications.admin_events.timezone.now", return_value=AT + timedelta(seconds=RETRY_WINDOW_SECONDS)):
            self.fail_activation()
        self.assertEqual(Notification.objects.count(), 2)

    def test_secondary_notification_database_failure_preserves_all_source_errors(self):
        def write_then_fail(**values):
            create_notification(**values)
            raise OperationalError(PRIVATE)

        with patch("notifications.admin_events.create_notification", side_effect=write_then_fail):
            self.assertEqual(self.fail_import().status_code, 503)
            self.assertEqual(self.fail_activation().status_code, 503)
            with patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)):
                self.assertEqual(self.mail_request().status_code, 503)
                self.assertEqual(self.mail_request("password_reset").status_code, 503)
        self.assertFalse(Notification.objects.exists())
        self.assertFalse(get_user_model().objects.filter(username__in=("new-one", "new-two")).exists())
        self.assertFalse(AccountSetupToken.objects.exists())

    def test_database_unavailable_during_recipient_lookup_is_best_effort(self):
        with self.assertLogs("notifications.admin_events", level="ERROR") as logs:
            with patch("notifications.admin_events.get_user_model", side_effect=OperationalError(PRIVATE)):
                self.assertEqual(self.fail_activation().status_code, 503)
        output = " ".join(logs.output)
        self.assertIn("notification could not be persisted", output)
        self.assertNotIn(PRIVATE, output)
        self.assertFalse(Notification.objects.exists())

    def test_logs_keep_failure_frames_without_private_exception_details(self):
        with self.assertLogs("notifications.admin_events", level="ERROR") as logs:
            self.fail_activation()
        output = " ".join(logs.output)
        self.assertIn("OperationalError", output)
        self.assertIn("fail_after_deactivation", output)
        self.assertNotIn(PRIVATE, output)
        self.assertNotIn(self.admin.username, output)
        self.assertNotIn(self.reset_user.email, output)

    def test_atomic_requests_opt_out_is_set_on_all_failure_views(self):
        for view in (AdminBulkImportConfirmView, AdminAccountSetupInvitationView,
                     AdminPasswordResetView, AcademicYearActivateView):
            self.assertIn("default", view.as_view()._non_atomic_requests)


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
                   DEFAULT_FROM_EMAIL="test@example.invalid",
                   SKILLTRACK_FRONTEND_BASE_URL="https://test.invalid")
class AdminFailureTransactionTests(APITransactionTestCase):
    def test_failed_mail_rolls_back_then_alert_commits_outside_atomic_requests(self):
        User = get_user_model()
        admin = User.objects.create_user(username="transaction-admin", role="ADMIN")
        target = User.objects.create_user(username="transaction-target", role="TEACHER", email="test@example.invalid")
        self.client.force_authenticate(admin)
        observed = []

        def source(**values):
            self.assertFalse(connection.in_atomic_block)
            return send_account_setup_invitation(**values)

        def observe(**values):
            observed.append((connection.in_atomic_block, AccountSetupToken.objects.count()))
            return create_notification(**values)

        # Exercise Django's actual request wrapper, not just decorator metadata.
        with patch.dict(connection.settings_dict, {"ATOMIC_REQUESTS": True}), \
                patch("accounts.services.send_mail", side_effect=RuntimeError(PRIVATE)), \
                patch("accounts.views.send_account_setup_invitation", side_effect=source), \
                patch("notifications.admin_events.create_notification", side_effect=observe):
            result = self.client.post(reverse("accounts:admin-user-setup-invitation", args=[target.pk]), {}, format="json")
        self.assertEqual(result.status_code, 503)
        self.assertEqual(observed, [(True, 0)])  # Alert's own transaction only.
        self.assertFalse(connection.in_atomic_block)
        self.assertEqual(Notification.objects.get().recipient_id, admin.pk)
        self.assertFalse(AccountSetupToken.objects.exists())
