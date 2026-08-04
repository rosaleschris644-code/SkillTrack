from datetime import date
from unittest import mock

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db.models import ProtectedError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from assessments.models import Assessment

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import Subject
from .models import TeachingClass


class CurriculumDeletionAPITestsMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="deletion-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="deletion-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="deletion-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="deletion-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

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
        return CurriculumSubject.objects.create(**values)

    def make_skill(self, **overrides):
        values = {"name": "Fractions"}
        values.update(overrides)
        return Skill.objects.create(**values)

    def make_year(self, **overrides):
        values = {
            "name": "2026-2027",
            "starts_on": date(2026, 6, 1),
            "ends_on": date(2027, 3, 31),
            "is_active": True,
        }
        values.update(overrides)
        return AcademicYear.objects.create(**values)

    def make_section(self, **overrides):
        year = overrides.pop("academic_year", None) or self.make_year()
        grade = overrides.pop("grade_level", None) or self.make_grade()
        values = {"academic_year": year, "grade_level": grade, "name": "Rizal"}
        values.update(overrides)
        return Section.objects.create(**values)

    def make_teaching_class(self, **overrides):
        section = overrides.pop("section", None) or self.make_section()
        subject = overrides.pop("subject", None) or self.make_subject()
        values = {"section": section, "subject": subject}
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def make_assessment_teacher(self, username="deletion-assessment-teacher", **overrides):
        user_model = get_user_model()
        values = {
            "username": username,
            "password": "test-password",
            "role": user_model.Role.TEACHER,
        }
        values.update(overrides)
        return user_model.objects.create_user(**values)

    def make_assessment(self, **overrides):
        creator = overrides.pop("created_by", None) or self.make_assessment_teacher()
        values = {"title": "Quiz", "subject": "Mathematics", "created_by": creator}
        values.update(overrides)
        return Assessment.objects.create(**values)


class GradeLevelDeletionAPITests(CurriculumDeletionAPITestsMixin, APITestCase):
    def preview_url(self, pk):
        return reverse("academics:config-grade-level-deletion-preview", args=[pk])

    def detail_url(self, pk):
        return reverse("academics:config-grade-level-detail", args=[pk])

    def list_url(self):
        return reverse("academics:config-grade-level-list")

    def test_anonymous_preview_is_rejected(self):
        grade = self.make_grade()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_preview_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.student)

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_preview_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.teacher)

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_preview_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.parent)

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_preview_succeeds(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_preview_response_matches_the_approved_contract(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(
            response.data,
            {
                "resource_type": "grade_level",
                "resource_id": grade.pk,
                "is_active": True,
                "requires_deactivation": True,
                "has_blockers": False,
                "blocker_count": 0,
                "can_delete": False,
                "dependencies": [
                    {
                        "code": "curriculum_subject_offerings",
                        "label": "curriculum subject offerings",
                        "count": 0,
                    },
                    {"code": "sections", "label": "sections", "count": 0},
                ],
            },
        )

    def test_preview_for_inactive_zero_blocker_record_reports_can_delete(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertFalse(response.data["requires_deactivation"])
        self.assertFalse(response.data["has_blockers"])
        self.assertTrue(response.data["can_delete"])

    def test_preview_performs_no_writes(self):
        grade = self.make_grade()
        self.authenticate()

        self.client.get(self.preview_url(grade.pk))

        grade.refresh_from_db()
        self.assertTrue(grade.is_active)
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_preview_missing_record_returns_404(self):
        self.authenticate()

        response = self.client.get(self.preview_url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_anonymous_delete_is_rejected(self):
        grade = self.make_grade()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_delete_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.student)

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_delete_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.teacher)

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_delete_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.parent)

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_active_record_delete_returns_409(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_active_record_with_zero_blockers_still_cannot_be_deleted(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "active_record")

    def test_active_record_remains_unchanged(self):
        grade = self.make_grade()
        self.authenticate()

        self.client.delete(self.detail_url(grade.pk))

        self.assertTrue(
            GradeLevel.objects.filter(pk=grade.pk, is_active=True).exists()
        )

    def test_inactive_record_with_curriculum_subject_blocker_returns_409(self):
        grade = self.make_grade(is_active=False)
        self.make_curriculum_subject(grade_level=grade)
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "has_dependencies")
        self.assertEqual(response.data["blocker_count"], 1)

    def test_inactive_record_with_section_blocker_returns_409(self):
        grade = self.make_grade(is_active=False)
        self.make_section(grade_level=grade)
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["blocker_count"], 1)

    def test_blocked_record_and_dependencies_remain_unchanged(self):
        grade = self.make_grade(is_active=False)
        curriculum_subject = self.make_curriculum_subject(grade_level=grade)
        self.authenticate()

        self.client.delete(self.detail_url(grade.pk))

        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())
        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_inactive_record_with_zero_blockers_returns_204(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_successfully_deleted_record_no_longer_exists(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        self.client.delete(self.detail_url(grade.pk))

        self.assertFalse(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_delete_response_body_is_empty(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.content, b"")

    def test_repeated_delete_returns_404(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()
        self.client.delete(self.detail_url(grade.pk))

        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_put_remains_not_allowed(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.put(
            self.detail_url(grade.pk), {"name": "Changed", "position": 1}
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_collection_delete_remains_not_allowed(self):
        self.authenticate()

        response = self.client.delete(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_no_force_parameter_can_bypass_safety(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.delete(self.detail_url(grade.pk), {"force": "true"})

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_dependency_introduced_after_preview_blocks_delete(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()
        preview = self.client.get(self.preview_url(grade.pk))
        self.assertTrue(preview.data["can_delete"])

        self.make_curriculum_subject(grade_level=grade)
        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_target_activated_after_preview_blocks_delete(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()
        preview = self.client.get(self.preview_url(grade.pk))
        self.assertTrue(preview.data["can_delete"])

        grade.is_active = True
        grade.save()
        response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_simulated_protected_error_returns_safe_409(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        with mock.patch.object(
            GradeLevel, "delete", side_effect=ProtectedError("blocked", set())
        ):
            response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertNotIn("ProtectedError", str(response.data))
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_simulated_integrity_error_returns_safe_409(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        with mock.patch.object(
            GradeLevel, "delete", side_effect=IntegrityError("simulated")
        ):
            response = self.client.delete(self.detail_url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(GradeLevel.objects.filter(pk=grade.pk).exists())

    def test_unrelated_records_are_not_deleted(self):
        grade = self.make_grade(is_active=False)
        other_grade = self.make_grade(name="Grade 8", position=8)
        self.authenticate()

        self.client.delete(self.detail_url(grade.pk))

        self.assertTrue(GradeLevel.objects.filter(pk=other_grade.pk).exists())

    def test_dependency_ordering_is_deterministic(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(
            [dependency["code"] for dependency in response.data["dependencies"]],
            ["curriculum_subject_offerings", "sections"],
        )

    def test_blocker_count_equals_the_exact_service_total(self):
        grade = self.make_grade(is_active=False)
        self.make_curriculum_subject(grade_level=grade)
        # Both sections must share one academic year: AcademicYear enforces
        # at most one active row (academics_one_active_year) and rejects
        # overlapping date ranges, and make_section()'s default falls back
        # to a fresh make_year() — two independent calls would collide on
        # both constraints instead of exercising the section-count blocker.
        year = self.make_year()
        self.make_section(grade_level=grade, academic_year=year)
        self.make_section(grade_level=grade, academic_year=year, name="Mabini")
        self.authenticate()

        response = self.client.get(self.preview_url(grade.pk))

        self.assertEqual(response.data["blocker_count"], 3)


class SubjectDeletionAPITests(CurriculumDeletionAPITestsMixin, APITestCase):
    def preview_url(self, pk):
        return reverse("academics:config-subject-deletion-preview", args=[pk])

    def detail_url(self, pk):
        return reverse("academics:config-subject-detail", args=[pk])

    def list_url(self):
        return reverse("academics:config-subject-list")

    def test_anonymous_preview_is_rejected(self):
        subject = self.make_subject()

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_preview_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.student)

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_preview_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.teacher)

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_preview_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.parent)

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_preview_succeeds(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_preview_response_matches_the_approved_contract(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(
            response.data,
            {
                "resource_type": "subject",
                "resource_id": subject.pk,
                "is_active": True,
                "requires_deactivation": True,
                "has_blockers": False,
                "blocker_count": 0,
                "can_delete": False,
                "dependencies": [
                    {
                        "code": "curriculum_subject_offerings",
                        "label": "curriculum subject offerings",
                        "count": 0,
                    },
                    {
                        "code": "component_subjects",
                        "label": "component subjects",
                        "count": 0,
                    },
                    {
                        "code": "teaching_classes",
                        "label": "teaching classes",
                        "count": 0,
                    },
                ],
            },
        )

    def test_preview_performs_no_writes(self):
        subject = self.make_subject()
        self.authenticate()

        self.client.get(self.preview_url(subject.pk))

        subject.refresh_from_db()
        self.assertTrue(subject.is_active)

    def test_preview_missing_record_returns_404(self):
        self.authenticate()

        response = self.client.get(self.preview_url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_anonymous_delete_is_rejected(self):
        subject = self.make_subject()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_delete_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.student)

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_delete_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.teacher)

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_delete_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.parent)

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_active_record_delete_returns_409(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_active_record_remains_unchanged(self):
        subject = self.make_subject()
        self.authenticate()

        self.client.delete(self.detail_url(subject.pk))

        self.assertTrue(
            Subject.objects.filter(pk=subject.pk, is_active=True).exists()
        )

    def test_inactive_record_with_child_subject_blocker_returns_409(self):
        subject = self.make_subject(name="Science", is_active=False)
        self.make_subject(name="Biology", parent_subject=subject)
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["blocker_count"], 1)

    def test_inactive_record_with_curriculum_subject_blocker_returns_409(self):
        subject = self.make_subject(is_active=False)
        self.make_curriculum_subject(subject=subject)
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_inactive_record_with_teaching_class_blocker_returns_409(self):
        subject = self.make_subject(is_active=False)
        self.make_teaching_class(subject=subject)
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_blocked_record_and_dependencies_remain_unchanged(self):
        subject = self.make_subject(name="Science", is_active=False)
        child = self.make_subject(name="Biology", parent_subject=subject)
        self.authenticate()

        self.client.delete(self.detail_url(subject.pk))

        self.assertTrue(Subject.objects.filter(pk=subject.pk).exists())
        self.assertTrue(Subject.objects.filter(pk=child.pk).exists())

    def test_inactive_record_with_zero_blockers_returns_204(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_successfully_deleted_record_no_longer_exists(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        self.client.delete(self.detail_url(subject.pk))

        self.assertFalse(Subject.objects.filter(pk=subject.pk).exists())

    def test_delete_response_body_is_empty(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.content, b"")

    def test_repeated_delete_returns_404(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()
        self.client.delete(self.detail_url(subject.pk))

        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_put_remains_not_allowed(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.put(self.detail_url(subject.pk), {"name": "Changed"})

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_collection_delete_remains_not_allowed(self):
        self.authenticate()

        response = self.client.delete(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_no_force_parameter_can_bypass_safety(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.delete(
            self.detail_url(subject.pk), {"force": "true"}
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Subject.objects.filter(pk=subject.pk).exists())

    def test_dependency_introduced_after_preview_blocks_delete(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()
        preview = self.client.get(self.preview_url(subject.pk))
        self.assertTrue(preview.data["can_delete"])

        self.make_curriculum_subject(subject=subject)
        response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Subject.objects.filter(pk=subject.pk).exists())

    def test_simulated_protected_error_returns_safe_409(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        with mock.patch.object(
            Subject, "delete", side_effect=ProtectedError("blocked", set())
        ):
            response = self.client.delete(self.detail_url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Subject.objects.filter(pk=subject.pk).exists())

    def test_dependency_ordering_is_deterministic(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(subject.pk))

        self.assertEqual(
            [dependency["code"] for dependency in response.data["dependencies"]],
            [
                "curriculum_subject_offerings",
                "component_subjects",
                "teaching_classes",
            ],
        )


class CurriculumFrameworkDeletionAPITests(CurriculumDeletionAPITestsMixin, APITestCase):
    def preview_url(self, pk):
        return reverse("academics:config-framework-deletion-preview", args=[pk])

    def detail_url(self, pk):
        return reverse("academics:config-framework-detail", args=[pk])

    def list_url(self):
        return reverse("academics:config-framework-list")

    def test_anonymous_preview_is_rejected(self):
        framework = self.make_framework()

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_preview_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.student)

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_preview_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.teacher)

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_preview_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.parent)

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_preview_succeeds(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_preview_response_matches_the_approved_contract(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.get(self.preview_url(framework.pk))

        self.assertEqual(
            response.data,
            {
                "resource_type": "curriculum_framework",
                "resource_id": framework.pk,
                "is_active": True,
                "requires_deactivation": True,
                "has_blockers": False,
                "blocker_count": 0,
                "can_delete": False,
                "dependencies": [
                    {
                        "code": "curriculum_subject_offerings",
                        "label": "curriculum subject offerings",
                        "count": 0,
                    },
                ],
            },
        )

    def test_preview_performs_no_writes(self):
        framework = self.make_framework()
        self.authenticate()

        self.client.get(self.preview_url(framework.pk))

        framework.refresh_from_db()
        self.assertTrue(framework.is_active)

    def test_preview_missing_record_returns_404(self):
        self.authenticate()

        response = self.client.get(self.preview_url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_anonymous_delete_is_rejected(self):
        framework = self.make_framework()

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_delete_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.student)

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_delete_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.teacher)

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_delete_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.parent)

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_active_record_delete_returns_409(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_active_record_remains_unchanged(self):
        framework = self.make_framework()
        self.authenticate()

        self.client.delete(self.detail_url(framework.pk))

        self.assertTrue(
            CurriculumFramework.objects.filter(pk=framework.pk, is_active=True).exists()
        )

    def test_inactive_record_with_curriculum_subject_blocker_returns_409(self):
        framework = self.make_framework(is_active=False)
        self.make_curriculum_subject(framework=framework)
        self.authenticate()

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["blocker_count"], 1)

    def test_blocked_record_and_dependencies_remain_unchanged(self):
        framework = self.make_framework(is_active=False)
        curriculum_subject = self.make_curriculum_subject(framework=framework)
        self.authenticate()

        self.client.delete(self.detail_url(framework.pk))

        self.assertTrue(CurriculumFramework.objects.filter(pk=framework.pk).exists())
        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_inactive_record_with_zero_blockers_returns_204(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_successfully_deleted_record_no_longer_exists(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        self.client.delete(self.detail_url(framework.pk))

        self.assertFalse(CurriculumFramework.objects.filter(pk=framework.pk).exists())

    def test_delete_response_body_is_empty(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.content, b"")

    def test_repeated_delete_returns_404(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()
        self.client.delete(self.detail_url(framework.pk))

        response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_put_remains_not_allowed(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.put(
            self.detail_url(framework.pk), {"code": "X", "name": "Changed"}
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_collection_delete_remains_not_allowed(self):
        self.authenticate()

        response = self.client.delete(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_no_force_parameter_can_bypass_safety(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.delete(
            self.detail_url(framework.pk), {"force": "true"}
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(CurriculumFramework.objects.filter(pk=framework.pk).exists())

    def test_simulated_integrity_error_returns_safe_409(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        with mock.patch.object(
            CurriculumFramework, "delete", side_effect=IntegrityError("simulated")
        ):
            response = self.client.delete(self.detail_url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(CurriculumFramework.objects.filter(pk=framework.pk).exists())


class CurriculumSubjectDeletionAPITests(CurriculumDeletionAPITestsMixin, APITestCase):
    def preview_url(self, pk):
        return reverse(
            "academics:config-curriculum-subject-deletion-preview", args=[pk]
        )

    def detail_url(self, pk):
        return reverse("academics:config-curriculum-subject-detail", args=[pk])

    def list_url(self):
        return reverse("academics:config-curriculum-subject-list")

    def test_anonymous_preview_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_preview_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.student)

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_preview_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.teacher)

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_preview_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.parent)

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_preview_succeeds(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_preview_response_matches_the_approved_contract(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(
            response.data,
            {
                "resource_type": "curriculum_subject",
                "resource_id": curriculum_subject.pk,
                "is_active": True,
                "requires_deactivation": True,
                "has_blockers": False,
                "blocker_count": 0,
                "can_delete": False,
                "dependencies": [
                    {"code": "assessments", "label": "assessments", "count": 0},
                    {
                        "code": "linked_skills",
                        "label": "linked skills",
                        "count": 0,
                    },
                ],
            },
        )

    def test_preview_performs_no_writes(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        self.client.get(self.preview_url(curriculum_subject.pk))

        curriculum_subject.refresh_from_db()
        self.assertTrue(curriculum_subject.is_active)

    def test_preview_missing_record_returns_404(self):
        self.authenticate()

        response = self.client.get(self.preview_url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_anonymous_delete_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_delete_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.student)

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_delete_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.teacher)

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_delete_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.parent)

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_active_record_delete_returns_409(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_active_record_remains_unchanged(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertTrue(
            CurriculumSubject.objects.filter(
                pk=curriculum_subject.pk, is_active=True
            ).exists()
        )

    def test_inactive_record_with_linked_skill_blocker_returns_409(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        skill = self.make_skill()
        skill.curriculum_subjects.add(curriculum_subject)
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["blocker_count"], 1)

    def test_inactive_record_with_assessment_blocker_returns_409(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.make_assessment(curriculum_subject=curriculum_subject)
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["blocker_count"], 1)

    def test_blocked_record_and_dependencies_remain_unchanged(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        assessment = self.make_assessment(curriculum_subject=curriculum_subject)
        self.authenticate()

        self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )
        self.assertTrue(Assessment.objects.filter(pk=assessment.pk).exists())

    def test_inactive_record_with_zero_blockers_returns_204(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_successfully_deleted_record_no_longer_exists(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertFalse(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_delete_response_body_is_empty(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.content, b"")

    def test_repeated_delete_returns_404(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()
        self.client.delete(self.detail_url(curriculum_subject.pk))

        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_put_remains_not_allowed(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.put(self.detail_url(curriculum_subject.pk), {})

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_collection_delete_remains_not_allowed(self):
        self.authenticate()

        response = self.client.delete(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_no_force_parameter_can_bypass_safety(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.delete(
            self.detail_url(curriculum_subject.pk), {"force": "true"}
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_dependency_introduced_after_preview_blocks_delete(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()
        preview = self.client.get(self.preview_url(curriculum_subject.pk))
        self.assertTrue(preview.data["can_delete"])

        skill = self.make_skill()
        skill.curriculum_subjects.add(curriculum_subject)
        response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_simulated_protected_error_returns_safe_409(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        with mock.patch.object(
            CurriculumSubject, "delete", side_effect=ProtectedError("blocked", set())
        ):
            response = self.client.delete(self.detail_url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(
            CurriculumSubject.objects.filter(pk=curriculum_subject.pk).exists()
        )

    def test_dependency_ordering_is_deterministic(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.preview_url(curriculum_subject.pk))

        self.assertEqual(
            [dependency["code"] for dependency in response.data["dependencies"]],
            ["assessments", "linked_skills"],
        )

    def test_no_sensitive_payload_appears_in_blocked_response(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.make_assessment(
            curriculum_subject=curriculum_subject,
            title="Confidential Quiz Title",
            created_by=self.make_assessment_teacher(username="secretive-teacher"),
        )
        self.authenticate()

        response = self.client.delete(self.detail_url(curriculum_subject.pk))
        payload_text = str(response.data)

        self.assertNotIn("Confidential Quiz Title", payload_text)
        self.assertNotIn("secretive-teacher", payload_text)

    def test_no_sensitive_payload_appears_in_preview_response(self):
        curriculum_subject = self.make_curriculum_subject()
        self.make_assessment(
            curriculum_subject=curriculum_subject,
            title="Confidential Quiz Title",
            created_by=self.make_assessment_teacher(username="secretive-teacher"),
        )
        self.authenticate()

        response = self.client.get(self.preview_url(curriculum_subject.pk))
        payload_text = str(response.data)

        self.assertNotIn("Confidential Quiz Title", payload_text)
        self.assertNotIn("secretive-teacher", payload_text)
