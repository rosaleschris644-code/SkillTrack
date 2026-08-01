from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase

from academics import services as academic_services
from academics.models import AcademicYear
from academics.models import GradeLevel
from academics.models import Section
from academics.models import Subject
from academics.models import TeacherClassAssignment
from academics.models import TeachingClass
from academics.services import create_teacher_class_assignment


ROLE_BLOCK_MESSAGE = (
    "End or remove this teacher's current and upcoming class assignments "
    "before changing the account role."
)
DEACTIVATION_BLOCK_MESSAGE = (
    "End or remove this teacher's current and upcoming class assignments "
    "before deactivating the account."
)
TODAY = date(2026, 9, 1)


class UserModelTests(TestCase):
    def test_role_is_required_for_user_creation(self):
        with self.assertRaisesMessage(ValueError, "The role must be set."):
            get_user_model().objects.create_user(
                username="missing-role",
                password="test-password",
            )

    def test_user_can_be_created_using_custom_model(self):
        user = get_user_model().objects.create_user(
            username="teacher",
            password="test-password",
            role=get_user_model().Role.TEACHER,
        )

        self.assertEqual(user.username, "teacher")
        self.assertTrue(user.check_password("test-password"))

    def test_role_is_stored_correctly(self):
        user = get_user_model().objects.create_user(
            username="student",
            password="test-password",
            role=get_user_model().Role.STUDENT,
        )

        user.refresh_from_db()

        self.assertEqual(user.role, get_user_model().Role.STUDENT)

    def test_available_role_values(self):
        self.assertEqual(
            set(get_user_model().Role.values),
            {"ADMIN", "TEACHER", "STUDENT", "PARENT"},
        )


class TeacherAssignmentAccountGuardTests(TestCase):
    """The User guard reads the local current date, so every test pins it."""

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
        self.teacher = self.user_model.objects.create_user(
            username="teacher",
            password="test-password",
            role=self.user_model.Role.TEACHER,
        )

    def pinned_today(self, today=TODAY):
        return patch("django.utils.timezone.localdate", return_value=today)

    def make_second_class(self):
        section = Section.objects.create(
            academic_year=self.year,
            grade_level=self.grade,
            name="Mabini",
        )
        subject = Subject.objects.create(name="Science", is_active=True)
        return TeachingClass.objects.create(section=section, subject=subject)

    def assignment(self, **overrides):
        values = {
            "teaching_class": self.teaching_class,
            "teacher": self.teacher,
            "role": TeacherClassAssignment.Role.PRIMARY,
            "start_date": date(2026, 6, 1),
        }
        values.update(overrides)
        return TeacherClassAssignment.objects.create(**values)

    def test_current_assignment_blocks_role_change(self):
        with self.pinned_today():
            self.assignment()
            self.teacher.role = self.user_model.Role.ADMIN

            with self.assertRaises(ValidationError) as saved:
                self.teacher.save(update_fields={"role"})
            self.assertEqual(saved.exception.message_dict["role"], [ROLE_BLOCK_MESSAGE])

            with self.assertRaises(ValidationError) as cleaned:
                self.teacher.full_clean()
            self.assertEqual(cleaned.exception.message_dict["role"], [ROLE_BLOCK_MESSAGE])

        self.teacher.refresh_from_db()
        self.assertEqual(self.teacher.role, self.user_model.Role.TEACHER)

    def test_upcoming_assignment_blocks_role_change(self):
        with self.pinned_today():
            self.assignment(start_date=date(2027, 3, 1))
            self.assertEqual(
                TeacherClassAssignment.objects.get().status_on(TODAY),
                "UPCOMING",
            )
            self.teacher.role = self.user_model.Role.ADMIN

            with self.assertRaises(ValidationError) as raised:
                self.teacher.save(update_fields={"role"})

        self.assertEqual(raised.exception.message_dict["role"], [ROLE_BLOCK_MESSAGE])
        self.teacher.refresh_from_db()
        self.assertEqual(self.teacher.role, self.user_model.Role.TEACHER)

    def test_current_and_upcoming_assignments_block_deactivation(self):
        with self.pinned_today():
            self.assignment()
            self.teacher.is_active = False

            with self.assertRaises(ValidationError) as saved:
                self.teacher.save(update_fields={"is_active"})
            self.assertEqual(
                saved.exception.message_dict["is_active"],
                [DEACTIVATION_BLOCK_MESSAGE],
            )

            self.teacher.role = self.user_model.Role.ADMIN
            with self.assertRaises(ValidationError) as cleaned:
                self.teacher.full_clean()

        self.assertEqual(
            cleaned.exception.message_dict["is_active"],
            [DEACTIVATION_BLOCK_MESSAGE],
        )
        self.assertEqual(cleaned.exception.message_dict["role"], [ROLE_BLOCK_MESSAGE])
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.is_active)

    def test_explicit_ended_assignment_does_not_block(self):
        with self.pinned_today():
            self.assignment(end_date=date(2026, 6, 30))
            self.assertEqual(
                TeacherClassAssignment.objects.get().status_on(TODAY),
                "ENDED",
            )
            self.teacher.role = self.user_model.Role.ADMIN
            self.teacher.save(update_fields={"role"})

        self.teacher.refresh_from_db()
        self.assertEqual(self.teacher.role, self.user_model.Role.ADMIN)

    def test_blank_end_after_academic_year_does_not_block(self):
        self.year.starts_on = date(2019, 6, 1)
        self.year.ends_on = date(2020, 3, 31)
        self.year.save()

        with self.pinned_today():
            self.assignment(start_date=date(2019, 6, 1))
            assignment = TeacherClassAssignment.objects.get()
            self.assertIsNone(assignment.end_date)
            self.assertEqual(assignment.effective_end_date, date(2020, 3, 31))
            self.assertEqual(assignment.status_on(TODAY), "ENDED")

            self.teacher.is_active = False
            self.teacher.save(update_fields={"is_active"})

        self.teacher.refresh_from_db()
        self.assertFalse(self.teacher.is_active)

    def test_unrelated_field_update_skips_the_assignment_guard(self):
        with self.pinned_today():
            self.assignment()
            self.teacher.first_name = "Updated"
            self.teacher.role = self.user_model.Role.ADMIN

            with patch.object(
                academic_services,
                "lock_teacher_assignment_scope",
            ) as locked:
                self.teacher.save(update_fields={"first_name"})

            self.assertFalse(locked.called)

            unrelated = self.user_model.objects.create_user(
                username="unrelated",
                password="test-password",
                role=self.user_model.Role.TEACHER,
            )
            unrelated.role = self.user_model.Role.ADMIN
            unrelated.save(update_fields={"role"})

        self.teacher.refresh_from_db()
        unrelated.refresh_from_db()
        self.assertEqual(self.teacher.first_name, "Updated")
        self.assertEqual(self.teacher.role, self.user_model.Role.TEACHER)
        self.assertEqual(unrelated.role, self.user_model.Role.ADMIN)

    def test_teacher_row_serialization_boundary_and_post_lock_recheck(self):
        real_lock = academic_services.lock_teacher_assignment_scope
        locked_teacher_ids = []

        def recording_lock(*, teaching_class_ids, teacher_ids):
            locked_teacher_ids.append(sorted({item for item in teacher_ids if item}))
            return real_lock(
                teaching_class_ids=teaching_class_ids,
                teacher_ids=teacher_ids,
            )

        def revoking_lock(*, teaching_class_ids, teacher_ids):
            locked = real_lock(
                teaching_class_ids=teaching_class_ids,
                teacher_ids=teacher_ids,
            )
            self.user_model.objects.filter(pk=self.teacher.pk).update(is_active=False)
            return locked

        with self.pinned_today():
            with patch.object(
                academic_services,
                "lock_teacher_assignment_scope",
                side_effect=recording_lock,
            ):
                create_teacher_class_assignment(
                    teaching_class=self.teaching_class,
                    teacher=self.teacher,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=date(2026, 6, 1),
                )
                self.teacher.first_name = "Serialized"
                self.teacher.save(update_fields={"first_name", "role"})

            # Both writers serialize on the same teacher User row.
            self.assertEqual(
                locked_teacher_ids,
                [[self.teacher.pk], [self.teacher.pk]],
            )

            second_class = self.make_second_class()
            with patch.object(
                academic_services,
                "lock_teacher_assignment_scope",
                side_effect=revoking_lock,
            ):
                with self.assertRaises(ValidationError) as raised:
                    create_teacher_class_assignment(
                        teaching_class=second_class,
                        teacher=self.teacher,
                        role=TeacherClassAssignment.Role.PRIMARY,
                        start_date=date(2026, 6, 1),
                    )

        # Eligibility is read after the lock, so the revocation is authoritative.
        self.assertEqual(
            raised.exception.message_dict,
            {"teacher": ["Select an active teacher."]},
        )
        self.assertFalse(
            TeacherClassAssignment.objects.filter(
                teaching_class=second_class,
            ).exists()
        )
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.is_active)
