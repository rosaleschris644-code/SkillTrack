from datetime import date
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import StudentEnrollment
from .services import create_student_enrollment
from .services import update_student_enrollment


class StudentEnrollmentAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="enrollment-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="enrollment-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="enrollment-student",
            password="test-password",
            first_name="Ada",
            last_name="Lovelace",
            role=user_model.Role.STUDENT,
        )
        cls.other_student = user_model.objects.create_user(
            username="enrollment-other-student",
            password="test-password",
            first_name="Grace",
            last_name="Hopper",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="enrollment-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def list_url(self):
        return reverse("academics:student-enrollment-list")

    def detail_url(self, enrollment):
        return reverse(
            "academics:student-enrollment-detail",
            args=[enrollment.pk],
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
        values = {
            "name": "Grade 7",
            "position": 7,
            "is_active": True,
        }
        values.update(overrides)
        return GradeLevel.objects.create(**values)

    def make_section(self, *, year=None, grade=None, name="Rizal"):
        return Section.objects.create(
            academic_year=year or self.make_year(),
            grade_level=grade or self.make_grade(),
            name=name,
        )

    def make_enrollment(self, *, student=None, section=None, **overrides):
        values = {
            "student": student or self.student,
            "section": section or self.make_section(),
            "start_date": date(2026, 6, 1),
            "end_date": None,
        }
        values.update(overrides)
        return create_student_enrollment(**values)

    def valid_payload(self, section, student=None, **overrides):
        values = {
            "student": (student or self.student).pk,
            "section": section.pk,
            "start_date": "2026-06-01",
            "end_date": None,
        }
        values.update(overrides)
        return values

    @patch("academics.models.timezone.localdate", return_value=date(2026, 9, 1))
    def test_admin_list_returns_exact_safe_nested_shape_without_n_plus_one(
        self,
        _localdate,
    ):
        section = self.make_section()
        enrollment = self.make_enrollment(section=section)
        year = section.academic_year
        grade = section.grade_level
        self.authenticate()

        with self.assertNumQueries(1):
            response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            [
                {
                    "id": enrollment.pk,
                    "student": {
                        "id": self.student.pk,
                        "username": "enrollment-student",
                        "first_name": "Ada",
                        "last_name": "Lovelace",
                        "is_active": True,
                    },
                    "section": {
                        "id": section.pk,
                        "name": "Rizal",
                        "academic_year": {
                            "id": year.pk,
                            "name": "2026-2027",
                            "starts_on": "2026-06-01",
                            "ends_on": "2027-03-31",
                            "is_active": True,
                        },
                        "grade_level": {
                            "id": grade.pk,
                            "name": "Grade 7",
                            "position": 7,
                            "is_active": True,
                        },
                    },
                    "start_date": "2026-06-01",
                    "end_date": None,
                    "effective_end_date": "2027-03-31",
                    "status": "CURRENT",
                }
            ],
        )

    def test_list_preserves_model_ordering(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        other_section = self.make_section(year=year, grade=grade, name="Mabini")
        self.make_enrollment(
            student=self.student,
            section=section,
            end_date=date(2026, 8, 15),
        )
        self.make_enrollment(
            student=self.other_student,
            section=other_section,
        )
        expected_ids = list(
            StudentEnrollment.objects.values_list("pk", flat=True)
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in response.data], expected_ids)

    def test_historical_enrollment_with_inactive_relationships_remains_readable(self):
        section = self.make_section()
        enrollment = self.make_enrollment(
            section=section,
            end_date=date(2026, 8, 15),
        )
        get_user_model().objects.filter(pk=self.student.pk).update(is_active=False)
        AcademicYear.objects.filter(pk=section.academic_year_id).update(
            is_active=False
        )
        GradeLevel.objects.filter(pk=section.grade_level_id).update(is_active=False)
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data[0]["id"], enrollment.pk)
        self.assertFalse(response.data[0]["student"]["is_active"])
        self.assertFalse(
            response.data[0]["section"]["academic_year"]["is_active"]
        )
        self.assertFalse(
            response.data[0]["section"]["grade_level"]["is_active"]
        )

    def test_absent_section_filter_returns_all_and_valid_filter_is_exact(self):
        year = self.make_year()
        grade = self.make_grade()
        first_section = self.make_section(year=year, grade=grade)
        second_section = self.make_section(year=year, grade=grade, name="Mabini")
        included = self.make_enrollment(
            student=self.student,
            section=first_section,
        )
        excluded = self.make_enrollment(
            student=self.other_student,
            section=second_section,
        )
        self.authenticate()

        all_response = self.client.get(self.list_url())
        filtered_response = self.client.get(
            self.list_url(),
            {"section": first_section.pk},
        )

        self.assertCountEqual(
            [row["id"] for row in all_response.data],
            [included.pk, excluded.pk],
        )
        self.assertEqual(
            [row["id"] for row in filtered_response.data],
            [included.pk],
        )

    def test_list_rejects_invalid_empty_or_repeated_section_filter(self):
        self.authenticate()

        for query_string in (
            "?section=0",
            "?section=-1",
            "?section=bad",
            "?section=",
            "?section=1&section=2",
        ):
            with self.subTest(query_string=query_string):
                response = self.client.get(self.list_url() + query_string)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("section", response.data)

    @patch("academics.models.timezone.localdate", return_value=date(2026, 9, 1))
    def test_admin_create_delegates_to_service_and_returns_derived_safe_shape(
        self,
        _localdate,
    ):
        section = self.make_section()
        self.authenticate()

        with patch(
            "academics.views.create_student_enrollment",
            wraps=create_student_enrollment,
        ) as mocked_create:
            response = self.client.post(
                self.list_url(),
                self.valid_payload(section),
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        mocked_create.assert_called_once_with(
            actor=self.admin_user,
            student=self.student,
            section=section,
            start_date=date(2026, 6, 1),
            end_date=None,
        )
        self.assertEqual(response.data["student"]["id"], self.student.pk)
        self.assertEqual(response.data["section"]["id"], section.pk)
        self.assertIsNone(response.data["end_date"])
        self.assertEqual(response.data["effective_end_date"], "2027-03-31")
        self.assertEqual(response.data["status"], "CURRENT")

    def test_create_rejects_invalid_student_or_section_identifiers(self):
        section = self.make_section()
        self.authenticate()
        cases = (
            ({**self.valid_payload(section), "student": "bad"}, "student"),
            ({**self.valid_payload(section), "student": 999_999}, "student"),
            ({**self.valid_payload(section), "section": "bad"}, "section"),
            ({**self.valid_payload(section), "section": 999_999}, "section"),
        )

        for payload, expected_field in cases:
            with self.subTest(expected_field=expected_field, payload=payload):
                response = self.client.post(self.list_url(), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(expected_field, response.data)

        self.assertFalse(StudentEnrollment.objects.exists())

    def test_create_rejects_ineligible_student_with_structured_error(self):
        section = self.make_section()
        inactive_student = get_user_model().objects.create_user(
            username="inactive-enrollment-student",
            password="test-password",
            role=get_user_model().Role.STUDENT,
            is_active=False,
        )
        self.authenticate()

        for user in (self.teacher, self.parent, inactive_student):
            with self.subTest(role=user.role):
                response = self.client.post(
                    self.list_url(),
                    self.valid_payload(section, user),
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(
                    response.data["student"],
                    ["Select an active student."],
                )
        self.assertFalse(StudentEnrollment.objects.exists())

    def test_create_rejects_fields_outside_the_write_contract(self):
        section = self.make_section()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            {
                **self.valid_payload(section),
                "status": "CURRENT",
                "effective_end_date": "2027-03-31",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["status"], ["This field is not allowed."])
        self.assertEqual(
            response.data["effective_end_date"],
            ["This field is not allowed."],
        )
        self.assertFalse(StudentEnrollment.objects.exists())

    def test_create_rejects_non_operational_section_with_structured_error(self):
        year = self.make_year(is_active=False)
        section = self.make_section(year=year)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["section"],
            ["Select a section whose academic year and grade level are active."],
        )
        self.assertFalse(StudentEnrollment.objects.exists())

    def test_create_rejects_invalid_date_and_overlap_without_persisting(self):
        year = self.make_year()
        grade = self.make_grade()
        first_section = self.make_section(year=year, grade=grade)
        second_section = self.make_section(year=year, grade=grade, name="Mabini")
        self.authenticate()

        date_response = self.client.post(
            self.list_url(),
            self.valid_payload(first_section, start_date="2026-05-31"),
            format="json",
        )
        self.assertEqual(date_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("start_date", date_response.data)
        self.assertFalse(StudentEnrollment.objects.exists())

        existing = self.make_enrollment(section=first_section)
        overlap_response = self.client.post(
            self.list_url(),
            self.valid_payload(second_section, start_date="2026-07-01"),
            format="json",
        )
        self.assertEqual(overlap_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section", overlap_response.data)
        self.assertEqual(StudentEnrollment.objects.count(), 1)
        self.assertTrue(StudentEnrollment.objects.filter(pk=existing.pk).exists())

    def test_create_translates_non_field_service_error(self):
        section = self.make_section()
        self.authenticate()

        with patch(
            "academics.views.create_student_enrollment",
            side_effect=ValidationError("Enrollment conflict."),
        ):
            response = self.client.post(
                self.list_url(),
                self.valid_payload(section),
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["non_field_errors"],
            ["Enrollment conflict."],
        )

    def test_date_only_patch_passes_only_supplied_field_and_preserves_others(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        self.authenticate()

        with patch(
            "academics.views.update_student_enrollment",
            wraps=update_student_enrollment,
        ) as mocked_update:
            response = self.client.patch(
                self.detail_url(enrollment),
                {"end_date": "2026-08-20"},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            mocked_update.call_args.kwargs,
            {
                "enrollment_id": enrollment.pk,
                "actor": self.admin_user,
                "end_date": date(2026, 8, 20),
            },
        )
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.student_id, self.student.pk)
        self.assertEqual(response.data["section"]["id"], enrollment.section_id)
        self.assertEqual(enrollment.start_date, date(2026, 6, 1))
        self.assertEqual(response.data["end_date"], "2026-08-20")

    def test_patch_explicit_null_clears_end_date(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        self.authenticate()

        response = self.client.patch(
            self.detail_url(enrollment),
            {"end_date": None},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        enrollment.refresh_from_db()
        self.assertIsNone(enrollment.end_date)

    def test_valid_identity_change_delegates_to_service(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        self.authenticate()

        with patch(
            "academics.views.update_student_enrollment",
            wraps=update_student_enrollment,
        ) as mocked_update:
            response = self.client.patch(
                self.detail_url(enrollment),
                {"student": self.other_student.pk},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        mocked_update.assert_called_once_with(
            enrollment_id=enrollment.pk,
            actor=self.admin_user,
            student=self.other_student,
        )
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.student_id, self.other_student.pk)

    def test_historical_date_patch_preserves_unchanged_inactive_relationships(self):
        section = self.make_section()
        enrollment = self.make_enrollment(
            section=section,
            end_date=date(2026, 8, 15),
        )
        get_user_model().objects.filter(pk=self.student.pk).update(is_active=False)
        AcademicYear.objects.filter(pk=section.academic_year_id).update(
            is_active=False
        )
        GradeLevel.objects.filter(pk=section.grade_level_id).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(enrollment),
            {"end_date": "2026-08-20"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.student_id, self.student.pk)
        self.assertEqual(enrollment.section_id, section.pk)
        self.assertEqual(enrollment.end_date, date(2026, 8, 20))

    def test_invalid_identity_patch_returns_structured_error_and_rolls_back(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        inactive_student = get_user_model().objects.create_user(
            username="inactive-student",
            password="test-password",
            role=get_user_model().Role.STUDENT,
            is_active=False,
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(enrollment),
            {"student": inactive_student.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["student"], ["Select an active student."])
        enrollment.refresh_from_db()
        self.assertEqual(enrollment.student_id, self.student.pk)

    def test_patch_missing_enrollment_returns_404(self):
        self.authenticate()

        response = self.client.patch(
            reverse("academics:student-enrollment-detail", args=[999_999]),
            {"end_date": None},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_admin_roles_are_forbidden_and_anonymous_is_unauthorized(self):
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.client.get(self.list_url())
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_collection_method_contract(self):
        self.authenticate()

        for method in ("patch", "delete", "put"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(
                    self.list_url(),
                    {},
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )

    def test_detail_method_contract_exposes_only_patch(self):
        enrollment = self.make_enrollment(end_date=date(2026, 8, 15))
        self.authenticate()

        for method in ("get", "post", "delete", "put"):
            with self.subTest(method=method):
                response = getattr(self.client, method)(
                    self.detail_url(enrollment),
                    {},
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )
        self.assertTrue(StudentEnrollment.objects.filter(pk=enrollment.pk).exists())
