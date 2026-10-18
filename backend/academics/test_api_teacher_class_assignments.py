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
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment
from .services import create_teacher_class_assignment
from .services import update_teacher_class_assignment


class TeacherClassAssignmentAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="assignment-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="assignment-teacher",
            password="test-password",
            first_name="Ada",
            last_name="Lovelace",
            role=user_model.Role.TEACHER,
        )
        cls.other_teacher = user_model.objects.create_user(
            username="assignment-other-teacher",
            password="test-password",
            first_name="Grace",
            last_name="Hopper",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="assignment-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="assignment-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def list_url(self):
        return reverse("academics:teacher-class-assignment-list")

    def detail_url(self, assignment):
        return reverse(
            "academics:teacher-class-assignment-detail",
            args=[assignment.pk],
        )

    def make_teaching_class(self, **overrides):
        year = overrides.pop("year", None) or AcademicYear.objects.create(
            name="2026-2027",
            starts_on=date(2026, 6, 1),
            ends_on=date(2027, 3, 31),
            is_active=True,
        )
        grade = overrides.pop("grade", None) or GradeLevel.objects.create(
            name="Grade 7",
            position=7,
            is_active=True,
        )
        section = overrides.pop("section", None) or Section.objects.create(
            academic_year=year,
            grade_level=grade,
            name=overrides.pop("section_name", "Rizal"),
        )
        subject = overrides.pop("subject", None) or Subject.objects.create(
            name=overrides.pop("subject_name", "Mathematics"),
            is_active=True,
        )
        values = {
            "section": section,
            "subject": subject,
            "is_active": True,
        }
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def make_assignment(self, teaching_class=None, teacher=None, **overrides):
        values = {
            "teaching_class": teaching_class or self.make_teaching_class(),
            "teacher": teacher or self.teacher,
            "role": TeacherClassAssignment.Role.PRIMARY,
            "start_date": date(2026, 6, 1),
        }
        values.update(overrides)
        return create_teacher_class_assignment(**values)

    def valid_payload(self, teaching_class, teacher=None, **overrides):
        values = {
            "teaching_class": teaching_class.pk,
            "teacher": (teacher or self.teacher).pk,
            "role": TeacherClassAssignment.Role.PRIMARY,
            "start_date": "2026-06-01",
            "end_date": None,
        }
        values.update(overrides)
        return values

    @patch(
        "academics.models.timezone.localdate",
        return_value=date(2026, 9, 1),
    )
    def test_admin_list_returns_exact_safe_nested_shape(self, _localdate):
        teaching_class = self.make_teaching_class()
        assignment = self.make_assignment(teaching_class=teaching_class)
        year = teaching_class.section.academic_year
        grade = teaching_class.section.grade_level
        subject = teaching_class.subject
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            [
                {
                    "id": assignment.pk,
                    "teaching_class": {
                        "id": teaching_class.pk,
                        "section": {
                            "id": teaching_class.section.pk,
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
                        "subject": {
                            "id": subject.pk,
                            "name": "Mathematics",
                            "is_active": True,
                        },
                        "is_active": True,
                    },
                    "teacher": {
                        "id": self.teacher.pk,
                        "username": "assignment-teacher",
                        "first_name": "Ada",
                        "last_name": "Lovelace",
                        "is_active": True,
                    },
                    "role": "PRIMARY",
                    "start_date": "2026-06-01",
                    "end_date": None,
                    "effective_end_date": "2027-03-31",
                    "status": "CURRENT",
                }
            ],
        )

    def test_list_preserves_model_ordering(self):
        teaching_class = self.make_teaching_class()
        earlier = self.make_assignment(
            teaching_class=teaching_class,
            end_date=date(2026, 8, 31),
        )
        later = self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.other_teacher,
            start_date=date(2026, 9, 1),
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            [row["id"] for row in response.data],
            [later.pk, earlier.pk],
        )

    def test_list_filters_by_teaching_class(self):
        first_class = self.make_teaching_class()
        second_class = self.make_teaching_class(
            year=first_class.section.academic_year,
            grade=first_class.section.grade_level,
            section_name="Mabini",
            subject_name="Science",
        )
        included = self.make_assignment(teaching_class=first_class)
        self.make_assignment(
            teaching_class=second_class,
            teacher=self.other_teacher,
        )
        self.authenticate()

        response = self.client.get(
            self.list_url(),
            {"teaching_class": first_class.pk},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([row["id"] for row in response.data], [included.pk])

    def test_list_rejects_invalid_or_repeated_filter(self):
        self.authenticate()

        for query_string in (
            "?teaching_class=bad",
            "?teaching_class=0",
            "?teaching_class=-1",
            "?teaching_class=1&teaching_class=2",
        ):
            with self.subTest(query_string=query_string):
                response = self.client.get(self.list_url() + query_string)
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
                self.assertIn("teaching_class", response.data)

    def test_admin_can_create_primary_assignment(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(teaching_class),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        assignment = TeacherClassAssignment.objects.get(pk=response.data["id"])
        self.assertEqual(assignment.teaching_class_id, teaching_class.pk)
        self.assertEqual(assignment.teacher_id, self.teacher.pk)
        self.assertEqual(assignment.role, TeacherClassAssignment.Role.PRIMARY)

    def test_admin_can_create_covered_co_teacher_assignment(self):
        teaching_class = self.make_teaching_class()
        self.make_assignment(teaching_class=teaching_class)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(
                teaching_class,
                self.other_teacher,
                role=TeacherClassAssignment.Role.CO_TEACHER,
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "CO_TEACHER")
        self.assertEqual(response.data["teacher"]["id"], self.other_teacher.pk)

    def test_create_rejects_invalid_structural_fields(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()
        cases = (
            (
                {**self.valid_payload(teaching_class), "teaching_class": "bad"},
                "teaching_class",
            ),
            (
                {
                    **self.valid_payload(teaching_class),
                    "teaching_class": 999_999,
                },
                "teaching_class",
            ),
            (
                {**self.valid_payload(teaching_class), "teacher": "bad"},
                "teacher",
            ),
            (
                {**self.valid_payload(teaching_class), "teacher": 999_999},
                "teacher",
            ),
            ({**self.valid_payload(teaching_class), "role": "OWNER"}, "role"),
            (
                {
                    **self.valid_payload(teaching_class),
                    "start_date": "not-a-date",
                },
                "start_date",
            ),
        )

        for payload, expected_field in cases:
            with self.subTest(expected_field=expected_field, payload=payload):
                response = self.client.post(
                    self.list_url(), payload, format="json"
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
                self.assertIn(expected_field, response.data)

        self.assertEqual(TeacherClassAssignment.objects.count(), 0)

    def test_create_rejects_ineligible_teacher_with_field_error(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(teaching_class, self.student),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["teacher"], ["Select an active teacher."])
        self.assertEqual(TeacherClassAssignment.objects.count(), 0)

    def test_create_rejects_invalid_date_range_with_field_error(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(
                teaching_class,
                start_date="2026-07-01",
                end_date="2026-06-30",
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("end_date", response.data)
        self.assertEqual(TeacherClassAssignment.objects.count(), 0)

    def test_create_preserves_overlap_service_error(self):
        teaching_class = self.make_teaching_class()
        self.make_assignment(teaching_class=teaching_class)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(teaching_class, self.other_teacher),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["teaching_class"],
            [
                "A primary teacher assignment already covers this class on "
                "the selected dates."
            ],
        )
        self.assertEqual(TeacherClassAssignment.objects.count(), 1)

    def test_create_translates_non_field_service_error(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        with patch(
            "academics.views.create_teacher_class_assignment",
            side_effect=ValidationError("Assignment conflict."),
        ):
            response = self.client.post(
                self.list_url(),
                self.valid_payload(teaching_class),
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["non_field_errors"],
            ["Assignment conflict."],
        )

    def test_patch_passes_only_supplied_fields_to_service(self):
        teaching_class = self.make_teaching_class()
        assignment = self.make_assignment(teaching_class=teaching_class)
        self.authenticate()

        with patch(
            "academics.views.update_teacher_class_assignment",
            wraps=update_teacher_class_assignment,
        ) as mocked_update:
            response = self.client.patch(
                self.detail_url(assignment),
                {"end_date": "2027-02-28"},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["end_date"], "2027-02-28")
        self.assertEqual(
            mocked_update.call_args.kwargs,
            {
                "assignment_id": assignment.pk,
                "actor": self.admin_user,
                "end_date": date(2027, 2, 28),
            },
        )
        assignment.refresh_from_db()
        self.assertEqual(assignment.teaching_class_id, teaching_class.pk)
        self.assertEqual(assignment.teacher_id, self.teacher.pk)

    def test_patch_preserves_coverage_service_error_and_data(self):
        teaching_class = self.make_teaching_class()
        primary = self.make_assignment(teaching_class=teaching_class)
        co_teacher = self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.other_teacher,
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(primary),
            {"end_date": "2026-06-30"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("teaching_class", response.data)
        primary.refresh_from_db()
        co_teacher.refresh_from_db()
        self.assertIsNone(primary.end_date)
        self.assertEqual(
            co_teacher.role,
            TeacherClassAssignment.Role.CO_TEACHER,
        )

    def test_patch_missing_assignment_returns_404(self):
        self.authenticate()

        response = self.client.patch(
            reverse(
                "academics:teacher-class-assignment-detail",
                args=[999_999],
            ),
            {"end_date": None},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_delete_valid_assignment_returns_204(self):
        assignment = self.make_assignment()
        self.authenticate()

        response = self.client.delete(self.detail_url(assignment))

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            TeacherClassAssignment.objects.filter(pk=assignment.pk).exists()
        )

    def test_delete_preserves_coverage_service_error_and_rows(self):
        teaching_class = self.make_teaching_class()
        primary = self.make_assignment(teaching_class=teaching_class)
        co_teacher = self.make_assignment(
            teaching_class=teaching_class,
            teacher=self.other_teacher,
            role=TeacherClassAssignment.Role.CO_TEACHER,
        )
        self.authenticate()

        response = self.client.delete(self.detail_url(primary))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("teaching_class", response.data)
        self.assertTrue(
            TeacherClassAssignment.objects.filter(pk=primary.pk).exists()
        )
        self.assertTrue(
            TeacherClassAssignment.objects.filter(pk=co_teacher.pk).exists()
        )

    def test_delete_missing_assignment_returns_404(self):
        self.authenticate()

        response = self.client.delete(
            reverse(
                "academics:teacher-class-assignment-detail",
                args=[999_999],
            )
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_non_admin_roles_are_forbidden(self):
        for user in (self.teacher, self.student, self.parent):
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.client.get(self.list_url())
                self.assertEqual(
                    response.status_code,
                    status.HTTP_403_FORBIDDEN,
                )

    def test_teacher_cannot_self_assign(self):
        teaching_class = self.make_teaching_class()
        self.authenticate(self.teacher)

        response = self.client.post(
            self.list_url(),
            self.valid_payload(teaching_class),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(TeacherClassAssignment.objects.count(), 0)

    def test_anonymous_user_is_unauthorized(self):
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_put_and_collection_delete_are_not_supported(self):
        assignment = self.make_assignment()
        self.authenticate()

        put_response = self.client.put(
            self.detail_url(assignment),
            self.valid_payload(assignment.teaching_class),
            format="json",
        )
        delete_response = self.client.delete(self.list_url())

        self.assertEqual(
            put_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            delete_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertTrue(
            TeacherClassAssignment.objects.filter(pk=assignment.pk).exists()
        )
