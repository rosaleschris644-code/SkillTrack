from datetime import date
from unittest.mock import Mock
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import connection
from django.db import transaction
from django.test import TestCase
from django.test.utils import CaptureQueriesContext

from . import services
from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Subject
from .models import TeacherClassAssignment
from .models import TeachingClass
from .services import activate_academic_year
from .services import create_teacher_class_assignment
from .services import delete_teacher_class_assignment
from .services import lock_teacher_assignment_scope
from .services import update_teacher_class_assignment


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


class TeacherClassAssignmentServiceTests(TestCase):
    def setUp(self):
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
        self.subject = Subject.objects.create(name="Mathematics", is_active=True)
        self.teaching_class = TeachingClass.objects.create(
            section=self.section,
            subject=self.subject,
        )
        self.teacher = self.make_teacher("teacher")

    def make_teacher(self, username, **overrides):
        values = {
            "username": username,
            "password": "test-password",
            "role": self.user_model.Role.TEACHER,
        }
        values.update(overrides)
        return self.user_model.objects.create_user(**values)

    def make_class(self, section_name, subject_name):
        section = Section.objects.create(
            academic_year=self.year,
            grade_level=self.grade,
            name=section_name,
        )
        subject = Subject.objects.create(name=subject_name, is_active=True)
        return TeachingClass.objects.create(section=section, subject=subject)

    def values(self, **overrides):
        values = {
            "teaching_class": self.teaching_class,
            "teacher": self.teacher,
            "role": TeacherClassAssignment.Role.PRIMARY,
            "start_date": date(2026, 6, 1),
        }
        values.update(overrides)
        return values

    def test_create_persists_assignment_and_rejects_uncovered_co_teacher(self):
        created = create_teacher_class_assignment(**self.values())

        self.assertIsNotNone(created.pk)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=created.pk).exists())

        empty_class = self.make_class("Mabini", "Science")
        with self.assertRaises(ValidationError) as raised:
            create_teacher_class_assignment(
                **self.values(
                    teaching_class=empty_class,
                    teacher=self.make_teacher("solo-co"),
                    role=TeacherClassAssignment.Role.CO_TEACHER,
                )
            )

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [UNCOVERED_CO_TEACHER_MESSAGE],
        )
        self.assertEqual(TeacherClassAssignment.objects.count(), 1)

    def test_primary_overlap_is_rejected(self):
        create_teacher_class_assignment(**self.values())

        with self.assertRaises(ValidationError) as raised:
            create_teacher_class_assignment(
                **self.values(teacher=self.make_teacher("other"))
            )

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [PRIMARY_OVERLAP_MESSAGE],
        )
        self.assertEqual(TeacherClassAssignment.objects.count(), 1)

    def test_same_teacher_overlap_is_rejected(self):
        assignment = create_teacher_class_assignment(**self.values())

        with self.assertRaises(ValidationError) as raised:
            create_teacher_class_assignment(
                **self.values(role=TeacherClassAssignment.Role.CO_TEACHER)
            )

        self.assertEqual(
            raised.exception.message_dict["teacher"],
            [TEACHER_OVERLAP_MESSAGE],
        )
        self.assertEqual(TeacherClassAssignment.objects.count(), 1)
        self.assertTrue(TeacherClassAssignment.objects.filter(pk=assignment.pk).exists())

    def test_primary_move_is_rejected_when_old_class_co_teacher_would_be_uncovered(self):
        primary = create_teacher_class_assignment(**self.values())
        co_teacher = create_teacher_class_assignment(
            **self.values(
                teacher=self.make_teacher("co"),
                role=TeacherClassAssignment.Role.CO_TEACHER,
            )
        )
        destination = self.make_class("Mabini", "Science")

        with self.assertRaises(ValidationError) as raised:
            update_teacher_class_assignment(
                assignment_id=primary.pk,
                teaching_class=destination,
            )

        # The new scope is fine; the old scope is what rejects the move.
        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE],
        )
        primary.refresh_from_db()
        co_teacher.refresh_from_db()
        self.assertEqual(primary.teaching_class_id, self.teaching_class.pk)
        self.assertEqual(co_teacher.teaching_class_id, self.teaching_class.pk)
        self.assertFalse(
            TeacherClassAssignment.objects.filter(teaching_class=destination).exists()
        )

    def test_valid_primary_move_succeeds_when_old_class_coverage_remains_complete(self):
        leaving = create_teacher_class_assignment(
            **self.values(end_date=date(2026, 6, 30))
        )
        staying = create_teacher_class_assignment(
            **self.values(
                teacher=self.make_teacher("staying"),
                start_date=date(2026, 7, 1),
            )
        )
        co_teacher = create_teacher_class_assignment(
            **self.values(
                teacher=self.make_teacher("co"),
                role=TeacherClassAssignment.Role.CO_TEACHER,
                start_date=date(2026, 7, 1),
            )
        )
        destination = self.make_class("Mabini", "Science")

        moved = update_teacher_class_assignment(
            assignment_id=leaving.pk,
            teaching_class=destination,
        )

        self.assertEqual(moved.teaching_class_id, destination.pk)
        leaving.refresh_from_db()
        staying.refresh_from_db()
        co_teacher.refresh_from_db()
        self.assertEqual(leaving.teaching_class_id, destination.pk)
        self.assertEqual(staying.teaching_class_id, self.teaching_class.pk)
        self.assertEqual(co_teacher.teaching_class_id, self.teaching_class.pk)
        self.assertEqual(co_teacher.role, TeacherClassAssignment.Role.CO_TEACHER)

    def test_role_transitions_use_projected_state_validation(self):
        primary = create_teacher_class_assignment(**self.values())
        co_teacher = create_teacher_class_assignment(
            **self.values(
                teacher=self.make_teacher("co"),
                role=TeacherClassAssignment.Role.CO_TEACHER,
            )
        )

        with self.assertRaises(ValidationError) as demoted:
            update_teacher_class_assignment(
                assignment_id=primary.pk,
                role=TeacherClassAssignment.Role.CO_TEACHER,
            )
        self.assertEqual(
            demoted.exception.message_dict["teaching_class"],
            [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE],
        )

        with self.assertRaises(ValidationError) as promoted:
            update_teacher_class_assignment(
                assignment_id=co_teacher.pk,
                role=TeacherClassAssignment.Role.PRIMARY,
            )
        self.assertEqual(
            promoted.exception.message_dict["teaching_class"],
            [PRIMARY_OVERLAP_MESSAGE],
        )

        primary.refresh_from_db()
        co_teacher.refresh_from_db()
        self.assertEqual(primary.role, TeacherClassAssignment.Role.PRIMARY)
        self.assertEqual(co_teacher.role, TeacherClassAssignment.Role.CO_TEACHER)

    def test_lock_order_is_deterministic_and_eligibility_is_rechecked_after_lock(self):
        second_class = self.make_class("Mabini", "Science")
        second_teacher = self.make_teacher("second")
        first = create_teacher_class_assignment(**self.values())
        second = create_teacher_class_assignment(
            **self.values(teaching_class=second_class, teacher=second_teacher)
        )

        with CaptureQueriesContext(connection) as captured:
            with transaction.atomic():
                locked = lock_teacher_assignment_scope(
                    teaching_class_ids=(second_class.pk, self.teaching_class.pk),
                    teacher_ids=(second_teacher.pk, self.teacher.pk),
                )

        locking_queries = [
            entry["sql"]
            for entry in captured.captured_queries
            if "FOR UPDATE" in entry["sql"].upper()
        ]
        self.assertEqual(len(locking_queries), 3)
        self.assertIn(TeachingClass._meta.db_table, locking_queries[0])
        self.assertIn(self.user_model._meta.db_table, locking_queries[1])
        self.assertIn(TeacherClassAssignment._meta.db_table, locking_queries[2])
        for query in locking_queries:
            self.assertIn("ORDER BY", query.upper())
            self.assertIn("ASC", query.upper())
        self.assertEqual(
            [assignment.pk for assignment in locked],
            sorted([first.pk, second.pk]),
        )

        real_lock = services.lock_teacher_assignment_scope
        revoked_teacher = self.make_teacher("revoked")

        def revoking_lock(*, teaching_class_ids, teacher_ids):
            result = real_lock(
                teaching_class_ids=teaching_class_ids,
                teacher_ids=teacher_ids,
            )
            self.user_model.objects.filter(pk=revoked_teacher.pk).update(
                is_active=False,
            )
            return result

        third_class = self.make_class("Bonifacio", "Filipino")
        with patch.object(
            services,
            "lock_teacher_assignment_scope",
            side_effect=revoking_lock,
        ):
            with self.assertRaises(ValidationError) as raised:
                create_teacher_class_assignment(
                    **self.values(
                        teaching_class=third_class,
                        teacher=revoked_teacher,
                    )
                )

        # Eligibility is read after the lock, so the revocation is authoritative.
        self.assertEqual(
            raised.exception.message_dict,
            {"teacher": ["Select an active teacher."]},
        )
        self.assertFalse(
            TeacherClassAssignment.objects.filter(teaching_class=third_class).exists()
        )

    def test_delete_validates_projected_old_class_state_and_leaves_rows_untouched(self):
        primary = create_teacher_class_assignment(**self.values())
        co_teacher = create_teacher_class_assignment(
            **self.values(
                teacher=self.make_teacher("co"),
                role=TeacherClassAssignment.Role.CO_TEACHER,
            )
        )

        with self.assertRaises(ValidationError) as raised:
            delete_teacher_class_assignment(assignment_id=primary.pk)

        self.assertEqual(
            raised.exception.message_dict["teaching_class"],
            [CHANGE_UNCOVERS_CO_TEACHER_MESSAGE],
        )
        self.assertEqual(TeacherClassAssignment.objects.count(), 2)
        co_teacher.refresh_from_db()
        self.assertEqual(co_teacher.role, TeacherClassAssignment.Role.CO_TEACHER)
        self.assertEqual(co_teacher.start_date, date(2026, 6, 1))
        self.assertIsNone(co_teacher.end_date)

        delete_teacher_class_assignment(assignment_id=co_teacher.pk)
        delete_teacher_class_assignment(assignment_id=primary.pk)

        self.assertEqual(TeacherClassAssignment.objects.count(), 0)
