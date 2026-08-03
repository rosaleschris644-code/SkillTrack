from datetime import date
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import RequestFactory
from django.test import TestCase

from .admin import AcademicYearAdmin
from .admin import AcademicYearAdminForm
from .admin import SectionAdmin
from .admin import SectionAdminForm
from .admin import SkillAdmin
from .admin import SubjectAdmin
from .admin import TeachingClassAdmin
from .admin import TeachingClassAdminForm
from .admin import TeacherClassAssignmentAdmin
from .admin import TeacherClassAssignmentAdminForm
from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment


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
        user_model = get_user_model()
        self.request.user = user_model.objects.create_superuser(
            username="admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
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


class SkillAdminTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().post("/admin/academics/skill/")
        self.model_admin = admin.site._registry[Skill]

    def make_skill(self, **overrides):
        values = {"name": "Fractions"}
        values.update(overrides)
        return Skill.objects.create(**values)

    def form(self, *, data=None, instance=None):
        form_class = self.model_admin.get_form(
            self.request,
            obj=instance,
            change=instance is not None,
        )
        return form_class(data=data, instance=instance)

    def test_skill_is_registered(self):
        self.assertIn(Skill, admin.site._registry)
        self.assertIsInstance(self.model_admin, SkillAdmin)

    def test_skill_admin_configuration(self):
        self.assertEqual(self.model_admin.list_display, ("name", "is_active"))
        self.assertEqual(self.model_admin.list_filter, ("is_active",))
        self.assertEqual(self.model_admin.search_fields, ("name",))
        self.assertEqual(self.model_admin.ordering, ("name", "id"))

    def test_valid_skill_creation_through_generated_admin_form(self):
        form = self.form(data={"name": "Fractions", "is_active": True})

        self.assertTrue(form.is_valid())
        skill = form.save()

        self.assertEqual(skill.name, "Fractions")
        self.assertTrue(skill.is_active)

    def test_case_insensitive_duplicate_form_rejection(self):
        self.make_skill()
        form = self.form(data={"name": "fractions", "is_active": True})

        self.assertFalse(form.is_valid())
        self.assertEqual(
            form.errors["name"],
            ["A skill with this name already exists."],
        )

    def test_whitespace_only_form_rejection(self):
        form = self.form(data={"name": "   ", "is_active": True})

        self.assertFalse(form.is_valid())
        self.assertIn("Enter a skill name.", form.errors["name"])

    def test_is_active_can_be_toggled_through_ordinary_admin_form(self):
        skill = self.make_skill()
        form = self.form(
            instance=skill,
            data={"name": skill.name, "is_active": False},
        )

        self.assertTrue(form.is_valid())
        updated = form.save()

        self.assertFalse(updated.is_active)

    def test_unused_skill_deletion_remains_available(self):
        skill = self.make_skill()

        self.model_admin.delete_model(self.request, skill)

        self.assertFalse(Skill.objects.filter(pk=skill.pk).exists())


class TeachingClassAdminTests(TestCase):
    def setUp(self):
        self.request = RequestFactory().post("/admin/academics/teachingclass/")
        user_model = get_user_model()
        self.request.user = user_model.objects.create_superuser(
            username="admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        self.model_admin = admin.site._registry[TeachingClass]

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
        values = {"name": "Grade 7", "position": 7, "is_active": True}
        values.update(overrides)
        return GradeLevel.objects.create(**values)

    def make_section(self, **overrides):
        year = overrides.pop("academic_year", None)
        grade = overrides.pop("grade_level", None)
        if year is None:
            year = self.make_year()
        if grade is None:
            grade = self.make_grade()
        values = {"academic_year": year, "grade_level": grade, "name": "Rizal"}
        values.update(overrides)
        return Section.objects.create(**values)

    def make_subject(self, **overrides):
        values = {"name": "Mathematics", "is_active": True}
        values.update(overrides)
        return Subject.objects.create(**values)

    def make_teaching_class(self, **overrides):
        section = overrides.pop("section", None)
        subject = overrides.pop("subject", None)
        if section is None:
            section = self.make_section()
        if subject is None:
            subject = self.make_subject()
        values = {"section": section, "subject": subject, "is_active": True}
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def form(self, *, data=None, instance=None):
        form_class = self.model_admin.get_form(
            self.request,
            obj=instance,
            change=instance is not None,
        )
        return form_class(data=data, instance=instance)

    def test_teaching_class_is_registered(self):
        self.assertIn(TeachingClass, admin.site._registry)
        self.assertIsInstance(self.model_admin, TeachingClassAdmin)

    def test_teaching_class_admin_configuration(self):
        self.assertEqual(self.model_admin.form, TeachingClassAdminForm)
        self.assertEqual(
            self.model_admin.list_display,
            ("display_name", "section", "subject", "is_active"),
        )
        self.assertEqual(
            self.model_admin.list_filter,
            ("is_active", "section__academic_year", "section__grade_level"),
        )
        self.assertEqual(
            self.model_admin.search_fields,
            ("section__name", "subject__name"),
        )
        self.assertEqual(self.model_admin.ordering, TeachingClass._meta.ordering)

    def test_list_select_related_is_exact(self):
        self.assertEqual(
            self.model_admin.list_select_related,
            ("section__academic_year", "section__grade_level", "subject"),
        )

    def test_add_form_includes_active_subjects_only(self):
        active = self.make_subject()
        inactive = self.make_subject(name="Science", is_active=False)
        self.make_section()

        form = self.form()

        self.assertEqual(
            set(form.fields["subject"].queryset.values_list("pk", flat=True)),
            {active.pk},
        )
        self.assertNotIn(
            inactive.pk,
            form.fields["subject"].queryset.values_list("pk", flat=True),
        )

    def test_add_form_includes_only_valid_sections(self):
        active = self.make_section()
        year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        inactive_year = self.make_section(
            academic_year=year,
            grade_level=active.grade_level,
            name="Mabini",
        )

        form = self.form()

        self.assertIn(active.pk, form.fields["section"].queryset.values_list("pk", flat=True))
        self.assertNotIn(inactive_year.pk, form.fields["section"].queryset.values_list("pk", flat=True))

    def test_add_form_excludes_inactive_subject(self):
        inactive = self.make_subject(is_active=False)
        self.make_section()

        self.assertNotIn(inactive.pk, self.form().fields["subject"].queryset.values_list("pk", flat=True))

    def test_add_form_excludes_section_with_inactive_academic_year(self):
        year = self.make_year(is_active=False)
        section = self.make_section(academic_year=year)
        self.make_subject()

        self.assertNotIn(section.pk, self.form().fields["section"].queryset.values_list("pk", flat=True))

    def test_add_form_excludes_section_with_inactive_grade_level(self):
        grade = self.make_grade(is_active=False)
        section = self.make_section(grade_level=grade)
        self.make_subject()

        self.assertNotIn(section.pk, self.form().fields["section"].queryset.values_list("pk", flat=True))

    def test_change_form_retains_current_inactive_subject(self):
        teaching_class = self.make_teaching_class()
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)

        self.assertIn(
            teaching_class.subject_id,
            self.form(instance=teaching_class).fields["subject"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_retains_current_invalid_section(self):
        teaching_class = self.make_teaching_class()
        AcademicYear.objects.filter(pk=teaching_class.section.academic_year_id).update(is_active=False)

        self.assertIn(
            teaching_class.section_id,
            self.form(instance=teaching_class).fields["section"].queryset.values_list("pk", flat=True),
        )

    def test_change_form_excludes_unrelated_invalid_references(self):
        teaching_class = self.make_teaching_class()
        inactive_subject = self.make_subject(name="Science", is_active=False)
        inactive_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        invalid_section = self.make_section(
            academic_year=inactive_year,
            grade_level=teaching_class.section.grade_level,
            name="Mabini",
        )
        form = self.form(instance=teaching_class)

        self.assertNotIn(inactive_subject.pk, form.fields["subject"].queryset.values_list("pk", flat=True))
        self.assertNotIn(invalid_section.pk, form.fields["section"].queryset.values_list("pk", flat=True))

    def test_valid_creation_and_duplicate_rejection(self):
        section = self.make_section()
        subject = self.make_subject()
        form = self.form(data={"section": section.pk, "subject": subject.pk, "is_active": True})

        self.assertTrue(form.is_valid())
        form.save()

        duplicate = self.form(data={"section": section.pk, "subject": subject.pk, "is_active": True})
        self.assertFalse(duplicate.is_valid())
        self.assertIn("subject", duplicate.errors)

    def test_reactivation_validation_and_ordinary_deactivation(self):
        teaching_class = self.make_teaching_class(is_active=False)
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)
        reactivation = self.form(
            instance=teaching_class,
            data={"section": teaching_class.section_id, "subject": teaching_class.subject_id, "is_active": True},
        )
        self.assertFalse(reactivation.is_valid())

        active = self.make_teaching_class(
            section=teaching_class.section,
            subject=self.make_subject(name="Science"),
        )
        Subject.objects.filter(pk=active.subject_id).update(is_active=False)
        deactivation = self.form(
            instance=active,
            data={"section": active.section_id, "subject": active.subject_id, "is_active": False},
        )
        self.assertTrue(deactivation.is_valid())

    def test_unused_teaching_class_deletion_remains_available(self):
        teaching_class = self.make_teaching_class()

        self.model_admin.delete_model(self.request, teaching_class)

        self.assertFalse(TeachingClass.objects.filter(pk=teaching_class.pk).exists())


ASSIGNMENT_PRIMARY_OVERLAP_MESSAGE = (
    "A primary teacher assignment already covers this class on the selected dates."
)
ASSIGNMENT_TEACHER_OVERLAP_MESSAGE = (
    "This teacher already has an overlapping assignment for this class."
)
ASSIGNMENT_UNCOVERED_CO_TEACHER_MESSAGE = (
    "Every co-teacher assignment date must be covered by a primary teacher "
    "assignment for this class."
)
ASSIGNMENT_CHANGE_UNCOVERS_MESSAGE = (
    "This change would leave a co-teacher assignment without primary-teacher coverage."
)


class TeacherClassAssignmentAdminTests(TestCase):
    def setUp(self):
        self.user_model = get_user_model()
        self.admin_user = self.user_model.objects.create_superuser(username="admin", password="test-password", role=self.user_model.Role.ADMIN)
        self.teacher_user = self.user_model.objects.create_user(username="teacher", password="test-password", role=self.user_model.Role.TEACHER)
        self.request = RequestFactory().post("/admin/academics/teacherclassassignment/")
        self.request.user = self.admin_user
        self.model_admin = admin.site._registry[TeacherClassAssignment]
        self.year = AcademicYear.objects.create(name="2026-2027", starts_on=date(2026, 6, 1), ends_on=date(2027, 3, 31), is_active=True)
        self.grade = GradeLevel.objects.create(name="Grade 7", position=7, is_active=True)
        self.section = Section.objects.create(academic_year=self.year, grade_level=self.grade, name="Rizal")
        self.subject = Subject.objects.create(name="Mathematics", is_active=True)
        self.teaching_class = TeachingClass.objects.create(section=self.section, subject=self.subject)

    def form(self, **kwargs): return TeacherClassAssignmentAdminForm(**kwargs)
    def data(self, **overrides):
        values = {"teaching_class": self.teaching_class.pk, "teacher": self.teacher_user.pk, "role": TeacherClassAssignment.Role.PRIMARY, "start_date": "2026-06-01", "end_date": ""}; values.update(overrides); return values
    def test_registration(self): self.assertIn(TeacherClassAssignment, admin.site._registry)
    def test_exact_admin_configuration(self):
        self.assertIsInstance(self.model_admin, TeacherClassAssignmentAdmin)
        self.assertEqual(self.model_admin.list_display[-1], "display_status")
        # Bulk deletion stays unavailable even for an authorised ADMIN request.
        self.assertTrue(self.model_admin.has_delete_permission(self.request))
        self.assertNotIn("delete_selected", self.model_admin.get_actions(self.request))
        self.assertNotIn("delete_queryset", TeacherClassAssignmentAdmin.__dict__)
    def test_list_select_related(self): self.assertEqual(self.model_admin.list_select_related[-1], "teacher")
    def test_admin_can_manage(self):
        assignment = TeacherClassAssignment.objects.create(
            teaching_class=self.teaching_class,
            teacher=self.teacher_user,
            role=TeacherClassAssignment.Role.PRIMARY,
            start_date=date(2026, 6, 1),
        )
        self.assertTrue(self.model_admin.has_add_permission(self.request))
        self.assertTrue(self.model_admin.has_change_permission(self.request, assignment))
        # Single-object deletion remains permitted; only the bulk action is gone.
        self.assertTrue(self.model_admin.has_delete_permission(self.request, assignment))
    def test_teacher_cannot_manage(self): self.request.user = self.teacher_user; self.assertFalse(self.model_admin.has_view_permission(self.request))
    def test_valid_teacher_choices(self): self.assertIn(self.teacher_user, self.form().fields["teacher"].queryset)
    def test_valid_class_choices(self): self.assertIn(self.teaching_class, self.form().fields["teaching_class"].queryset)
    def test_current_inactive_teacher_is_retained(self): assignment = TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1), end_date=date(2026, 6, 1)); self.user_model.objects.filter(pk=self.teacher_user.pk).update(is_active=False); self.assertIn(self.teacher_user, self.form(instance=assignment).fields["teacher"].queryset)
    def test_current_inactive_class_is_retained(self): assignment = TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1), end_date=date(2026, 6, 1)); TeachingClass.objects.filter(pk=self.teaching_class.pk).update(is_active=False); self.assertIn(self.teaching_class, self.form(instance=assignment).fields["teaching_class"].queryset)
    def test_unrelated_invalid_choices_are_excluded(self): inactive = self.user_model.objects.create_user(username="inactive", password="test-password", role=self.user_model.Role.TEACHER, is_active=False); self.assertNotIn(inactive, self.form().fields["teacher"].queryset)
    def test_teacher_display_variants(self):
        anonymous = TeacherClassAssignment(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1))
        self.assertEqual(self.model_admin.display_teacher(anonymous), "teacher")

        self.teacher_user.first_name = "Maria"
        self.teacher_user.last_name = "Santos"
        self.teacher_user.save()
        named = TeacherClassAssignment(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1))
        self.assertEqual(self.model_admin.display_teacher(named), "Maria Santos")
    def test_derived_status_display(self): assignment=TeacherClassAssignment(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026,6,1), end_date=date(2026,6,1)); self.assertEqual(self.model_admin.display_status(assignment), assignment.status)
    def test_primary_overlap_form_rejection(self):
        TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1))
        other = self.user_model.objects.create_user(username="other", password="test-password", role=self.user_model.Role.TEACHER)

        form = self.form(data=self.data(teacher=other.pk))

        self.assertFalse(form.is_valid())
        self.assertEqual(form.errors["teaching_class"], [ASSIGNMENT_PRIMARY_OVERLAP_MESSAGE])
    def test_same_teacher_overlap_form_rejection(self):
        TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1))

        form = self.form(data=self.data(role=TeacherClassAssignment.Role.CO_TEACHER))

        self.assertFalse(form.is_valid())
        self.assertEqual(form.errors["teacher"], [ASSIGNMENT_TEACHER_OVERLAP_MESSAGE])
    def test_co_teacher_coverage_form_rejection(self):
        form = self.form(data=self.data(role=TeacherClassAssignment.Role.CO_TEACHER))

        self.assertFalse(form.is_valid())
        self.assertEqual(
            form.errors["teaching_class"],
            [ASSIGNMENT_UNCOVERED_CO_TEACHER_MESSAGE],
        )
    def test_admin_save_and_unused_delete_route(self):
        form = self.form(data=self.data())
        self.assertTrue(form.is_valid())
        obj = form.save(commit=False)

        self.model_admin.save_model(self.request, obj, form, False)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=obj.pk).exists())

        self.model_admin.delete_model(self.request, obj)
        self.assertFalse(TeacherClassAssignment.objects.exists())
    def test_admin_delete_model_rejects_uncovering_primary(self):
        primary = TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=self.teacher_user, role=TeacherClassAssignment.Role.PRIMARY, start_date=date(2026, 6, 1))
        co_teacher_user = self.user_model.objects.create_user(username="co", password="test-password", role=self.user_model.Role.TEACHER)
        co_teacher = TeacherClassAssignment.objects.create(teaching_class=self.teaching_class, teacher=co_teacher_user, role=TeacherClassAssignment.Role.CO_TEACHER, start_date=date(2026, 6, 1))

        # The real ModelAdmin deletion path, not the service called directly.
        with self.assertRaises(ValidationError) as raised:
            self.model_admin.delete_model(self.request, primary)

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [ASSIGNMENT_CHANGE_UNCOVERS_MESSAGE],
        )
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=primary.pk).exists())
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=co_teacher.pk).exists())

        # The co-teacher itself is still removable through the same admin path.
        self.model_admin.delete_model(self.request, co_teacher)
        self.assertFalse(TeacherClassAssignment.objects.filter(pk=co_teacher.pk).exists())
