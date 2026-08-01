from datetime import date

from django.core.exceptions import ValidationError
from django.db.models.deletion import ProtectedError
from django.db import IntegrityError
from django.db import models
from django.db import transaction
from django.test import TestCase

from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Subject
from .models import TeachingClass


class GradeLevelModelTests(TestCase):
    def make_grade(self, **overrides):
        values = {
            "name": "Grade 7",
            "position": 7,
        }
        values.update(overrides)
        return GradeLevel(**values)

    def test_save_trims_name(self):
        grade = self.make_grade(name="  Grade 7  ")

        grade.save()

        self.assertEqual(grade.name, "Grade 7")

    def test_full_clean_rejects_whitespace_only_name(self):
        grade = self.make_grade(name="   ")

        with self.assertRaises(ValidationError) as raised:
            grade.full_clean()

        self.assertIn("name", raised.exception.message_dict)

    def test_database_rejects_case_insensitive_duplicate_name(self):
        GradeLevel.objects.create(name="Grade 7", position=7)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                GradeLevel.objects.create(name="grade 7", position=8)

    def test_position_must_be_positive(self):
        grade = self.make_grade(position=0)

        with self.assertRaises(ValidationError) as raised:
            grade.full_clean()

        self.assertIn("position", raised.exception.message_dict)

    def test_database_rejects_duplicate_position(self):
        GradeLevel.objects.create(name="Grade 7", position=7)

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                GradeLevel.objects.create(name="Grade 8", position=7)

    def test_name_and_position_remain_editable(self):
        grade = GradeLevel.objects.create(name="Grade Seven", position=7)

        grade.name = "Grade 7"
        grade.position = 10
        grade.save()
        grade.refresh_from_db()

        self.assertEqual(grade.name, "Grade 7")
        self.assertEqual(grade.position, 10)

    def test_position_gaps_are_allowed(self):
        GradeLevel.objects.create(name="Grade 1", position=1)
        GradeLevel.objects.create(name="Grade 3", position=3)

        self.assertEqual(
            list(GradeLevel.objects.values_list("position", flat=True)),
            [1, 3],
        )

    def test_default_ordering_is_position_then_id(self):
        GradeLevel.objects.create(name="Second", position=2)
        first = GradeLevel.objects.create(name="First", position=1)

        self.assertEqual(list(GradeLevel.objects.all()), [first, GradeLevel.objects.get(name="Second")])

    def test_unused_grade_level_can_be_deleted(self):
        grade = GradeLevel.objects.create(name="Grade 7", position=7)

        grade.delete()

        self.assertFalse(GradeLevel.objects.filter(pk=grade.pk).exists())


class AcademicYearModelTests(TestCase):
    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
        }
        values.update(overrides)
        return AcademicYear(**values)

    def test_save_trims_name(self):
        year = self.make_year(name="  2026-2027  ")

        year.save()

        self.assertEqual(year.name, "2026-2027")

    def test_full_clean_rejects_whitespace_only_name(self):
        year = self.make_year(name="   ")

        with self.assertRaises(ValidationError) as raised:
            year.full_clean()

        self.assertIn("name", raised.exception.message_dict)

    def test_database_rejects_case_insensitive_duplicate_name(self):
        AcademicYear.objects.create(
            name="School Year",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AcademicYear.objects.create(
                    name="school year",
                    starts_on=date(2027, 4, 1),
                    ends_on=date(2028, 3, 31),
                )

    def test_full_clean_requires_start_before_end(self):
        year = self.make_year(ends_on=date(2026, 6, 1))

        with self.assertRaises(ValidationError) as raised:
            year.full_clean()

        self.assertIn("ends_on", raised.exception.message_dict)

    def test_full_clean_rejects_overlapping_create(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )
        year = self.make_year(
            name="2027 overlap",
            starts_on=date(2027, 3, 1),
            ends_on=date(2027, 6, 1),
        )

        with self.assertRaises(ValidationError) as raised:
            year.full_clean()

        self.assertIn("starts_on", raised.exception.message_dict)

    def test_database_rejects_overlapping_create(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AcademicYear.objects.create(
                    name="2027 overlap",
                    starts_on=date(2027, 3, 1),
                    ends_on=date(2027, 6, 1),
                )

    def test_update_excludes_self_from_overlap_validation(self):
        year = AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        year.name = "Updated 2026-2027"
        year.full_clean()

    def test_update_rejects_overlap_with_another_year(self):
        first = AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )
        second = AcademicYear.objects.create(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        second.starts_on = date(2027, 3, 31)

        with self.assertRaises(ValidationError) as raised:
            second.full_clean()

        self.assertIn("starts_on", raised.exception.message_dict)
        self.assertTrue(AcademicYear.objects.filter(pk=first.pk).exists())

    def test_equal_boundary_dates_overlap(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )
        year = self.make_year(
            name="Boundary overlap",
            starts_on=date(2027, 3, 31),
            ends_on=date(2028, 3, 31),
        )

        with self.assertRaises(ValidationError):
            year.full_clean()

    def test_immediately_adjacent_ranges_are_allowed(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )
        year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )

        year.full_clean()

    def test_default_ordering_is_descending_start_then_id(self):
        earlier = AcademicYear.objects.create(
            name="Earlier",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
        )
        later = AcademicYear.objects.create(
            name="Later",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        self.assertEqual(list(AcademicYear.objects.all()), [later, earlier])

    def test_unused_academic_year_can_be_deleted(self):
        year = AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        year.delete()

        self.assertFalse(AcademicYear.objects.filter(pk=year.pk).exists())

    def test_zero_active_years_are_allowed(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )

        self.assertFalse(AcademicYear.objects.filter(is_active=True).exists())

    def test_database_rejects_second_active_year(self):
        AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
            is_active=True,
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AcademicYear.objects.create(
                    name="2027-2028",
                    starts_on=date(2027, 4, 1),
                    ends_on=date(2028, 3, 31),
                    is_active=True,
                )

    def test_ordinary_save_does_not_switch_another_active_year(self):
        active = AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
            is_active=True,
        )
        inactive = AcademicYear.objects.create(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        inactive.is_active = True

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                inactive.save(update_fields=("is_active",))

        active.refresh_from_db()
        self.assertTrue(active.is_active)


class SectionModelTests(TestCase):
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
        return Section(**values)

    def create_section(self, **overrides):
        section = self.make_section(**overrides)
        section.full_clean()
        section.save()
        return section

    def deactivate_year(self, year):
        AcademicYear.objects.filter(pk=year.pk).update(is_active=False)
        year.refresh_from_db()

    def deactivate_grade(self, grade):
        GradeLevel.objects.filter(pk=grade.pk).update(is_active=False)
        grade.refresh_from_db()

    def test_save_trims_name(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(
            academic_year=year,
            grade_level=grade,
            name="  Rizal  ",
        )

        section.save()

        self.assertEqual(section.name, "Rizal")

    def test_full_clean_rejects_whitespace_only_name(self):
        section = self.make_section(name="   ")

        with self.assertRaises(ValidationError) as raised:
            section.full_clean()

        self.assertEqual(
            raised.exception.message_dict["name"],
            ["Enter a section name."],
        )

    def test_full_clean_rejects_scoped_case_insensitive_duplicate(self):
        year = self.make_year()
        grade = self.make_grade()
        self.create_section(academic_year=year, grade_level=grade)
        duplicate = self.make_section(
            academic_year=year,
            grade_level=grade,
            name="rizal",
        )

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertIn("name", raised.exception.message_dict)
        self.assertIn(
            "A section with this name already exists",
            raised.exception.message_dict["name"][0],
        )

    def test_database_rejects_scoped_case_insensitive_duplicate(self):
        year = self.make_year()
        grade = self.make_grade()
        Section.objects.create(
            academic_year=year,
            grade_level=grade,
            name="Rizal",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Section.objects.create(
                    academic_year=year,
                    grade_level=grade,
                    name="rizal",
                )

        self.assertEqual(Section.objects.count(), 1)

    def test_same_name_is_allowed_in_another_grade_level(self):
        year = self.make_year()
        grade_seven = self.make_grade()
        grade_eight = self.make_grade(
            name="Grade 8",
            position=8,
        )
        self.create_section(academic_year=year, grade_level=grade_seven)
        other_grade = self.make_section(
            academic_year=year,
            grade_level=grade_eight,
        )

        other_grade.full_clean()

    def test_same_name_is_allowed_in_another_academic_year(self):
        first_year = self.make_year()
        grade = self.make_grade()
        self.create_section(academic_year=first_year, grade_level=grade)
        self.deactivate_year(first_year)
        second_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        other_year = self.make_section(
            academic_year=second_year,
            grade_level=grade,
        )

        other_year.full_clean()

    def test_update_excludes_the_same_section_from_duplicate_validation(self):
        section = self.create_section()

        section.name = "Rizal"
        section.full_clean()

    def test_database_rejects_direct_whitespace_padded_storage(self):
        section = self.create_section()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Section.objects.filter(pk=section.pk).update(name=" Rizal ")

        section.refresh_from_db()
        self.assertEqual(section.name, "Rizal")

    def test_creation_rejects_inactive_academic_year(self):
        year = self.make_year(is_active=False)
        grade = self.make_grade()
        section = self.make_section(academic_year=year, grade_level=grade)

        with self.assertRaises(ValidationError) as raised:
            section.full_clean()

        self.assertEqual(
            raised.exception.message_dict["academic_year"],
            ["Select an active academic year."],
        )

    def test_creation_rejects_inactive_grade_level(self):
        year = self.make_year()
        grade = self.make_grade(is_active=False)
        section = self.make_section(academic_year=year, grade_level=grade)

        with self.assertRaises(ValidationError) as raised:
            section.full_clean()

        self.assertEqual(
            raised.exception.message_dict["grade_level"],
            ["Select an active grade level."],
        )

    def test_name_only_edit_allows_unchanged_inactive_academic_year(self):
        section = self.create_section()
        self.deactivate_year(section.academic_year)
        section.name = "Mabini"

        section.full_clean()
        section.save()

        self.assertEqual(section.name, "Mabini")

    def test_name_only_edit_allows_unchanged_inactive_grade_level(self):
        section = self.create_section()
        self.deactivate_grade(section.grade_level)
        section.name = "Mabini"

        section.full_clean()
        section.save()

        self.assertEqual(section.name, "Mabini")

    def test_changing_to_inactive_academic_year_is_rejected(self):
        section = self.create_section()
        replacement = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
            is_active=False,
        )
        section.academic_year = replacement

        with self.assertRaises(ValidationError) as raised:
            section.full_clean()

        self.assertEqual(
            raised.exception.message_dict["academic_year"],
            ["Select an active academic year."],
        )

    def test_changing_to_inactive_grade_level_is_rejected(self):
        section = self.create_section()
        replacement = self.make_grade(
            name="Grade 8",
            position=8,
            is_active=False,
        )
        section.grade_level = replacement

        with self.assertRaises(ValidationError) as raised:
            section.full_clean()

        self.assertEqual(
            raised.exception.message_dict["grade_level"],
            ["Select an active grade level."],
        )

    def test_changing_to_active_replacements_succeeds(self):
        section = self.create_section()
        original_year = section.academic_year
        self.deactivate_year(original_year)
        replacement_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        replacement_grade = self.make_grade(
            name="Grade 8",
            position=8,
        )
        section.academic_year = replacement_year
        section.grade_level = replacement_grade

        section.full_clean()
        section.save()
        section.refresh_from_db()

        self.assertEqual(section.academic_year_id, replacement_year.pk)
        self.assertEqual(section.grade_level_id, replacement_grade.pk)

    def test_deleting_referenced_academic_year_is_protected(self):
        section = self.create_section()

        with self.assertRaises(ProtectedError):
            section.academic_year.delete()

    def test_deleting_referenced_grade_level_is_protected(self):
        section = self.create_section()

        with self.assertRaises(ProtectedError):
            section.grade_level.delete()

    def test_name_remains_editable_while_unused(self):
        section = self.create_section()
        section.name = "Mabini"

        section.full_clean()
        section.save()
        section.refresh_from_db()

        self.assertEqual(section.name, "Mabini")

    def test_academic_year_remains_editable_to_an_active_replacement(self):
        section = self.create_section()
        self.deactivate_year(section.academic_year)
        replacement = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        section.academic_year = replacement

        section.full_clean()
        section.save()
        section.refresh_from_db()

        self.assertEqual(section.academic_year_id, replacement.pk)

    def test_grade_level_remains_editable_to_an_active_replacement(self):
        section = self.create_section()
        replacement = self.make_grade(
            name="Grade 8",
            position=8,
        )
        section.grade_level = replacement

        section.full_clean()
        section.save()
        section.refresh_from_db()

        self.assertEqual(section.grade_level_id, replacement.pk)

    def test_default_ordering_is_year_then_grade_then_name_then_id(self):
        earlier_year = self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
            is_active=False,
        )
        later_year = self.make_year(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
        )
        grade_seven = self.make_grade()
        grade_eight = self.make_grade(name="Grade 8", position=8)
        earlier = Section.objects.create(
            academic_year=earlier_year,
            grade_level=grade_seven,
            name="Rizal",
        )
        later_grade_eight = Section.objects.create(
            academic_year=later_year,
            grade_level=grade_eight,
            name="Aguinaldo",
        )
        later_grade_seven_b = Section.objects.create(
            academic_year=later_year,
            grade_level=grade_seven,
            name="Mabini",
        )
        later_grade_seven_a = Section.objects.create(
            academic_year=later_year,
            grade_level=grade_seven,
            name="Aguinaldo",
        )

        self.assertEqual(
            list(Section.objects.all()),
            [
                later_grade_seven_a,
                later_grade_seven_b,
                later_grade_eight,
                earlier,
            ],
        )

    def test_string_representation(self):
        section = self.create_section()

        self.assertEqual(str(section), "2026-2027 / Grade 7 / Rizal")

    def test_unused_section_can_be_deleted(self):
        section = self.create_section()

        section.delete()

        self.assertFalse(Section.objects.filter(pk=section.pk).exists())


class SubjectModelTests(TestCase):
    def make_subject(self, **overrides):
        values = {"name": "Mathematics"}
        values.update(overrides)
        return Subject(**values)

    def create_subject(self, **overrides):
        subject = self.make_subject(**overrides)
        subject.full_clean()
        subject.save()
        return subject

    def test_save_trims_name(self):
        subject = self.make_subject(name="  Mathematics  ")

        subject.save()

        self.assertEqual(subject.name, "Mathematics")

    def test_full_clean_rejects_whitespace_only_name(self):
        subject = self.make_subject(name="   ")

        with self.assertRaises(ValidationError) as raised:
            subject.full_clean()

        self.assertEqual(
            raised.exception.message_dict["name"],
            ["Enter a subject name."],
        )

    def test_full_clean_rejects_case_insensitive_duplicate(self):
        self.create_subject()
        duplicate = self.make_subject(name="mathematics")

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertEqual(
            raised.exception.message_dict["name"],
            ["A subject with this name already exists."],
        )

    def test_database_rejects_case_insensitive_duplicate(self):
        Subject.objects.create(name="Mathematics")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Subject.objects.create(name="mathematics")

        self.assertEqual(Subject.objects.count(), 1)

    def test_update_excludes_same_subject_from_duplicate_validation(self):
        subject = self.create_subject()

        subject.name = "Mathematics"
        subject.full_clean()

    def test_database_rejects_direct_whitespace_padded_storage(self):
        subject = self.create_subject()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Subject.objects.filter(pk=subject.pk).update(name=" Mathematics ")

        subject.refresh_from_db()
        self.assertEqual(subject.name, "Mathematics")

    def test_is_active_defaults_to_true(self):
        subject = self.create_subject()

        self.assertTrue(subject.is_active)

    def test_explicitly_inactive_subject_creation_is_allowed(self):
        subject = self.create_subject(is_active=False)

        self.assertFalse(subject.is_active)

    def test_deactivation_works(self):
        subject = self.create_subject()

        subject.is_active = False
        subject.save()
        subject.refresh_from_db()

        self.assertFalse(subject.is_active)

    def test_reactivation_works(self):
        subject = self.create_subject(is_active=False)

        subject.is_active = True
        subject.save()
        subject.refresh_from_db()

        self.assertTrue(subject.is_active)

    def test_name_editing_while_active_works(self):
        subject = self.create_subject()

        subject.name = "Science"
        subject.full_clean()
        subject.save()

        self.assertEqual(subject.name, "Science")

    def test_name_editing_while_inactive_works(self):
        subject = self.create_subject(is_active=False)

        subject.name = "Science"
        subject.full_clean()
        subject.save()

        self.assertEqual(subject.name, "Science")

    def test_default_ordering_is_name_then_id(self):
        mathematics = self.create_subject()
        english = self.create_subject(name="English")
        science = self.create_subject(name="Science")

        self.assertEqual(Subject._meta.ordering, ("name", "id"))
        self.assertEqual(
            list(Subject.objects.all()),
            [english, mathematics, science],
        )

    def test_string_representation(self):
        subject = self.create_subject()

        self.assertEqual(str(subject), "Mathematics")

    def test_unused_subject_can_be_deleted(self):
        subject = self.create_subject()

        subject.delete()

        self.assertFalse(Subject.objects.filter(pk=subject.pk).exists())


class TeachingClassModelTests(TestCase):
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
        return TeachingClass(**values)

    def create_teaching_class(self, **overrides):
        teaching_class = self.make_teaching_class(**overrides)
        teaching_class.full_clean()
        teaching_class.save()
        return teaching_class

    def test_exact_field_inventory(self):
        self.assertEqual(
            [field.name for field in TeachingClass._meta.fields],
            ["id", "section", "subject", "is_active"],
        )

    def test_foreign_key_configuration(self):
        section = TeachingClass._meta.get_field("section")
        subject = TeachingClass._meta.get_field("subject")

        self.assertIs(section.remote_field.model, Section)
        self.assertIs(subject.remote_field.model, Subject)
        self.assertIs(section.remote_field.on_delete, models.PROTECT)
        self.assertIs(subject.remote_field.on_delete, models.PROTECT)
        self.assertEqual(section.remote_field.related_name, "teaching_classes")
        self.assertEqual(subject.remote_field.related_name, "teaching_classes")

    def test_is_active_defaults_to_true(self):
        teaching_class = self.create_teaching_class()

        self.assertTrue(teaching_class.is_active)

    def test_explicit_inactive_creation_is_allowed(self):
        teaching_class = self.create_teaching_class(is_active=False)

        self.assertFalse(teaching_class.is_active)

    def test_exact_labels(self):
        self.assertEqual(TeachingClass._meta.verbose_name, "Class")
        self.assertEqual(TeachingClass._meta.verbose_name_plural, "Classes")

    def test_exact_ordering(self):
        self.assertEqual(
            TeachingClass._meta.ordering,
            (
                "-section__academic_year__starts_on",
                "-section__academic_year__id",
                "section__grade_level__position",
                "section__grade_level__id",
                "section__name",
                "section__id",
                "subject__name",
                "subject__id",
                "id",
            ),
        )

    def test_string_representation(self):
        teaching_class = self.create_teaching_class()

        self.assertEqual(
            str(teaching_class),
            "2026-2027 / Grade 7 / Rizal / Mathematics",
        )

    def test_referenced_section_is_protected(self):
        teaching_class = self.create_teaching_class()

        with self.assertRaises(ProtectedError):
            teaching_class.section.delete()

    def test_referenced_subject_is_protected(self):
        teaching_class = self.create_teaching_class()

        with self.assertRaises(ProtectedError):
            teaching_class.subject.delete()

    def test_unused_teaching_class_can_be_deleted(self):
        teaching_class = self.create_teaching_class()

        teaching_class.delete()

        self.assertFalse(TeachingClass.objects.filter(pk=teaching_class.pk).exists())

    def test_model_validation_rejects_duplicate(self):
        teaching_class = self.create_teaching_class()
        duplicate = self.make_teaching_class(
            section=teaching_class.section,
            subject=teaching_class.subject,
        )

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertEqual(
            raised.exception.message_dict["subject"],
            ["A class for this section and subject already exists."],
        )

    def test_database_rejects_duplicate(self):
        teaching_class = self.create_teaching_class()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                TeachingClass.objects.create(
                    section=teaching_class.section,
                    subject=teaching_class.subject,
                )

    def test_duplicate_rejected_when_existing_class_is_inactive(self):
        teaching_class = self.create_teaching_class(is_active=False)
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)
        duplicate = self.make_teaching_class(
            section=teaching_class.section,
            subject=teaching_class.subject,
        )

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertEqual(
            raised.exception.message_dict["subject"],
            [
                "Select an active subject.",
                "A class for this section and subject already exists.",
            ],
        )

    def test_duplicate_validation_excludes_self(self):
        teaching_class = self.create_teaching_class()

        teaching_class.full_clean()

    def test_same_subject_is_allowed_in_another_section(self):
        subject = self.make_subject()
        first_section = self.make_section()
        second_section = self.make_section(
            academic_year=first_section.academic_year,
            grade_level=first_section.grade_level,
            name="Mabini",
        )
        self.create_teaching_class(section=first_section, subject=subject)

        self.make_teaching_class(section=second_section, subject=subject).full_clean()

    def test_another_subject_is_allowed_in_same_section(self):
        section = self.make_section()
        self.create_teaching_class(section=section)
        science = self.make_subject(name="Science")

        self.make_teaching_class(section=section, subject=science).full_clean()

    def test_active_parent_creation_succeeds(self):
        teaching_class = self.make_teaching_class()

        teaching_class.full_clean()

    def test_creation_rejects_inactive_subject(self):
        teaching_class = self.make_teaching_class(
            subject=self.make_subject(is_active=False),
        )

        with self.assertRaises(ValidationError) as raised:
            teaching_class.full_clean()

        self.assertEqual(raised.exception.message_dict["subject"], ["Select an active subject."])

    def test_creation_rejects_inactive_academic_year(self):
        section = self.make_section(academic_year=self.make_year(is_active=False))
        teaching_class = self.make_teaching_class(section=section)

        with self.assertRaises(ValidationError) as raised:
            teaching_class.full_clean()

        self.assertEqual(
            raised.exception.message_dict["section"],
            ["Select a section whose academic year and grade level are active."],
        )

    def test_creation_rejects_inactive_grade_level(self):
        section = self.make_section(grade_level=self.make_grade(is_active=False))
        teaching_class = self.make_teaching_class(section=section)

        with self.assertRaises(ValidationError) as raised:
            teaching_class.full_clean()

        self.assertEqual(
            raised.exception.message_dict["section"],
            ["Select a section whose academic year and grade level are active."],
        )

    def test_inactive_creation_still_requires_active_parents(self):
        teaching_class = self.make_teaching_class(
            subject=self.make_subject(is_active=False),
            is_active=False,
        )

        with self.assertRaises(ValidationError) as raised:
            teaching_class.full_clean()

        self.assertEqual(raised.exception.message_dict["subject"], ["Select an active subject."])

    def test_unchanged_inactive_references_are_retained(self):
        teaching_class = self.create_teaching_class()
        AcademicYear.objects.filter(pk=teaching_class.section.academic_year_id).update(is_active=False)
        GradeLevel.objects.filter(pk=teaching_class.section.grade_level_id).update(is_active=False)
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)

        teaching_class.full_clean()
        teaching_class.save()

    def test_deactivation_is_allowed_with_inactive_parents(self):
        teaching_class = self.create_teaching_class()
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)

        teaching_class.is_active = False
        teaching_class.full_clean()
        teaching_class.save()

        self.assertFalse(teaching_class.is_active)

    def test_reactivation_rejects_each_inactive_parent(self):
        section = self.make_section()
        cases = (
            (
                "subject",
                lambda obj: Subject.objects.filter(pk=obj.subject_id).update(
                    is_active=False,
                ),
            ),
            (
                "academic year",
                lambda obj: AcademicYear.objects.filter(
                    pk=obj.section.academic_year_id,
                ).update(is_active=False),
            ),
            (
                "grade level",
                lambda obj: GradeLevel.objects.filter(
                    pk=obj.section.grade_level_id,
                ).update(is_active=False),
            ),
        )

        for index, (label, deactivate) in enumerate(cases):
            with self.subTest(parent=label):
                subject = self.make_subject(name=f"Subject {index}")
                teaching_class = self.create_teaching_class(
                    section=section,
                    subject=subject,
                    is_active=False,
                )
                deactivate(teaching_class)
                teaching_class.is_active = True

                with self.assertRaises(ValidationError):
                    teaching_class.full_clean()

                TeachingClass.objects.filter(pk=teaching_class.pk).delete()
                if label == "subject":
                    Subject.objects.filter(pk=subject.pk).update(is_active=True)
                elif label == "academic year":
                    AcademicYear.objects.filter(
                        pk=section.academic_year_id,
                    ).update(is_active=True)
                else:
                    GradeLevel.objects.filter(pk=section.grade_level_id).update(
                        is_active=True,
                    )

    def test_identity_changes_to_active_replacements_succeed(self):
        teaching_class = self.create_teaching_class()
        AcademicYear.objects.filter(pk=teaching_class.section.academic_year_id).update(is_active=False)
        year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )
        grade = self.make_grade(name="Grade 8", position=8)
        section = self.make_section(academic_year=year, grade_level=grade, name="Mabini")
        subject = self.make_subject(name="Science")

        teaching_class.section = section
        teaching_class.subject = subject
        teaching_class.full_clean()
        teaching_class.save()

        self.assertEqual(teaching_class.section_id, section.pk)
        self.assertEqual(teaching_class.subject_id, subject.pk)

    def test_identity_changes_reject_inactive_replacements(self):
        base_section = self.make_section()
        base_subject = self.make_subject()
        cases = (
            "subject",
            "academic year",
            "grade level",
        )

        for parent in cases:
            with self.subTest(parent=parent):
                teaching_class = self.create_teaching_class(
                    section=base_section,
                    subject=base_subject,
                )
                if parent == "subject":
                    teaching_class.subject = self.make_subject(
                        name="Science",
                        is_active=False,
                    )
                elif parent == "academic year":
                    year = self.make_year(
                        name="2027-2028",
                        starts_on=date(2027, 4, 1),
                        ends_on=date(2028, 3, 31),
                        is_active=False,
                    )
                    teaching_class.section = self.make_section(
                        academic_year=year,
                        grade_level=teaching_class.section.grade_level,
                        name="Mabini",
                    )
                else:
                    grade = self.make_grade(
                        name="Grade 8",
                        position=8,
                        is_active=False,
                    )
                    teaching_class.section = self.make_section(
                        academic_year=teaching_class.section.academic_year,
                        grade_level=grade,
                        name="Mabini",
                    )

                with self.assertRaises(ValidationError):
                    teaching_class.full_clean()

                TeachingClass.objects.filter(pk=teaching_class.pk).delete()

    def test_section_change_requires_retained_subject_to_be_active(self):
        teaching_class = self.create_teaching_class()
        Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)
        section = self.make_section(
            academic_year=teaching_class.section.academic_year,
            grade_level=teaching_class.section.grade_level,
            name="Mabini",
        )
        teaching_class.section = section

        with self.assertRaises(ValidationError):
            teaching_class.full_clean()

    def test_subject_change_requires_retained_section_to_be_active(self):
        teaching_class = self.create_teaching_class()
        AcademicYear.objects.filter(pk=teaching_class.section.academic_year_id).update(is_active=False)
        teaching_class.subject = self.make_subject(name="Science")

        with self.assertRaises(ValidationError):
            teaching_class.full_clean()
