from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier, Event
from time import monotonic
from unittest import skipUnless
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import OperationalError, close_old_connections, connection
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from academics.models import AcademicYear
from academics.models import GradeLevel
from academics.models import Section
from academics.models import StudentEnrollment
from academics.models import TeacherClassAssignment
from academics.services import create_student_enrollment
from audit_logs.models import AuditRecord
from audit_logs.services import record_audit_event
from parent_portal.models import ParentStudentLink
from parent_portal.services import ParentStudentLinkError
from parent_portal.services import create_parent_student_link

from .imports import BULK_IMPORT_CONFIRMATION_LOCK_KEY
from .imports import BulkImportConflict
from .imports import PARENT_GUARDIAN
from .imports import STUDENT_ROSTER
from .imports import TEACHER
from .imports import confirm_bulk_import
from .models import AccountSetupToken


class BulkImportConfirmAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="bulk-confirm-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="bulk-confirm-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="bulk-confirm-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="bulk-confirm-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def setUp(self):
        self.confirm_url = reverse("accounts:admin-import-confirm")
        self.preview_url = reverse("accounts:admin-import-preview")

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    @staticmethod
    def csv_file(rows, name="users.csv", *, parent=False):
        lines = [
            "username,first_name,last_name,email,student_username" if parent else "username,first_name,last_name,email",
            *(",".join(row) for row in rows),
        ]
        return SimpleUploadedFile(
            name,
            "\n".join(lines).encode("utf-8"),
            content_type="text/csv",
        )

    def post_confirm(self, *, kind=TEACHER, rows=None, **context):
        rows = rows if rows is not None else (("new-teacher", "New", "Teacher", ""),)
        return self.client.post(
            self.confirm_url,
            {
                "kind": kind,
                "file": self.csv_file(rows, parent=kind == PARENT_GUARDIAN),
                **context,
            },
            format="multipart",
        )

    @staticmethod
    def make_section():
        year = AcademicYear.objects.create(
            name="2032-2033",
            starts_on=date(2032, 6, 1),
            ends_on=date(2033, 3, 31),
            is_active=True,
        )
        grade = GradeLevel.objects.create(
            name="Grade 8",
            position=8,
            is_active=True,
        )
        return Section.objects.create(
            academic_year=year,
            grade_level=grade,
            name="Bonifacio",
        )

    @staticmethod
    def student_context(section):
        return {
            "section_id": str(section.pk),
            "start_date": "2032-06-01",
        }

    def assert_safe_response(self, response):
        serialized = str(response.data).lower()
        for forbidden in (
            "password",
            "pbkdf",
            "setup_token",
            "setup url",
            "traceback",
            "provider-private",
        ):
            self.assertNotIn(forbidden, serialized)

    def assert_enrollment_audits(self, enrollments):
        target_ids = {item.pk for item in enrollments}
        events = list(AuditRecord.objects.all())
        self.assertEqual(len(events), len(target_ids))
        self.assertEqual({event.target_id for event in events}, target_ids)
        self.assertEqual(len({event.event_id for event in events}), len(events))
        for event in events:
            self.assertEqual(
                (event.actor_id, event.actor_role, event.action, event.target_type, event.result),
                (self.admin.pk, "ADMIN", "ENROLLMENT_CREATED", "STUDENT_ENROLLMENT", "SUCCESS"),
            )
            self.assertEqual(event.context, {"channel": "ADMIN_UI"})

    def test_admin_confirms_teacher_import_with_unusable_passwords_only(self):
        self.authenticate()
        rows = (
            ("teacher-one", "Ada", "Lovelace", "ada@example.com"),
            ("teacher-two", "Grace", "Hopper", ""),
        )
        with patch("accounts.services.send_mail") as mocked_send:
            response = self.post_confirm(rows=rows)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["kind"], TEACHER)
        self.assertEqual(
            response.data["summary"],
            {"created_users": 2, "matched_users": 0, "created_enrollments": 0, "existing_enrollments": 0, "verified_relationships": 0, "already_verified_relationships": 0},
        )
        self.assertIsNone(response.data["context"])
        self.assertEqual(
            [row["row_number"] for row in response.data["rows"]],
            [2, 3],
        )
        for username in ("teacher-one", "teacher-two"):
            user = get_user_model().objects.get(username=username)
            self.assertEqual(user.role, get_user_model().Role.TEACHER)
            self.assertTrue(user.is_active)
            self.assertFalse(user.is_staff)
            self.assertFalse(user.is_superuser)
            self.assertFalse(user.has_usable_password())
        self.assertFalse(TeacherClassAssignment.objects.exists())
        self.assertFalse(AccountSetupToken.objects.exists())
        mocked_send.assert_not_called()
        self.assert_safe_response(response)
        self.assertFalse(AuditRecord.objects.exists())

    def test_admin_confirms_parent_import_with_verified_relationship(self):
        self.authenticate()
        learner = get_user_model().objects.create_user(username="parent-confirm-learner", role=get_user_model().Role.STUDENT)

        response = self.post_confirm(
            kind=PARENT_GUARDIAN,
            rows=(("parent-new", "Pat", "Guardian", "pat@example.com", learner.username),),
            verify_relationships="true",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = get_user_model().objects.get(username="parent-new")
        self.assertEqual(user.role, get_user_model().Role.PARENT)
        self.assertFalse(user.has_usable_password())
        self.assertEqual(response.data["rows"][0]["user"]["role"], "PARENT")
        self.assertIsNone(response.data["rows"][0]["student_enrollment"])
        self.assertTrue(ParentStudentLink.objects.get(parent=user, student=learner).is_verified)
        self.assertFalse(AccountSetupToken.objects.exists())
        self.assert_safe_response(response)
        self.assertEqual(AuditRecord.objects.count(), 1)
        event = AuditRecord.objects.get()
        self.assertEqual(event.actor_id, self.admin.pk)
        self.assertEqual(event.actor_role, "ADMIN")
        self.assertEqual(event.action, "PARENT_LINK_VERIFIED")
        self.assertEqual(event.target_type, "PARENT_STUDENT_LINK")
        self.assertEqual(event.target_id, ParentStudentLink.objects.get(parent=user, student=learner).pk)
        self.assertEqual(event.target_id, response.data["rows"][0]["relationship"]["id"])
        self.assertEqual(event.result, "SUCCESS")
        self.assertEqual(event.context, {"channel": "ADMIN_UI"})

    def test_admin_confirms_student_roster_with_one_enrollment_per_student(self):
        section = self.make_section()
        self.authenticate()
        rows = (
            ("student-one", "Student", "One", "one@example.com"),
            ("student-two", "Student", "Two", ""),
        )

        response = self.post_confirm(
            kind=STUDENT_ROSTER,
            rows=rows,
            **self.student_context(section),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            response.data["summary"],
            {"created_users": 2, "matched_users": 0, "created_enrollments": 2, "existing_enrollments": 0, "verified_relationships": 0, "already_verified_relationships": 0},
        )
        self.assertEqual(response.data["context"]["section"]["id"], section.pk)
        students = get_user_model().objects.filter(
            username__in=("student-one", "student-two")
        )
        self.assertEqual(students.count(), 2)
        self.assertEqual(
            set(students.values_list("role", flat=True)),
            {get_user_model().Role.STUDENT},
        )
        self.assertFalse(any(user.has_usable_password() for user in students))
        enrollments = StudentEnrollment.objects.filter(student__in=students)
        self.assertEqual(enrollments.count(), 2)
        self.assertEqual(
            set(enrollments.values_list("section_id", flat=True)),
            {section.pk},
        )
        for row in response.data["rows"]:
            self.assertIsNotNone(row["student_enrollment"])
            self.assertEqual(row["student_enrollment"]["section_id"], section.pk)
        self.assertFalse(AccountSetupToken.objects.exists())
        self.assert_safe_response(response)
        self.assert_enrollment_audits(enrollments)

    def test_existing_teacher_matches_without_mutation(self):
        self.authenticate()
        user = get_user_model().objects.create_user(
            username="Existing-Teacher", first_name="Ada", last_name="Lovelace",
            email="ada@example.com", role=get_user_model().Role.TEACHER,
            password="old-password",
        )
        response = self.post_confirm(rows=(("existing-teacher", "Ada", "Lovelace", ""),))
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["summary"]["matched_users"], 1)
        self.assertEqual(response.data["rows"][0]["user_action"], "MATCHED")
        user.refresh_from_db()
        self.assertEqual(user.email, "ada@example.com")
        self.assertTrue(user.check_password("old-password"))
        self.assertEqual(get_user_model().objects.filter(username__iexact="existing-teacher").count(), 1)

    def test_existing_student_exact_enrollment_is_noop_and_overlap_rejected(self):
        section = self.make_section()
        self.authenticate()
        user = get_user_model().objects.create_user(
            username="Existing-Student", first_name="Student", last_name="One",
            role=get_user_model().Role.STUDENT,
        )
        first = self.post_confirm(kind=STUDENT_ROSTER, rows=(("existing-student", "Student", "One", ""),), **self.student_context(section))
        second = self.post_confirm(kind=STUDENT_ROSTER, rows=(("existing-student", "Student", "One", ""),), **self.student_context(section))
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data["summary"]["created_enrollments"], 1)
        self.assertEqual(second.data["summary"]["existing_enrollments"], 1)
        self.assertEqual(second.data["rows"][0]["enrollment_action"], "EXISTING")
        self.assertEqual(StudentEnrollment.objects.filter(student=user).count(), 1)
        self.assert_enrollment_audits(StudentEnrollment.objects.filter(student=user))
        overlap = self.post_confirm(kind=STUDENT_ROSTER, rows=(("existing-student", "Student", "One", ""),), section_id=str(section.pk), start_date="2032-06-02")
        self.assertEqual(overlap.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("section_id", overlap.data["preview"]["rows"][0]["errors"])
        self.assertEqual(StudentEnrollment.objects.filter(student=user).count(), 1)
        self.assert_enrollment_audits(StudentEnrollment.objects.filter(student=user))

    def test_mixed_roster_audits_only_new_enrollments_and_repeat_is_noop(self):
        section = self.make_section()
        existing = get_user_model().objects.create_user(
            username="existing-roster", first_name="Existing", last_name="Learner", role="STUDENT",
        )
        existing_enrollment = create_student_enrollment(
            student=existing, section=section, start_date=date(2032, 6, 1),
        )
        self.authenticate()
        rows = ((existing.username, "Existing", "Learner", ""), ("new-roster", "New", "Learner", ""))
        first = self.post_confirm(kind=STUDENT_ROSTER, rows=rows, **self.student_context(section))
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.data["summary"]["created_enrollments"], 1)
        self.assertEqual(first.data["summary"]["existing_enrollments"], 1)
        new_enrollment = StudentEnrollment.objects.exclude(pk=existing_enrollment.pk).get()
        self.assert_enrollment_audits([new_enrollment])
        original_event = AuditRecord.objects.get().event_id
        second = self.post_confirm(kind=STUDENT_ROSTER, rows=rows, **self.student_context(section))
        self.assertEqual(second.status_code, 201)
        self.assertEqual(second.data["summary"]["created_enrollments"], 0)
        self.assertEqual(second.data["summary"]["existing_enrollments"], 2)
        self.assert_enrollment_audits([new_enrollment])
        self.assertEqual(AuditRecord.objects.get().event_id, original_event)
        existing_enrollment.refresh_from_db()
        self.assertEqual((existing_enrollment.student_id, existing_enrollment.section_id), (existing.pk, section.pk))

    def test_existing_roster_without_prior_audit_does_not_fabricate_creation_event(self):
        section = self.make_section()
        existing = get_user_model().objects.create_user(
            username="existing-roster-only", first_name="Existing", last_name="Learner", role="STUDENT",
        )
        create_student_enrollment(student=existing, section=section, start_date=date(2032, 6, 1))
        self.authenticate()
        response = self.post_confirm(
            kind=STUDENT_ROSTER, rows=((existing.username, "Existing", "Learner", ""),), **self.student_context(section),
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["summary"]["created_enrollments"], 0)
        self.assertEqual(response.data["summary"]["existing_enrollments"], 1)
        self.assertFalse(AuditRecord.objects.exists())

    def test_roster_audit_failure_rolls_back_entire_import_and_preserves_existing_rows(self):
        section = self.make_section()
        existing = get_user_model().objects.create_user(
            username="existing-roster-rollback", first_name="Existing", last_name="Learner", role="STUDENT",
        )
        existing_enrollment = create_student_enrollment(
            student=existing, section=section, start_date=date(2032, 6, 1),
        )
        self.authenticate()
        calls = 0
        def fail_after_second_insert(**values):
            nonlocal calls
            calls += 1
            event = record_audit_event(**values)
            if calls == 2:
                raise OperationalError("provider-private audit storage failure")
            return event
        with patch("academics.services.record_audit_event", side_effect=fail_after_second_insert):
            response = self.post_confirm(
                kind=STUDENT_ROSTER,
                rows=((existing.username, "Existing", "Learner", ""), ("audit-rollback-one", "", "", ""),
                      ("audit-rollback-two", "", "", "")),
                **self.student_context(section),
            )
        self.assertEqual(calls, 2)
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data, {"detail": "The import could not be completed. No records were created."})
        self.assert_safe_response(response)
        self.assertFalse(get_user_model().objects.filter(username__startswith="audit-rollback-").exists())
        self.assertEqual(list(StudentEnrollment.objects.values_list("pk", flat=True)), [existing_enrollment.pk])
        existing_enrollment.refresh_from_db()
        self.assertEqual((existing_enrollment.student_id, existing_enrollment.section_id), (existing.pk, section.pk))
        self.assertFalse(AuditRecord.objects.exists())

    def test_roster_first_audit_failure_does_not_commit_a_new_user(self):
        section = self.make_section()
        self.authenticate()
        with patch("academics.services.record_audit_event", side_effect=OperationalError("provider-private failure")):
            response = self.post_confirm(
                kind=STUDENT_ROSTER, rows=(("first-audit-failure", "", "", ""),), **self.student_context(section),
            )
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.data, {"detail": "The import could not be completed. No records were created."})
        self.assert_safe_response(response)
        self.assertFalse(get_user_model().objects.filter(username="first-audit-failure").exists())
        self.assertFalse(StudentEnrollment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_student_roster_preview_is_read_only_and_does_not_record_audits(self):
        section = self.make_section()
        self.authenticate()
        user_count = get_user_model().objects.count()
        response = self.client.post(self.preview_url, {
            "kind": STUDENT_ROSTER,
            "file": self.csv_file((("preview-only-student", "", "", ""),)),
            **self.student_context(section),
        }, format="multipart")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["summary"]["can_confirm"])
        self.assertEqual(get_user_model().objects.count(), user_count)
        self.assertFalse(StudentEnrollment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_legacy_internal_roster_confirmation_without_actor_remains_compatible(self):
        section = self.make_section()
        result = confirm_bulk_import({
            "kind": STUDENT_ROSTER,
            "file": self.csv_file((("internal-roster-student", "", "", ""),)),
            **self.student_context(section),
        })
        self.assertEqual(result["summary"]["created_enrollments"], 1)
        self.assertTrue(StudentEnrollment.objects.filter(student__username="internal-roster-student").exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_parent_attestation_is_mandatory_and_existing_links_are_idempotent(self):
        self.authenticate()
        parent = get_user_model().objects.create_user(username="Known-Parent", first_name="Pat", last_name="Guardian", role=get_user_model().Role.PARENT)
        learner = get_user_model().objects.create_user(username="known-learner", role=get_user_model().Role.STUDENT)
        rows = (("known-parent", "Pat", "Guardian", "", learner.username),)
        for attestation in (None, "false", "TRUE", "1"):
            with self.subTest(attestation=attestation):
                response = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, **({"verify_relationships": attestation} if attestation is not None else {}))
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("verify_relationships", response.data)
                self.assertFalse(ParentStudentLink.objects.exists())
        first = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, verify_relationships="true")
        second = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, verify_relationships="true")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        self.assertEqual(first.data["summary"]["verified_relationships"], 1)
        self.assertEqual(second.data["summary"]["already_verified_relationships"], 1)
        self.assertEqual(ParentStudentLink.objects.filter(parent=parent, student=learner).count(), 1)
        event = AuditRecord.objects.get(action="PARENT_LINK_VERIFIED")
        self.assertEqual((event.actor_id, event.target_type, event.target_id, event.context),
                         (self.admin.pk, "PARENT_STUDENT_LINK", first.data["rows"][0]["relationship"]["id"], {"channel": "ADMIN_UI"}))

    def test_parent_verification_audit_failure_rolls_back_entire_import(self):
        self.authenticate()
        with patch("audit_logs.services.record_audit_event", side_effect=RuntimeError("private storage details")) as writer:
            response = self.post_confirm(kind=PARENT_GUARDIAN,
                rows=(("new-audited-parent", "New", "Parent", "", self.student.username),), verify_relationships="true")
        self.assertEqual(response.status_code, 503)
        writer.assert_called_once()
        self.assertNotIn("private", str(response.data))
        self.assertFalse(get_user_model().objects.filter(username="new-audited-parent").exists())
        self.assertFalse(ParentStudentLink.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_existing_unverified_parent_link_is_verified_without_replacement(self):
        self.authenticate()
        parent = get_user_model().objects.create_user(username="unverified-parent", first_name="Pat", last_name="Guardian", role=get_user_model().Role.PARENT)
        learner = get_user_model().objects.create_user(username="unverified-learner", role=get_user_model().Role.STUDENT)
        link = ParentStudentLink.objects.create(parent=parent, student=learner)
        rows = ((parent.username, "Pat", "Guardian", "", learner.username),)
        preview = self.client.post(self.preview_url, {"kind": PARENT_GUARDIAN, "file": self.csv_file(rows, parent=True)}, format="multipart")
        self.assertEqual(preview.status_code, status.HTTP_200_OK)
        self.assertEqual(preview.data["rows"][0]["relationship_action"], "VERIFY_EXISTING")
        response = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, verify_relationships="true")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["rows"][0]["relationship"]["id"], link.pk)
        link.refresh_from_db()
        self.assertTrue(link.is_verified)

    def test_teacher_and_student_confirm_reject_parent_attestation(self):
        self.authenticate()
        for kind in (TEACHER, STUDENT_ROSTER):
            with self.subTest(kind=kind):
                values = {"verify_relationships": "true"}
                if kind == STUDENT_ROSTER:
                    values.update(self.student_context(self.make_section()))
                response = self.post_confirm(kind=kind, **values)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("verify_relationships", response.data)

    def test_repeated_parent_rows_link_distinct_students_once(self):
        self.authenticate()
        first = get_user_model().objects.create_user(username="learner-a", role=get_user_model().Role.STUDENT)
        second = get_user_model().objects.create_user(username="learner-b", role=get_user_model().Role.STUDENT)
        rows = (("new-parent", "Pat", "Guardian", "", first.username), ("NEW-PARENT", "Pat", "Guardian", "", second.username))
        response = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, verify_relationships="true")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["summary"]["created_users"], 1)
        self.assertEqual(response.data["summary"]["verified_relationships"], 2)
        self.assertEqual([row["user_action"] for row in response.data["rows"]], ["CREATED", "REUSED"])
        self.assertEqual(ParentStudentLink.objects.filter(parent__username="new-parent", is_verified=True).count(), 2)

    def test_repeated_existing_parent_counts_one_matched_account(self):
        self.authenticate()
        parent = get_user_model().objects.create_user(username="existing-parent", first_name="Pat", last_name="Guardian", role=get_user_model().Role.PARENT)
        first = get_user_model().objects.create_user(username="existing-child-a", role=get_user_model().Role.STUDENT)
        second = get_user_model().objects.create_user(username="existing-child-b", role=get_user_model().Role.STUDENT)
        rows = ((parent.username, "Pat", "Guardian", "", first.username), (parent.username.upper(), "Pat", "Guardian", "", second.username))
        response = self.post_confirm(kind=PARENT_GUARDIAN, rows=rows, verify_relationships="true")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["summary"]["matched_users"], 1)
        self.assertEqual([row["user_action"] for row in response.data["rows"]], ["MATCHED", "MATCHED"])
        self.assertEqual(ParentStudentLink.objects.filter(parent=parent, is_verified=True).count(), 2)

    def test_admin_kind_is_impossible_and_student_context_rules_are_preserved(self):
        self.authenticate()
        admin_response = self.post_confirm(kind="ADMIN")
        self.assertEqual(admin_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("kind", admin_response.data)

        for kind in (TEACHER, PARENT_GUARDIAN):
            with self.subTest(kind=kind):
                response = self.post_confirm(
                    kind=kind,
                    section_id="1",
                    start_date="2032-06-01",
                    **({"verify_relationships": "true"} if kind == PARENT_GUARDIAN else {}),
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("section_id", response.data)

    def test_zero_rows_and_invalid_rows_conflict_without_creating_anything(self):
        self.authenticate()
        initial_count = get_user_model().objects.count()

        empty_response = self.post_confirm(rows=())
        self.assertEqual(empty_response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(empty_response.data["preview"]["summary"]["can_confirm"])

        invalid_response = self.post_confirm(
            rows=(
                ("would-be-valid", "Valid", "Row", ""),
                ("invalid-row", "Invalid", "Row", "not-an-email"),
            )
        )
        self.assertEqual(invalid_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(get_user_model().objects.count(), initial_count)
        self.assertFalse(
            get_user_model().objects.filter(username="would-be-valid").exists()
        )

    def test_stale_preview_and_duplicate_confirm_return_fresh_conflict(self):
        self.authenticate()
        rows = (("stale-user", "Stale", "User", ""),)
        preview = self.client.post(
            self.preview_url,
            {"kind": TEACHER, "file": self.csv_file(rows)},
            format="multipart",
        )
        self.assertEqual(preview.status_code, status.HTTP_200_OK)
        self.assertTrue(preview.data["summary"]["can_confirm"])

        get_user_model().objects.create_user(
            username="STALE-USER",
            role=get_user_model().Role.PARENT,
        )
        stale_response = self.post_confirm(rows=rows)
        self.assertEqual(stale_response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(stale_response.data["preview"]["summary"]["invalid_rows"], 1)
        self.assertEqual(
            get_user_model().objects.filter(username__iexact="stale-user").count(),
            1,
        )

        first = self.post_confirm(rows=(("single-submit", "", "", ""),))
        second = self.post_confirm(rows=(("single-submit", "", "", ""),))
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(
            get_user_model().objects.filter(username__iexact="single-submit").count(),
            1,
        )

    def test_permissions_require_admin(self):
        section = self.make_section()
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.post_confirm()
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                response = self.post_confirm(kind=STUDENT_ROSTER, **self.student_context(section))
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        response = self.post_confirm()
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        response = self.post_confirm(kind=STUDENT_ROSTER, **self.student_context(section))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(StudentEnrollment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())

    def test_later_enrollment_failure_rolls_back_all_users_and_enrollments(self):
        section = self.make_section()
        self.authenticate()
        real_create = create_student_enrollment
        calls = 0

        def fail_second_enrollment(**values):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise RuntimeError("provider-private failure detail")
            return real_create(**values)

        with patch(
            "accounts.imports.create_student_enrollment",
            side_effect=fail_second_enrollment,
        ):
            response = self.post_confirm(
                kind=STUDENT_ROSTER,
                rows=(
                    ("rollback-one", "Rollback", "One", ""),
                    ("rollback-two", "Rollback", "Two", ""),
                ),
                **self.student_context(section),
            )

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertFalse(
            get_user_model().objects.filter(username__startswith="rollback-").exists()
        )
        self.assertFalse(StudentEnrollment.objects.exists())
        self.assertFalse(AuditRecord.objects.exists())
        self.assert_safe_response(response)

    def test_confirmation_lock_precedes_authoritative_preview_validation(self):
        self.authenticate()
        events = []
        from . import imports

        real_lock = imports._acquire_bulk_import_confirmation_lock
        real_preview = imports.build_bulk_import_preview

        def record_lock():
            events.append("lock")
            return real_lock()

        def record_preview(data, **kwargs):
            events.append("preview")
            return real_preview(data, **kwargs)

        with patch.object(imports, "_acquire_bulk_import_confirmation_lock", record_lock), patch.object(
            imports,
            "build_bulk_import_preview",
            record_preview,
        ):
            response = self.post_confirm(rows=(("ordered-user", "", "", ""),))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(events[:2], ["lock", "preview"])

    def test_confirmation_lock_uses_named_postgresql_bigint_key(self):
        from . import imports

        with patch.object(imports.connection, "cursor") as mocked_cursor:
            cursor = mocked_cursor.return_value.__enter__.return_value
            imports._acquire_bulk_import_confirmation_lock()

        cursor.execute.assert_called_once_with(
            "SELECT pg_advisory_xact_lock(%s::bigint)",
            [BULK_IMPORT_CONFIRMATION_LOCK_KEY],
        )


@skipUnless(connection.vendor == "postgresql", "Import audit contention requires disposable PostgreSQL.")
class BulkImportAuditConcurrencyTests(TransactionTestCase):
    def setUp(self):
        self.admin = get_user_model().objects.create_user(username="import-audit-admin", role="ADMIN")
        self.section = BulkImportConfirmAPITests.make_section()
        existing = get_user_model().objects.create_user(
            username="import-audit-existing", first_name="Existing", last_name="Learner", role="STUDENT",
        )
        self.existing_enrollment = create_student_enrollment(
            student=existing, section=self.section, start_date=date(2032, 6, 1),
        )
        self.rows = ((existing.username, "Existing", "Learner", ""), ("import-audit-new-one", "New", "One", ""),
                     ("import-audit-new-two", "New", "Two", ""))

    def contend(self, *, fail_first=False):
        ready, release, second_started = Event(), Event(), Event()
        pids = {}
        def worker(name):
            close_old_connections()
            try:
                with connection.cursor() as cursor:
                    cursor.execute("SET statement_timeout = '15000ms'")
                    cursor.execute("SET lock_timeout = '10000ms'")
                    cursor.execute("SELECT pg_backend_pid()")
                    pids[name] = cursor.fetchone()[0]
                client = APIClient()
                client.force_authenticate(get_user_model().objects.get(pk=self.admin.pk))
                if name == "second":
                    second_started.set()
                response = client.post(reverse("accounts:admin-import-confirm"), {
                    "kind": STUDENT_ROSTER,
                    "file": BulkImportConfirmAPITests.csv_file(self.rows),
                    **BulkImportConfirmAPITests.student_context(self.section),
                }, format="multipart")
                return response.status_code, response.data
            finally:
                connection.close()
        def held_writer(**values):
            event = record_audit_event(**values)
            if connection.connection.info.backend_pid == pids.get("first"):
                ready.set()
                if not release.wait(timeout=20):
                    raise AssertionError("Coordinator did not release import")
                if fail_first:
                    raise OperationalError("Synthetic import audit rollback")
            return event
        with patch("academics.services.record_audit_event", side_effect=held_writer), ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(worker, "first")
            try:
                self.assertTrue(ready.wait(timeout=10), "First import did not hold its source transaction")
                second = pool.submit(worker, "second")
                self.assertTrue(second_started.wait(timeout=5))
                deadline, blocked = monotonic() + 5, False
                while monotonic() < deadline:
                    with connection.cursor() as cursor:
                        cursor.execute("SELECT pg_blocking_pids(%s)", [pids["second"]])
                        blocked = pids["first"] in cursor.fetchone()[0]
                    if blocked or second.done():
                        break
                self.assertTrue(blocked, "Second import did not wait on PostgreSQL locks")
            finally:
                release.set()
            return first.result(timeout=20), second.result(timeout=20)

    def assert_committed_import(self):
        enrollments = StudentEnrollment.objects.exclude(pk=self.existing_enrollment.pk)
        target_ids = set(enrollments.values_list("pk", flat=True))
        self.assertEqual(len(target_ids), 2)
        self.assertEqual(StudentEnrollment.objects.count(), 3)
        self.assertEqual(get_user_model().objects.filter(username__startswith="import-audit-new-").count(), 2)
        events = list(AuditRecord.objects.all())
        self.assertEqual(len(events), 2)
        self.assertEqual({event.target_id for event in events}, target_ids)
        self.assertEqual(len({event.event_id for event in events}), 2)
        for event in events:
            self.assertEqual((event.actor_id, event.actor_role, event.action, event.target_type, event.result),
                             (self.admin.pk, "ADMIN", "ENROLLMENT_CREATED", "STUDENT_ENROLLMENT", "SUCCESS"))
            self.assertEqual(event.context, {"channel": "ADMIN_UI"})
        self.existing_enrollment.refresh_from_db()
        self.assertEqual(self.existing_enrollment.section_id, self.section.pk)

    def test_repeated_admin_roster_confirmations_commit_one_audit_per_new_enrollment(self):
        first, second = self.contend()
        self.assertEqual((first[0], second[0]), (201, 201))
        self.assertEqual(first[1]["summary"]["created_enrollments"], 2)
        self.assertEqual(first[1]["summary"]["existing_enrollments"], 1)
        self.assertEqual(second[1]["summary"]["created_enrollments"], 0)
        self.assertEqual(second[1]["summary"]["existing_enrollments"], 3)
        self.assert_committed_import()

    def test_failed_first_admin_import_rolls_back_before_waiting_import_succeeds(self):
        first, second = self.contend(fail_first=True)
        self.assertEqual((first[0], second[0]), (503, 201))
        self.assertEqual(first[1], {"detail": "The import could not be completed. No records were created."})
        self.assertEqual(second[1]["summary"]["created_enrollments"], 2)
        self.assertEqual(second[1]["summary"]["existing_enrollments"], 1)
        self.assert_committed_import()


class BulkImportConfirmConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    @staticmethod
    def data(username):
        content = (
            "username,first_name,last_name,email\n"
            f"{username},Concurrent,Teacher,"
        ).encode("utf-8")
        return {
            "kind": TEACHER,
            "file": SimpleUploadedFile(
                "teachers.csv",
                content,
                content_type="text/csv",
            ),
        }

    @staticmethod
    def run_in_thread(operation):
        close_old_connections()
        try:
            return operation()
        finally:
            close_old_connections()

    def test_concurrent_same_import_is_serialized_and_creates_one_user(self):
        start = Barrier(2)

        def confirm(username):
            start.wait()
            try:
                result = confirm_bulk_import(self.data(username))
                return "created" if result["summary"]["created_users"] else "matched"
            except BulkImportConflict:
                return "conflict"

        with ThreadPoolExecutor(max_workers=2) as executor:
            futures = [
                executor.submit(
                    self.run_in_thread,
                    lambda username=username: confirm(username),
                )
                for username in ("Concurrent-Import", "concurrent-import")
            ]
            results = [future.result(timeout=15) for future in futures]

        self.assertCountEqual(results, ["created", "matched"])
        matches = get_user_model().objects.filter(
            username__iexact="concurrent-import"
        )
        self.assertEqual(matches.count(), 1)
        user = matches.get()
        self.assertEqual(user.role, get_user_model().Role.TEACHER)
        self.assertFalse(user.has_usable_password())

    def test_concurrent_parent_import_and_manual_link_leave_one_verified_link(self):
        user_model = get_user_model()
        parent = user_model.objects.create_user(username="parallel-parent", first_name="Pat", last_name="Guardian", role=user_model.Role.PARENT)
        learner = user_model.objects.create_user(username="parallel-learner", role=user_model.Role.STUDENT)
        start = Barrier(2)

        def import_link():
            start.wait()
            upload = SimpleUploadedFile(
                "parents.csv",
                b"username,first_name,last_name,email,student_username\nparallel-parent,Pat,Guardian,,parallel-learner",
                content_type="text/csv",
            )
            return confirm_bulk_import({"kind": PARENT_GUARDIAN, "file": upload, "verify_relationships": "true"})

        def manual_link():
            start.wait()
            try:
                create_parent_student_link(parent.pk, learner.pk)
            except ParentStudentLinkError as exc:
                self.assertEqual(exc.code, "already_exists")

        with ThreadPoolExecutor(max_workers=2) as executor:
            imported = executor.submit(self.run_in_thread, import_link)
            manual = executor.submit(self.run_in_thread, manual_link)
            result = imported.result(timeout=15)
            manual.result(timeout=15)

        self.assertEqual(result["summary"]["created_users"], 0)
        self.assertEqual(ParentStudentLink.objects.filter(parent=parent, student=learner).count(), 1)
        self.assertTrue(ParentStudentLink.objects.get(parent=parent, student=learner).is_verified)
