"""Area 21B2 producer contracts and real PostgreSQL contention checks."""
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Event
from time import monotonic
from types import SimpleNamespace
from unittest import skipUnless
from unittest.mock import patch

from django.contrib import admin
from django.core.exceptions import ValidationError
from django.db import OperationalError, close_old_connections, connection
from django.test import RequestFactory, TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from audit_logs.models import AuditRecord
from audit_logs.services import record_audit_event
from . import services
from .admin import StudentEnrollmentAdmin, TeacherClassAssignmentAdmin
from .models import AcademicYear, GradeLevel, Section, StudentEnrollment, Subject, TeachingClass, TeacherClassAssignment
from .serializers import StudentEnrollmentSerializer, TeacherClassAssignmentSerializer


class AcademicAuditFixture:
    def prepare(self):
        self.today = timezone.localdate()
        self.start = self.today - timedelta(days=10)
        self.admin = User.objects.create_user(username="academic-audit-admin", role="ADMIN")
        self.student = User.objects.create_user(username="academic-audit-student", role="STUDENT")
        self.other_student = User.objects.create_user(username="academic-audit-other-student", role="STUDENT")
        self.teacher = User.objects.create_user(username="academic-audit-teacher", role="TEACHER")
        self.other_teacher = User.objects.create_user(username="academic-audit-other-teacher", role="TEACHER")
        self.year = AcademicYear.objects.create(name="Synthetic audit year", starts_on=self.today - timedelta(days=60),
                                                ends_on=self.today + timedelta(days=60), is_active=True)
        self.grade = GradeLevel.objects.create(name="Synthetic grade", position=7)
        self.section = Section.objects.create(name="Synthetic A", academic_year=self.year, grade_level=self.grade)
        self.second_section = Section.objects.create(name="Synthetic B", academic_year=self.year, grade_level=self.grade)
        self.third_section = Section.objects.create(name="Synthetic C", academic_year=self.year, grade_level=self.grade)
        subject = Subject.objects.create(name="Synthetic subject")
        self.teaching_class = TeachingClass.objects.create(section=self.section, subject=subject)
        self.second_class = TeachingClass.objects.create(section=self.second_section, subject=subject)
        self.enrollment_list = reverse("academics:student-enrollment-list")
        self.staffing_list = reverse("academics:teacher-class-assignment-list")

    def enrollment_data(self, **changes):
        return {"student": self.student.pk, "section": self.section.pk, "start_date": self.start.isoformat(), **changes}

    def staffing_data(self, **changes):
        return {"teaching_class": self.teaching_class.pk, "teacher": self.teacher.pk,
                "role": "PRIMARY", "start_date": self.start.isoformat(), **changes}

    def enrollment(self):
        return services.create_student_enrollment(student=self.student, section=self.section, start_date=self.start)

    def assignment(self):
        return services.create_teacher_class_assignment(teaching_class=self.teaching_class, teacher=self.teacher,
                                                       role="PRIMARY", start_date=self.start)

    def enrollment_url(self, item):
        return reverse("academics:student-enrollment-detail", args=[item.pk])

    def staffing_url(self, item):
        return reverse("academics:teacher-class-assignment-detail", args=[item.pk])


class AcademicAuditAPITests(AcademicAuditFixture, APITestCase):
    def setUp(self):
        self.prepare()
        self.client.force_authenticate(self.admin)

    def assert_event(self, action, target_type, target_id):
        event = AuditRecord.objects.get()
        self.assertEqual((event.action, event.actor_id, event.actor_role, event.target_type, event.target_id, event.result),
                         (action, self.admin.pk, "ADMIN", target_type, target_id, "SUCCESS"))
        self.assertEqual(event.context, {"channel": "ADMIN_UI"})
        return event

    def test_enrollment_create_records_persisted_identity_and_preserves_response(self):
        response = self.client.post(self.enrollment_list, self.enrollment_data(), format="json")
        self.assertEqual(response.status_code, 201)
        item = StudentEnrollment.objects.get()
        self.assertEqual(response.data, StudentEnrollmentSerializer(item).data)
        self.assert_event("ENROLLMENT_CREATED", "STUDENT_ENROLLMENT", item.pk)

    def test_section_transfer_records_one_event_and_preserves_response(self):
        item = self.enrollment()
        response = self.client.patch(self.enrollment_url(item), {"section": self.second_section.pk}, format="json")
        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.section_id, self.second_section.pk)
        self.assertEqual(response.data, StudentEnrollmentSerializer(item).data)
        self.assert_event("ENROLLMENT_TRANSFERRED", "STUDENT_ENROLLMENT", item.pk)

    def test_same_section_and_empty_patches_do_not_record_transfer(self):
        item = self.enrollment()
        for body in ({}, {"section": self.section.pk}):
            self.assertEqual(self.client.patch(self.enrollment_url(item), body, format="json").status_code, 200)
        self.assertFalse(AuditRecord.objects.exists())

    def test_date_only_patch_and_student_only_reassignment_are_not_transfers(self):
        item = self.enrollment()
        for body in ({"start_date": self.today.isoformat()}, {"student": self.other_student.pk}):
            self.assertEqual(self.client.patch(self.enrollment_url(item), body, format="json").status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.student_id, self.other_student.pk)
        self.assertEqual(item.start_date, self.today)
        self.assertFalse(AuditRecord.objects.exists())

    def test_combined_identity_edit_records_only_the_actual_section_change(self):
        item = self.enrollment()
        response = self.client.patch(self.enrollment_url(item),
                                     {"student": self.other_student.pk, "section": self.second_section.pk}, format="json")
        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual((item.student_id, item.section_id), (self.other_student.pk, self.second_section.pk))
        self.assert_event("ENROLLMENT_TRANSFERRED", "STUDENT_ENROLLMENT", item.pk)

    def test_academic_year_section_change_keeps_existing_domain_semantics(self):
        item = self.enrollment()
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        next_year = AcademicYear.objects.create(name="Synthetic next year", starts_on=self.year.ends_on + timedelta(days=1),
                                                ends_on=self.year.ends_on + timedelta(days=90), is_active=True)
        section = Section.objects.create(name="Next A", academic_year=next_year, grade_level=self.grade)
        response = self.client.patch(self.enrollment_url(item),
                                     {"section": section.pk, "start_date": next_year.starts_on.isoformat()}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assert_event("ENROLLMENT_TRANSFERRED", "STUDENT_ENROLLMENT", item.pk)

    def test_historical_date_correction_keeps_inactive_references_and_no_transfer(self):
        item = services.create_student_enrollment(student=self.student, section=self.section, start_date=self.start,
                                                  end_date=self.today - timedelta(days=2))
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        User.objects.filter(pk=self.student.pk).update(is_active=False)
        response = self.client.patch(self.enrollment_url(item),
                                     {"end_date": (self.today - timedelta(days=1)).isoformat()}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertFalse(AuditRecord.objects.exists())

    def test_invalid_enrollment_create_and_transfer_have_no_event(self):
        bad = self.enrollment_data(student=self.teacher.pk)
        self.assertEqual(self.client.post(self.enrollment_list, bad, format="json").status_code, 400)
        item = self.enrollment()
        services.create_student_enrollment(student=self.other_student, section=self.second_section, start_date=self.start)
        response = self.client.patch(self.enrollment_url(item),
                                     {"student": self.other_student.pk, "section": self.second_section.pk}, format="json")
        self.assertEqual(response.status_code, 400)
        item.refresh_from_db()
        self.assertEqual((item.student_id, item.section_id), (self.student.pk, self.section.pk))
        self.assertFalse(AuditRecord.objects.exists())

    def fail_after_audit(self, **values):
        record_audit_event(**values)
        raise OperationalError("Synthetic private audit failure")

    def test_enrollment_create_audit_failure_rolls_back_source_and_event(self):
        with patch("academics.services.record_audit_event", side_effect=self.fail_after_audit):
            response = self.client.post(self.enrollment_list, self.enrollment_data(), format="json")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("private", str(response.data))
        self.assertFalse(StudentEnrollment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_transfer_audit_failure_rolls_back_both(self):
        item = self.enrollment()
        with patch("academics.services.record_audit_event", side_effect=self.fail_after_audit):
            response = self.client.patch(self.enrollment_url(item), {"section": self.second_section.pk}, format="json")
        self.assertEqual(response.status_code, 503)
        item.refresh_from_db()
        self.assertEqual(item.section_id, self.section.pk)
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_create_records_exact_event_and_response(self):
        response = self.client.post(self.staffing_list, self.staffing_data(), format="json")
        self.assertEqual(response.status_code, 201)
        item = TeacherClassAssignment.objects.get()
        self.assertEqual(response.data, TeacherClassAssignmentSerializer(item).data)
        self.assert_event("TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", item.pk)

    def test_staffing_consequential_update_records_exactly_one_event(self):
        item = self.assignment()
        response = self.client.patch(self.staffing_url(item), {"teacher": self.other_teacher.pk}, format="json")
        self.assertEqual(response.status_code, 200)
        item.refresh_from_db()
        self.assertEqual(item.teacher_id, self.other_teacher.pk)
        self.assertEqual(response.data, TeacherClassAssignmentSerializer(item).data)
        self.assert_event("TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", item.pk)

    def test_staffing_delete_preserves_target_id_after_deletion(self):
        item = self.assignment()
        target_id = item.pk
        response = self.client.delete(self.staffing_url(item))
        self.assertEqual(response.status_code, 204)
        self.assertFalse(TeacherClassAssignment.objects.filter(pk=target_id).exists())
        self.assert_event("TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", target_id)

    def test_staffing_noop_requests_do_not_record(self):
        item = self.assignment()
        for body in ({}, self.staffing_data()):
            self.assertEqual(self.client.patch(self.staffing_url(item), body, format="json").status_code, 200)
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_date_changes_are_consequential(self):
        item = self.assignment()
        response = self.client.patch(self.staffing_url(item), {"start_date": self.today.isoformat()}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assert_event("TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", item.pk)

    def test_staffing_overlap_and_primary_coverage_failures_leave_no_events(self):
        primary = self.assignment()
        co_teacher = services.create_teacher_class_assignment(teaching_class=self.teaching_class, teacher=self.other_teacher,
                                                              role="CO_TEACHER", start_date=self.start)
        self.assertEqual(self.client.post(self.staffing_list, self.staffing_data(), format="json").status_code, 400)
        self.assertEqual(self.client.delete(self.staffing_url(primary)).status_code, 400)
        self.assertEqual(TeacherClassAssignment.objects.count(), 2)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=co_teacher.pk).exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_invalid_update_is_not_a_success_event(self):
        item = self.assignment()
        response = self.client.patch(self.staffing_url(item), {"teacher": self.student.pk}, format="json")
        self.assertEqual(response.status_code, 400)
        item.refresh_from_db()
        self.assertEqual(item.teacher_id, self.teacher.pk)
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_create_audit_failure_rolls_back_both(self):
        with patch("academics.services.record_audit_event", side_effect=self.fail_after_audit):
            response = self.client.post(self.staffing_list, self.staffing_data(), format="json")
        self.assertEqual(response.status_code, 503)
        self.assertFalse(TeacherClassAssignment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_update_audit_failure_restores_old_values(self):
        item = self.assignment()
        with patch("academics.services.record_audit_event", side_effect=self.fail_after_audit):
            response = self.client.patch(self.staffing_url(item), {"teacher": self.other_teacher.pk}, format="json")
        self.assertEqual(response.status_code, 503)
        item.refresh_from_db()
        self.assertEqual(item.teacher_id, self.teacher.pk)
        self.assertFalse(AuditRecord.objects.exists())

    def test_staffing_delete_audit_failure_restores_deleted_row(self):
        item = self.assignment()
        target_id = item.pk
        with patch("academics.services.record_audit_event", side_effect=self.fail_after_audit):
            response = self.client.delete(self.staffing_url(item))
        self.assertEqual(response.status_code, 503)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=target_id, teacher=self.teacher).exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_audit_validation_failure_is_not_misreported_as_domain_validation(self):
        with patch("academics.services.record_audit_event", side_effect=ValidationError("Private writer validation")):
            response = self.client.post(self.staffing_list, self.staffing_data(), format="json")
        self.assertEqual(response.status_code, 503)
        self.assertNotIn("Private", str(response.data))
        self.assertFalse(TeacherClassAssignment.objects.exists())

    def test_actor_target_context_and_uuid_cannot_be_spoofed(self):
        spoof = {"actor": self.other_teacher.pk, "actor_id": self.other_teacher.pk, "target_id": 99999,
                 "result": "FAILURE", "context": {"password": "synthetic"}, "event_id": "attacker"}
        # Preserve transport behavior: Enrollment rejects unknown fields; the
        # existing staffing serializer ignores them, never forwarding them.
        self.assertEqual(self.client.post(self.enrollment_list, self.enrollment_data(**spoof), format="json").status_code, 400)
        response = self.client.post(self.staffing_list, self.staffing_data(**spoof), format="json")
        self.assertEqual(response.status_code, 201)
        self.assert_event("TEACHER_ASSIGNMENT_CHANGED", "TEACHER_CLASS_ASSIGNMENT", response.data["id"])

    def test_unauthorized_requests_for_all_covered_mutations_cannot_record(self):
        enrollment, assignment = self.enrollment(), self.assignment()
        for role in ("TEACHER", "STUDENT", "PARENT", None):
            actor = None if role is None else User.objects.create_user(username=f"audit-denied-{role}", role=role)
            self.client.force_authenticate(actor)
            responses = [
                self.client.post(self.enrollment_list, self.enrollment_data(), format="json"),
                self.client.patch(self.enrollment_url(enrollment), {"section": self.second_section.pk}, format="json"),
                self.client.post(self.staffing_list, self.staffing_data(), format="json"),
                self.client.patch(self.staffing_url(assignment), {"teacher": self.other_teacher.pk}, format="json"),
                self.client.delete(self.staffing_url(assignment)),
            ]
            self.assertEqual([response.status_code for response in responses], [401 if role is None else 403] * 5)
        self.assertFalse(AuditRecord.objects.exists())
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.section_id, self.section.pk)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=assignment.pk, teacher=self.teacher).exists())

    def test_existing_non_admin_superuser_exception_is_preserved(self):
        self.other_teacher.is_superuser = True
        self.other_teacher.save(update_fields=["is_superuser"])
        self.client.force_authenticate(self.other_teacher)
        self.assertEqual(self.client.post(self.staffing_list, self.staffing_data(), format="json").status_code, 201)
        event = AuditRecord.objects.get()
        self.assertEqual((event.actor_id, event.actor_role), (self.other_teacher.pk, "TEACHER"))

    def test_legacy_internal_callers_keep_return_contracts_without_automatic_events(self):
        enrollment = self.enrollment()
        self.assertEqual(services.update_student_enrollment(enrollment_id=enrollment.pk, start_date=self.today).pk, enrollment.pk)
        assignment = self.assignment()
        self.assertEqual(services.update_teacher_class_assignment(assignment_id=assignment.pk, start_date=self.today).pk, assignment.pk)
        self.assertIsNone(services.delete_teacher_class_assignment(assignment_id=assignment.pk))
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_form_entry_points_propagate_authenticated_actor(self):
        request = RequestFactory().post("/admin/")
        request.user = self.admin
        enrollment = StudentEnrollment()
        StudentEnrollmentAdmin(StudentEnrollment, admin.site).save_model(request, enrollment, SimpleNamespace(cleaned_data={
            "student": self.student, "section": self.section, "start_date": self.start, "end_date": None}), False)
        assignment = TeacherClassAssignment()
        model_admin = TeacherClassAssignmentAdmin(TeacherClassAssignment, admin.site)
        model_admin.save_model(request, assignment, SimpleNamespace(cleaned_data={
            "teaching_class": self.teaching_class, "teacher": self.teacher, "role": "PRIMARY",
            "start_date": self.start, "end_date": None}), False)
        model_admin.delete_model(request, assignment)
        self.assertEqual(list(AuditRecord.objects.order_by("id").values_list("action", flat=True)),
                         ["ENROLLMENT_CREATED", "TEACHER_ASSIGNMENT_CHANGED", "TEACHER_ASSIGNMENT_CHANGED"])
        self.assertEqual(set(AuditRecord.objects.values_list("actor_id", flat=True)), {self.admin.pk})

    def test_reads_do_not_record_events(self):
        enrollment, assignment = self.enrollment(), self.assignment()
        for url in (self.enrollment_list, self.staffing_list):
            self.assertEqual(self.client.get(url).status_code, 200)
        self.assertFalse(AuditRecord.objects.exists())


@skipUnless(connection.vendor == "postgresql", "Academic producer concurrency requires disposable PostgreSQL.")
class AcademicAuditConcurrencyTests(AcademicAuditFixture, TransactionTestCase):
    def setUp(self):
        self.prepare()

    def contended(self, first, second, *, fail_first=False):
        ready, release, second_started = Event(), Event(), Event()
        pids = {}
        def worker(name, operation):
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SET statement_timeout = '15000ms'")
                    cursor.execute("SET lock_timeout = '10000ms'")
                    cursor.execute("SELECT pg_backend_pid()")
                    pids[name] = cursor.fetchone()[0]
                client = APIClient()
                client.force_authenticate(User.objects.get(pk=self.admin.pk))
                if name == "second":
                    second_started.set()
                method, url, data = operation
                return getattr(client, method)(url, data, format="json").status_code
            finally:
                connection.close()
        def held_writer(**values):
            event = record_audit_event(**values)
            if connection.connection.info.backend_pid == pids.get("first"):
                ready.set()
                if not release.wait(timeout=20):
                    raise AssertionError("Coordinator did not release producer")
                if fail_first:
                    raise OperationalError("Synthetic producer rollback")
            return event
        with patch("academics.services.record_audit_event", side_effect=held_writer), ThreadPoolExecutor(max_workers=2) as pool:
            first_job = pool.submit(worker, "first", first)
            try:
                self.assertTrue(ready.wait(timeout=10), "First producer did not hold its transaction")
                second_job = pool.submit(worker, "second", second)
                self.assertTrue(second_started.wait(timeout=5))
                deadline, blocked = monotonic() + 5, False
                while monotonic() < deadline:
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT pg_blocking_pids(%s)", [pids["second"]])
                        blocked = pids["first"] in cursor.fetchone()[0]
                    if blocked or second_job.done():
                        break
                self.assertTrue(blocked, "Expected real PostgreSQL contention did not occur")
            finally:
                release.set()
            return first_job.result(timeout=20), second_job.result(timeout=20)

    def test_duplicate_enrollment_creation_has_one_record_and_event(self):
        operation = ("post", self.enrollment_list, self.enrollment_data())
        self.assertEqual(self.contended(operation, operation), (201, 400))
        self.assertEqual(StudentEnrollment.objects.count(), 1)
        self.assertEqual(list(AuditRecord.objects.values_list("action", flat=True)), ["ENROLLMENT_CREATED"])

    def test_same_section_transfer_is_not_double_counted(self):
        item = self.enrollment()
        operation = ("patch", self.enrollment_url(item), {"section": self.second_section.pk})
        self.assertEqual(self.contended(operation, operation), (200, 200))
        item.refresh_from_db()
        self.assertEqual(item.section_id, self.second_section.pk)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_different_transfers_use_locked_latest_section(self):
        item = self.enrollment()
        first = ("patch", self.enrollment_url(item), {"section": self.second_section.pk})
        second = ("patch", self.enrollment_url(item), {"section": self.third_section.pk})
        self.assertEqual(self.contended(first, second), (200, 200))
        item.refresh_from_db()
        self.assertEqual(item.section_id, self.third_section.pk)
        self.assertEqual(list(AuditRecord.objects.values_list("action", flat=True)), ["ENROLLMENT_TRANSFERRED"] * 2)

    def test_transfer_rollback_does_not_hide_waiting_transfer(self):
        item = self.enrollment()
        operation = ("patch", self.enrollment_url(item), {"section": self.second_section.pk})
        self.assertEqual(self.contended(operation, operation, fail_first=True), (503, 200))
        item.refresh_from_db()
        self.assertEqual(item.section_id, self.second_section.pk)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_duplicate_staffing_create_preserves_overlap_rule_and_one_event(self):
        operation = ("post", self.staffing_list, self.staffing_data())
        self.assertEqual(self.contended(operation, operation), (201, 400))
        self.assertEqual(TeacherClassAssignment.objects.count(), 1)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_same_staffing_patch_is_not_double_counted(self):
        item = self.assignment()
        operation = ("patch", self.staffing_url(item), {"start_date": self.today.isoformat()})
        self.assertEqual(self.contended(operation, operation), (200, 200))
        item.refresh_from_db()
        self.assertEqual(item.start_date, self.today)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_staffing_identity_scope_drift_rejects_stale_request_safely(self):
        item = self.assignment()
        first = ("patch", self.staffing_url(item), {"teaching_class": self.second_class.pk})
        second = ("patch", self.staffing_url(item), {"start_date": self.today.isoformat()})
        self.assertEqual(self.contended(first, second), (200, 400))
        item.refresh_from_db()
        self.assertEqual((item.teaching_class_id, item.start_date), (self.second_class.pk, self.start))
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_same_staffing_identity_patch_can_become_a_safe_noop(self):
        item = self.assignment()
        operation = ("patch", self.staffing_url(item), {"teaching_class": self.second_class.pk})
        self.assertEqual(self.contended(operation, operation), (200, 200))
        item.refresh_from_db()
        self.assertEqual(item.teaching_class_id, self.second_class.pk)
        self.assertEqual(AuditRecord.objects.count(), 1)

    def test_staffing_delete_rollback_preserves_waiting_update(self):
        item = self.assignment()
        first = ("delete", self.staffing_url(item), {})
        second = ("patch", self.staffing_url(item), {"start_date": self.today.isoformat()})
        self.assertEqual(self.contended(first, second, fail_first=True), (503, 200))
        item.refresh_from_db()
        self.assertEqual(item.start_date, self.today)
        self.assertEqual(AuditRecord.objects.count(), 1)
