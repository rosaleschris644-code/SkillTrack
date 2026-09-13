from datetime import date

from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Subject
from .models import TeachingClass


class TeachingClassAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="teaching-class-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="teaching-class-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.student = user_model.objects.create_user(
            username="teaching-class-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="teaching-class-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def list_url(self):
        return reverse("academics:teaching-class-list")

    def detail_url(self, teaching_class):
        return reverse(
            "academics:teaching-class-detail",
            args=[teaching_class.pk],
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

    def make_section(self, *, year=None, grade=None, **overrides):
        values = {
            "academic_year": year or self.make_year(),
            "grade_level": grade or self.make_grade(),
            "name": "Rizal",
        }
        values.update(overrides)
        return Section.objects.create(**values)

    def make_subject(self, **overrides):
        values = {"name": "Mathematics", "is_active": True}
        values.update(overrides)
        return Subject.objects.create(**values)

    def make_teaching_class(self, *, section=None, subject=None, **overrides):
        values = {
            "section": section or self.make_section(),
            "subject": subject or self.make_subject(),
            "is_active": True,
        }
        values.update(overrides)
        return TeachingClass.objects.create(**values)

    def valid_payload(self, section, subject, **overrides):
        values = {
            "section": section.pk,
            "subject": subject.pk,
            "is_active": True,
        }
        values.update(overrides)
        return values

    def test_administrator_get_returns_exact_safe_nested_shape(self):
        year = self.make_year()
        grade = self.make_grade()
        section = self.make_section(year=year, grade=grade)
        subject = self.make_subject()
        teaching_class = self.make_teaching_class(
            section=section,
            subject=subject,
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            [
                {
                    "id": teaching_class.pk,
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
                    "subject": {
                        "id": subject.pk,
                        "name": "Mathematics",
                        "is_active": True,
                    },
                    "is_active": True,
                }
            ],
        )

    def test_get_preserves_teaching_class_model_ordering(self):
        older_year = self.make_year(
            name="2025-2026",
            starts_on=date(2025, 6, 1),
            ends_on=date(2026, 3, 31),
            is_active=False,
        )
        newer_year = self.make_year()
        grade_seven = self.make_grade()
        grade_eight = self.make_grade(name="Grade 8", position=8)
        mathematics = self.make_subject()
        science = self.make_subject(name="Science")
        older = self.make_teaching_class(
            section=self.make_section(
                year=older_year,
                grade=grade_seven,
                name="Older",
            ),
            subject=mathematics,
        )
        later_grade = self.make_teaching_class(
            section=self.make_section(
                year=newer_year,
                grade=grade_eight,
                name="Rizal",
            ),
            subject=mathematics,
        )
        science_class = self.make_teaching_class(
            section=self.make_section(
                year=newer_year,
                grade=grade_seven,
                name="Rizal",
            ),
            subject=science,
        )
        mathematics_class = self.make_teaching_class(
            section=science_class.section,
            subject=mathematics,
        )
        self.authenticate()

        response = self.client.get(self.list_url())

        self.assertEqual(
            [row["id"] for row in response.data],
            [mathematics_class.pk, science_class.pk, later_grade.pk, older.pk],
        )

    def test_administrator_can_create_active_teaching_class(self):
        section = self.make_section()
        subject = self.make_subject()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section, subject),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["section"]["id"], section.pk)
        self.assertEqual(response.data["subject"]["id"], subject.pk)
        self.assertTrue(response.data["is_active"])

    def test_create_defaults_is_active_to_true_when_omitted(self):
        section = self.make_section()
        subject = self.make_subject()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            {"section": section.pk, "subject": subject.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["is_active"])

    def test_create_rejects_duplicate_section_and_subject(self):
        section = self.make_section()
        subject = self.make_subject()
        self.make_teaching_class(section=section, subject=subject)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section, subject),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["subject"],
            ["A class for this section and subject already exists."],
        )

    def test_create_rejects_section_with_inactive_academic_year(self):
        year = self.make_year(is_active=False)
        section = self.make_section(year=year)
        subject = self.make_subject()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section, subject),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["section"],
            [
                "Select a section whose academic year and grade level are "
                "active."
            ],
        )

    def test_create_rejects_section_with_inactive_grade_level(self):
        grade = self.make_grade(is_active=False)
        section = self.make_section(grade=grade)
        subject = self.make_subject()
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section, subject),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section", response.data)

    def test_create_rejects_inactive_subject(self):
        section = self.make_section()
        subject = self.make_subject(is_active=False)
        self.authenticate()

        response = self.client.post(
            self.list_url(),
            self.valid_payload(section, subject),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["subject"],
            ["Select an active subject."],
        )

    def test_create_rejects_malformed_missing_and_omitted_section(self):
        subject = self.make_subject()
        self.authenticate()

        for payload in (
            {"section": "bad", "subject": subject.pk},
            {"section": 999_999, "subject": subject.pk},
            {"subject": subject.pk},
        ):
            with self.subTest(payload=payload):
                response = self.client.post(
                    self.list_url(), payload, format="json"
                )
                self.assertEqual(
                    response.status_code, status.HTTP_400_BAD_REQUEST
                )
                self.assertIn("section", response.data)

    def test_create_rejects_malformed_missing_and_omitted_subject(self):
        section = self.make_section()
        self.authenticate()

        for payload in (
            {"section": section.pk, "subject": "bad"},
            {"section": section.pk, "subject": 999_999},
            {"section": section.pk},
        ):
            with self.subTest(payload=payload):
                response = self.client.post(
                    self.list_url(), payload, format="json"
                )
                self.assertEqual(
                    response.status_code, status.HTTP_400_BAD_REQUEST
                )
                self.assertIn("subject", response.data)

    def test_patch_changes_section(self):
        first = self.make_section()
        replacement = self.make_section(
            year=first.academic_year,
            grade=first.grade_level,
            name="Mabini",
        )
        teaching_class = self.make_teaching_class(section=first)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"section": replacement.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["section"]["id"], replacement.pk)

    def test_patch_changes_subject(self):
        teaching_class = self.make_teaching_class()
        replacement = self.make_subject(name="Science")
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"subject": replacement.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["subject"]["id"], replacement.pk)

    def test_patch_deactivates_teaching_class(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": False},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_patch_reactivates_when_parents_are_active(self):
        teaching_class = self.make_teaching_class(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])

    def test_patch_reactivation_rejects_inactive_academic_year(self):
        teaching_class = self.make_teaching_class(is_active=False)
        AcademicYear.objects.filter(
            pk=teaching_class.section.academic_year_id
        ).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section", response.data)

    def test_patch_reactivation_rejects_inactive_grade_level(self):
        teaching_class = self.make_teaching_class(is_active=False)
        GradeLevel.objects.filter(
            pk=teaching_class.section.grade_level_id
        ).update(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("section", response.data)

    def test_patch_reactivation_rejects_inactive_subject(self):
        teaching_class = self.make_teaching_class(is_active=False)
        Subject.objects.filter(pk=teaching_class.subject_id).update(
            is_active=False
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": True},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("subject", response.data)

    def test_historical_inactive_class_allows_idempotent_deactivation(self):
        teaching_class = self.make_teaching_class(is_active=False)
        AcademicYear.objects.filter(
            pk=teaching_class.section.academic_year_id
        ).update(is_active=False)
        GradeLevel.objects.filter(
            pk=teaching_class.section.grade_level_id
        ).update(is_active=False)
        Subject.objects.filter(pk=teaching_class.subject_id).update(
            is_active=False
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(teaching_class),
            {"is_active": False},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_historical_identity_change_requires_active_new_parents(self):
        historical = self.make_teaching_class(is_active=False)
        AcademicYear.objects.filter(
            pk=historical.section.academic_year_id
        ).update(is_active=False)
        Subject.objects.filter(pk=historical.subject_id).update(is_active=False)
        replacement_year = self.make_year(
            name="2027-2028",
            starts_on=date(2027, 6, 1),
            ends_on=date(2028, 3, 31),
        )
        replacement_section = self.make_section(
            year=replacement_year,
            grade=historical.section.grade_level,
            name="Mabini",
        )
        replacement_subject = self.make_subject(name="Science")
        self.authenticate()

        response = self.client.patch(
            self.detail_url(historical),
            {
                "section": replacement_section.pk,
                "subject": replacement_subject.pk,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["section"]["id"], replacement_section.pk
        )
        self.assertEqual(
            response.data["subject"]["id"], replacement_subject.pk
        )
        self.assertFalse(response.data["is_active"])

    def test_historical_identity_change_rejects_inactive_new_subject(self):
        historical = self.make_teaching_class(is_active=False)
        original_section_id = historical.section_id
        original_subject_id = historical.subject_id
        AcademicYear.objects.filter(
            pk=historical.section.academic_year_id
        ).update(is_active=False)
        GradeLevel.objects.filter(
            pk=historical.section.grade_level_id
        ).update(is_active=False)
        Subject.objects.filter(pk=original_subject_id).update(is_active=False)
        inactive_replacement = self.make_subject(
            name="Science",
            is_active=False,
        )
        self.authenticate()

        response = self.client.patch(
            self.detail_url(historical),
            {"subject": inactive_replacement.pk},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["subject"], ["Select an active subject."])
        historical.refresh_from_db()
        self.assertEqual(historical.section_id, original_section_id)
        self.assertEqual(historical.subject_id, original_subject_id)
        self.assertFalse(historical.is_active)

    def test_teacher_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden(self):
        self.authenticate(self.parent)
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_user_is_unauthorized(self):
        response = self.client.get(self.list_url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_unknown_detail_target_returns_404(self):
        self.authenticate()
        url = reverse("academics:teaching-class-detail", args=[999_999])

        response = self.client.patch(url, {"is_active": False}, format="json")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_delete_collection_and_detail_are_not_supported(self):
        teaching_class = self.make_teaching_class()
        self.authenticate()

        collection_response = self.client.delete(self.list_url())
        detail_response = self.client.delete(self.detail_url(teaching_class))

        self.assertEqual(
            collection_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            detail_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertTrue(
            TeachingClass.objects.filter(pk=teaching_class.pk).exists()
        )
