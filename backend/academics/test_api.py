from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Skill


class SkillListAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="skills-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="skills-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.student = user_model.objects.create_user(
            username="skills-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="skills-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher)

    def url(self):
        return reverse("academics:skill-list")

    def test_unauthenticated_request_returns_401(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden(self):
        self.authenticate(self.parent)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_teacher_can_list_skills(self):
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_administrator_can_list_skills(self):
        Skill.objects.create(name="Fractions")
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_only_active_skills_are_returned(self):
        Skill.objects.create(name="Fractions")
        Skill.objects.create(name="Retired skill", is_active=False)
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Fractions"],
        )

    def test_skills_are_ordered_by_name(self):
        Skill.objects.create(name="Rounding")
        Skill.objects.create(name="Algebra")
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(
            [skill["name"] for skill in response.data],
            ["Algebra", "Fractions", "Rounding"],
        )

    def test_only_id_and_name_are_exposed(self):
        Skill.objects.create(name="Fractions")
        self.authenticate()

        response = self.client.get(self.url())

        self.assertEqual(set(response.data[0]), {"id", "name"})

    def test_endpoint_is_read_only(self):
        self.authenticate()

        response = self.client.post(self.url(), {"name": "Injected"})

        self.assertEqual(
            response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertFalse(Skill.objects.filter(name="Injected").exists())
