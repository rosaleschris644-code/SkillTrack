import io
from datetime import date

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from openpyxl import Workbook
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import AcademicYear
from academics.models import GradeLevel
from academics.models import Section
from academics.models import StudentEnrollment
from parent_portal.models import ParentStudentLink

from .imports import IMPORT_ROLE_BY_KIND
from .imports import PARENT_GUARDIAN
from .imports import STUDENT_ROSTER
from .imports import TEACHER


class BulkImportPreviewAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="bulk-preview-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="bulk-preview-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="bulk-preview-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="bulk-preview-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def setUp(self):
        self.url = reverse("accounts:admin-import-preview")

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    def csv_file(self, rows, headers=None, name="users.csv"):
        headers = headers or ("username", "first_name", "last_name", "email")
        lines = [",".join(headers), *(",".join(row) for row in rows)]
        return SimpleUploadedFile(
            name,
            "\n".join(lines).encode("utf-8"),
            content_type="text/csv",
        )

    def xlsx_file(self, rows, headers=None, name="users.xlsx"):
        workbook = Workbook()
        worksheet = workbook.active
        worksheet.append(headers or ("username", "first_name", "last_name", "email"))
        for row in rows:
            worksheet.append(row)
        output = io.BytesIO()
        workbook.save(output)
        workbook.close()
        return SimpleUploadedFile(
            name,
            output.getvalue(),
            content_type=(
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            ),
        )

    def post_preview(self, *, kind=TEACHER, upload=None, **context):
        payload = {
            "kind": kind,
            "file": upload or self.csv_file((("new-user", "New", "User", ""),)),
            **context,
        }
        return self.client.post(self.url, payload, format="multipart")

    def make_section(self, *, year_active=True, grade_active=True):
        year = AcademicYear.objects.create(
            name="2030-2031",
            starts_on=date(2030, 6, 1),
            ends_on=date(2031, 3, 31),
            is_active=year_active,
        )
        grade = GradeLevel.objects.create(
            name="Grade 7",
            position=7,
            is_active=grade_active,
        )
        return Section.objects.create(
            academic_year=year,
            grade_level=grade,
            name="Rizal",
        )

    def student_context(self, section):
        return {
            "section_id": str(section.pk),
            "start_date": "2030-06-01",
        }

    def test_admin_can_preview_csv_with_stable_contract_and_row_numbers(self):
        self.authenticate()

        response = self.post_preview(
            upload=self.csv_file(
                (
                    ("first-user", " First ", "User", "first@example.com"),
                    ("", "", "", ""),
                    ("second-user", "Second", "User", ""),
                )
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["kind"], TEACHER)
        self.assertEqual(
            response.data["summary"],
            {
                "total_rows": 2,
                "valid_rows": 2,
                "invalid_rows": 0,
                "can_confirm": True,
            },
        )
        self.assertIsNone(response.data["context"])
        self.assertEqual(
            [row["row_number"] for row in response.data["rows"]],
            [2, 4],
        )
        self.assertEqual(response.data["rows"][0]["data"]["first_name"], "First")
        self.assertEqual(response.data["errors"], {})

    def test_admin_can_preview_xlsx(self):
        self.authenticate()
        learner = get_user_model().objects.create_user(username="parent-preview-learner", role=get_user_model().Role.STUDENT)

        response = self.post_preview(
            kind=PARENT_GUARDIAN,
            upload=self.xlsx_file((("parent-new", "Pat", "Parent", "pat@example.com", learner.username),), headers=(*self.default_headers(), "student_username")),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["kind"], PARENT_GUARDIAN)
        self.assertEqual(response.data["rows"][0]["data"]["username"], "parent-new")
        self.assertEqual(response.data["rows"][0]["student"]["id"], learner.pk)

    def test_permissions_require_admin(self):
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.post_preview()
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        response = self.post_preview()
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_preview_makes_no_database_writes(self):
        section = self.make_section()
        self.authenticate()
        before = {
            "users": get_user_model().objects.count(),
            "enrollments": StudentEnrollment.objects.count(),
            "sections": Section.objects.count(),
        }

        response = self.post_preview(
            kind=STUDENT_ROSTER,
            **self.student_context(section),
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {
                "users": get_user_model().objects.count(),
                "enrollments": StudentEnrollment.objects.count(),
                "sections": Section.objects.count(),
            },
            before,
        )

    def test_import_kinds_map_only_to_managed_roles_and_admin_is_invalid(self):
        user_model = get_user_model()
        self.assertEqual(
            IMPORT_ROLE_BY_KIND,
            {
                STUDENT_ROSTER: user_model.Role.STUDENT,
                TEACHER: user_model.Role.TEACHER,
                PARENT_GUARDIAN: user_model.Role.PARENT,
            },
        )
        self.assertNotIn(user_model.Role.ADMIN, IMPORT_ROLE_BY_KIND.values())
        self.authenticate()

        response = self.post_preview(kind="ADMIN")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["kind"], ["Select a valid import kind."])

    def test_missing_unknown_and_privileged_headers_are_rejected(self):
        self.authenticate()
        cases = (
            (("username", "first_name", "last_name"), "Missing required columns"),
            ((*self.default_headers(), "nickname"), "Unknown columns"),
            ((*self.default_headers(), "password"), "Unknown columns"),
            ((*self.default_headers(), "role"), "Unknown columns"),
            ((*self.default_headers(), "is_active"), "Unknown columns"),
            ((*self.default_headers(), "is_staff"), "Unknown columns"),
            ((*self.default_headers(), "is_superuser"), "Unknown columns"),
        )
        for headers, message in cases:
            with self.subTest(headers=headers):
                response = self.post_preview(
                    upload=self.csv_file((tuple("x" for _ in headers),), headers=headers)
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(message, " ".join(response.data["file"]))

    @staticmethod
    def default_headers():
        return ("username", "first_name", "last_name", "email")

    def test_invalid_email_and_blank_username_are_row_errors_but_blank_email_is_valid(self):
        self.authenticate()

        response = self.post_preview(
            upload=self.csv_file(
                (
                    ("bad-email", "Bad", "Email", "not-an-email"),
                    ("  ", "Blank", "Username", ""),
                    ("blank-email", "Blank", "Email", ""),
                )
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["rows"][0]["errors"]["email"],
            ["Enter a valid email address."],
        )
        self.assertEqual(
            response.data["rows"][1]["errors"]["username"],
            ["Enter a username."],
        )
        self.assertEqual(response.data["rows"][2]["errors"], {})
        self.assertEqual(response.data["summary"]["invalid_rows"], 2)
        self.assertFalse(response.data["summary"]["can_confirm"])

    def test_overlong_usernames_are_row_errors_before_confirmation(self):
        self.authenticate()
        response = self.post_preview(upload=self.csv_file((("x" * 151, "Long", "Name", ""),)))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("150 characters", response.data["rows"][0]["errors"]["username"][0])

    def test_duplicate_and_unverified_existing_usernames_are_case_insensitive_row_errors(self):
        get_user_model().objects.create_user(
            username="Already-Used",
            role=get_user_model().Role.TEACHER,
        )
        self.authenticate()

        response = self.post_preview(
            upload=self.csv_file(
                (
                    ("Duplicate", "", "", ""),
                    ("duplicate", "", "", ""),
                    ("already-used", "", "", ""),
                )
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        for row in response.data["rows"][:2]:
            self.assertIn("appears more than once", row["errors"]["username"][0])
        self.assertEqual(
            response.data["rows"][2]["errors"]["username"],
            ["Provide at least two matching name or email fields to confirm this identity."],
        )

    def test_existing_account_matching_rejects_wrong_role_inactive_and_conflicts(self):
        user_model = get_user_model()
        user_model.objects.create_user(username="Wrong-Role", first_name="Pat", last_name="Parent", role=user_model.Role.PARENT)
        user_model.objects.create_user(username="Inactive-Teacher", first_name="Ina", last_name="Active", role=user_model.Role.TEACHER, is_active=False)
        user_model.objects.create_user(username="Known-Teacher", first_name="Ada", last_name="Lovelace", email="ada@example.com", role=user_model.Role.TEACHER)
        self.authenticate()
        response = self.post_preview(upload=self.csv_file((
            ("wrong-role", "Pat", "Parent", ""),
            ("inactive-teacher", "Ina", "Active", ""),
            ("known-teacher", "Ada", "Wrong", ""),
            ("KNOWN-TEACHER", "Ada", "Lovelace", ""),
        )))
        rows = response.data["rows"]
        self.assertIn("different account role", rows[0]["errors"]["username"][0])
        self.assertIn("must be active", rows[1]["errors"]["username"][0])
        self.assertIn("conflicts", rows[2]["errors"]["last_name"][0])
        self.assertIn("appears more than once", rows[3]["errors"]["username"][0])

    def test_parent_preview_requires_exact_active_student_and_rejects_duplicate_pair(self):
        user_model = get_user_model()
        learner = user_model.objects.create_user(username="Known-Learner", role=user_model.Role.STUDENT)
        user_model.objects.create_user(username="not-a-learner", role=user_model.Role.TEACHER)
        user_model.objects.create_user(username="inactive-learner", role=user_model.Role.STUDENT, is_active=False)
        self.authenticate()
        headers = (*self.default_headers(), "student_username")
        response = self.post_preview(kind=PARENT_GUARDIAN, upload=self.csv_file((
            ("parent-one", "Pat", "One", "", "known-learner"),
            ("PARENT-ONE", "Pat", "One", "", "KNOWN-LEARNER"),
            ("parent-two", "Pat", "Two", "", "missing-learner"),
            ("parent-three", "Pat", "Three", "", "not-a-learner"),
            ("parent-four", "Pat", "Four", "", "inactive-learner"),
        ), headers=headers))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rows = response.data["rows"]
        self.assertEqual(rows[0]["student"]["id"], learner.pk)
        self.assertEqual(rows[0]["relationship_action"], "CREATE_AND_VERIFY")
        self.assertIn("appears more than once", rows[1]["errors"]["student_username"][0])
        for row in rows[2:]:
            self.assertIn("existing active Student", row["errors"]["student_username"][0])
        self.assertFalse(ParentStudentLink.objects.exists())

    def test_xlsx_numeric_username_and_formula_cells_are_rejected(self):
        self.authenticate()

        response = self.post_preview(
            upload=self.xlsx_file(
                (
                    (1234, "Numeric", "Identifier", ""),
                    ("formula-user", "=1+1", "Formula", ""),
                )
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn(
            "Format usernames and identifiers as text",
            response.data["rows"][0]["errors"]["username"][0],
        )
        self.assertEqual(
            response.data["rows"][1]["errors"]["first_name"],
            ["Formula cells are not allowed."],
        )

        csv_response = self.post_preview(
            upload=self.csv_file((("csv-formula", "=1+1", "Formula", ""),))
        )
        self.assertEqual(csv_response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            csv_response.data["rows"][0]["errors"]["first_name"],
            ["Formula cells are not allowed."],
        )

    def test_malformed_xlsx_and_unsupported_extensions_are_safe_400s(self):
        self.authenticate()
        cases = (
            SimpleUploadedFile("bad.xlsx", b"not-a-workbook"),
            SimpleUploadedFile("users.txt", b"username"),
        )
        for upload in cases:
            with self.subTest(filename=upload.name):
                response = self.post_preview(upload=upload)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                serialized = str(response.data)
                self.assertNotIn("Traceback", serialized)
                self.assertNotIn("not-a-workbook", serialized)

    def test_upload_size_and_row_count_limits_are_enforced(self):
        self.authenticate()
        oversized = SimpleUploadedFile("users.csv", b"x" * (2 * 1024 * 1024 + 1))
        size_response = self.post_preview(upload=oversized)
        self.assertEqual(size_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("2 MiB", size_response.data["file"][0])

        rows = tuple((f"user-{index}", "", "", "") for index in range(1001))
        row_response = self.post_preview(upload=self.csv_file(rows))
        self.assertEqual(row_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("1000", row_response.data["file"][0])

    def test_student_roster_requires_valid_operational_context(self):
        self.authenticate()
        missing_response = self.post_preview(kind=STUDENT_ROSTER)
        self.assertEqual(missing_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section_id", missing_response.data)
        self.assertIn("start_date", missing_response.data)

        nonexistent_response = self.post_preview(
            kind=STUDENT_ROSTER,
            section_id="999999",
            start_date="2030-06-01",
        )
        self.assertEqual(nonexistent_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section_id", nonexistent_response.data)

        inactive_section = self.make_section(year_active=False)
        inactive_response = self.post_preview(
            kind=STUDENT_ROSTER,
            **self.student_context(inactive_section),
        )
        self.assertEqual(inactive_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section_id", inactive_response.data)

        AcademicYear.objects.filter(pk=inactive_section.academic_year_id).update(
            is_active=True
        )
        GradeLevel.objects.filter(pk=inactive_section.grade_level_id).update(
            is_active=False
        )
        inactive_grade_response = self.post_preview(
            kind=STUDENT_ROSTER,
            **self.student_context(inactive_section),
        )
        self.assertEqual(
            inactive_grade_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertIn("section_id", inactive_grade_response.data)

    def test_student_roster_dates_reuse_enrollment_domain_validation(self):
        section = self.make_section()
        self.authenticate()
        cases = (
            ({"start_date": "2030-05-31"}, "start_date"),
            ({"start_date": "2030-06-02", "end_date": "2030-06-01"}, "end_date"),
            ({"start_date": "2030-06-01", "end_date": "2031-04-01"}, "end_date"),
        )
        for dates, field_name in cases:
            with self.subTest(dates=dates):
                response = self.post_preview(
                    kind=STUDENT_ROSTER,
                    section_id=str(section.pk),
                    **dates,
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field_name, response.data)

    def test_student_roster_context_is_normalized_in_preview(self):
        section = self.make_section()
        self.authenticate()

        response = self.post_preview(
            kind=STUDENT_ROSTER,
            **self.student_context(section),
            end_date="2031-03-31",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["context"]["section"]["id"], section.pk)
        self.assertEqual(response.data["context"]["academic_year"]["id"], section.academic_year_id)
        self.assertEqual(response.data["context"]["grade_level"]["id"], section.grade_level_id)
        self.assertEqual(response.data["context"]["start_date"], "2030-06-01")
        self.assertEqual(response.data["context"]["end_date"], "2031-03-31")

    def test_non_student_imports_reject_student_context_fields(self):
        self.authenticate()
        for kind in (TEACHER, PARENT_GUARDIAN):
            with self.subTest(kind=kind):
                response = self.post_preview(
                    kind=kind,
                    section_id="1",
                    start_date="2030-06-01",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("section_id", response.data)
                self.assertIn("start_date", response.data)

    def test_preview_never_returns_password_secret_or_setup_material(self):
        self.authenticate()

        response = self.post_preview(
            upload=self.csv_file((("safe-user", "Safe", "User", ""),))
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        serialized = str(response.data).lower()
        for forbidden in ("password", "secret", "setup_token", "setup url"):
            self.assertNotIn(forbidden, serialized)
