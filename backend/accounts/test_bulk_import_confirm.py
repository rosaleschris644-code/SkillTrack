from concurrent.futures import ThreadPoolExecutor
from datetime import date
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db import close_old_connections
from django.test import TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear
from academics.models import GradeLevel
from academics.models import Section
from academics.models import StudentEnrollment
from academics.models import TeacherClassAssignment
from academics.services import create_student_enrollment
from parent_portal.models import ParentStudentLink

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
    def csv_file(rows, name="users.csv"):
        lines = [
            "username,first_name,last_name,email",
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
                "file": self.csv_file(rows),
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
            {"created_users": 2, "created_enrollments": 0},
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

    def test_admin_confirms_parent_import_without_relationships(self):
        self.authenticate()

        response = self.post_confirm(
            kind=PARENT_GUARDIAN,
            rows=(("parent-new", "Pat", "Guardian", "pat@example.com"),),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        user = get_user_model().objects.get(username="parent-new")
        self.assertEqual(user.role, get_user_model().Role.PARENT)
        self.assertFalse(user.has_usable_password())
        self.assertEqual(response.data["rows"][0]["user"]["role"], "PARENT")
        self.assertIsNone(response.data["rows"][0]["student_enrollment"])
        self.assertFalse(ParentStudentLink.objects.exists())
        self.assertFalse(AccountSetupToken.objects.exists())
        self.assert_safe_response(response)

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
            {"created_users": 2, "created_enrollments": 2},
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
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.post_confirm()
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        response = self.post_confirm()
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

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

        def record_preview(data):
            events.append("preview")
            return real_preview(data)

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
                confirm_bulk_import(self.data(username))
                return "created"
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

        self.assertCountEqual(results, ["created", "conflict"])
        matches = get_user_model().objects.filter(
            username__iexact="concurrent-import"
        )
        self.assertEqual(matches.count(), 1)
        user = matches.get()
        self.assertEqual(user.role, get_user_model().Role.TEACHER)
        self.assertFalse(user.has_usable_password())
