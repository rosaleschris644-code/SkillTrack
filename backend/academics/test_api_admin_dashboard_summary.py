from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AcademicYear
from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import StudentEnrollment
from .models import Subject
from .models import TeacherClassAssignment
from .models import TeachingClass
from .services import get_admin_dashboard_summary


TODAY = date(2026, 10, 12)


class AdminDashboardSummaryTestMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="dashboard-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="dashboard-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
            is_active=False,
        )
        cls.student = user_model.objects.create_user(
            username="dashboard-student",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )
        cls.parent = user_model.objects.create_user(
            username="dashboard-parent",
            password="test-password",
            role=user_model.Role.PARENT,
            is_active=False,
        )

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
        number = GradeLevel.objects.count() + 1
        values = {
            "name": f"Grade {number}",
            "position": number,
            "is_active": True,
        }
        values.update(overrides)
        return GradeLevel.objects.create(**values)

    def make_section(self, year, grade=None, **overrides):
        values = {
            "academic_year": year,
            "grade_level": grade or self.make_grade(),
            "name": f"Section {Section.objects.count() + 1}",
        }
        values.update(overrides)
        return Section.objects.create(**values)

    def make_subject(self, **overrides):
        values = {
            "name": f"Subject {Subject.objects.count() + 1}",
            "is_active": True,
        }
        values.update(overrides)
        return Subject.objects.create(**values)

    def make_class(self, section, **overrides):
        values = {
            "section": section,
            "subject": self.make_subject(),
            "is_active": True,
        }
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def make_user(self, username, role, **overrides):
        values = {
            "username": username,
            "password": "test-password",
            "role": role,
        }
        values.update(overrides)
        return get_user_model().objects.create_user(**values)


class AdminDashboardSummaryAPITests(
    AdminDashboardSummaryTestMixin,
    APITestCase,
):
    def url(self):
        return reverse("academics:admin-dashboard-summary")

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_no_active_year_returns_exact_truthful_contract(self, _localdate):
        user_model = get_user_model()
        self.make_user(
            "active-learner",
            user_model.Role.STUDENT,
            is_active=True,
        )
        self.make_user(
            "awaiting-teacher",
            user_model.Role.TEACHER,
            password=None,
            is_active=False,
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "active_academic_year": None,
                "operational_reference_date": None,
                "school_setup": {
                    "sections_total": None,
                    "sections_without_active_classes": None,
                    "active_teaching_classes_total": None,
                    "active_teaching_classes_without_primary_teacher": None,
                    "active_students_total": 1,
                    "active_students_without_relevant_enrollment": None,
                },
                "curriculum": {
                    "effective_active_offerings_total": 0,
                    "effective_active_offerings_without_active_skills": 0,
                    "active_year_grade_levels_without_offerings": None,
                },
                "accounts": {
                    "managed_accounts_awaiting_setup": 1,
                },
            },
        )
        self.assertEqual(
            set(response.data),
            {
                "active_academic_year",
                "operational_reference_date",
                "school_setup",
                "curriculum",
                "accounts",
            },
        )

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_current_year_uses_today_and_includes_date_boundaries(self, _localdate):
        year = self.make_year(starts_on=TODAY, ends_on=date(2027, 3, 31))
        self.authenticate()

        start_response = self.client.get(self.url())

        self.assertEqual(start_response.data["active_academic_year"]["state"], "CURRENT")
        self.assertEqual(start_response.data["operational_reference_date"], "2026-10-12")

        AcademicYear.objects.filter(pk=year.pk).update(
            starts_on=date(2026, 6, 1),
            ends_on=TODAY,
        )
        end_response = self.client.get(self.url())
        self.assertEqual(end_response.data["active_academic_year"]["state"], "CURRENT")
        self.assertEqual(end_response.data["operational_reference_date"], "2026-10-12")

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_upcoming_year_uses_year_start_as_reference_date(self, _localdate):
        self.make_year(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data["active_academic_year"]["state"], "UPCOMING")
        self.assertEqual(response.data["operational_reference_date"], "2027-06-01")
        self.assertEqual(response.data["school_setup"]["sections_total"], 0)

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_ended_active_year_keeps_global_counts_and_nulls_year_counts(self, _localdate):
        self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data["active_academic_year"]["state"], "ENDED")
        self.assertIsNone(response.data["operational_reference_date"])
        school_setup = response.data["school_setup"]
        self.assertIsNone(school_setup["sections_total"])
        self.assertIsNone(school_setup["active_teaching_classes_total"])
        self.assertEqual(school_setup["active_students_total"], 0)
        self.assertIsNone(
            response.data["curriculum"][
                "active_year_grade_levels_without_offerings"
            ]
        )

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_operational_class_rule_is_consistent_across_section_and_class_counts(
        self,
        _localdate,
    ):
        year = self.make_year()
        active_grade = self.make_grade(name="Grade 7", position=7)
        inactive_grade = self.make_grade(
            name="Grade 8",
            position=8,
            is_active=False,
        )
        covered_section = self.make_section(year, active_grade, name="Rizal")
        empty_section = self.make_section(year, active_grade, name="Bonifacio")
        inactive_grade_section = self.make_section(
            year,
            inactive_grade,
            name="Mabini",
        )
        self.make_class(covered_section)
        self.make_class(covered_section, is_active=False)
        self.make_class(
            covered_section,
            subject=self.make_subject(is_active=False),
        )
        self.make_class(inactive_grade_section)
        self.assertIsNotNone(empty_section.pk)
        self.authenticate()

        response = self.client.get(self.url())

        setup = response.data["school_setup"]
        self.assertEqual(setup["sections_total"], 3)
        self.assertEqual(setup["sections_without_active_classes"], 2)
        self.assertEqual(setup["active_teaching_classes_total"], 1)
        self.assertEqual(
            setup["active_teaching_classes_without_primary_teacher"],
            1,
        )

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_only_valid_primary_teacher_coverage_satisfies_staffing(self, _localdate):
        user_model = get_user_model()
        year = self.make_year()
        section = self.make_section(year)
        valid_teacher = self.make_user("valid-teacher", user_model.Role.TEACHER)
        inactive_teacher = self.make_user(
            "inactive-teacher",
            user_model.Role.TEACHER,
            is_active=False,
        )
        wrong_role = self.make_user("wrong-role", user_model.Role.STUDENT)
        classes = [self.make_class(section) for _ in range(6)]
        TeacherClassAssignment.objects.bulk_create(
            [
                TeacherClassAssignment(
                    teaching_class=classes[0],
                    teacher=valid_teacher,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=TODAY,
                    end_date=TODAY,
                ),
                TeacherClassAssignment(
                    teaching_class=classes[1],
                    teacher=valid_teacher,
                    role=TeacherClassAssignment.Role.CO_TEACHER,
                    start_date=date(2026, 6, 1),
                ),
                TeacherClassAssignment(
                    teaching_class=classes[2],
                    teacher=valid_teacher,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=date(2026, 6, 1),
                    end_date=date(2026, 10, 11),
                ),
                TeacherClassAssignment(
                    teaching_class=classes[3],
                    teacher=valid_teacher,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=date(2026, 10, 13),
                ),
                TeacherClassAssignment(
                    teaching_class=classes[4],
                    teacher=inactive_teacher,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=date(2026, 6, 1),
                ),
                TeacherClassAssignment(
                    teaching_class=classes[5],
                    teacher=wrong_role,
                    role=TeacherClassAssignment.Role.PRIMARY,
                    start_date=date(2026, 6, 1),
                ),
            ]
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            response.data["school_setup"][
                "active_teaching_classes_without_primary_teacher"
            ],
            5,
        )

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_enrollment_count_is_per_student_and_uses_inclusive_dates(self, _localdate):
        user_model = get_user_model()
        year = self.make_year()
        section = self.make_section(year)
        other_year = AcademicYear.objects.create(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
        )
        other_section = self.make_section(other_year, name="Historical")
        enrolled = self.make_user("enrolled", user_model.Role.STUDENT)
        future = self.make_user("future", user_model.Role.STUDENT)
        expired = self.make_user("expired", user_model.Role.STUDENT)
        historical = self.make_user("historical", user_model.Role.STUDENT)
        inactive = self.make_user(
            "inactive-student",
            user_model.Role.STUDENT,
            is_active=False,
        )
        StudentEnrollment.objects.bulk_create(
            [
                StudentEnrollment(
                    student=enrolled,
                    section=section,
                    start_date=TODAY,
                    end_date=TODAY,
                ),
                StudentEnrollment(
                    student=enrolled,
                    section=section,
                    start_date=date(2026, 6, 1),
                ),
                StudentEnrollment(
                    student=future,
                    section=section,
                    start_date=date(2026, 10, 13),
                ),
                StudentEnrollment(
                    student=expired,
                    section=section,
                    start_date=date(2026, 6, 1),
                    end_date=date(2026, 10, 11),
                ),
                StudentEnrollment(
                    student=historical,
                    section=other_section,
                    start_date=date(2025, 6, 1),
                ),
                StudentEnrollment(
                    student=inactive,
                    section=section,
                    start_date=date(2026, 6, 1),
                ),
            ]
        )
        self.authenticate()

        response = self.client.get(self.url())

        setup = response.data["school_setup"]
        self.assertEqual(setup["active_students_total"], 4)
        self.assertEqual(setup["active_students_without_relevant_enrollment"], 3)

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_curriculum_counts_require_active_parents_and_active_skills(self, _localdate):
        year = self.make_year()
        covered_grade = self.make_grade(name="Grade 7", position=7)
        uncovered_grade = self.make_grade(name="Grade 8", position=8)
        inactive_grade = self.make_grade(
            name="Grade 9",
            position=9,
            is_active=False,
        )
        self.make_section(year, covered_grade, name="Rizal")
        self.make_section(year, uncovered_grade, name="Bonifacio")
        framework = CurriculumFramework.objects.create(
            code="K12",
            name="Revised K-12",
        )
        inactive_framework = CurriculumFramework.objects.create(
            code="OLD",
            name="Inactive framework",
            is_active=False,
        )
        covered = CurriculumSubject.objects.create(
            framework=framework,
            subject=self.make_subject(name="Mathematics"),
            grade_level=covered_grade,
        )
        no_skills = CurriculumSubject.objects.create(
            framework=framework,
            subject=self.make_subject(name="Science"),
            grade_level=covered_grade,
        )
        inactive_skill_only = CurriculumSubject.objects.create(
            framework=framework,
            subject=self.make_subject(name="English"),
            grade_level=covered_grade,
        )
        CurriculumSubject.objects.create(
            framework=inactive_framework,
            subject=self.make_subject(name="History"),
            grade_level=covered_grade,
        )
        CurriculumSubject.objects.create(
            framework=framework,
            subject=self.make_subject(name="Arts"),
            grade_level=inactive_grade,
        )
        Skill.objects.create(name="Algebra").curriculum_subjects.add(covered)
        Skill.objects.create(
            name="Retired skill",
            is_active=False,
        ).curriculum_subjects.add(inactive_skill_only)
        self.assertIsNotNone(no_skills.pk)
        self.authenticate()

        response = self.client.get(self.url())

        curriculum = response.data["curriculum"]
        self.assertEqual(curriculum["effective_active_offerings_total"], 3)
        self.assertEqual(
            curriculum["effective_active_offerings_without_active_skills"],
            2,
        )
        self.assertEqual(
            curriculum["active_year_grade_levels_without_offerings"],
            1,
        )

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_account_setup_count_excludes_admins_and_usable_passwords(self, _localdate):
        user_model = get_user_model()
        for role, suffix in (
            (user_model.Role.TEACHER, "teacher"),
            (user_model.Role.STUDENT, "student"),
            (user_model.Role.PARENT, "parent"),
        ):
            self.make_user(
                f"awaiting-{suffix}",
                role,
                password=None,
                is_active=False,
            )
        self.make_user(
            "awaiting-admin",
            user_model.Role.ADMIN,
            password=None,
            is_active=False,
        )
        self.make_user(
            "configured-inactive",
            user_model.Role.TEACHER,
            is_active=False,
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            response.data["accounts"]["managed_accounts_awaiting_setup"],
            3,
        )

    def test_only_admins_can_access_summary(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.client.force_authenticate(user=user)
                response = self.client.get(self.url())
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.authenticate()
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_200_OK)


class AdminDashboardSummaryQueryTests(
    AdminDashboardSummaryTestMixin,
    TestCase,
):
    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_query_count_is_bounded_for_populated_usable_year(self, _localdate):
        year = self.make_year()
        section = self.make_section(year)
        self.make_class(section)

        with self.assertNumQueries(7):
            get_admin_dashboard_summary()

    @patch("academics.services.timezone.localdate", return_value=TODAY)
    def test_query_count_is_bounded_without_active_year(self, _localdate):
        with self.assertNumQueries(3):
            get_admin_dashboard_summary()
