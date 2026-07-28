from django.contrib.auth import get_user_model
from django.test import TestCase


class UserModelTests(TestCase):
    def test_role_is_required_for_user_creation(self):
        with self.assertRaisesMessage(ValueError, "The role must be set."):
            get_user_model().objects.create_user(
                username="missing-role",
                password="test-password",
            )

    def test_user_can_be_created_using_custom_model(self):
        user = get_user_model().objects.create_user(
            username="teacher",
            password="test-password",
            role=get_user_model().Role.TEACHER,
        )

        self.assertEqual(user.username, "teacher")
        self.assertTrue(user.check_password("test-password"))

    def test_role_is_stored_correctly(self):
        user = get_user_model().objects.create_user(
            username="student",
            password="test-password",
            role=get_user_model().Role.STUDENT,
        )

        user.refresh_from_db()

        self.assertEqual(user.role, get_user_model().Role.STUDENT)

    def test_available_role_values(self):
        self.assertEqual(
            set(get_user_model().Role.values),
            {"ADMIN", "TEACHER", "STUDENT", "PARENT"},
        )
