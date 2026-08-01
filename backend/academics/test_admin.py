from datetime import date
from unittest.mock import patch

from django.contrib import admin
from django.test import RequestFactory
from django.test import TestCase

from .admin import AcademicYearAdmin
from .admin import AcademicYearAdminForm
from .models import AcademicYear
from .models import GradeLevel


class AcademicsAdminTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().post("/admin/academics/academicyear/")
        self.model_admin = admin.site._registry[AcademicYear]

    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
        }
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def test_models_are_registered(self):
        self.assertIn(AcademicYear, admin.site._registry)
        self.assertIn(GradeLevel, admin.site._registry)

    def test_admin_configurations(self):
        grade_admin = admin.site._registry[GradeLevel]

        self.assertIsInstance(self.model_admin, AcademicYearAdmin)
        self.assertEqual(
            self.model_admin.list_display,
            ("name", "starts_on", "ends_on", "is_active"),
        )
        self.assertEqual(self.model_admin.list_filter, ("is_active",))
        self.assertEqual(self.model_admin.search_fields, ("name",))
        self.assertEqual(self.model_admin.ordering, ("-starts_on", "-id"))
        self.assertEqual(
            grade_admin.list_display,
            ("position", "name", "is_active"),
        )
        self.assertEqual(grade_admin.list_filter, ("is_active",))
        self.assertEqual(grade_admin.search_fields, ("name",))
        self.assertEqual(grade_admin.ordering, ("position", "id"))

    def test_form_excludes_raw_is_active_and_initializes_activate(self):
        inactive = self.make_year()
        active = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=True,
        )

        self.assertNotIn("is_active", AcademicYearAdminForm.base_fields)
        self.assertFalse(AcademicYearAdminForm(instance=inactive).fields["activate"].initial)
        self.assertTrue(AcademicYearAdminForm(instance=active).fields["activate"].initial)

    def test_new_inactive_save_does_not_activate(self):
        form = AcademicYearAdminForm(
            data={
                "name": "2026-2027",
                "starts_on": "2026-06-01",
                "ends_on": "2027-03-31",
            }
        )
        self.assertTrue(form.is_valid())
        year = form.save(commit=False)

        self.model_admin.save_model(self.request, year, form, change=False)

        year.refresh_from_db()
        self.assertFalse(year.is_active)

    def test_new_active_save_delegates_to_service(self):
        previous = self.make_year(is_active=True)
        form = AcademicYearAdminForm(
            data={
                "name": "2027-2028",
                "starts_on": "2027-04-01",
                "ends_on": "2028-03-31",
                "activate": "on",
            }
        )
        self.assertTrue(form.is_valid())
        year = form.save(commit=False)

        self.model_admin.save_model(self.request, year, form, change=False)

        self.assertIsNotNone(year.pk)
        year.refresh_from_db()
        previous.refresh_from_db()
        self.assertTrue(year.is_active)
        self.assertFalse(previous.is_active)
        self.assertEqual(AcademicYear.objects.filter(is_active=True).count(), 1)

    def test_existing_inactive_can_be_activated(self):
        year = self.make_year()
        form = AcademicYearAdminForm(
            data={
                "name": year.name,
                "starts_on": year.starts_on.isoformat(),
                "ends_on": year.ends_on.isoformat(),
                "activate": "on",
            },
            instance=year,
        )
        self.assertTrue(form.is_valid())
        updated = form.save(commit=False)

        self.model_admin.save_model(self.request, updated, form, change=True)

        year.refresh_from_db()
        self.assertTrue(year.is_active)

    def test_active_record_remains_active_when_requested(self):
        year = self.make_year(is_active=True)
        form = AcademicYearAdminForm(
            data={
                "name": year.name,
                "starts_on": year.starts_on.isoformat(),
                "ends_on": year.ends_on.isoformat(),
                "activate": "on",
            },
            instance=year,
        )
        self.assertTrue(form.is_valid())
        updated = form.save(commit=False)

        self.model_admin.save_model(self.request, updated, form, change=True)

        year.refresh_from_db()
        self.assertTrue(year.is_active)

    def test_active_record_can_be_deactivated(self):
        year = self.make_year(is_active=True)
        form = AcademicYearAdminForm(
            data={
                "name": year.name,
                "starts_on": year.starts_on.isoformat(),
                "ends_on": year.ends_on.isoformat(),
            },
            instance=year,
        )
        self.assertTrue(form.is_valid())
        updated = form.save(commit=False)

        self.model_admin.save_model(self.request, updated, form, change=True)

        year.refresh_from_db()
        self.assertFalse(year.is_active)

    def test_invalid_form_data_does_not_call_service(self):
        form = AcademicYearAdminForm(
            data={
                "name": "Invalid",
                "starts_on": "2027-03-31",
                "ends_on": "2026-06-01",
                "activate": "on",
            }
        )

        with patch("academics.admin.activate_academic_year") as activate:
            self.assertFalse(form.is_valid())

        activate.assert_not_called()
