from datetime import date
from unittest.mock import Mock
from unittest.mock import patch

from django.db import IntegrityError
from django.test import TestCase

from .models import AcademicYear
from .services import activate_academic_year


class AcademicYearActivationServiceTests(TestCase):
    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
        }
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def test_missing_target_raises_does_not_exist(self):
        with self.assertRaises(AcademicYear.DoesNotExist):
            activate_academic_year(year_id=999_999)

    def test_activates_an_inactive_year_and_refreshes_result(self):
        year = self.make_year()

        result = activate_academic_year(year_id=year.pk)

        self.assertTrue(result.is_active)
        year.refresh_from_db()
        self.assertTrue(year.is_active)

    def test_deactivates_the_previous_active_year(self):
        previous = self.make_year(is_active=True)
        target = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )

        activate_academic_year(year_id=target.pk)

        previous.refresh_from_db()
        target.refresh_from_db()
        self.assertFalse(previous.is_active)
        self.assertTrue(target.is_active)

    def test_activating_the_active_target_keeps_it_active(self):
        year = self.make_year(is_active=True)

        result = activate_academic_year(year_id=year.pk)

        self.assertTrue(result.is_active)
        self.assertEqual(
            AcademicYear.objects.filter(is_active=True).count(),
            1,
        )

    def test_database_failure_rolls_back_previous_active_state(self):
        previous = self.make_year(is_active=True)
        target = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 4, 1),
            ends_on=date(2028, 3, 31),
        )

        original_filter = AcademicYear.objects.filter

        def filter_side_effect(*args, **kwargs):
            queryset = original_filter(*args, **kwargs)
            if kwargs == {"pk": target.pk}:
                queryset.update = Mock(
                    side_effect=IntegrityError("forced target activation failure"),
                )
            return queryset

        with patch(
            "academics.services.AcademicYear.objects.filter",
            side_effect=filter_side_effect,
        ):
            with self.assertRaises(IntegrityError):
                activate_academic_year(year_id=target.pk)

        previous.refresh_from_db()
        target.refresh_from_db()
        self.assertTrue(previous.is_active)
        self.assertFalse(target.is_active)
        self.assertEqual(
            AcademicYear.objects.filter(is_active=True).count(),
            1,
        )

    def test_integrity_error_is_not_swallowed(self):
        year = self.make_year()

        with patch(
            "academics.services.AcademicYear.objects.filter",
            side_effect=IntegrityError("forced failure"),
        ):
            with self.assertRaises(IntegrityError):
                activate_academic_year(year_id=year.pk)
