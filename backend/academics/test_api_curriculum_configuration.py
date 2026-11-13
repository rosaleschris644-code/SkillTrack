from unittest import mock

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Subject


class CurriculumConfigurationAPITestsMixin:
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="config-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="config-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="config-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="config-parent",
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


class GradeLevelConfigAPITests(CurriculumConfigurationAPITestsMixin, APITestCase):
    def url(self, pk=None):
        if pk is None:
            return reverse("academics:config-grade-level-list")
        return reverse("academics:config-grade-level-detail", args=[pk])

    def test_anonymous_access_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_access_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_access_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_access_succeeds(self):
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_active_records_are_returned_by_default(self):
        self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Grade 7"],
        )

    def test_inactive_records_are_excluded_by_default(self):
        self.make_grade(name="Grade 7", position=7, is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_include_inactive_true_includes_inactive_records(self):
        self.make_grade(name="Grade 7", position=7, is_active=False)
        self.authenticate()

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_invalid_include_inactive_values_do_not_include_inactive(self):
        self.make_grade(name="Grade 7", position=7, is_active=False)
        self.authenticate()

        for raw_value in ("false", "0", "yes", "TRUE", ""):
            with self.subTest(include_inactive=raw_value):
                response = self.client.get(
                    self.url(), {"include_inactive": raw_value}
                )
                self.assertEqual(response.data, [])

    def test_retrieve_returns_the_expected_serialized_record(self):
        grade = self.make_grade(name="Grade 8", position=8)
        self.authenticate()

        response = self.client.get(self.url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "id": grade.pk,
                "name": "Grade 8",
                "position": 8,
                "is_active": True,
            },
        )

    def test_administrator_can_retrieve_an_inactive_record_directly(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_missing_id_returns_404(self):
        self.authenticate()

        response = self.client.get(self.url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_grade_levels_use_deterministic_ordering(self):
        self.make_grade(name="Grade 9", position=9)
        self.make_grade(name="Grade 7", position=7)
        self.make_grade(name="Grade 8", position=8)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Grade 7", "Grade 8", "Grade 9"],
        )

    def test_put_remains_unsupported(self):
        # Detail DELETE is intentionally enabled by Phase 2C-3C (see
        # test_api_curriculum_deletion.py, the single owner of DELETE
        # safety behavior) — only PUT remains unsupported here.
        grade = self.make_grade()
        self.authenticate()

        put_response = self.client.put(
            self.url(grade.pk), {"name": "Changed", "position": 1}
        )
        self.assertEqual(
            put_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_grade()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "name", "position", "is_active"},
        )

    def test_anonymous_post_is_rejected(self):
        response = self.client.post(self.url(), {"name": "Grade 7", "position": 7})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_post_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.post(self.url(), {"name": "Grade 7", "position": 7})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_post_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.post(self.url(), {"name": "Grade 7", "position": 7})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_post_is_rejected(self):
        self.authenticate(self.parent)

        response = self.client.post(self.url(), {"name": "Grade 7", "position": 7})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_patch_is_rejected(self):
        grade = self.make_grade()

        response = self.client.patch(self.url(grade.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_patch_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.student)

        response = self.client.patch(self.url(grade.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_patch_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.teacher)

        response = self.client.patch(self.url(grade.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_patch_is_rejected(self):
        grade = self.make_grade()
        self.authenticate(self.parent)

        response = self.client.patch(self.url(grade.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_can_create_a_grade_level(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Grade 10", "position": 10})

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(
            GradeLevel.objects.filter(name="Grade 10", position=10).exists()
        )

    def test_create_response_matches_read_serializer_contract(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Grade 10", "position": 10})

        grade = GradeLevel.objects.get(name="Grade 10")
        self.assertEqual(
            response.data,
            {
                "id": grade.pk,
                "name": "Grade 10",
                "position": 10,
                "is_active": True,
            },
        )

    def test_create_omitting_is_active_defaults_to_true(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Grade 11", "position": 11})

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["is_active"])
        grade = GradeLevel.objects.get(name="Grade 11")
        self.assertTrue(grade.is_active)

    def test_create_explicit_is_active_false_is_preserved(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"name": "Grade 12", "position": 12, "is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data["is_active"])

    def test_patch_omitting_is_active_preserves_existing_value(self):
        grade = self.make_grade(name="Grade 7", position=7, is_active=False)
        self.authenticate()

        response = self.client.patch(self.url(grade.pk), {"name": "Grade Seven"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        grade.refresh_from_db()
        self.assertFalse(grade.is_active)

    def test_administrator_can_update_a_grade_level(self):
        grade = self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.patch(self.url(grade.pk), {"name": "Grade Seven"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        grade.refresh_from_db()
        self.assertEqual(grade.name, "Grade Seven")

    def test_update_response_matches_read_serializer_contract(self):
        grade = self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.patch(self.url(grade.pk), {"name": "Grade Seven"})

        self.assertEqual(
            response.data,
            {
                "id": grade.pk,
                "name": "Grade Seven",
                "position": 7,
                "is_active": True,
            },
        )

    def test_create_trims_the_name(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"name": "  Grade 9  ", "position": 9}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Grade 9")

    def test_blank_name_is_rejected(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "   ", "position": 5})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)

    def test_invalid_position_is_rejected(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Grade Zero", "position": 0})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_duplicate_name_is_rejected_through_constraint_validation(self):
        self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.post(self.url(), {"name": "grade 7", "position": 8})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        # Expression-based (Lower(name)) UniqueConstraint has no single
        # field to attach to, so Django keys it under NON_FIELD_ERRORS
        # ("__all__") — distinct from the "non_field_errors" key the
        # IntegrityError backstop uses, proving this came from
        # validate_constraints() and not the database backstop.
        self.assertIn("__all__", response.data)
        self.assertNotIn("non_field_errors", response.data)

    def test_duplicate_position_is_rejected_through_constraint_validation(self):
        self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.post(
            self.url(), {"name": "Grade Seven", "position": 7}
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("position", response.data)
        self.assertNotIn("non_field_errors", response.data)

    def test_patch_duplicate_position_is_rejected_through_constraint_validation(self):
        self.make_grade(name="Grade 7", position=7)
        other = self.make_grade(name="Grade 8", position=8)
        self.authenticate()

        response = self.client.patch(self.url(other.pk), {"position": 7})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("position", response.data)
        self.assertNotIn("non_field_errors", response.data)

    def test_integrity_error_backstop_handles_a_post_validation_race(self):
        """A genuine race — two concurrent requests both passing validation
        before either commits — can only surface as an IntegrityError from
        save() itself, never as a validation-layer rejection. The payload
        here is valid and unique, so it passes serializer.is_valid() and
        the model's own full_clean()/validate_constraints() cleanly; only
        the database write is forced to fail, exactly like a real race
        would, proving the transaction.atomic() + IntegrityError backstop
        still turns that into a clean 400 rather than a 500.
        """
        self.authenticate()

        with mock.patch.object(
            GradeLevel, "save", side_effect=IntegrityError("simulated race")
        ):
            response = self.client.post(
                self.url(), {"name": "Grade 10", "position": 10}
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("non_field_errors", response.data)

    def test_deactivation_succeeds(self):
        grade = self.make_grade()
        self.authenticate()

        response = self.client.patch(self.url(grade.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        grade.refresh_from_db()
        self.assertFalse(grade.is_active)

    def test_deactivated_record_is_excluded_from_default_list(self):
        grade = self.make_grade()
        self.authenticate()
        self.client.patch(self.url(grade.pk), {"is_active": False})

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_deactivated_record_appears_with_include_inactive_true(self):
        grade = self.make_grade()
        self.authenticate()
        self.client.patch(self.url(grade.pk), {"is_active": False})

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_deactivated_record_remains_directly_retrievable(self):
        grade = self.make_grade()
        self.authenticate()
        self.client.patch(self.url(grade.pk), {"is_active": False})

        response = self.client.get(self.url(grade.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_reactivation_succeeds(self):
        grade = self.make_grade(is_active=False)
        self.authenticate()

        response = self.client.patch(self.url(grade.pk), {"is_active": True})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])
        grade.refresh_from_db()
        self.assertTrue(grade.is_active)


class SubjectConfigAPITests(CurriculumConfigurationAPITestsMixin, APITestCase):
    def url(self, pk=None):
        if pk is None:
            return reverse("academics:config-subject-list")
        return reverse("academics:config-subject-detail", args=[pk])

    def test_anonymous_access_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_access_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_access_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_access_succeeds(self):
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_active_records_are_returned_by_default(self):
        self.make_subject(name="Mathematics")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Mathematics"],
        )

    def test_inactive_records_are_excluded_by_default(self):
        self.make_subject(name="Mathematics", is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_include_inactive_true_includes_inactive_records(self):
        self.make_subject(name="Mathematics", is_active=False)
        self.authenticate()

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_invalid_include_inactive_values_do_not_include_inactive(self):
        self.make_subject(name="Mathematics", is_active=False)
        self.authenticate()

        for raw_value in ("false", "0", "yes", "TRUE", ""):
            with self.subTest(include_inactive=raw_value):
                response = self.client.get(
                    self.url(), {"include_inactive": raw_value}
                )
                self.assertEqual(response.data, [])

    def test_retrieve_returns_the_expected_serialized_record(self):
        subject = self.make_subject(name="Science")
        self.authenticate()

        response = self.client.get(self.url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "id": subject.pk,
                "name": "Science",
                "parent_subject": None,
                "parent_subject_name": None,
                "is_active": True,
            },
        )

    def test_administrator_can_retrieve_an_inactive_record_directly(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_missing_id_returns_404(self):
        self.authenticate()

        response = self.client.get(self.url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_subjects_use_deterministic_ordering(self):
        self.make_subject(name="Science")
        self.make_subject(name="Arts")
        self.make_subject(name="Mathematics")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Arts", "Mathematics", "Science"],
        )

    def test_subject_parent_fields_serialize_correctly(self):
        parent = self.make_subject(name="Science")
        child = self.make_subject(name="Biology", parent_subject=parent)
        self.authenticate()

        response = self.client.get(self.url(child.pk))

        self.assertEqual(response.data["parent_subject"], parent.pk)
        self.assertEqual(response.data["parent_subject_name"], "Science")

        root_response = self.client.get(self.url(parent.pk))
        self.assertIsNone(root_response.data["parent_subject"])
        self.assertIsNone(root_response.data["parent_subject_name"])

    def test_put_remains_unsupported(self):
        # Detail DELETE is intentionally enabled by Phase 2C-3C (see
        # test_api_curriculum_deletion.py, the single owner of DELETE
        # safety behavior) — only PUT remains unsupported here.
        subject = self.make_subject()
        self.authenticate()

        put_response = self.client.put(self.url(subject.pk), {"name": "Changed"})
        self.assertEqual(
            put_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_subject()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "name", "parent_subject", "parent_subject_name", "is_active"},
        )

    def test_anonymous_post_is_rejected(self):
        response = self.client.post(self.url(), {"name": "Science"})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_post_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.post(self.url(), {"name": "Science"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_post_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.post(self.url(), {"name": "Science"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_post_is_rejected(self):
        self.authenticate(self.parent)

        response = self.client.post(self.url(), {"name": "Science"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_patch_is_rejected(self):
        subject = self.make_subject()

        response = self.client.patch(self.url(subject.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_patch_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.student)

        response = self.client.patch(self.url(subject.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_patch_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.teacher)

        response = self.client.patch(self.url(subject.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_patch_is_rejected(self):
        subject = self.make_subject()
        self.authenticate(self.parent)

        response = self.client.patch(self.url(subject.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_can_create_a_root_subject(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Science"})

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        subject = Subject.objects.get(name="Science")
        self.assertEqual(
            response.data,
            {
                "id": subject.pk,
                "name": "Science",
                "parent_subject": None,
                "parent_subject_name": None,
                "is_active": True,
            },
        )

    def test_administrator_can_create_a_component_subject(self):
        parent = self.make_subject(name="Science")
        self.authenticate()

        response = self.client.post(
            self.url(), {"name": "Biology", "parent_subject": parent.pk}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["parent_subject"], parent.pk)
        self.assertEqual(response.data["parent_subject_name"], "Science")

    def test_administrator_can_update_a_subject(self):
        subject = self.make_subject(name="Mathematics")
        self.authenticate()

        response = self.client.patch(self.url(subject.pk), {"name": "Math"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        subject.refresh_from_db()
        self.assertEqual(subject.name, "Math")

    def test_update_can_set_the_parent(self):
        parent = self.make_subject(name="Science")
        child = self.make_subject(name="Biology")
        self.authenticate()

        response = self.client.patch(
            self.url(child.pk), {"parent_subject": parent.pk}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["parent_subject"], parent.pk)
        self.assertEqual(response.data["parent_subject_name"], "Science")

    def test_update_can_clear_the_parent(self):
        parent = self.make_subject(name="Science")
        child = self.make_subject(name="Biology", parent_subject=parent)
        self.authenticate()

        # format="json" is required here: the default multipart test
        # encoder cannot encode a literal None, so a bare {"parent_subject":
        # None} would be sent as the string "None", not JSON null.
        response = self.client.patch(
            self.url(child.pk), {"parent_subject": None}, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data["parent_subject"])
        self.assertIsNone(response.data["parent_subject_name"])

    def test_create_omitting_is_active_defaults_to_true(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Geography"})

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["is_active"])
        subject = Subject.objects.get(name="Geography")
        self.assertTrue(subject.is_active)

    def test_create_explicit_is_active_false_is_preserved(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"name": "History", "is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data["is_active"])

    def test_patch_omitting_is_active_preserves_existing_value(self):
        subject = self.make_subject(name="Mathematics", is_active=False)
        self.authenticate()

        response = self.client.patch(self.url(subject.pk), {"name": "Math"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        subject.refresh_from_db()
        self.assertFalse(subject.is_active)

    def test_self_parent_is_rejected(self):
        subject = self.make_subject(name="Science")
        self.authenticate()

        response = self.client.patch(
            self.url(subject.pk), {"parent_subject": subject.pk}
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_create_trims_the_name(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "  Science  "})

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["name"], "Science")

    def test_blank_name_is_rejected(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "   "})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)

    def test_duplicate_name_is_rejected_with_the_friendly_clean_message_only(self):
        self.make_subject(name="Mathematics")
        self.authenticate()

        response = self.client.post(self.url(), {"name": "mathematics"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        # clean() raises first, so validate_constraints() (which backs the
        # same Lower(name) constraint) is never reached — exactly one
        # message, the model's own friendly one, not a duplicate generic
        # constraint message appended alongside it.
        self.assertEqual(
            response.data["name"],
            ["A subject with this name already exists."],
        )

    def test_deactivation_succeeds(self):
        subject = self.make_subject()
        self.authenticate()

        response = self.client.patch(self.url(subject.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_deactivated_record_is_excluded_from_default_list(self):
        subject = self.make_subject()
        self.authenticate()
        self.client.patch(self.url(subject.pk), {"is_active": False})

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_deactivated_record_appears_with_include_inactive_true(self):
        subject = self.make_subject()
        self.authenticate()
        self.client.patch(self.url(subject.pk), {"is_active": False})

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_deactivated_record_remains_directly_retrievable(self):
        subject = self.make_subject()
        self.authenticate()
        self.client.patch(self.url(subject.pk), {"is_active": False})

        response = self.client.get(self.url(subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_reactivation_succeeds(self):
        subject = self.make_subject(is_active=False)
        self.authenticate()

        response = self.client.patch(self.url(subject.pk), {"is_active": True})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])


class CurriculumFrameworkConfigAPITests(
    CurriculumConfigurationAPITestsMixin, APITestCase
):
    def url(self, pk=None):
        if pk is None:
            return reverse("academics:config-framework-list")
        return reverse("academics:config-framework-detail", args=[pk])

    def test_anonymous_access_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_access_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_access_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_access_succeeds(self):
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_active_records_are_returned_by_default(self):
        self.make_framework(code="K12", name="Revised K-12")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Revised K-12"],
        )

    def test_inactive_records_are_excluded_by_default(self):
        self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_include_inactive_true_includes_inactive_records(self):
        self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_invalid_include_inactive_values_do_not_include_inactive(self):
        self.make_framework(is_active=False)
        self.authenticate()

        for raw_value in ("false", "0", "yes", "TRUE", ""):
            with self.subTest(include_inactive=raw_value):
                response = self.client.get(
                    self.url(), {"include_inactive": raw_value}
                )
                self.assertEqual(response.data, [])

    def test_retrieve_returns_the_expected_serialized_record(self):
        framework = self.make_framework(code="K12", name="Revised K-12")
        self.authenticate()

        response = self.client.get(self.url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "id": framework.pk,
                "code": "K12",
                "name": "Revised K-12",
                "is_active": True,
                "version": "",
                "effective_from": None,
            },
        )

    def test_administrator_can_retrieve_an_inactive_record_directly(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_missing_id_returns_404(self):
        self.authenticate()

        response = self.client.get(self.url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_frameworks_use_deterministic_ordering(self):
        self.make_framework(code="B", name="Beta Framework")
        self.make_framework(code="A", name="Alpha Framework")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [row["name"] for row in response.data],
            ["Alpha Framework", "Beta Framework"],
        )

    def test_put_remains_unsupported(self):
        # Detail DELETE is intentionally enabled by Phase 2C-3C (see
        # test_api_curriculum_deletion.py, the single owner of DELETE
        # safety behavior) — only PUT remains unsupported here.
        framework = self.make_framework()
        self.authenticate()

        put_response = self.client.put(
            self.url(framework.pk), {"code": "X", "name": "Changed"}
        )
        self.assertEqual(
            put_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_framework()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "code", "name", "is_active", "version", "effective_from"},
        )

    def test_anonymous_post_is_rejected(self):
        response = self.client.post(self.url(), {"code": "K12", "name": "Revised K-12"})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_post_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.post(self.url(), {"code": "K12", "name": "Revised K-12"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_post_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.post(self.url(), {"code": "K12", "name": "Revised K-12"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_post_is_rejected(self):
        self.authenticate(self.parent)

        response = self.client.post(self.url(), {"code": "K12", "name": "Revised K-12"})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_patch_is_rejected(self):
        framework = self.make_framework()

        response = self.client.patch(self.url(framework.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_patch_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.student)

        response = self.client.patch(self.url(framework.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_patch_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.teacher)

        response = self.client.patch(self.url(framework.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_patch_is_rejected(self):
        framework = self.make_framework()
        self.authenticate(self.parent)

        response = self.client.patch(self.url(framework.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_can_create_a_framework(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"code": "K12", "name": "Revised K-12"}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        framework = CurriculumFramework.objects.get(code="K12")
        self.assertEqual(
            response.data,
            {
                "id": framework.pk,
                "code": "K12",
                "name": "Revised K-12",
                "is_active": True,
                "version": "",
                "effective_from": None,
            },
        )

    def test_administrator_can_update_a_framework(self):
        framework = self.make_framework(code="K12", name="Revised K-12")
        self.authenticate()

        response = self.client.patch(
            self.url(framework.pk), {"name": "Revised K-12 Curriculum"}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        framework.refresh_from_db()
        self.assertEqual(framework.name, "Revised K-12 Curriculum")

    def test_create_omitting_is_active_defaults_to_true(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"code": "MATATAG", "name": "MATATAG Curriculum"}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["is_active"])
        framework = CurriculumFramework.objects.get(code="MATATAG")
        self.assertTrue(framework.is_active)

    def test_create_explicit_is_active_false_is_preserved(self):
        self.authenticate()

        response = self.client.post(
            self.url(),
            {"code": "OLD", "name": "Old Curriculum", "is_active": False},
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data["is_active"])

    def test_patch_omitting_is_active_preserves_existing_value(self):
        framework = self.make_framework(
            code="K12", name="Revised K-12", is_active=False
        )
        self.authenticate()

        response = self.client.patch(
            self.url(framework.pk), {"name": "Revised K-12 Curriculum"}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        framework.refresh_from_db()
        self.assertFalse(framework.is_active)

    def test_create_trims_code_and_name(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"code": "  K12  ", "name": "  Revised K-12  "}
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["code"], "K12")
        self.assertEqual(response.data["name"], "Revised K-12")

    def test_blank_code_is_rejected(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"code": "   ", "name": "Revised K-12"}
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("code", response.data)

    def test_blank_name_is_rejected(self):
        self.authenticate()

        response = self.client.post(self.url(), {"code": "K12", "name": "   "})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("name", response.data)

    def test_duplicate_code_is_rejected_with_the_friendly_clean_message_only(self):
        self.make_framework(code="K12", name="Revised K-12")
        self.authenticate()

        response = self.client.post(self.url(), {"code": "k12", "name": "Other Name"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        # clean() raises first, so validate_constraints() (which backs the
        # same Lower(code) constraint) is never reached — exactly one
        # message, not a duplicate generic constraint message appended
        # alongside the model's own friendly one.
        self.assertEqual(
            response.data["code"],
            ["A curriculum framework with this code already exists."],
        )

    def test_create_does_not_introduce_school_specific_data(self):
        self.authenticate()

        response = self.client.post(
            self.url(), {"code": "K12", "name": "Revised K-12"}
        )

        self.assertEqual(
            set(response.data),
            {"id", "code", "name", "is_active", "version", "effective_from"},
        )

    def test_deactivation_succeeds(self):
        framework = self.make_framework()
        self.authenticate()

        response = self.client.patch(self.url(framework.pk), {"is_active": False})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_deactivated_record_is_excluded_from_default_list(self):
        framework = self.make_framework()
        self.authenticate()
        self.client.patch(self.url(framework.pk), {"is_active": False})

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_deactivated_record_appears_with_include_inactive_true(self):
        framework = self.make_framework()
        self.authenticate()
        self.client.patch(self.url(framework.pk), {"is_active": False})

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_deactivated_record_remains_directly_retrievable(self):
        framework = self.make_framework()
        self.authenticate()
        self.client.patch(self.url(framework.pk), {"is_active": False})

        response = self.client.get(self.url(framework.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_reactivation_succeeds(self):
        framework = self.make_framework(is_active=False)
        self.authenticate()

        response = self.client.patch(self.url(framework.pk), {"is_active": True})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])


class CurriculumSubjectConfigAPITests(
    CurriculumConfigurationAPITestsMixin, APITestCase
):
    def url(self, pk=None):
        if pk is None:
            return reverse("academics:config-curriculum-subject-list")
        return reverse("academics:config-curriculum-subject-detail", args=[pk])

    def test_anonymous_access_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_access_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_access_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_access_succeeds(self):
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_active_records_are_returned_by_default(self):
        self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(len(response.data), 1)

    def test_inactive_records_are_excluded_by_default(self):
        self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_include_inactive_true_includes_inactive_records(self):
        self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_invalid_include_inactive_values_do_not_include_inactive(self):
        self.make_curriculum_subject(is_active=False)
        self.authenticate()

        for raw_value in ("false", "0", "yes", "TRUE", ""):
            with self.subTest(include_inactive=raw_value):
                response = self.client.get(
                    self.url(), {"include_inactive": raw_value}
                )
                self.assertEqual(response.data, [])

    def test_retrieve_returns_the_expected_serialized_record(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], curriculum_subject.pk)
        self.assertEqual(response.data["course_type"], None)
        self.assertEqual(response.data["track"], None)
        self.assertEqual(response.data["cluster"], "")
        self.assertTrue(response.data["is_active"])

    def test_administrator_can_retrieve_an_inactive_record_directly(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_missing_id_returns_404(self):
        self.authenticate()

        response = self.client.get(self.url(999_999))

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_curriculum_subjects_use_deterministic_ordering(self):
        framework = self.make_framework(code="K12", name="Revised K-12")
        grade_9 = self.make_grade(name="Grade 9", position=9)
        grade_7 = self.make_grade(name="Grade 7", position=7)
        science = self.make_subject(name="Science")
        arts = self.make_subject(name="Arts")

        self.make_curriculum_subject(
            framework=framework, grade_level=grade_9, subject=science
        )
        self.make_curriculum_subject(
            framework=framework, grade_level=grade_7, subject=science
        )
        self.make_curriculum_subject(
            framework=framework, grade_level=grade_7, subject=arts
        )
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [
                (row["grade_level"]["position"], row["subject"]["name"])
                for row in response.data
            ],
            [(7, "Arts"), (7, "Science"), (9, "Science")],
        )

    def test_nested_framework_subject_grade_level_serialize_correctly(self):
        framework = self.make_framework(code="K12", name="Revised K-12")
        grade = self.make_grade(name="Grade 7", position=7)
        subject = self.make_subject(name="Mathematics")
        curriculum_subject = self.make_curriculum_subject(
            framework=framework, grade_level=grade, subject=subject
        )
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(
            response.data["framework"],
            {"id": framework.pk, "code": "K12", "name": "Revised K-12"},
        )
        self.assertEqual(
            response.data["subject"],
            {"id": subject.pk, "name": "Mathematics"},
        )
        self.assertEqual(
            response.data["grade_level"],
            {"id": grade.pk, "name": "Grade 7", "position": 7},
        )

    def test_shs_metadata_serializes_correctly_for_unclassified(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertIsNone(response.data["course_type"])
        self.assertIsNone(response.data["track"])
        self.assertEqual(response.data["cluster"], "")

    def test_shs_metadata_serializes_correctly_for_core(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.CORE,
        )
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.data["course_type"], "CORE")
        self.assertIsNone(response.data["track"])
        self.assertEqual(response.data["cluster"], "")

    def test_shs_metadata_serializes_correctly_for_academic_elective(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="STEM",
        )
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.data["course_type"], "ACADEMIC_ELECTIVE")
        self.assertEqual(response.data["track"], "ACADEMIC")
        self.assertEqual(response.data["cluster"], "STEM")

    def test_shs_metadata_serializes_correctly_for_tech_pro_elective(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
            cluster="ICT",
        )
        self.authenticate()

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.data["course_type"], "TECH_PRO_ELECTIVE")
        self.assertEqual(response.data["track"], "TECH_PRO")
        self.assertEqual(response.data["cluster"], "ICT")

    def test_put_remains_unsupported(self):
        # Detail DELETE is intentionally enabled by Phase 2C-3C (see
        # test_api_curriculum_deletion.py, the single owner of DELETE
        # safety behavior) — only PUT remains unsupported here.
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        put_response = self.client.put(self.url(curriculum_subject.pk), {})
        self.assertEqual(
            put_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {
                "id",
                "framework",
                "subject",
                "grade_level",
                "course_type",
                "track",
                "cluster",
                "is_active",
            },
        )

    def test_filter_by_framework(self):
        framework_a = self.make_framework(code="A", name="Framework A")
        framework_b = self.make_framework(code="B", name="Framework B")
        subject = self.make_subject()
        grade = self.make_grade()
        match = self.make_curriculum_subject(
            framework=framework_a, subject=subject, grade_level=grade
        )
        self.make_curriculum_subject(
            framework=framework_b,
            subject=self.make_subject(name="Other Subject"),
            grade_level=self.make_grade(name="Grade 8", position=8),
        )
        self.authenticate()

        response = self.client.get(self.url(), {"framework": framework_a.pk})

        self.assertEqual([row["id"] for row in response.data], [match.pk])

    def test_filter_by_grade_level(self):
        grade_a = self.make_grade(name="Grade 7", position=7)
        grade_b = self.make_grade(name="Grade 8", position=8)
        framework = self.make_framework()
        match = self.make_curriculum_subject(
            framework=framework,
            subject=self.make_subject(),
            grade_level=grade_a,
        )
        self.make_curriculum_subject(
            framework=framework,
            subject=self.make_subject(name="Other Subject"),
            grade_level=grade_b,
        )
        self.authenticate()

        response = self.client.get(self.url(), {"grade_level": grade_a.pk})

        self.assertEqual([row["id"] for row in response.data], [match.pk])

    def test_filter_by_subject(self):
        subject_a = self.make_subject(name="Mathematics")
        subject_b = self.make_subject(name="Science")
        framework = self.make_framework()
        grade = self.make_grade()
        match = self.make_curriculum_subject(
            framework=framework, subject=subject_a, grade_level=grade
        )
        self.make_curriculum_subject(
            framework=framework,
            subject=subject_b,
            grade_level=self.make_grade(name="Grade 8", position=8),
        )
        self.authenticate()

        response = self.client.get(self.url(), {"subject": subject_a.pk})

        self.assertEqual([row["id"] for row in response.data], [match.pk])

    def test_filter_by_course_type_and_track(self):
        academic = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.ACADEMIC_ELECTIVE,
            track=CurriculumSubject.Track.ACADEMIC,
            cluster="STEM",
        )
        self.make_curriculum_subject(
            framework=self.make_framework(code="OTHER", name="Other Framework"),
            subject=self.make_subject(name="Other Subject"),
            grade_level=self.make_grade(name="Grade 8", position=8),
            course_type=CurriculumSubject.CourseType.TECH_PRO_ELECTIVE,
            track=CurriculumSubject.Track.TECH_PRO,
            cluster="ICT",
        )
        self.authenticate()

        response = self.client.get(
            self.url(),
            {"course_type": "ACADEMIC_ELECTIVE", "track": "ACADEMIC"},
        )

        self.assertEqual([row["id"] for row in response.data], [academic.pk])

    def test_invalid_filter_id_returns_empty_result_not_500(self):
        self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url(), {"framework": "not-an-id"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_invalid_course_type_value_does_not_crash(self):
        self.make_curriculum_subject()
        self.authenticate()

        response = self.client.get(self.url(), {"course_type": "NOT_A_CHOICE"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_anonymous_post_is_rejected(self):
        response = self.client.post(self.url(), {})

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_post_is_rejected(self):
        self.authenticate(self.student)

        response = self.client.post(self.url(), {})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_post_is_rejected(self):
        self.authenticate(self.teacher)

        response = self.client.post(self.url(), {})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_post_is_rejected(self):
        self.authenticate(self.parent)

        response = self.client.post(self.url(), {})

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_patch_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_patch_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.student)

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_patch_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.teacher)

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_patch_is_rejected(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate(self.parent)

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_administrator_can_create_unclassified_offering(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertIsNone(response.data["course_type"])
        self.assertIsNone(response.data["track"])
        self.assertEqual(response.data["cluster"], "")

    def test_administrator_can_create_core_offering(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "CORE",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["course_type"], "CORE")
        self.assertIsNone(response.data["track"])
        self.assertEqual(response.data["cluster"], "")

    def test_administrator_can_create_academic_elective_offering(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "STEM",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["course_type"], "ACADEMIC_ELECTIVE")
        self.assertEqual(response.data["track"], "ACADEMIC")
        self.assertEqual(response.data["cluster"], "STEM")

    def test_administrator_can_create_tech_pro_elective_offering(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "TECH_PRO_ELECTIVE",
                "track": "TECH_PRO",
                "cluster": "ICT",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["course_type"], "TECH_PRO_ELECTIVE")
        self.assertEqual(response.data["track"], "TECH_PRO")
        self.assertEqual(response.data["cluster"], "ICT")

    def test_create_omitting_is_active_defaults_to_true(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["is_active"])
        curriculum_subject = CurriculumSubject.objects.get(
            framework=framework, subject=subject, grade_level=grade
        )
        self.assertTrue(curriculum_subject.is_active)

    def test_create_explicit_is_active_false_is_preserved(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "is_active": False,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertFalse(response.data["is_active"])

    def test_patch_omitting_is_active_preserves_existing_value(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"course_type": "CORE"}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        curriculum_subject.refresh_from_db()
        self.assertFalse(curriculum_subject.is_active)

    def test_patch_can_move_from_unclassified_to_core(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"course_type": "CORE"}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["course_type"], "CORE")

    def test_patch_can_move_from_core_to_academic_elective(self):
        curriculum_subject = self.make_curriculum_subject(
            course_type=CurriculumSubject.CourseType.CORE,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(curriculum_subject.pk),
            {
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "STEM",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["course_type"], "ACADEMIC_ELECTIVE")
        self.assertEqual(response.data["track"], "ACADEMIC")
        self.assertEqual(response.data["cluster"], "STEM")

    def test_reject_track_without_course_type(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "track": "ACADEMIC",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        # clean() raises first, so the metadata_state CheckConstraint (which
        # backs the same rule) is never reached — exactly clean()'s own
        # friendly message, no duplicate generic constraint message.
        self.assertEqual(
            response.data["track"],
            ["Leave the track empty when there is no course type."],
        )

    def test_reject_core_with_track(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "CORE",
                "track": "ACADEMIC",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["track"],
            ["Leave the track empty for a core subject."],
        )

    def test_reject_academic_elective_with_tech_pro_track(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "TECH_PRO",
                "cluster": "STEM",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["track"],
            ["An academic elective must use the academic track."],
        )

    def test_reject_tech_pro_elective_with_academic_track(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "TECH_PRO_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "ICT",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["track"],
            ["A Tech-Pro elective must use the Tech-Pro track."],
        )

    def test_reject_whitespace_only_cluster_for_elective(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
                "course_type": "ACADEMIC_ELECTIVE",
                "track": "ACADEMIC",
                "cluster": "   ",
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data["cluster"],
            ["Enter a cluster for an academic elective."],
        )

    def test_duplicate_offering_is_rejected_through_constraint_validation(self):
        existing = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": existing.framework.pk,
                "subject": existing.subject.pk,
                "grade_level": existing.grade_level.pk,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        # DRF derives a UniqueTogetherValidator from the model's 3-field
        # UniqueConstraint and runs it during is_valid() — before create()
        # (and therefore before our full_clean()/validate_constraints()
        # sequence) is ever reached. That's DRF's own, already-correct
        # pre-validation layer, so the test targets its actual key/message
        # rather than forcing a later validation layer to be the one that
        # catches this.
        self.assertEqual(
            response.data,
            {
                "non_field_errors": [
                    "The fields framework, subject, grade_level must make a unique set."
                ]
            },
        )

    def test_patch_duplicate_offering_is_rejected_through_constraint_validation(self):
        existing = self.make_curriculum_subject()
        other_grade = self.make_grade(name="Grade 8", position=8)
        movable = self.make_curriculum_subject(
            framework=existing.framework,
            subject=existing.subject,
            grade_level=other_grade,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(movable.pk), {"grade_level": existing.grade_level.pk}
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            response.data,
            {
                "non_field_errors": [
                    "The fields framework, subject, grade_level must make a unique set."
                ]
            },
        )

    def test_integrity_error_backstop_handles_a_post_validation_race(self):
        """Same intent as the GradeLevel version of this test: the payload
        is valid and unique, so it passes DRF's uniqueness pre-validation
        and the model's own full_clean()/validate_constraints() cleanly —
        only the database write itself is forced to fail, exactly like a
        real race between two concurrent requests would, proving the
        transaction.atomic() + IntegrityError backstop still turns that
        into a clean 400 rather than a 500.
        """
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        with mock.patch.object(
            CurriculumSubject, "save", side_effect=IntegrityError("simulated race")
        ):
            response = self.client.post(
                self.url(),
                {
                    "framework": framework.pk,
                    "subject": subject.pk,
                    "grade_level": grade.pk,
                },
            )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("non_field_errors", response.data)

    def test_nonexistent_framework_id_is_rejected_cleanly(self):
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {"framework": 999_999, "subject": subject.pk, "grade_level": grade.pk},
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_nonexistent_subject_id_is_rejected_cleanly(self):
        framework = self.make_framework()
        grade = self.make_grade()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {"framework": framework.pk, "subject": 999_999, "grade_level": grade.pk},
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_nonexistent_grade_level_id_is_rejected_cleanly(self):
        framework = self.make_framework()
        subject = self.make_subject()
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": 999_999,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_create_response_includes_correct_nested_fields(self):
        framework = self.make_framework(code="K12", name="Revised K-12")
        subject = self.make_subject(name="Mathematics")
        grade = self.make_grade(name="Grade 7", position=7)
        self.authenticate()

        response = self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
            },
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            response.data["framework"],
            {"id": framework.pk, "code": "K12", "name": "Revised K-12"},
        )
        self.assertEqual(
            response.data["subject"], {"id": subject.pk, "name": "Mathematics"}
        )
        self.assertEqual(
            response.data["grade_level"],
            {"id": grade.pk, "name": "Grade 7", "position": 7},
        )

    def test_create_does_not_create_unrelated_records(self):
        framework = self.make_framework()
        subject = self.make_subject()
        grade = self.make_grade()
        self.authenticate()

        self.client.post(
            self.url(),
            {
                "framework": framework.pk,
                "subject": subject.pk,
                "grade_level": grade.pk,
            },
        )

        self.assertEqual(CurriculumFramework.objects.count(), 1)
        self.assertEqual(Subject.objects.count(), 1)
        self.assertEqual(GradeLevel.objects.count(), 1)
        self.assertEqual(CurriculumSubject.objects.count(), 1)

    def test_deactivation_succeeds(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": False}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_deactivated_record_is_excluded_from_default_list(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()
        self.client.patch(self.url(curriculum_subject.pk), {"is_active": False})

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_deactivated_record_appears_with_include_inactive_true(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()
        self.client.patch(self.url(curriculum_subject.pk), {"is_active": False})

        response = self.client.get(self.url(), {"include_inactive": "true"})

        self.assertEqual(len(response.data), 1)
        self.assertFalse(response.data[0]["is_active"])

    def test_deactivated_record_remains_directly_retrievable(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()
        self.client.patch(self.url(curriculum_subject.pk), {"is_active": False})

        response = self.client.get(self.url(curriculum_subject.pk))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])

    def test_reactivation_succeeds(self):
        curriculum_subject = self.make_curriculum_subject(is_active=False)
        self.authenticate()

        response = self.client.patch(
            self.url(curriculum_subject.pk), {"is_active": True}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])
