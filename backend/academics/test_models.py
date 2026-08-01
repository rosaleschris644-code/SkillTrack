from datetime import date

from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.test import TestCase

from .models import AcademicYear
from .models import GradeLevel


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
