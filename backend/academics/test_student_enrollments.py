from datetime import date
from unittest.mock import patch

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import connection
from django.db import transaction
from django.test import RequestFactory
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from . import services
from .admin import StudentEnrollmentAdmin
from .admin import StudentEnrollmentAdminForm
from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import StudentEnrollment
from .services import create_student_enrollment
from .services import lock_student_enrollment_scope
from .services import update_student_enrollment


OVERLAP_MESSAGE = (
    "This student already has an enrollment covering the selected dates "
    "in this academic year."
)


class StudentEnrollmentFixtureMixin:
    def setUp(self):
        super().setUp()
        self.user_model = get_user_model()
        self.year = AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
            is_active=True,
        )
        self.grade = GradeLevel.objects.create(
            name="Grade 7",
            position=7,
            is_active=True,
        )
        self.section = Section.objects.create(
            academic_year=self.year,
            grade_level=self.grade,
            name="Rizal",
        )
        self.other_section = Section.objects.create(
            academic_year=self.year,
            grade_level=self.grade,
            name="Mabini",
        )
        self.student = self.make_user("student", self.user_model.Role.STUDENT)

    def make_user(self, username, role, **overrides):
        values = {
            "username": username,
            "password": "test-password",
            "role": role,
        }
        values.update(overrides)
        return self.user_model.objects.create_user(**values)

    def values(self, **overrides):
        values = {
            "student": self.student,
            "section": self.section,
            "start_date": date(2026, 6, 1),
            "end_date": None,
        }
        values.update(overrides)
        return values

    def make_enrollment(self, **overrides):
        return StudentEnrollment(**self.values(**overrides))


class StudentEnrollmentModelTests(StudentEnrollmentFixtureMixin, TestCase):
    def assert_field_error(self, enrollment, field_name, message=None):
        with self.assertRaises(ValidationError) as raised:
            enrollment.full_clean()
        self.assertIn(field_name, raised.exception.message_dict)
        if message is not None:
            self.assertIn(message, raised.exception.message_dict[field_name])

    def test_field_contract_relationships_and_constraint_metadata(self):
        self.assertEqual(
            [field.name for field in StudentEnrollment._meta.fields],
            ["id", "student", "section", "start_date", "end_date"],
        )
        self.assertEqual(
            StudentEnrollment._meta.get_field("student").remote_field.on_delete.__name__,
            "PROTECT",
        )
        self.assertEqual(
            StudentEnrollment._meta.get_field("section").remote_field.on_delete.__name__,
            "PROTECT",
        )
        self.assertEqual(
            StudentEnrollment._meta.constraints[0].name,
            "academics_student_enrollment_end_not_before_start",
        )

    def test_effective_end_date_uses_explicit_end_or_academic_year_end(self):
        explicit = self.make_enrollment(end_date=date(2026, 8, 15))
        open_ended = self.make_enrollment()

        self.assertEqual(explicit.effective_end_date, date(2026, 8, 15))
        self.assertEqual(open_ended.effective_end_date, self.year.ends_on)

    def test_status_values_are_derived_from_inclusive_dates(self):
        enrollment = self.make_enrollment(
            start_date=date(2026, 7, 1),
            end_date=date(2026, 8, 15),
        )

        self.assertEqual(
            enrollment.status_on(date(2026, 6, 30)),
            StudentEnrollment.Status.UPCOMING,
        )
        self.assertEqual(
            enrollment.status_on(date(2026, 7, 1)),
            StudentEnrollment.Status.CURRENT,
        )
        self.assertEqual(
            enrollment.status_on(date(2026, 8, 15)),
            StudentEnrollment.Status.CURRENT,
        )
        self.assertEqual(
            enrollment.status_on(date(2026, 8, 16)),
            StudentEnrollment.Status.ENDED,
        )

    def test_new_enrollment_rejects_non_student_and_inactive_student(self):
        teacher = self.make_user("teacher", self.user_model.Role.TEACHER)
        inactive = self.make_user(
            "inactive-student",
            self.user_model.Role.STUDENT,
            is_active=False,
        )

        self.assert_field_error(
            self.make_enrollment(student=teacher),
            "student",
            "Select an active student.",
        )
        self.assert_field_error(
            self.make_enrollment(student=inactive),
            "student",
            "Select an active student.",
        )

    def test_new_enrollment_rejects_inactive_academic_year_or_grade_level(self):
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        self.assert_field_error(
            self.make_enrollment(),
            "section",
            "Select a section whose academic year and grade level are active.",
        )

        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=True)
        GradeLevel.objects.filter(pk=self.grade.pk).update(is_active=False)
        self.assert_field_error(
            self.make_enrollment(),
            "section",
            "Select a section whose academic year and grade level are active.",
        )

    def test_valid_operational_student_and_section_are_accepted(self):
        enrollment = self.make_enrollment()

        enrollment.full_clean()
        enrollment.save()

        self.assertIsNotNone(enrollment.pk)
        self.assertIsNone(enrollment.end_date)

    def test_start_date_is_required_and_must_be_within_academic_year(self):
        self.assert_field_error(self.make_enrollment(start_date=None), "start_date")
        self.assert_field_error(
            self.make_enrollment(start_date=date(2026, 5, 31)),
            "start_date",
            "The start date must be within the section academic year.",
        )
        self.assert_field_error(
            self.make_enrollment(start_date=date(2027, 4, 1)),
            "start_date",
            "The start date must be within the section academic year.",
        )

    def test_end_date_must_follow_start_and_stay_within_academic_year(self):
        self.assert_field_error(
            self.make_enrollment(
                start_date=date(2026, 6, 2),
                end_date=date(2026, 6, 1),
            ),
            "end_date",
            "The end date must be on or after the start date.",
        )
        self.assert_field_error(
            self.make_enrollment(end_date=date(2027, 4, 1)),
            "end_date",
            "The end date must be within the section academic year.",
        )
        self.assert_field_error(
            self.make_enrollment(
                start_date=date(2026, 5, 1),
                end_date=date(2026, 5, 31),
            ),
            "end_date",
            "The end date must be within the section academic year.",
        )

    def test_same_student_overlap_in_same_year_is_rejected(self):
        self.make_enrollment(end_date=date(2026, 8, 15)).save()

        self.assert_field_error(
            self.make_enrollment(
                section=self.other_section,
                start_date=date(2026, 8, 15),
            ),
            "section",
            OVERLAP_MESSAGE,
        )

    def test_sequential_transfer_records_are_allowed(self):
        first = self.make_enrollment(end_date=date(2026, 8, 15))
        first.save()
        second = self.make_enrollment(
            section=self.other_section,
            start_date=date(2026, 8, 16),
        )

        second.full_clean()
        second.save()

        self.assertEqual(StudentEnrollment.objects.count(), 2)

    def test_different_student_can_share_section_and_dates(self):
        self.make_enrollment().save()
        other_student = self.make_user("other", self.user_model.Role.STUDENT)
        other = self.make_enrollment(student=other_student)

        other.full_clean()
        other.save()

        self.assertEqual(StudentEnrollment.objects.count(), 2)

    def test_same_student_can_enroll_in_non_overlapping_academic_year(self):
        self.make_enrollment().save()
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        next_year = AcademicYear.objects.create(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
            is_active=True,
        )
        next_section = Section.objects.create(
            academic_year=next_year,
            grade_level=self.grade,
            name="Rizal",
        )
        later = self.make_enrollment(
            section=next_section,
            start_date=date(2027, 6, 1),
        )

        later.full_clean()
        later.save()

        self.assertEqual(StudentEnrollment.objects.count(), 2)

    def test_historical_date_edit_preserves_inactive_existing_relationships(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        enrollment.save()
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)
        GradeLevel.objects.filter(pk=self.grade.pk).update(is_active=False)
        self.user_model.objects.filter(pk=self.student.pk).update(is_active=False)
        enrollment.end_date = date(2026, 8, 20)

        enrollment.full_clean()
        enrollment.save()

        enrollment.refresh_from_db()
        self.assertEqual(enrollment.end_date, date(2026, 8, 20))
        self.assertEqual(enrollment.student_id, self.student.pk)
        self.assertEqual(enrollment.section_id, self.section.pk)

    def test_identity_change_rejects_ineligible_student(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        enrollment.save()
        inactive_student = self.make_user(
            "replacement",
            self.user_model.Role.STUDENT,
            is_active=False,
        )
        teacher = self.make_user("teacher", self.user_model.Role.TEACHER)

        for replacement in (inactive_student, teacher):
            with self.subTest(replacement=replacement.username):
                enrollment.student = replacement
                self.assert_field_error(
                    enrollment,
                    "student",
                    "Select an active student.",
                )

    def test_identity_change_rejects_non_operational_section(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        enrollment.save()
        inactive_grade = GradeLevel.objects.create(
            name="Grade 8",
            position=8,
            is_active=False,
        )
        invalid_section = Section.objects.create(
            academic_year=self.year,
            grade_level=inactive_grade,
            name="Bonifacio",
        )
        enrollment.section = invalid_section

        self.assert_field_error(
            enrollment,
            "section",
            "Select a section whose academic year and grade level are active.",
        )

    def test_database_rejects_end_before_start(self):
        invalid = self.make_enrollment(
            start_date=date(2026, 6, 2),
            end_date=date(2026, 6, 1),
        )

        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                StudentEnrollment.objects.bulk_create([invalid])


class StudentEnrollmentServiceTests(StudentEnrollmentFixtureMixin, TestCase):
    def test_create_service_validates_and_saves(self):
        created = create_student_enrollment(**self.values())

        self.assertIsNotNone(created.pk)
        self.assertTrue(StudentEnrollment.objects.filter(pk=created.pk).exists())

    def test_invalid_create_rolls_back(self):
        teacher = self.make_user("teacher", self.user_model.Role.TEACHER)

        with self.assertRaises(ValidationError):
            create_student_enrollment(**self.values(student=teacher))

        self.assertFalse(StudentEnrollment.objects.exists())

    def test_update_changes_only_supplied_fields(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )

        updated = update_student_enrollment(
            enrollment_id=enrollment.pk,
            end_date=date(2026, 8, 20),
        )

        self.assertEqual(updated.end_date, date(2026, 8, 20))
        self.assertEqual(updated.student_id, self.student.pk)
        self.assertEqual(updated.section_id, self.section.pk)
        self.assertEqual(updated.start_date, date(2026, 6, 1))

    def test_invalid_update_rolls_back_original_state(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )

        with self.assertRaises(ValidationError):
            update_student_enrollment(
                enrollment_id=enrollment.pk,
                end_date=date(2026, 5, 31),
            )

        enrollment.refresh_from_db()
        self.assertEqual(enrollment.end_date, date(2026, 8, 15))

    def test_student_change_locks_original_and_resulting_students(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        replacement = self.make_user("replacement", self.user_model.Role.STUDENT)
        real_lock = services.lock_student_enrollment_scope

        with patch.object(
            services,
            "lock_student_enrollment_scope",
            wraps=real_lock,
        ) as mocked_lock:
            updated = update_student_enrollment(
                enrollment_id=enrollment.pk,
                student=replacement,
            )

        mocked_lock.assert_called_once_with(
            student_ids=(self.student.pk, replacement.pk),
        )
        self.assertEqual(updated.student_id, replacement.pk)

    def test_update_serializes_enrollment_before_reading_current_student_scope(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        replacement = self.make_user("replacement", self.user_model.Role.STUDENT)

        with CaptureQueriesContext(connection) as captured:
            update_student_enrollment(
                enrollment_id=enrollment.pk,
                student=replacement,
            )

        queries = [entry["sql"] for entry in captured.captured_queries]
        advisory_index = next(
            index
            for index, query in enumerate(queries)
            if "PG_ADVISORY_XACT_LOCK" in query.upper()
        )
        authoritative_read_index = next(
            index
            for index, query in enumerate(queries)
            if index > advisory_index
            and StudentEnrollment._meta.db_table in query
            and "student_id" in query
            and "FOR UPDATE" not in query.upper()
        )
        student_scope_lock_index = next(
            index
            for index, query in enumerate(queries)
            if index > authoritative_read_index
            and self.user_model._meta.db_table in query
            and "FOR UPDATE" in query.upper()
        )

        self.assertLess(advisory_index, authoritative_read_index)
        self.assertLess(authoritative_read_index, student_scope_lock_index)
        self.assertIn("::bigint", queries[advisory_index])
        self.assertIn(str(-enrollment.pk), queries[advisory_index])

    def test_update_lock_uses_negative_bigint_key_for_full_big_auto_field_range(self):
        enrollment_id = 3_000_000_000

        with patch.object(services.connection, "cursor") as mocked_cursor:
            lock_cursor = mocked_cursor.return_value.__enter__.return_value
            services.lock_student_enrollment_update(enrollment_id=enrollment_id)

        lock_cursor.execute.assert_called_once_with(
            "SELECT pg_advisory_xact_lock(%s::bigint)",
            [-3_000_000_000],
        )

    def test_update_uses_post_serialization_student_identity_not_stale_identity(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        post_serialization_student = self.make_user(
            "post-serialization",
            self.user_model.Role.STUDENT,
        )
        replacement = self.make_user("replacement", self.user_model.Role.STUDENT)
        real_update_lock = services.lock_student_enrollment_update
        real_scope_lock = services.lock_student_enrollment_scope

        def move_before_authoritative_read(*, enrollment_id):
            real_update_lock(enrollment_id=enrollment_id)
            StudentEnrollment.objects.filter(pk=enrollment_id).update(
                student=post_serialization_student
            )

        with patch.object(
            services,
            "lock_student_enrollment_update",
            side_effect=move_before_authoritative_read,
        ), patch.object(
            services,
            "lock_student_enrollment_scope",
            wraps=real_scope_lock,
        ) as mocked_scope_lock:
            updated = update_student_enrollment(
                enrollment_id=enrollment.pk,
                student=replacement,
            )

        mocked_scope_lock.assert_called_once_with(
            student_ids=(post_serialization_student.pk, replacement.pk),
        )
        self.assertEqual(updated.student_id, replacement.pk)

    def test_update_rechecks_student_eligibility_after_scope_locks(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        replacement = self.make_user("replacement", self.user_model.Role.STUDENT)
        real_scope_lock = services.lock_student_enrollment_scope

        def revoking_scope_lock(*, student_ids):
            result = real_scope_lock(student_ids=student_ids)
            self.user_model.objects.filter(pk=replacement.pk).update(
                is_active=False
            )
            return result

        with patch.object(
            services,
            "lock_student_enrollment_scope",
            side_effect=revoking_scope_lock,
        ):
            with self.assertRaises(ValidationError) as raised:
                update_student_enrollment(
                    enrollment_id=enrollment.pk,
                    student=replacement,
                )

        self.assertEqual(
            raised.exception.message_dict,
            {"student": ["Select an active student."]},
        )
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.student_id, self.student.pk)

    def test_lock_order_is_deterministic_and_eligibility_is_rechecked_after_lock(self):
        second = self.make_user("second", self.user_model.Role.STUDENT)
        first_enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        second_enrollment = create_student_enrollment(
            **self.values(
                student=second,
                section=self.other_section,
                end_date=date(2026, 8, 15),
            )
        )

        with CaptureQueriesContext(connection) as captured:
            with transaction.atomic():
                locked = lock_student_enrollment_scope(
                    student_ids=(second.pk, self.student.pk),
                )

        locking_queries = [
            entry["sql"]
            for entry in captured.captured_queries
            if "FOR UPDATE" in entry["sql"].upper()
        ]
        self.assertEqual(len(locking_queries), 2)
        self.assertIn(self.user_model._meta.db_table, locking_queries[0])
        self.assertIn(StudentEnrollment._meta.db_table, locking_queries[1])
        for query in locking_queries:
            self.assertIn("ORDER BY", query.upper())
            self.assertIn("ASC", query.upper())
        self.assertEqual(
            [item.pk for item in locked],
            sorted([first_enrollment.pk, second_enrollment.pk]),
        )

        real_lock = services.lock_student_enrollment_scope
        revoked = self.make_user("revoked", self.user_model.Role.STUDENT)

        def revoking_lock(*, student_ids):
            result = real_lock(student_ids=student_ids)
            self.user_model.objects.filter(pk=revoked.pk).update(is_active=False)
            return result

        with patch.object(
            services,
            "lock_student_enrollment_scope",
            side_effect=revoking_lock,
        ):
            with self.assertRaises(ValidationError) as raised:
                create_student_enrollment(
                    **self.values(student=revoked, section=self.other_section)
                )

        self.assertEqual(
            raised.exception.message_dict,
            {"student": ["Select an active student."]},
        )


class StudentEnrollmentAdminTests(StudentEnrollmentFixtureMixin, TestCase):
    def setUp(self):
        super().setUp()
        self.admin_user = self.user_model.objects.create_superuser(
            username="admin",
            password="test-password",
            role=self.user_model.Role.ADMIN,
        )
        self.request = RequestFactory().post("/admin/academics/studentenrollment/")
        self.request.user = self.admin_user
        self.model_admin = admin.site._registry[StudentEnrollment]

    def test_registration_permissions_and_display_configuration(self):
        self.assertIsInstance(self.model_admin, StudentEnrollmentAdmin)
        self.assertTrue(self.model_admin.has_add_permission(self.request))
        self.assertTrue(self.model_admin.has_change_permission(self.request))
        self.assertFalse(self.model_admin.has_delete_permission(self.request))
        self.assertIn("display_status", self.model_admin.list_display)
        self.assertEqual(self.model_admin.ordering, StudentEnrollment._meta.ordering)

    def test_form_limits_new_choices_but_retains_historical_current_values(self):
        enrollment = create_student_enrollment(
            **self.values(end_date=date(2026, 8, 15))
        )
        inactive_other = self.make_user(
            "inactive-other",
            self.user_model.Role.STUDENT,
            is_active=False,
        )
        self.user_model.objects.filter(pk=self.student.pk).update(is_active=False)
        AcademicYear.objects.filter(pk=self.year.pk).update(is_active=False)

        form = StudentEnrollmentAdminForm(instance=enrollment)

        self.assertIn(self.student, form.fields["student"].queryset)
        self.assertNotIn(inactive_other, form.fields["student"].queryset)
        self.assertIn(self.section, form.fields["section"].queryset)

    def test_admin_save_uses_service_and_persists_valid_enrollment(self):
        form = StudentEnrollmentAdminForm(
            data={
                "student": self.student.pk,
                "section": self.section.pk,
                "start_date": "2026-06-01",
                "end_date": "",
            }
        )
        self.assertTrue(form.is_valid(), form.errors)
        obj = form.save(commit=False)

        self.model_admin.save_model(self.request, obj, form, False)

        self.assertTrue(StudentEnrollment.objects.filter(pk=obj.pk).exists())
