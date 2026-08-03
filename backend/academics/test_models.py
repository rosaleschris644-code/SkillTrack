from datetime import date
from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db.models.deletion import ProtectedError
from django.db import IntegrityError
from django.db import models
from django.db import transaction
from django.test import TestCase

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment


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

    def test_full_clean_rejects_direct_self_parent(self):
        subject = self.create_subject()
        subject.parent_subject_id = subject.pk

        with self.assertRaises(ValidationError) as raised:
            subject.full_clean()

        self.assertEqual(
            raised.exception.message_dict["parent_subject"],
            ["A subject cannot be its own parent."],
        )

    def test_database_rejects_direct_self_parent(self):
        subject = self.create_subject()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Subject.objects.filter(pk=subject.pk).update(
                    parent_subject_id=subject.pk,
                )

    def test_child_subject_can_reference_parent(self):
        parent = self.create_subject(name="MAPEH")
        child = self.make_subject(name="Music and Arts", parent_subject=parent)

        child.full_clean()
        child.save()
        child.refresh_from_db()

        self.assertEqual(child.parent_subject_id, parent.pk)
        self.assertIn(child, parent.components.all())

    def test_deleting_parent_subject_with_components_is_protected(self):
        parent = self.create_subject(name="MAPEH")
        self.create_subject(name="Music and Arts", parent_subject=parent)

        with self.assertRaises(ProtectedError):
            parent.delete()


class SkillModelTests(TestCase):
    def make_skill(self, **overrides):
        values = {"name": "Fractions"}
        values.update(overrides)
        return Skill(**values)

    def create_skill(self, **overrides):
        skill = self.make_skill(**overrides)
        skill.full_clean()
        skill.save()
        return skill

    def test_exact_field_inventory(self):
        self.assertEqual(
            [field.name for field in Skill._meta.fields],
            ["id", "name", "is_active"],
        )
        self.assertEqual(Skill._meta.get_field("name").max_length, 100)
        self.assertTrue(Skill._meta.get_field("is_active").default)

    def test_save_trims_name(self):
        skill = self.make_skill(name="  Fractions  ")

        skill.save()

        self.assertEqual(skill.name, "Fractions")

    def test_full_clean_rejects_whitespace_only_name(self):
        skill = self.make_skill(name="   ")

        with self.assertRaises(ValidationError) as raised:
            skill.full_clean()

        self.assertEqual(
            raised.exception.message_dict["name"],
            ["Enter a skill name."],
        )

    def test_full_clean_rejects_case_insensitive_duplicate(self):
        self.create_skill()
        duplicate = self.make_skill(name="fractions")

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertEqual(
            raised.exception.message_dict["name"],
            ["A skill with this name already exists."],
        )

    def test_database_rejects_case_insensitive_duplicate(self):
        Skill.objects.create(name="Fractions")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Skill.objects.create(name="fractions")

        self.assertEqual(Skill.objects.count(), 1)

    def test_update_excludes_same_skill_from_duplicate_validation(self):
        skill = self.create_skill()

        skill.name = "Fractions"
        skill.full_clean()

    def test_database_rejects_direct_whitespace_padded_storage(self):
        skill = self.create_skill()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                Skill.objects.filter(pk=skill.pk).update(name=" Fractions ")

        skill.refresh_from_db()
        self.assertEqual(skill.name, "Fractions")

    def test_is_active_defaults_to_true(self):
        skill = self.create_skill()

        self.assertTrue(skill.is_active)

    def test_explicitly_inactive_skill_creation_is_allowed(self):
        skill = self.create_skill(is_active=False)

        self.assertFalse(skill.is_active)

    def test_deactivation_and_reactivation_work(self):
        skill = self.create_skill()

        skill.is_active = False
        skill.save()
        skill.refresh_from_db()
        self.assertFalse(skill.is_active)

        skill.is_active = True
        skill.save()
        skill.refresh_from_db()
        self.assertTrue(skill.is_active)

    def test_name_editing_while_inactive_works(self):
        skill = self.create_skill(is_active=False)

        skill.name = "Decimals"
        skill.full_clean()
        skill.save()

        self.assertEqual(skill.name, "Decimals")

    def test_default_ordering_is_name_then_id(self):
        fractions = self.create_skill()
        algebra = self.create_skill(name="Algebra")
        rounding = self.create_skill(name="Rounding")

        self.assertEqual(Skill._meta.ordering, ("name", "id"))
        self.assertEqual(
            list(Skill.objects.all()),
            [algebra, fractions, rounding],
        )

    def test_string_representation(self):
        skill = self.create_skill()

        self.assertEqual(str(skill), "Fractions")

    def test_unused_skill_can_be_deleted(self):
        skill = self.create_skill()

        skill.delete()

        self.assertFalse(Skill.objects.filter(pk=skill.pk).exists())

    def test_skill_remains_valid_with_no_curriculum_subjects(self):
        skill = self.create_skill()

        skill.full_clean()

        self.assertEqual(skill.curriculum_subjects.count(), 0)

    def test_skill_can_link_multiple_curriculum_subjects(self):
        skill = self.create_skill()
        framework = CurriculumFramework.objects.create(
            code="K12", name="Revised K-12",
        )
        grade = GradeLevel.objects.create(name="Grade 7", position=7)
        mathematics = Subject.objects.create(name="Mathematics")
        english = Subject.objects.create(name="English")
        math_offering = CurriculumSubject.objects.create(
            framework=framework, subject=mathematics, grade_level=grade,
        )
        english_offering = CurriculumSubject.objects.create(
            framework=framework, subject=english, grade_level=grade,
        )

        skill.curriculum_subjects.set([math_offering, english_offering])

        self.assertEqual(skill.curriculum_subjects.count(), 2)
        self.assertIn(skill, math_offering.skills.all())
        self.assertIn(skill, english_offering.skills.all())


class CurriculumFrameworkModelTests(TestCase):
    def make_framework(self, **overrides):
        values = {"code": "K12", "name": "Revised K-12"}
        values.update(overrides)
        return CurriculumFramework(**values)

    def create_framework(self, **overrides):
        framework = self.make_framework(**overrides)
        framework.full_clean()
        framework.save()
        return framework

    def test_save_trims_code_and_name(self):
        framework = self.make_framework(code="  K12  ", name="  Revised K-12  ")

        framework.save()

        self.assertEqual(framework.code, "K12")
        self.assertEqual(framework.name, "Revised K-12")

    def test_full_clean_rejects_whitespace_only_code(self):
        framework = self.make_framework(code="   ")

        with self.assertRaises(ValidationError) as raised:
            framework.full_clean()

        self.assertIn("code", raised.exception.message_dict)

    def test_full_clean_rejects_case_insensitive_duplicate_code(self):
        self.create_framework()
        duplicate = self.make_framework(code="k12", name="Another K-12 label")

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertEqual(
            raised.exception.message_dict["code"],
            ["A curriculum framework with this code already exists."],
        )

    def test_database_rejects_case_insensitive_duplicate_code(self):
        CurriculumFramework.objects.create(code="K12", name="Revised K-12")

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CurriculumFramework.objects.create(
                    code="k12", name="Another K-12 label",
                )

    def test_is_deped_standard_and_is_active_default(self):
        framework = self.create_framework()

        self.assertFalse(framework.is_deped_standard)
        self.assertTrue(framework.is_active)

    def test_string_representation(self):
        framework = self.create_framework()

        self.assertEqual(str(framework), "Revised K-12")

    def test_unused_framework_can_be_deleted(self):
        framework = self.create_framework()

        framework.delete()

        self.assertFalse(
            CurriculumFramework.objects.filter(pk=framework.pk).exists(),
        )


class CurriculumSubjectModelTests(TestCase):
    def make_framework(self, **overrides):
        values = {"code": "K12", "name": "Revised K-12"}
        values.update(overrides)
        return CurriculumFramework.objects.create(**values)

    def make_grade(self, **overrides):
        values = {"name": "Grade 7", "position": 7}
        values.update(overrides)
        return GradeLevel.objects.create(**values)

    def make_subject(self, **overrides):
        values = {"name": "Mathematics"}
        values.update(overrides)
        return Subject.objects.create(**values)

    def make_curriculum_subject(self, **overrides):
        framework = overrides.pop("framework", None) or self.make_framework()
        subject = overrides.pop("subject", None) or self.make_subject()
        grade_level = overrides.pop("grade_level", None) or self.make_grade()
        values = {
            "framework": framework,
            "subject": subject,
            "grade_level": grade_level,
        }
        values.update(overrides)
        return CurriculumSubject(**values)

    def create_curriculum_subject(self, **overrides):
        curriculum_subject = self.make_curriculum_subject(**overrides)
        curriculum_subject.full_clean()
        curriculum_subject.save()
        return curriculum_subject

    def test_full_clean_rejects_duplicate_combination(self):
        existing = self.create_curriculum_subject()
        duplicate = self.make_curriculum_subject(
            framework=existing.framework,
            subject=existing.subject,
            grade_level=existing.grade_level,
        )

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertIn("__all__", raised.exception.message_dict)

    def test_database_rejects_duplicate_combination(self):
        existing = self.create_curriculum_subject()

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CurriculumSubject.objects.create(
                    framework=existing.framework,
                    subject=existing.subject,
                    grade_level=existing.grade_level,
                )

    def test_same_subject_allowed_in_another_grade_level(self):
        existing = self.create_curriculum_subject()
        other_grade = self.make_grade(name="Grade 8", position=8)

        other = self.make_curriculum_subject(
            framework=existing.framework,
            subject=existing.subject,
            grade_level=other_grade,
        )

        other.full_clean()

    def test_is_active_defaults_to_true(self):
        curriculum_subject = self.create_curriculum_subject()

        self.assertTrue(curriculum_subject.is_active)

    def test_string_representation(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        curriculum_subject = self.create_curriculum_subject(
            framework=framework, subject=subject, grade_level=grade,
        )

        self.assertEqual(
            str(curriculum_subject),
            f"{framework} / {subject} / {grade}",
        )

    def test_unused_curriculum_subject_can_be_deleted(self):
        curriculum_subject = self.create_curriculum_subject()

        curriculum_subject.delete()

        self.assertFalse(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists(),
        )

    def test_deleting_referenced_framework_is_protected(self):
        curriculum_subject = self.create_curriculum_subject()

        with self.assertRaises(ProtectedError):
            curriculum_subject.framework.delete()

    def test_deleting_referenced_subject_is_protected(self):
        curriculum_subject = self.create_curriculum_subject()

        with self.assertRaises(ProtectedError):
            curriculum_subject.subject.delete()

    def test_deleting_referenced_grade_level_is_protected(self):
        curriculum_subject = self.create_curriculum_subject()

        with self.assertRaises(ProtectedError):
            curriculum_subject.grade_level.delete()

    def test_no_metadata_remains_valid(self):
        curriculum_subject = self.make_curriculum_subject()

        curriculum_subject.full_clean()
        curriculum_subject.save()

        self.assertIsNone(curriculum_subject.course_type)
        self.assertIsNone(curriculum_subject.track)
        self.assertEqual(curriculum_subject.cluster, "")

    def test_core_with_no_track_and_blank_cluster_is_valid(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.CORE,
        )

        curriculum_subject.full_clean()
        curriculum_subject.save()

        self.assertEqual(curriculum_subject.course_type, "CORE")
        self.assertIsNone(curriculum_subject.track)
        self.assertEqual(curriculum_subject.cluster, "")

    def test_academic_elective_with_academic_track_and_cluster_is_valid(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="Business and Entrepreneurship",
        )

        curriculum_subject.full_clean()
        curriculum_subject.save()

        self.assertEqual(curriculum_subject.course_type, "ACADEMIC_ELECTIVE")
        self.assertEqual(curriculum_subject.track, "ACADEMIC")
        self.assertEqual(curriculum_subject.cluster, "Business and Entrepreneurship")

    def test_tech_pro_elective_with_tech_pro_track_and_cluster_is_valid(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
            cluster="Industrial Technologies",
        )

        curriculum_subject.full_clean()
        curriculum_subject.save()

        self.assertEqual(curriculum_subject.course_type, "TECH_PRO_ELECTIVE")
        self.assertEqual(curriculum_subject.track, "TECH_PRO")
        self.assertEqual(curriculum_subject.cluster, "Industrial Technologies")

    def test_save_trims_cluster_whitespace(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="  Business and Entrepreneurship  ",
        )

        curriculum_subject.save()

        self.assertEqual(curriculum_subject.cluster, "Business and Entrepreneurship")

    def test_full_clean_rejects_null_course_type_with_track(self):
        curriculum_subject = self.make_curriculum_subject(
            track=CurriculumSubject.Track.ACADEMIC,
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("track", raised.exception.message_dict)

    def test_full_clean_rejects_null_course_type_with_cluster(self):
        curriculum_subject = self.make_curriculum_subject(
            cluster="Business and Entrepreneurship",
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("cluster", raised.exception.message_dict)

    def test_full_clean_rejects_core_with_track(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.CORE,
            track=CurriculumSubject.Track.ACADEMIC,
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("track", raised.exception.message_dict)

    def test_full_clean_rejects_core_with_cluster(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.CORE,
            cluster="Business and Entrepreneurship",
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("cluster", raised.exception.message_dict)

    def test_full_clean_rejects_academic_elective_with_tech_pro_track(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
            cluster="Business and Entrepreneurship",
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("track", raised.exception.message_dict)

    def test_full_clean_rejects_academic_elective_with_blank_cluster(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("cluster", raised.exception.message_dict)

    def test_full_clean_rejects_academic_elective_with_whitespace_only_cluster(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="   ",
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("cluster", raised.exception.message_dict)

    def test_full_clean_rejects_tech_pro_elective_with_academic_track(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="Industrial Technologies",
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("track", raised.exception.message_dict)

    def test_full_clean_rejects_tech_pro_elective_with_blank_cluster(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
        )

        with self.assertRaises(ValidationError) as raised:
            curriculum_subject.full_clean()

        self.assertIn("cluster", raised.exception.message_dict)

    def test_database_rejects_whitespace_only_academic_elective_cluster_when_bypassed(self):
        curriculum_subject = self.create_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="Business and Entrepreneurship",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CurriculumSubject.objects.filter(pk=curriculum_subject.pk).update(
                    cluster="   ",
                )

    def test_database_rejects_whitespace_only_tech_pro_elective_cluster_when_bypassed(self):
        curriculum_subject = self.create_curriculum_subject(
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
            cluster="Industrial Technologies",
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                CurriculumSubject.objects.filter(pk=curriculum_subject.pk).update(
                    cluster="   ",
                )

    def test_database_rejects_invalid_metadata_state_when_validation_bypassed(self):
        cases = (
            {"track": "ACADEMIC"},
            {"cluster": "Business and Entrepreneurship"},
            {"cluster": "   "},
            {"course_type": "CORE", "track": "ACADEMIC"},
            {"course_type": "CORE", "cluster": "Business and Entrepreneurship"},
            {
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "TECH_PRO",
                "cluster": "Business and Entrepreneurship",
            },
            {"course_type": "ACADEMIC_ELECTIVE", "track": "ACADEMIC"},
            {
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "   ",
            },
            {
                "course_type": "TECH_PRO_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "Industrial Technologies",
            },
            {"course_type": "TECH_PRO_ELECTIVE", "track": "TECH_PRO"},
            {
                "course_type": "TECH_PRO_ELECTIVE",
                "track": "TECH_PRO",
                "cluster": "   ",
            },
        )

        framework = self.make_framework()
        grade_level = self.make_grade()

        for index, overrides in enumerate(cases):
            with self.subTest(overrides=overrides):
                curriculum_subject = self.create_curriculum_subject(
                    framework=framework,
                    grade_level=grade_level,
                    subject=self.make_subject(name=f"Bypassed Subject {index}"),
                )

                with self.assertRaises(IntegrityError):
                    with transaction.atomic():
                        CurriculumSubject.objects.filter(
                            pk=curriculum_subject.pk,
                        ).update(**overrides)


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


TEACHER_ELIGIBILITY_MESSAGE = "Select an active teacher."
CLASS_ELIGIBILITY_MESSAGE = (
    "Select an active class whose subject, academic year, and grade level are active."
)
PRIMARY_OVERLAP_MESSAGE = (
    "A primary teacher assignment already covers this class on the selected dates."
)
TEACHER_OVERLAP_MESSAGE = (
    "This teacher already has an overlapping assignment for this class."
)
UNCOVERED_CO_TEACHER_MESSAGE = (
    "Every co-teacher assignment date must be covered by a primary teacher "
    "assignment for this class."
)
CHANGE_UNCOVERS_CO_TEACHER_MESSAGE = (
    "This change would leave a co-teacher assignment without primary-teacher coverage."
)


class TeacherClassAssignmentModelTests(TestCase):
    def make_year(self, **overrides):
        values = {"name": "2026-2027", "starts_on": date(2026, 6, 1), "ends_on": date(2027, 3, 31), "is_active": True}
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def make_class(self, **overrides):
        year = overrides.pop("year", None) or AcademicYear.objects.first() or self.make_year()
        grade = GradeLevel.objects.first() or GradeLevel.objects.create(name="Grade 7", position=7, is_active=True)
        section = Section.objects.create(academic_year=year, grade_level=grade, name=f"Section {Section.objects.count() + 1}")
        subject = Subject.objects.create(name=f"Subject {Subject.objects.count() + 1}", is_active=True)
        values = {"section": section, "subject": subject, "is_active": True}
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def make_teacher(self, **overrides):
        values = {"username": f"teacher-{get_user_model().objects.count()}", "role": get_user_model().Role.TEACHER, "is_active": True}
        values.update(overrides)
        return get_user_model().objects.create_user(password="test-password", **values)

    def make_assignment(self, **overrides):
        teaching_class = overrides.pop("teaching_class", None) or self.make_class()
        teacher = overrides.pop("teacher", None) or self.make_teacher()
        values = {"teaching_class": teaching_class, "teacher": teacher, "role": TeacherClassAssignment.Role.PRIMARY, "start_date": date(2026, 6, 1)}
        values.update(overrides)
        return TeacherClassAssignment(**values)

    def create_assignment(self, **overrides):
        assignment = self.make_assignment(**overrides); assignment.full_clean(); assignment.save(); return assignment

    def test_exact_field_inventory(self): self.assertEqual([field.name for field in TeacherClassAssignment._meta.fields], ["id", "teaching_class", "teacher", "role", "start_date", "end_date"])
    def test_relation_targets_related_names_and_protect(self):
        teaching_class_field = TeacherClassAssignment._meta.get_field("teaching_class")
        teacher_field = TeacherClassAssignment._meta.get_field("teacher")
        self.assertEqual(teaching_class_field.remote_field.related_name, "teacher_assignments")
        self.assertEqual(teacher_field.remote_field.related_name, "teaching_class_assignments")
        self.assertEqual(teaching_class_field.remote_field.on_delete.__name__, "PROTECT")
        self.assertEqual(teacher_field.remote_field.on_delete.__name__, "PROTECT")
    def test_role_choices_and_no_default(self): self.assertEqual(TeacherClassAssignment.Role.values, ["PRIMARY", "CO_TEACHER"]); self.assertIs(TeacherClassAssignment._meta.get_field("role").default, models.NOT_PROVIDED)
    def test_date_field_requirements(self):
        start_date = TeacherClassAssignment._meta.get_field("start_date")
        end_date = TeacherClassAssignment._meta.get_field("end_date")
        self.assertFalse(start_date.blank)
        self.assertFalse(start_date.null)
        self.assertTrue(end_date.blank)
        self.assertTrue(end_date.null)
    def test_labels_and_ordering(self): self.assertEqual(TeacherClassAssignment._meta.verbose_name, "Teacher class assignment"); self.assertEqual(TeacherClassAssignment._meta.ordering[-5:], ("-role", "teacher__last_name", "teacher__first_name", "teacher__username", "id"))
    def test_teacher_display_and_string_representation(self):
        named = self.make_assignment(teacher=self.make_teacher(first_name=" Maria ", last_name=" Santos "))
        self.assertEqual(named.teacher_display_name(), "Maria Santos")
        anonymous = self.make_assignment()
        self.assertEqual(anonymous.teacher_display_name(), anonymous.teacher.username)
        self.assertIn("Primary Teacher", str(anonymous))
        self.assertIn(str(anonymous.teaching_class), str(anonymous))
    def test_effective_end_date_resolution(self):
        self.assertEqual(self.make_assignment(end_date=date(2026, 6, 2)).effective_end_date, date(2026, 6, 2))
        self.assertEqual(self.make_assignment().effective_end_date, date(2027, 3, 31))
    def test_status_is_deterministic(self): assignment = self.make_assignment(start_date=date(2026, 6, 2), end_date=date(2026, 6, 2)); self.assertEqual(assignment.status_on(date(2026, 6, 1)), "UPCOMING"); self.assertEqual(assignment.status_on(date(2026, 6, 2)), "CURRENT"); self.assertEqual(assignment.status_on(date(2026, 6, 3)), "ENDED")
    def test_blank_end_becomes_ended_after_year(self): self.assertEqual(self.make_assignment().status_on(date(2027, 4, 1)), "ENDED")
    def test_one_day_assignment_is_valid(self): self.make_assignment(end_date=date(2026, 6, 1)).full_clean()
    def test_end_before_start_is_rejected(self):
        with self.assertRaises(ValidationError): self.make_assignment(end_date=date(2026, 5, 31)).full_clean()
    def test_start_outside_academic_year_is_rejected(self):
        with self.assertRaises(ValidationError): self.make_assignment(start_date=date(2026, 5, 31)).full_clean()
    def test_end_outside_academic_year_is_rejected(self):
        with self.assertRaises(ValidationError): self.make_assignment(end_date=date(2027, 4, 1)).full_clean()
    def test_active_teacher_is_eligible(self):
        self.make_assignment().full_clean()
        missing_class = self.make_assignment()
        missing_class.teaching_class = None
        with self.assertRaises(ValidationError) as raised:
            missing_class.full_clean()
        # A missing class must not be reported as an ineligible teacher.
        self.assertNotIn("teacher", raised.exception.message_dict)
        self.assertNotIn(
            TEACHER_ELIGIBILITY_MESSAGE,
            raised.exception.message_dict.get("teaching_class", []),
        )
    def test_inactive_teacher_is_rejected(self):
        invalid = self.make_assignment(teacher=self.make_teacher(is_active=False))
        with self.assertRaises(ValidationError) as raised:
            invalid.full_clean()
        self.assertEqual(raised.exception.message_dict["teacher"], [TEACHER_ELIGIBILITY_MESSAGE])
        invalid.teacher = None
        with self.assertRaises(ValidationError) as missing_teacher:
            invalid.full_clean()
        # A missing teacher must not be reported as an ineligible class.
        self.assertNotIn("teaching_class", missing_teacher.exception.message_dict)
        self.assertNotIn(
            CLASS_ELIGIBILITY_MESSAGE,
            missing_teacher.exception.message_dict.get("teacher", []),
        )
    def test_non_teacher_is_rejected(self):
        with self.assertRaises(ValidationError): self.make_assignment(teacher=self.make_teacher(role=get_user_model().Role.ADMIN)).full_clean()
    def test_inactive_class_is_rejected(self):
        with self.assertRaises(ValidationError): self.make_assignment(teaching_class=self.make_class(is_active=False)).full_clean()
    def test_inactive_subject_is_rejected(self):
        teaching_class = self.make_class(); Subject.objects.filter(pk=teaching_class.subject_id).update(is_active=False)
        with self.assertRaises(ValidationError): self.make_assignment(teaching_class=teaching_class).full_clean()
    def test_inactive_academic_year_is_rejected(self):
        teaching_class = self.make_class(); AcademicYear.objects.filter(pk=teaching_class.section.academic_year_id).update(is_active=False)
        with self.assertRaises(ValidationError): self.make_assignment(teaching_class=teaching_class).full_clean()
    def test_inactive_grade_is_rejected(self):
        teaching_class = self.make_class(); GradeLevel.objects.filter(pk=teaching_class.section.grade_level_id).update(is_active=False)
        with self.assertRaises(ValidationError): self.make_assignment(teaching_class=teaching_class).full_clean()
    def test_multiple_classes_for_teacher_are_allowed(self): teacher = self.make_teacher(); self.create_assignment(teacher=teacher); self.make_assignment(teacher=teacher, teaching_class=self.make_class()).full_clean()
    def test_multiple_co_teachers_are_allowed(self): primary = self.create_assignment(); self.make_assignment(teaching_class=primary.teaching_class, role=TeacherClassAssignment.Role.CO_TEACHER).full_clean(); self.make_assignment(teaching_class=primary.teaching_class, role=TeacherClassAssignment.Role.CO_TEACHER, teacher=self.make_teacher()).full_clean()
    def test_primary_overlap_is_rejected(self):
        primary = self.create_assignment()
        candidate = self.make_assignment(teaching_class=primary.teaching_class, teacher=self.make_teacher())
        with self.assertRaises(ValidationError) as raised:
            candidate.full_clean()
        self.assertEqual(raised.exception.message_dict["teaching_class"], [PRIMARY_OVERLAP_MESSAGE])
    def test_same_teacher_cross_role_overlap_is_rejected(self):
        primary = self.create_assignment()
        candidate = self.make_assignment(teaching_class=primary.teaching_class, teacher=primary.teacher, role=TeacherClassAssignment.Role.CO_TEACHER)
        with self.assertRaises(ValidationError) as raised:
            candidate.full_clean()
        self.assertEqual(raised.exception.message_dict["teacher"], [TEACHER_OVERLAP_MESSAGE])
    def test_non_overlapping_teacher_return_is_allowed(self): primary = self.create_assignment(end_date=date(2026, 6, 1)); self.make_assignment(teaching_class=primary.teaching_class, teacher=primary.teacher, start_date=date(2026, 6, 2)).full_clean()

    def test_co_teacher_coverage_and_gap_rules(self):
        """A single uncovered calendar day must reject a spanning co-teacher."""
        first = self.create_assignment(end_date=date(2026, 6, 2))
        teaching_class = first.teaching_class
        second = self.create_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            start_date=date(2026, 6, 4),
        )

        # Two valid, non-overlapping primaries leaving exactly one bare day: June 3.
        self.assertEqual(second.start_date - first.end_date, timedelta(days=2))
        self.assertFalse(
            TeacherClassAssignment.objects.filter(
                teaching_class=teaching_class,
                role=TeacherClassAssignment.Role.PRIMARY,
                start_date__lte=date(2026, 6, 3),
                end_date__gte=date(2026, 6, 3),
            ).exists()
        )

        spanning = self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
            start_date=date(2026, 6, 2),
            end_date=date(2026, 6, 4),
        )
        with self.assertRaises(ValidationError) as raised:
            spanning.full_clean()
        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [UNCOVERED_CO_TEACHER_MESSAGE],
        )
        self.assertNotIn("teacher", raised.exception.message_dict)

        # The same co-teacher confined to a covered stretch is accepted.
        self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
            start_date=date(2026, 6, 4),
            end_date=date(2026, 6, 10),
        ).full_clean()

    def test_adjacent_primary_ranges_cover_co_teacher(self):
        """Inclusive ranges ending June 2 and starting June 3 are continuous."""
        first = self.create_assignment(end_date=date(2026, 6, 2))
        teaching_class = first.teaching_class
        self.create_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            start_date=date(2026, 6, 3),
        )

        self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
            start_date=date(2026, 6, 1),
            end_date=date(2026, 6, 10),
        ).full_clean()
        self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
            start_date=date(2026, 6, 2),
            end_date=date(2026, 6, 3),
        ).full_clean()

    def test_primary_edit_and_delete_preserve_coverage(self):
        primary = self.create_assignment()
        co = self.create_assignment(teaching_class=primary.teaching_class, role=TeacherClassAssignment.Role.CO_TEACHER, teacher=self.make_teacher())
        replacement = self.make_class()
        primary.teaching_class = replacement
        with self.assertRaises(ValidationError) as raised:
            primary.full_clean()
        self.assertEqual(raised.exception.message_dict["teaching_class"], [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE])

        primary.refresh_from_db()
        with self.assertRaises(ValidationError) as deleted:
            primary.delete()
        self.assertEqual(deleted.exception.message_dict["teaching_class"], [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE])

        self.assertTrue(TeacherClassAssignment.objects.filter(pk=co.pk).exists())
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=primary.pk).exists())
        self.assertFalse(TeacherClassAssignment.objects.filter(teaching_class=replacement).exists())

    def test_primary_move_is_allowed_when_remaining_primary_covers_co_teacher(self):
        leaving = self.create_assignment(end_date=date(2026, 6, 30))
        teaching_class = leaving.teaching_class
        staying = self.create_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            start_date=date(2026, 7, 1),
        )
        co = self.create_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
            start_date=date(2026, 7, 1),
        )

        # The co-teacher period is covered by the primary that stays behind.
        leaving.teaching_class = self.make_class()
        leaving.full_clean()

        staying.refresh_from_db()
        co.refresh_from_db()
        self.assertEqual(staying.teaching_class_id, teaching_class.pk)
        self.assertEqual(co.teaching_class_id, teaching_class.pk)

    def test_primary_to_co_teacher_correction_validates_projected_state(self):
        primary = self.create_assignment()
        self.create_assignment(
            teaching_class=primary.teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )

        primary.role = TeacherClassAssignment.Role.CO_TEACHER
        with self.assertRaises(ValidationError) as raised:
            primary.full_clean()

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE],
        )
        primary.refresh_from_db()
        self.assertEqual(primary.role, TeacherClassAssignment.Role.PRIMARY)

    def test_co_teacher_to_primary_correction_detects_projected_overlap(self):
        primary = self.create_assignment()
        co = self.create_assignment(
            teaching_class=primary.teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )

        co.role = TeacherClassAssignment.Role.PRIMARY
        with self.assertRaises(ValidationError) as raised:
            co.full_clean()

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [PRIMARY_OVERLAP_MESSAGE],
        )
        co.refresh_from_db()
        self.assertEqual(co.role, TeacherClassAssignment.Role.CO_TEACHER)

    def test_candidate_is_projected_exactly_once(self):
        primary = self.create_assignment()
        teaching_class = primary.teaching_class
        co = self.create_assignment(
            teaching_class=teaching_class,
            teacher=self.make_teacher(),
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )

        # A duplicated candidate would collide with itself on both checks below.
        primary.end_date = date(2027, 3, 31)
        primary.full_clean()
        co.start_date = date(2026, 6, 1)
        co.full_clean()

        # The same checks still fire for a genuinely conflicting second row.
        conflicting = self.make_assignment(
            teaching_class=teaching_class,
            teacher=co.teacher,
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )
        with self.assertRaises(ValidationError) as raised:
            conflicting.full_clean()
        self.assertEqual(raised.exception.message_dict["teacher"], [TEACHER_OVERLAP_MESSAGE])
        self.assertEqual(
            TeacherClassAssignment.objects.filter(teaching_class=teaching_class).count(),
            2,
        )
    def test_ended_historical_correction_can_retain_inactive_references(self): assignment = self.create_assignment(end_date=date(2026, 6, 1)); get_user_model().objects.filter(pk=assignment.teacher_id).update(is_active=False); assignment.start_date = date(2026, 6, 1); assignment.full_clean()
    def test_operational_correction_with_inactive_references_is_rejected(self): assignment = self.create_assignment(end_date=date(2026, 6, 1)); get_user_model().objects.filter(pk=assignment.teacher_id).update(is_active=False); assignment.end_date = None; self.assertRaises(ValidationError, assignment.full_clean)
