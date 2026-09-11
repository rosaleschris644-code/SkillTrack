from datetime import date
from unittest import mock

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AcademicYear
from .services import activate_academic_year


class AcademicYearAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="academic-year-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="academic-year-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="academic-year-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="academic-year-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def list_url(self):
        return reverse("academics:academic-year-list")

    def detail_url(self, academic_year):
        return reverse("academics:academic-year-detail", args=[academic_year.pk])

    def activate_url(self, academic_year):
        return reverse(
            "academics:academic-year-activate",
            args=[academic_year.pk],
        )

    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
        }
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def valid_payload(self, **overrides):
        values = {
            "name": "2027-2028",
            "starts_on": "2027-06-01",
            "ends_on": "2028-03-31",
        }
        values.update(overrides)
        return values

    def test_administrator_can_list_academic_years(self):
        older = self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
        )
        newer = self.make_year()
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [row["id"] for row in response.data],
            [newer.pk, older.pk],
        )

    def test_list_exposes_only_safe_fields(self):
        self.make_year()
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "name", "starts_on", "ends_on", "is_active"},
        )

    def test_administrator_can_create_an_inactive_academic_year(self):
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(name="  2027-2028  "),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "2027-2028")
        self.assertFalse(response.data["is_active"])
        self.assertEqual(AcademicYear.objects.count(), 1)

    def test_create_rejects_invalid_date_range_with_field_error(self):
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(
                starts_on="2027-06-01",
                ends_on="2027-06-01",
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["ends_on"],
            ["The end date must be after the start date."],
        )

    def test_create_rejects_overlap_with_field_error(self):
        self.make_year()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(
                name="Overlapping year",
                starts_on="2027-03-31",
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["starts_on"],
            ["This academic year overlaps another year."],
        )

    def test_administrator_can_update_editable_metadata(self):
        academic_year = self.make_year()
        self.authenticate()

        response = self.client.patch(
            self.detail_url(academic_year),
            {
                "name": "  Updated year  ",
                "starts_on": "2026-05-15",
                "ends_on": "2027-04-15",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "Updated year")
        academic_year.refresh_from_db()
        self.assertEqual(academic_year.starts_on, date(2026, 5, 15))
        self.assertEqual(academic_year.ends_on, date(2027, 4, 15))

    def test_activation_uses_service_and_switches_active_year(self):
        previous = self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
            is_active=True,
        )
        target = self.make_year()
        self.authenticate()

        with mock.patch(
            "academics.views.activate_academic_year",
            wraps=activate_academic_year,
        ) as activation_service:
            response = self.client.post(self.activate_url(target), format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        activation_service.assert_called_once_with(year_id=target.pk)
        previous.refresh_from_db()
        target.refresh_from_db()
        self.assertFalse(previous.is_active)
        self.assertTrue(target.is_active)
        self.assertEqual(AcademicYear.objects.filter(is_active=True).count(), 1)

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

    def test_delete_is_not_available(self):
        academic_year = self.make_year()
        self.authenticate()

        response = self.client.delete(self.detail_url(academic_year))

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTrue(AcademicYear.objects.filter(pk=academic_year.pk).exists())

    def test_missing_activation_target_returns_404(self):
        self.authenticate()
        url = reverse("academics:academic-year-activate", args=[999_999])

        response = self.client.post(url, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
