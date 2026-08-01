from datetime import date
from unittest.mock import patch

from django.contrib import admin
from django.test import RequestFactory
from django.test import TestCase

from .admin import AcademicYearAdmin
from .admin import AcademicYearAdminForm
from .admin import SectionAdmin
from .admin import SectionAdminForm
from .admin import SubjectAdmin
from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Subject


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


class SectionAdminTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().post("/admin/academics/section/")
        self.model_admin = admin.site._registry[Section]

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

    def make_section(self, **overrides):
        academic_year = overrides.pop("academic_year", None)
        grade_level = overrides.pop("grade_level", None)
        if academic_year is None:
            academic_year = self.make_year()
        if grade_level is None:
            grade_level = self.make_grade()
        values = {
            "academic_year": academic_year,
            "grade_level": grade_level,
            "name": "Rizal",
        }
        values.update(overrides)
        return Section.objects.create(**values)

    def form(self, *, data=None, instance=None):
        return SectionAdminForm(data=data, instance=instance)

    def test_section_is_registered(self):
        self.assertIn(Section, admin.site._registry)
        self.assertIsInstance(self.model_admin, SectionAdmin)

    def test_section_admin_configuration(self):
        self.assertEqual(self.model_admin.form, SectionAdminForm)
        self.assertEqual(
            self.model_admin.list_display,
            ("name", "grade_level", "academic_year"),
        )
        self.assertEqual(
            self.model_admin.list_filter,
            ("academic_year", "grade_level"),
        )
        self.assertEqual(
            self.model_admin.search_fields,
            ("name", "grade_level__name", "academic_year__name"),
        )
        self.assertEqual(
            self.model_admin.ordering,
            (
                "-academic_year__starts_on",
                "-academic_year__id",
                "grade_level__position",
                "grade_level__id",
                "name",
                "id",
            ),
        )
        self.assertEqual(
            self.model_admin.list_select_related,
            ("academic_year", "grade_level"),
        )

    def test_add_form_includes_active_academic_years_only(self):
        active = self.make_year()
        inactive = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        self.make_grade()

        form = self.form()

        self.assertEqual(
            set(form.fields["academic_year"].queryset.values_list("pk", flat=True)),
            {active.pk},
        )
        self.assertNotIn(
            inactive.pk,
            form.fields["academic_year"].queryset.values_list("pk", flat=True),
        )

    def test_add_form_includes_active_grade_levels_only(self):
        self.make_year()
        active = self.make_grade()
        inactive = self.make_grade(
            name="Grade 8",
            position=8,
            is_active=False,
        )

        form = self.form()

        self.assertEqual(
            set(form.fields["grade_level"].queryset.values_list("pk", flat=True)),
            {active.pk},
        )
        self.assertNotIn(
            inactive.pk,
            form.fields["grade_level"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_retains_current_inactive_academic_year(self):
        section = self.make_section()
        AcademicYear.objects.filter(pk=section.academic_year_id).update(
            is_active=False,
        )

        form = self.form(instance=section)

        self.assertIn(
            section.academic_year_id,
            form.fields["academic_year"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_retains_current_inactive_grade_level(self):
        section = self.make_section()
        GradeLevel.objects.filter(pk=section.grade_level_id).update(
            is_active=False,
        )

        form = self.form(instance=section)

        self.assertIn(
            section.grade_level_id,
            form.fields["grade_level"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_excludes_unrelated_inactive_academic_year(self):
        section = self.make_section()
        inactive = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )

        form = self.form(instance=section)

        self.assertNotIn(
            inactive.pk,
            form.fields["academic_year"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_excludes_unrelated_inactive_grade_level(self):
        section = self.make_section()
        inactive = self.make_grade(
            name="Grade 8",
            position=8,
            is_active=False,
        )

        form = self.form(instance=section)

        self.assertNotIn(
            inactive.pk,
            form.fields["grade_level"].queryset.values_list("pk", flat=True),
        )

    def test_valid_section_creation_through_the_form(self):
        year = self.make_year()
        grade = self.make_grade()
        form = self.form(
            data={
                "academic_year": year.pk,
                "grade_level": grade.pk,
                "name": "Rizal",
            }
        )

        self.assertTrue(form.is_valid())
        section = form.save()

        self.assertEqual(section.name, "Rizal")

    def test_name_only_edit_allows_current_inactive_parent(self):
        section = self.make_section()
        AcademicYear.objects.filter(pk=section.academic_year_id).update(
            is_active=False,
        )
        form = self.form(
            instance=section,
            data={
                "academic_year": section.academic_year_id,
                "grade_level": section.grade_level_id,
                "name": "Mabini",
            },
        )

        self.assertTrue(form.is_valid())
        updated = form.save()

        self.assertEqual(updated.name, "Mabini")

    def test_inactive_parent_replacement_is_rejected(self):
        section = self.make_section()
        inactive = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        form = self.form(
            instance=section,
            data={
                "academic_year": inactive.pk,
                "grade_level": section.grade_level_id,
                "name": section.name,
            },
        )

        self.assertFalse(form.is_valid())
        self.assertEqual(
            form.errors["academic_year"],
            ["Select an active academic year."],
        )

    def test_scoped_duplicate_form_validation_is_rejected(self):
        year = self.make_year()
        grade = self.make_grade()
        self.make_section(academic_year=year, grade_level=grade)
        form = self.form(
            data={
                "academic_year": year.pk,
                "grade_level": grade.pk,
                "name": "rizal",
            }
        )

        self.assertFalse(form.is_valid())
        self.assertIn("name", form.errors)

    def test_list_select_related_includes_both_parents(self):
        self.assertEqual(
            self.model_admin.list_select_related,
            ("academic_year", "grade_level"),
        )


class SubjectAdminTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().post("/admin/academics/subject/")
        self.model_admin = admin.site._registry[Subject]

    def make_subject(self, **overrides):
        values = {"name": "Mathematics"}
        values.update(overrides)
        return Subject.objects.create(**values)

    def form(self, *, data=None, instance=None):
        form_class = self.model_admin.get_form(
            self.request,
            obj=instance,
            change=instance is not None,
        )
        return form_class(data=data, instance=instance)

    def test_subject_is_registered(self):
        self.assertIn(Subject, admin.site._registry)
        self.assertIsInstance(self.model_admin, SubjectAdmin)

    def test_subject_admin_configuration(self):
        self.assertEqual(self.model_admin.list_display, ("name", "is_active"))
        self.assertEqual(self.model_admin.list_filter, ("is_active",))
        self.assertEqual(self.model_admin.search_fields, ("name",))
        self.assertEqual(self.model_admin.ordering, ("name", "id"))

    def test_valid_subject_creation_through_generated_admin_form(self):
        form = self.form(data={"name": "Mathematics", "is_active": True})

        self.assertTrue(form.is_valid())
        subject = form.save()

        self.assertEqual(subject.name, "Mathematics")
        self.assertTrue(subject.is_active)

    def test_case_insensitive_duplicate_form_rejection(self):
        self.make_subject()
        form = self.form(data={"name": "mathematics", "is_active": True})

        self.assertFalse(form.is_valid())
        self.assertEqual(
            form.errors["name"],
            ["A subject with this name already exists."],
        )

    def test_whitespace_only_form_rejection(self):
        form = self.form(data={"name": "   ", "is_active": True})

        self.assertFalse(form.is_valid())
        self.assertIn("Enter a subject name.", form.errors["name"])

    def test_name_editing_while_inactive(self):
        subject = self.make_subject(is_active=False)
        form = self.form(
            instance=subject,
            data={"name": "Science", "is_active": False},
        )

        self.assertTrue(form.is_valid())
        updated = form.save()

        self.assertEqual(updated.name, "Science")
        self.assertFalse(updated.is_active)

    def test_is_active_can_be_toggled_through_ordinary_admin_form(self):
        subject = self.make_subject()
        form = self.form(
            instance=subject,
            data={"name": subject.name, "is_active": False},
        )

        self.assertTrue(form.is_valid())
        updated = form.save()

        self.assertFalse(updated.is_active)

    def test_search_filtering_and_ordering_configuration(self):
        self.assertEqual(self.model_admin.search_fields, ("name",))
        self.assertEqual(self.model_admin.list_filter, ("is_active",))
        self.assertEqual(self.model_admin.ordering, ("name", "id"))

    def test_unused_subject_deletion_remains_available(self):
        subject = self.make_subject()

        self.model_admin.delete_model(self.request, subject)

        self.assertFalse(Subject.objects.filter(pk=subject.pk).exists())
