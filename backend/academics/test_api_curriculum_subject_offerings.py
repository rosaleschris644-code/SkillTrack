from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import CurriculumFramework
from .models import CurriculumSubject
from .models import GradeLevel
from .models import Subject


class CurriculumSubjectOfferingListAPITests(APITestCase):
    """Regression coverage for the teacher-readable offering endpoint.

    Distinct from CurriculumSubjectConfigAPITests (config/curriculum-subjects,
    admin-only): this endpoint exists so a TEACHER can populate the
    Curriculum Offering selector while authoring an Assessment, without
    granting access to the admin configuration surface.
    """

    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="offerings-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="offerings-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="offerings-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def url(self):
        return reverse("academics:curriculum-subject-offering-list")

    def config_url(self):
        return reverse("academics:config-curriculum-subject-list")

    def make_curriculum_subject(self, **overrides):
        framework = overrides.pop(
            "framework", None
        ) or CurriculumFramework.objects.create(
            code="TEST-FW", name="Test Framework"
        )
        subject = overrides.pop("subject", None) or Subject.objects.create(
            name="Test Subject"
        )
        grade_level = overrides.pop(
            "grade_level", None
        ) or GradeLevel.objects.create(name="Test Grade", position=1)
        values = {
            "framework": framework,
            "subject": subject,
            "grade_level": grade_level,
        }
        values.update(overrides)
        return CurriculumSubject.objects.create(**values)

    def test_anonymous_request_returns_401(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_can_list_offerings(self):
        self.make_curriculum_subject()
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_administrator_can_list_offerings(self):
        self.make_curriculum_subject()
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_active_offering_is_returned(self):
        self.make_curriculum_subject(is_active=True)
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(len(response.data), 1)
        self.assertTrue(response.data[0]["is_active"])

    def test_inactive_offering_is_excluded_for_teacher(self):
        self.make_curriculum_subject(is_active=False)
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_inactive_offering_is_excluded_for_administrator_too(self):
        self.make_curriculum_subject(is_active=False)
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.data, [])

    def test_ordering_is_deterministic(self):
        subject_z = Subject.objects.create(name="Zoology")
        subject_a = Subject.objects.create(name="Astronomy")
        framework = CurriculumFramework.objects.create(
            code="TEST-FW", name="Test Framework"
        )
        grade_level = GradeLevel.objects.create(name="Test Grade", position=1)
        self.make_curriculum_subject(
            framework=framework, subject=subject_z, grade_level=grade_level
        )
        self.make_curriculum_subject(
            framework=framework, subject=subject_a, grade_level=grade_level
        )
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(
            [row["subject"]["name"] for row in response.data],
            ["Astronomy", "Zoology"],
        )

    def test_post_is_not_allowed(self):
        self.authenticate(self.teacher)

        response = self.client.post(self.url(), {})

        self.assertEqual(
            response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_patch_is_not_allowed(self):
        self.authenticate(self.teacher)

        response = self.client.patch(self.url(), {})

        self.assertEqual(
            response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_delete_is_not_allowed(self):
        self.authenticate(self.teacher)

        response = self.client.delete(self.url())

        self.assertEqual(
            response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED
        )

    def test_admin_config_endpoint_still_rejects_teacher(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.config_url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
