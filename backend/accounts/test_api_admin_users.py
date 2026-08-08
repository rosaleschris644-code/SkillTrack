from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase


class AdminUserListAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="admin-users-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="admin-users-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
            first_name="Terry",
            last_name="Teach",
        )
        cls.student = user_model.objects.create_user(
            username="admin-users-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="admin-users-parent",
            password="test-password",
            role=user_model.Role.PARENT,
        )
        cls.inactive_student = user_model.objects.create_user(
            username="admin-users-inactive",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def url(self):
        return reverse("accounts:admin-user-list-create")

    def test_unauthenticated_request_returns_401(self):
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_teacher_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_is_forbidden(self):
        self.authenticate(self.student)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_is_forbidden(self):
        self.authenticate(self.parent)
        response = self.client.get(self.url())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_list_managed_users(self):
        self.authenticate()
        response = self.client.get(self.url())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        usernames = {row["username"] for row in response.data}
        self.assertIn("admin-users-teacher", usernames)
        self.assertIn("admin-users-student", usernames)
        self.assertIn("admin-users-parent", usernames)
        self.assertIn("admin-users-inactive", usernames)

    def test_admin_accounts_are_never_listed(self):
        self.authenticate()
        response = self.client.get(self.url())

        usernames = {row["username"] for row in response.data}
        self.assertNotIn("admin-users-admin", usernames)

    def test_response_contains_only_safe_fields(self):
        self.authenticate()
        response = self.client.get(self.url())

        row = next(
            item for item in response.data if item["username"] == "admin-users-teacher"
        )
        self.assertEqual(
            set(row.keys()),
            {"id", "username", "role", "is_active", "first_name", "last_name"},
        )
        self.assertNotIn("password", row)

    def test_role_filter(self):
        self.authenticate()
        response = self.client.get(self.url(), {"role": "TEACHER"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        usernames = {row["username"] for row in response.data}
        self.assertEqual(usernames, {"admin-users-teacher"})

    def test_invalid_role_filter_is_rejected(self):
        self.authenticate()
        response = self.client.get(self.url(), {"role": "ADMIN"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_active_status_filter(self):
        self.authenticate()
        response = self.client.get(self.url(), {"status": "active"})

        usernames = {row["username"] for row in response.data}
        self.assertNotIn("admin-users-inactive", usernames)

    def test_inactive_status_filter(self):
        self.authenticate()
        response = self.client.get(self.url(), {"status": "inactive"})

        usernames = {row["username"] for row in response.data}
        self.assertEqual(usernames, {"admin-users-inactive"})

    def test_search_filter_matches_username(self):
        self.authenticate()
        response = self.client.get(self.url(), {"search": "teacher"})

        usernames = {row["username"] for row in response.data}
        self.assertEqual(usernames, {"admin-users-teacher"})

    def test_search_filter_matches_first_name(self):
        self.authenticate()
        response = self.client.get(self.url(), {"search": "Terry"})

        usernames = {row["username"] for row in response.data}
        self.assertIn("admin-users-teacher", usernames)


class AdminUserCreateAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="create-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="create-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )
        cls.existing_student = user_model.objects.create_user(
            username="existing-student",
            password="test-password",
            role=user_model.Role.STUDENT,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def url(self):
        return reverse("accounts:admin-user-list-create")

    def valid_payload(self, **overrides):
        values = {
            "username": "new-teacher",
            "role": "TEACHER",
            "password": "Correct-Horse-Battery-42",
        }
        values.update(overrides)
        return values

    def test_admin_can_create_teacher(self):
        self.authenticate()
        response = self.client.post(self.url(), self.valid_payload())

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "TEACHER")
        self.assertTrue(response.data["is_active"])

    def test_admin_can_create_student(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="new-student", role="STUDENT"),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "STUDENT")

    def test_admin_can_create_parent(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="new-parent", role="PARENT"),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "PARENT")

    def test_password_is_hashed_and_usable_and_never_returned(self):
        self.authenticate()
        response = self.client.post(self.url(), self.valid_payload())

        self.assertNotIn("password", response.data)

        user_model = get_user_model()
        created = user_model.objects.get(username="new-teacher")
        self.assertNotEqual(created.password, "Correct-Horse-Battery-42")
        self.assertTrue(created.check_password("Correct-Horse-Battery-42"))

    def test_duplicate_username_is_rejected(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="existing-student", role="STUDENT"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("username", response.data)

    def test_case_insensitive_duplicate_username_is_rejected(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="EXISTING-STUDENT", role="STUDENT"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_role_creation_is_rejected(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="sneaky-admin", role="ADMIN"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("role", response.data)

        user_model = get_user_model()
        self.assertFalse(
            user_model.objects.filter(username="sneaky-admin").exists(),
        )

    def test_invalid_role_is_rejected(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="bad-role-user", role="SUPERUSER"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_weak_password_is_rejected(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(username="weak-pw-user", password="12345678"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("password", response.data)

    def test_non_admin_creation_is_forbidden(self):
        self.authenticate(self.teacher)
        response = self.client.post(self.url(), self.valid_payload())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_creation_returns_401(self):
        response = self.client.post(self.url(), self.valid_payload())
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class AdminUserStatusAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin_user = user_model.objects.create_user(
            username="status-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.other_admin = user_model.objects.create_user(
            username="status-other-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="status-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin_user)

    def url(self, user_id):
        return reverse("accounts:admin-user-status", kwargs={"user_id": user_id})

    def test_admin_can_deactivate_managed_account(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-deactivate",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(student.id), {"is_active": False}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        student.refresh_from_db()
        self.assertFalse(student.is_active)

    def test_admin_can_reactivate_managed_account(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-reactivate",
            password="test-password",
            role=user_model.Role.STUDENT,
            is_active=False,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(student.id), {"is_active": True}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["is_active"])
        student.refresh_from_db()
        self.assertTrue(student.is_active)

    def test_admin_account_cannot_be_mutated_through_this_endpoint(self):
        self.authenticate()

        response = self.client.patch(
            self.url(self.other_admin.id), {"is_active": False}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.other_admin.refresh_from_db()
        self.assertTrue(self.other_admin.is_active)

    def test_status_endpoint_rejects_role_field(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-role-attempt",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(student.id),
            {"is_active": True, "role": "TEACHER"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        student.refresh_from_db()
        self.assertEqual(student.role, user_model.Role.STUDENT)

    def test_status_endpoint_rejects_username_field(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-username-attempt",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(student.id),
            {"is_active": True, "username": "renamed"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        student.refresh_from_db()
        self.assertEqual(student.username, "status-student-username-attempt")

    def test_status_endpoint_rejects_password_field(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-password-attempt",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.authenticate()

        response = self.client.patch(
            self.url(student.id),
            {"is_active": True, "password": "Something-Else-123"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        student.refresh_from_db()
        self.assertTrue(student.check_password("test-password"))

    def test_non_admin_is_forbidden(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-forbidden",
            password="test-password",
            role=user_model.Role.STUDENT,
        )
        self.authenticate(self.teacher)

        response = self.client.patch(
            self.url(student.id), {"is_active": False}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_returns_401(self):
        user_model = get_user_model()
        student = user_model.objects.create_user(
            username="status-student-anon",
            password="test-password",
            role=user_model.Role.STUDENT,
        )

        response = self.client.patch(
            self.url(student.id), {"is_active": False}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_nonexistent_target_returns_404(self):
        self.authenticate()

        response = self.client.patch(
            self.url(999999), {"is_active": False}, format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
