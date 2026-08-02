from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class StudentListAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.teacher = user_model.objects.create_user(
            username="students-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.admin_user = user_model.objects.create_user(
            username="students-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.parent = user_model.objects.create_user(
            username="students-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.active_student = user_model.objects.create_user(
            username="students-active",
            password="test-password",
            role=user_model.Role.STUDENT,
            first_name="Ann",
            last_name="Active",
        )
        cls.inactive_student = user_model.objects.create_user(
            username="students-inactive",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def url(self):
        return reverse("accounts:students")

    def test_teacher_sees_only_active_students(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        usernames = [item["username"] for item in response.data]
        self.assertIn("students-active", usernames)
        self.assertNotIn("students-inactive", usernames)

    def test_response_contains_exactly_the_picker_fields(self):
        self.authenticate(self.teacher)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        item = next(
            row for row in response.data if row["username"] == "students-active"
        )
        self.assertEqual(
            set(item.keys()),
            {"id", "username", "first_name", "last_name"},
        )
        self.assertEqual(item["first_name"], "Ann")
        self.assertEqual(item["last_name"], "Active")

    def test_admin_can_list_students(self):
        self.authenticate(self.admin_user)

        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_parent_and_student_are_forbidden(self):
        for user in (self.parent, self.active_student):
            self.authenticate(user)
            response = self.client.get(self.url())
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_is_rejected(self):
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
