from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError
from django.db import transaction
from django.db.models.deletion import ProtectedError
from django.test import TestCase
from django.utils import timezone

from academics.models import CurriculumFramework
from academics.models import CurriculumSubject
from academics.models import GradeLevel
from academics.models import Subject

from .models import Assessment
from .models import StudentAssessmentAssignment


class StudentAssessmentAssignmentModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="assignment-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="assignment-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="assignment-student-two",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.inactive_student = user_model.objects.create_user(
            username="assignment-student-inactive",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )
        cls.parent = user_model.objects.create_user(
            username="assignment-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.published = Assessment.objects.create(
            created_by=cls.teacher,
            title="Published Algebra Check",
            subject="Mathematics",
            status=Assessment.Status.PUBLISHED,
        )
        cls.draft = Assessment.objects.create(
            created_by=cls.teacher,
            title="Draft Algebra Check",
            subject="Mathematics",
            status=Assessment.Status.DRAFT,
        )

    def make_assignment(self, **overrides):
        values = {"assessment": self.published, "student": self.student}
        values.update(overrides)
        return StudentAssessmentAssignment(**values)

    def save_assignment(self, **overrides):
        assignment = self.make_assignment(**overrides)
        assignment.full_clean()
        assignment.save()
        return assignment

    def test_exact_field_inventory(self):
        self.assertEqual(
            [
                field.name
                for field in StudentAssessmentAssignment._meta.fields
            ],
            [
                "id",
                "assessment",
                "student",
                "available_from",
                "due_at",
                "assigned_at",
            ],
        )

    def test_published_assessment_and_active_student_are_valid(self):
        assignment = self.make_assignment()

        assignment.full_clean()

    def test_assigned_at_is_set_on_creation(self):
        before = timezone.now()

        assignment = self.save_assignment()

        self.assertIsNotNone(assignment.assigned_at)
        self.assertGreaterEqual(assignment.assigned_at, before)

    def test_duplicate_pair_is_rejected_by_the_database(self):
        self.save_assignment()

        with self.assertRaises(IntegrityError):
            StudentAssessmentAssignment.objects.create(
                assessment=self.published,
                student=self.student,
            )

    def test_duplicate_pair_is_rejected_by_full_clean(self):
        self.save_assignment()
        duplicate = self.make_assignment()

        with self.assertRaises(ValidationError) as raised:
            duplicate.full_clean()

        self.assertIn("__all__", raised.exception.message_dict)

    def test_same_assessment_is_allowed_for_another_student(self):
        self.save_assignment()

        self.save_assignment(student=self.other_student)

        self.assertEqual(StudentAssessmentAssignment.objects.count(), 2)

    def test_unpublished_assessment_fails_model_validation(self):
        assignment = self.make_assignment(assessment=self.draft)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["assessment"],
            ["Select a published assessment."],
        )
        self.assertNotIn("student", raised.exception.message_dict)

    def test_assessment_unpublished_after_assignment_fails_revalidation(self):
        assignment = self.save_assignment()
        Assessment.objects.filter(pk=self.published.pk).update(
            status=Assessment.Status.CLOSED,
        )

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertIn("assessment", raised.exception.message_dict)

    def test_non_student_role_fails_model_validation(self):
        assignment = self.make_assignment(student=self.parent)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["student"],
            ["Select an active student."],
        )
        self.assertNotIn("assessment", raised.exception.message_dict)

    def test_teacher_cannot_be_assigned_an_assessment(self):
        assignment = self.make_assignment(student=self.teacher)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertIn("student", raised.exception.message_dict)

    def test_inactive_student_fails_model_validation(self):
        assignment = self.make_assignment(student=self.inactive_student)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            raised.exception.message_dict["student"],
            ["Select an active student."],
        )

    def test_missing_assessment_does_not_report_a_student_error(self):
        assignment = StudentAssessmentAssignment(student=self.student)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        # The blank assessment is a required-field error, never an
        # eligibility error against the student that *was* supplied.
        self.assertNotIn("student", raised.exception.message_dict)
        self.assertNotIn(
            "Select a published assessment.",
            raised.exception.message_dict["assessment"],
        )

    def test_missing_student_does_not_report_an_assessment_error(self):
        assignment = StudentAssessmentAssignment(assessment=self.published)

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertNotIn("assessment", raised.exception.message_dict)
        self.assertNotIn(
            "Select an active student.",
            raised.exception.message_dict["student"],
        )

    def test_both_ineligible_references_are_reported_together(self):
        assignment = self.make_assignment(
            assessment=self.draft,
            student=self.parent,
        )

        with self.assertRaises(ValidationError) as raised:
            assignment.full_clean()

        self.assertEqual(
            set(raised.exception.message_dict),
            {"assessment", "student"},
        )

    def test_string_representation_is_useful(self):
        assignment = self.save_assignment()

        self.assertEqual(
            str(assignment),
            f"{self.student} — {self.published}",
        )

    def test_assignments_are_ordered_by_newest_first(self):
        older = self.save_assignment()
        newer = self.save_assignment(student=self.other_student)
        # auto_now_add timestamps can land in the same microsecond, so the
        # ordering itself is pinned to known values rather than to clock skew.
        StudentAssessmentAssignment.objects.filter(pk=older.pk).update(
            assigned_at=timezone.now() - timedelta(days=1),
        )

        self.assertEqual(
            list(StudentAssessmentAssignment.objects.all()),
            [newer, older],
        )

    def test_deleting_an_assignment_is_unrestricted(self):
        assignment = self.save_assignment()

        assignment.delete()

        self.assertFalse(StudentAssessmentAssignment.objects.exists())

    def test_deleting_an_assigned_assessment_is_protected(self):
        self.save_assignment()

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.published.delete()

    def test_deleting_an_assigned_student_is_protected(self):
        self.save_assignment()

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.student.delete()


class AssessmentCurriculumSubjectModelTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="curriculum-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.framework = CurriculumFramework.objects.create(
            code="K12", name="Revised K-12",
        )
        cls.grade = GradeLevel.objects.create(name="Grade 9", position=9)
        cls.subject = Subject.objects.create(name="MAPEH")
        cls.curriculum_subject = CurriculumSubject.objects.create(
            framework=cls.framework,
            subject=cls.subject,
            grade_level=cls.grade,
        )

    def test_assessment_can_reference_curriculum_subject(self):
        assessment = Assessment.objects.create(
            created_by=self.teacher,
            title="MAPEH Quarterly Check",
            subject="MAPEH",
            grade_level="Grade 9",
            curriculum_subject=self.curriculum_subject,
        )

        assessment.refresh_from_db()

        self.assertEqual(assessment.curriculum_subject_id, self.curriculum_subject.pk)

    def test_assessment_remains_valid_with_legacy_fields_and_null_curriculum_subject(self):
        assessment = Assessment(
            created_by=self.teacher,
            title="Mathematics Quiz",
            subject="Mathematics",
            grade_level="Grade 5",
        )

        assessment.full_clean()
        assessment.save()
        assessment.refresh_from_db()

        self.assertEqual(assessment.subject, "Mathematics")
        self.assertEqual(assessment.grade_level, "Grade 5")
        self.assertIsNone(assessment.curriculum_subject_id)

    def test_deleting_referenced_curriculum_subject_is_protected(self):
        Assessment.objects.create(
            created_by=self.teacher,
            title="MAPEH Quarterly Check",
            subject="MAPEH",
            grade_level="Grade 9",
            curriculum_subject=self.curriculum_subject,
        )

        with self.assertRaises(ProtectedError):
            with transaction.atomic():
                self.curriculum_subject.delete()
