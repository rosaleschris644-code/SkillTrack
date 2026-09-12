from datetime import date

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AcademicYear
from .models import GradeLevel
from .models import Section


class SectionAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="section-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="section-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="section-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="section-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def list_url(self):
        return reverse("academics:section-list")

    def detail_url(self, section):
        return reverse("academics:section-detail", args=[section.pk])

    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
            "is_active": True,
        }
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def make_grade(self, **overrides):
        values = {
            "name": "Grade 7",
            "position": 7,
            "is_active": True,
        }
        values.update(overrides)
        return GradeLevel.objects.create(**values)

    def make_section(self, *, year=None, grade=None, **overrides):
        values = {
            "academic_year": year or self.make_year(),
            "grade_level": grade or self.make_grade(),
            "name": "Rizal",
        }
        values.update(overrides)
        return Section.objects.create(**values)

    def valid_payload(self, year, grade, **overrides):
        values = {
            "name": "Rizal",
            "academic_year": year.pk,
            "grade_level": grade.pk,
        }
        values.update(overrides)
        return values

    def test_administrator_can_list_sections_with_exact_nested_shape(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            [
                {
                    "id": section.pk,
                    "name": "Rizal",
                    "academic_year": {
                        "id": year.pk,
                        "name": "2026-2027",
                        "starts_on": "2026-06-01",
                        "ends_on": "2027-03-31",
                        "is_active": True,
                    },
                    "grade_level": {
                        "id": grade.pk,
                        "name": "Grade 7",
                        "position": 7,
                        "is_active": True,
                    },
                }
            ],
        )

    def test_list_preserves_section_model_ordering(self):
        older_year = self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
        )
        newer_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        grade_seven = self.make_grade()
        grade_eight = self.make_grade(name="Grade 8", position=8)
        older = self.make_section(
            year=older_year, grade=grade_seven, name="Older"
        )
        later_grade = self.make_section(
            year=newer_year, grade=grade_eight, name="Later grade"
        )
        beta = self.make_section(
            year=newer_year, grade=grade_seven, name="Beta"
        )
        alpha = self.make_section(
            year=newer_year, grade=grade_seven, name="Alpha"
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(
            [row["id"] for row in response.data],
            [alpha.pk, beta.pk, later_grade.pk, older.pk],
        )

    def test_administrator_can_create_section_and_name_is_trimmed(self):
        year = self.make_year()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(year, grade, name="  Rizal  "),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Rizal")
        section = Section.objects.get(pk=response.data["id"])
        self.assertEqual(section.name, "Rizal")
        self.assertFalse(hasattr(section, "is_active"))

    def test_create_rejects_blank_name_with_field_error(self):
        year = self.make_year()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(year, grade, name="   "),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)

    def test_create_rejects_case_insensitive_duplicate_in_same_scope(self):
        year = self.make_year()
        grade = self.make_grade()
        self.make_section(year=year, grade=grade, name="Rizal")
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(year, grade, name="rizal"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["name"],
            [
                "A section with this name already exists for the selected "
                "academic year and grade level."
            ],
        )

    def test_create_allows_same_name_in_different_active_grade_level(self):
        year = self.make_year()
        first_grade = self.make_grade()
        second_grade = self.make_grade(name="Grade 8", position=8)
        self.make_section(year=year, grade=first_grade)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(year, second_grade),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_create_allows_same_name_in_different_active_academic_year(self):
        first_year = self.make_year()
        grade = self.make_grade()
        self.make_section(year=first_year, grade=grade)
        AcademicYear.objects.filter(pk=first_year.pk).update(is_active=False)
        second_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
        )
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(second_year, grade),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_create_rejects_inactive_academic_year(self):
        year = self.make_year(is_active=False)
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.list_url(), self.valid_payload(year, grade), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["academic_year"],
            ["Select an active academic year."],
        )

    def test_create_rejects_inactive_grade_level(self):
        year = self.make_year()
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.post(
            self.list_url(), self.valid_payload(year, grade), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["grade_level"],
            ["Select an active grade level."],
        )

    def test_create_rejects_malformed_and_missing_academic_year_ids(self):
        grade = self.make_grade()
        self.authenticate()

        for value in ("not-an-id", 999_999):
            with self.subTest(value=value):
                response = self.client.post(
                    self.list_url(),
                    {
                        "name": "Rizal",
                        "academic_year": value,
                        "grade_level": grade.pk,
                    },
                    format="json",
                )
                self.assertEqual(
                    response.status_code, status.HTTP_400_BAD_REQUEST
                )
                self.assertIn("academic_year", response.data)

    def test_create_rejects_malformed_and_missing_grade_level_ids(self):
        year = self.make_year()
        self.authenticate()

        for value in ("not-an-id", 999_999):
            with self.subTest(value=value):
                response = self.client.post(
                    self.list_url(),
                    {
                        "name": "Rizal",
                        "academic_year": year.pk,
                        "grade_level": value,
                    },
                    format="json",
                )
                self.assertEqual(
                    response.status_code, status.HTTP_400_BAD_REQUEST
                )
                self.assertIn("grade_level", response.data)

    def test_administrator_can_patch_section(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(section), {"name": "  Mabini  "}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Mabini")
        section.refresh_from_db()
        self.assertEqual(section.name, "Mabini")

    def test_patch_rejects_reassignment_to_inactive_academic_year(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        replacement = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(section),
            {"academic_year": replacement.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["academic_year"],
            ["Select an active academic year."],
        )

    def test_patch_rejects_reassignment_to_inactive_grade_level(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        replacement = self.make_grade(
            name="Grade 8", position=8, is_active=False
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(section),
            {"grade_level": replacement.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["grade_level"],
            ["Select an active grade level."],
        )

    def test_name_only_patch_retains_inactive_historical_academic_year(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        AcademicYear.objects.filter(pk=year.pk).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(section), {"name": "Mabini"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        section.refresh_from_db()
        self.assertEqual(section.academic_year_id, year.pk)

    def test_name_only_patch_retains_inactive_historical_grade_level(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        GradeLevel.objects.filter(pk=grade.pk).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(section), {"name": "Mabini"}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        section.refresh_from_db()
        self.assertEqual(section.grade_level_id, grade.pk)

    def test_teacher_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden(self):
        self.authenticate(self.parent)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_user_is_unauthorized(self):
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_missing_detail_target_returns_404(self):
        self.authenticate()
        url = reverse("academics:section-detail", args=[999_999])

        response = self.client.patch(url, {"name": "Mabini"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_delete_collection_and_detail_are_unavailable(self):
        section = self.make_section()
        self.authenticate()

        collection_response = self.client.delete(self.list_url())
        detail_response = self.client.delete(self.detail_url(section))

        self.assertEqual(
            collection_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            detail_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertTrue(Section.objects.filter(pk=section.pk).exists())
