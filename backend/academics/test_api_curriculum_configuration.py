from django.contrib.auth import get_user_model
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

    def test_no_write_method_is_allowed(self):
        grade = self.make_grade()
        self.authenticate()

        list_response = self.client.post(self.url(), {"name": "Injected", "position": 1})
        self.assertEqual(
            list_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        detail_response = self.client.patch(self.url(grade.pk), {"name": "Changed"})
        self.assertEqual(
            detail_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        delete_response = self.client.delete(self.url(grade.pk))
        self.assertEqual(
            delete_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_grade()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "name", "position", "is_active"},
        )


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

    def test_no_write_method_is_allowed(self):
        subject = self.make_subject()
        self.authenticate()

        list_response = self.client.post(self.url(), {"name": "Injected"})
        self.assertEqual(
            list_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        detail_response = self.client.patch(self.url(subject.pk), {"name": "Changed"})
        self.assertEqual(
            detail_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        delete_response = self.client.delete(self.url(subject.pk))
        self.assertEqual(
            delete_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_subject()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "name", "parent_subject", "parent_subject_name", "is_active"},
        )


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

    def test_no_write_method_is_allowed(self):
        framework = self.make_framework()
        self.authenticate()

        list_response = self.client.post(
            self.url(), {"code": "X", "name": "Injected"}
        )
        self.assertEqual(
            list_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        detail_response = self.client.patch(
            self.url(framework.pk), {"name": "Changed"}
        )
        self.assertEqual(
            detail_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        delete_response = self.client.delete(self.url(framework.pk))
        self.assertEqual(
            delete_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_response_payload_does_not_expose_unrelated_fields(self):
        self.make_framework()
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            set(response.data[0]),
            {"id", "code", "name", "is_active"},
        )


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

    def test_no_write_method_is_allowed(self):
        curriculum_subject = self.make_curriculum_subject()
        self.authenticate()

        list_response = self.client.post(self.url(), {})
        self.assertEqual(
            list_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        detail_response = self.client.patch(
            self.url(curriculum_subject.pk), {"cluster": "Changed"}
        )
        self.assertEqual(
            detail_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

        delete_response = self.client.delete(self.url(curriculum_subject.pk))
        self.assertEqual(
            delete_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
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
