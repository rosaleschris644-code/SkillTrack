"""Area 21B1: explicit status transitions, not general account audit hooks."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch

from django.core.exceptions import ValidationError
from django.db import OperationalError, close_old_connections, connection
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from academics.models import AcademicYear, GradeLevel, Section, Subject, TeachingClass
from academics.services import create_teacher_class_assignment, lock_teacher_assignment_scope
from audit_logs.models import AuditRecord
from audit_logs.services import record_audit_event

from .models import User
from .serializers import AdminUserListSerializer


class StatusFixture:
    def prepare(self, active=True):
        self.admin = User.objects.create_user(username="status-audit-admin", role="ADMIN", password="test-password")
        self.target = User.objects.create_user(username="status-audit-target", role="STUDENT", password="test-password",
                                              email="synthetic@example.com", is_active=active)
        self.url = reverse("accounts:admin-user-status", args=[self.target.pk])

    def teaching_class(self):
        today = timezone.localdate()
        year = AcademicYear.objects.create(name="Audit synthetic year", is_active=True,
                                            starts_on=today - timedelta(days=60), ends_on=today + timedelta(days=60))
        grade = GradeLevel.objects.create(name="Audit Grade", position=7)
        section = Section.objects.create(name="Audit Section", academic_year=year, grade_level=grade)
        subject = Subject.objects.create(name="Audit Subject")
        return TeachingClass.objects.create(section=section, subject=subject)


class AccountStatusAuditTests(StatusFixture, APITestCase):
    def setUp(self):
        self.prepare()
        self.client.force_authenticate(self.admin)

    def change(self, active):
        return self.client.patch(self.url, {"is_active": active}, format="json")

    def test_activation_has_exact_server_derived_event_and_response(self):
        User.objects.filter(pk=self.target.pk).update(is_active=False)
        response = self.change(True)
        self.target.refresh_from_db()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data, AdminUserListSerializer(self.target).data)
        self.assertEqual(set(response.data), {"id", "username", "role", "is_active", "first_name", "last_name", "email", "setup_available"})
        event = AuditRecord.objects.get()
        self.assertEqual((event.action, event.actor_id, event.actor_role, event.target_type, event.target_id, event.result),
                         ("USER_ACTIVATED", self.admin.pk, "ADMIN", "USER", self.target.pk, "SUCCESS"))
        self.assertEqual(event.context, {"channel": "ADMIN_UI"})
        self.assertTrue(self.target.is_active)

    def test_deactivation_has_exact_event_and_minimal_context(self):
        self.assertEqual(self.change(False).status_code, 200)
        event = AuditRecord.objects.get()
        self.assertEqual((event.action, event.actor_id, event.target_id, event.result),
                         ("USER_DEACTIVATED", self.admin.pk, self.target.pk, "SUCCESS"))
        self.assertEqual(event.context, {"channel": "ADMIN_UI"})
        self.assertNotIn(self.target.email, str(event.context))
        self.assertNotIn(self.target.password, str(event.context))

    def test_repeated_states_do_not_call_writer(self):
        with patch("accounts.views.record_audit_event") as writer:
            self.assertEqual(self.change(True).status_code, 200)
            writer.assert_not_called()
        self.assertEqual(self.change(False).status_code, 200)
        with patch("accounts.views.record_audit_event") as writer:
            self.assertEqual(self.change(False).status_code, 200)
            writer.assert_not_called()
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_each_genuine_transition_has_a_new_server_uuid(self):
        for active in (False, True, False):
            self.assertEqual(self.change(active).status_code, 200)
        events = list(AuditRecord.objects.order_by("id"))
        self.assertEqual([item.action for item in events], ["USER_DEACTIVATED", "USER_ACTIVATED", "USER_DEACTIVATED"])
        self.assertEqual(len({item.event_id for item in events}), 3)

    def test_passwordless_activation_remains_invalid(self):
        self.target.set_unusable_password()
        self.target.is_active = False
        self.target.save()
        response = self.change(True)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["is_active"], ["Complete account setup before activating this account."])
        self.target.refresh_from_db()
        self.assertFalse(self.target.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_invalid_body_including_client_audit_fields_is_rejected(self):
        for data in ({}, {"is_active": "not-a-boolean"}, {"is_active": False, "event_id": "attacker"},
                     {"is_active": False, "actor_id": self.target.pk}, {"is_active": False, "role": "ADMIN"}):
            with self.subTest(data=data):
                response = self.client.patch(self.url, data, format="json")
                self.assertEqual(response.status_code, 400)
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_non_admin_and_anonymous_requests_cannot_record(self):
        for role in ("TEACHER", "STUDENT", "PARENT"):
            actor = User.objects.create_user(username=f"status-audit-{role}", role=role)
            self.client.force_authenticate(actor)
            self.assertEqual(self.change(False).status_code, 403)
        self.client.force_authenticate(None)
        self.assertEqual(self.change(False).status_code, 401)
        self.assertFalse(AuditRecord.objects.exists())
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)

    def test_admin_and_missing_targets_have_same_generic_404(self):
        responses = [self.client.patch(reverse("accounts:admin-user-status", args=[pk]),
                                      {"is_active": False}, format="json") for pk in (self.admin.pk, 999999)]
        self.assertEqual([response.status_code for response in responses], [404, 404])
        self.assertEqual(responses[0].data, responses[1].data)
        self.admin.refresh_from_db()
        self.assertTrue(self.admin.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_existing_superuser_exception_and_self_deactivation_are_preserved(self):
        self.target.is_superuser = True
        self.target.save(update_fields=["is_superuser"])
        self.client.force_authenticate(self.target)
        self.assertEqual(self.change(False).status_code, 200)
        event = AuditRecord.objects.get()
        self.assertEqual((event.actor_id, event.actor_role, event.target_id), (self.target.pk, "STUDENT", self.target.pk))

    def test_audit_insert_failure_is_sanitized_and_source_is_unchanged(self):
        with patch.object(AuditRecord.objects, "create", side_effect=OperationalError("private database details")):
            response = self.change(False)
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private database", str(response.data))
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_failure_after_audit_insert_rolls_back_event(self):
        def fail_after_insert(**values):
            record_audit_event(**values)
            raise OperationalError("private database details")
        with patch("accounts.views.record_audit_event", side_effect=fail_after_insert):
            self.assertEqual(self.change(False).status_code, 503)
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_failure_after_source_save_rolls_back_both_records(self):
        original_save = User.save
        def fail_after_save(instance, *args, **kwargs):
            result = original_save(instance, *args, **kwargs)
            if instance.pk == self.target.pk:
                raise OperationalError("private save failure")
            return result
        with patch.object(User, "save", fail_after_save):
            self.assertEqual(self.change(False).status_code, 503)
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_late_model_validation_failure_does_not_leave_success_event(self):
        with patch.object(User, "save", side_effect=ValidationError({"is_active": "Invalid account transition."})):
            response = self.change(False)
        self.assertEqual(response.status_code, 400)
        self.assertFalse(AuditRecord.objects.exists())
        self.target.refresh_from_db()
        self.assertTrue(self.target.is_active)

    def test_authoritative_locked_state_not_initial_read_drives_event(self):
        def change_before_lock(**kwargs):
            User.objects.filter(pk=self.target.pk).update(is_active=False)
            return lock_teacher_assignment_scope(**kwargs)
        with patch("accounts.views.lock_teacher_assignment_scope", side_effect=change_before_lock):
            self.assertEqual(self.change(False).status_code, 200)
        self.assertFalse(AuditRecord.objects.exists())

    def test_target_role_is_revalidated_under_lock(self):
        def promote_before_lock(**kwargs):
            User.objects.filter(pk=self.target.pk).update(role="ADMIN")
            return lock_teacher_assignment_scope(**kwargs)
        with patch("accounts.views.lock_teacher_assignment_scope", side_effect=promote_before_lock):
            self.assertEqual(self.change(False).status_code, 404)
        self.assertFalse(AuditRecord.objects.exists())

    def test_password_setup_eligibility_uses_locked_row(self):
        User.objects.filter(pk=self.target.pk).update(is_active=False)
        def invalidate_password_before_lock(**kwargs):
            User.objects.filter(pk=self.target.pk).update(password="!")
            return lock_teacher_assignment_scope(**kwargs)
        with patch("accounts.views.lock_teacher_assignment_scope", side_effect=invalidate_password_before_lock):
            self.assertEqual(self.change(True).status_code, 400)
        self.assertFalse(AuditRecord.objects.exists())

    def test_all_managed_roles_are_supported(self):
        for role in ("TEACHER", "STUDENT", "PARENT"):
            target = User.objects.create_user(username=f"status-managed-{role}", role=role, password="test-password")
            self.url = reverse("accounts:admin-user-status", args=[target.pk])
            self.assertEqual(self.change(False).status_code, 200)
            self.assertEqual(self.change(True).status_code, 200)
            self.assertEqual(AuditRecord.objects.filter(target_id=target.pk).count(), 2)

    def test_current_and_upcoming_teacher_assignments_still_prevent_deactivation(self):
        teacher = User.objects.create_user(username="status-staffed", role="TEACHER", password="test-password")
        teaching_class = self.teaching_class()
        assignment = create_teacher_class_assignment(teaching_class=teaching_class, teacher=teacher,
                                                     role="PRIMARY", start_date=timezone.localdate())
        self.url = reverse("accounts:admin-user-status", args=[teacher.pk])
        self.assertEqual(self.change(False).status_code, 400)
        # A future period is also protected by the existing account validation.
        assignment.start_date = timezone.localdate() + timedelta(days=1)
        assignment.save()
        self.assertEqual(self.change(False).status_code, 400)
        teacher.refresh_from_db()
        self.assertTrue(teacher.is_active)
        self.assertFalse(AuditRecord.objects.exists())

    def test_new_staffing_scope_is_rejected_before_nested_lock_acquisition(self):
        teacher = User.objects.create_user(username="status-new-staffed", role="TEACHER", password="test-password")
        teaching_class = self.teaching_class()
        self.url = reverse("accounts:admin-user-status", args=[teacher.pk])
        def add_staffing_before_lock(**kwargs):
            create_teacher_class_assignment(teaching_class=teaching_class, teacher=teacher,
                                            role="PRIMARY", start_date=timezone.localdate())
            return lock_teacher_assignment_scope(**kwargs)
        with patch("accounts.views.lock_teacher_assignment_scope", side_effect=add_staffing_before_lock), \
                patch.object(User, "save", autospec=True) as nested_save:
            response = self.change(False)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.data["is_active"], ["Teaching assignments changed. Please try again."])
        nested_save.assert_not_called()
        self.assertFalse(AuditRecord.objects.exists())

    def test_ended_teacher_assignment_does_not_block_deactivation(self):
        teacher = User.objects.create_user(username="status-ended-teacher", role="TEACHER", password="test-password")
        create_teacher_class_assignment(teaching_class=self.teaching_class(), teacher=teacher, role="PRIMARY",
                                        start_date=timezone.localdate() - timedelta(days=30),
                                        end_date=timezone.localdate() - timedelta(days=1))
        self.url = reverse("accounts:admin-user-status", args=[teacher.pk])
        self.assertEqual(self.change(False).status_code, 200)
        self.assertEqual(AuditRecord.objects.get().target_id, teacher.pk)


@skipUnless(connection.vendor == "postgresql", "Account status locking needs disposable PostgreSQL connections.")
class AccountStatusAuditConcurrencyTests(StatusFixture, TransactionTestCase):
    def setUp(self):
        self.prepare(active=False)

    def run_contended(self, first_status, second_status, *, fail_first=False):
        ready, release = Event(), Event()
        second_started = Event()
        pids = {}
        def worker(name, desired):
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SET statement_timeout = '10000ms'")
                    cursor.execute("SET lock_timeout = '8000ms'")
                    cursor.execute("SELECT pg_backend_pid()")
                    pids[name] = cursor.fetchone()[0]
                actor = User.objects.get(pk=self.admin.pk)
                client = APIClient()
                client.force_authenticate(actor)
                if name == "second":
                    second_started.set()
                return client.patch(self.url, {"is_active": desired}, format="json").status_code
            finally:
                connection.close()
        def hold_uncommitted_event(**values):
            event = record_audit_event(**values)
            if pids.get("first") == connection.connection.info.backend_pid:
                ready.set()
                if not release.wait(timeout=15):
                    raise AssertionError("Contended request was not coordinated")
                if fail_first:
                    raise OperationalError("Synthetic writer rollback")
            return event
        with patch("accounts.views.record_audit_event", side_effect=hold_uncommitted_event):
            with ThreadPoolExecutor(max_workers=2) as pool:
                first = pool.submit(worker, "first", first_status)
                try:
                    self.assertTrue(ready.wait(timeout=10), "First request never held its transaction")
                    second = pool.submit(worker, "second", second_status)
                    self.assertTrue(second_started.wait(timeout=5))
                    # Observe a real PostgreSQL lock wait, not just simultaneous
                    # worker starts. No arbitrary sleep determines the outcome.
                    deadline = monotonic() + 5
                    blocked = False
                    while monotonic() < deadline:
                        with connection.cursor() as cursor:
                            cursor.execute("SELECT pg_blocking_pids(%s)", [pids["second"]])
                            blocked = pids["first"] in cursor.fetchone()[0]
                        if blocked or second.done():
                            break
                    self.assertTrue(blocked, "Competing request did not wait on the locked account")
                finally:
                    release.set()
                statuses = (first.result(timeout=15), second.result(timeout=15))
        self.target.refresh_from_db()
        return statuses

    def test_same_status_requests_commit_one_transition(self):
        self.assertEqual(self.run_contended(True, True), (200, 200))
        self.assertTrue(self.target.is_active)
        self.assertEqual(list(AuditRecord.objects.values_list("action", flat=True)), ["USER_ACTIVATED"])

    def test_opposite_status_requests_have_ordered_truthful_events(self):
        User.objects.filter(pk=self.target.pk).update(is_active=True)
        self.assertEqual(self.run_contended(False, True), (200, 200))
        self.assertTrue(self.target.is_active)
        self.assertEqual(list(AuditRecord.objects.order_by("id").values_list("action", flat=True)),
                         ["USER_DEACTIVATED", "USER_ACTIVATED"])

    def test_failed_first_request_does_not_hide_waiting_transition(self):
        self.assertEqual(self.run_contended(True, True, fail_first=True), (503, 200))
        self.assertTrue(self.target.is_active)
        self.assertEqual(list(AuditRecord.objects.values_list("action", flat=True)), ["USER_ACTIVATED"])
