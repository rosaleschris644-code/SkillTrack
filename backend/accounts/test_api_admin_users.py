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
            email="teacher@example.com",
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
            {
                "id",
                "username",
                "role",
                "is_active",
                "first_name",
                "last_name",
                "email",
                "setup_available",
            },
        )
        self.assertEqual(row["email"], "teacher@example.com")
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
        }
        values.update(overrides)
        return values

    def test_admin_can_create_teacher(self):
        self.authenticate()
        response = self.client.post(self.url(), self.valid_payload())

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["role"], "TEACHER")
        self.assertFalse(response.data["is_active"])
        self.assertTrue(response.data["setup_available"])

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

    def test_create_accepts_and_normalizes_a_valid_email(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(email="  teacher.new@example.com  "),
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["email"], "teacher.new@example.com")
        self.assertEqual(
            get_user_model().objects.get(username="new-teacher").email,
            "teacher.new@example.com",
        )

    def test_create_without_email_and_with_blank_email_remain_supported(self):
        self.authenticate()
        without_email = self.client.post(
            self.url(),
            self.valid_payload(username="without-email"),
        )
        blank_email = self.client.post(
            self.url(),
            self.valid_payload(username="blank-email", email=""),
        )

        self.assertEqual(without_email.status_code, status.HTTP_201_CREATED)
        self.assertEqual(blank_email.status_code, status.HTTP_201_CREATED)
        self.assertEqual(without_email.data["email"], "")
        self.assertEqual(blank_email.data["email"], "")

    def test_invalid_email_is_a_structured_field_error(self):
        self.authenticate()
        response = self.client.post(
            self.url(),
            self.valid_payload(email="not-an-email"),
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"email"})

    def test_creation_has_unusable_password_and_never_returns_credentials(self):
        self.authenticate()
        response = self.client.post(self.url(), self.valid_payload())

        self.assertNotIn("password", response.data)

        user_model = get_user_model()
        created = user_model.objects.get(username="new-teacher")
        self.assertFalse(created.has_usable_password())
        self.assertFalse(created.is_active)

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

    def test_any_admin_supplied_password_is_rejected(self):
        self.authenticate()
        for supplied in ("12345678", "", "Correct-Horse-Battery-42"):
            with self.subTest(supplied=supplied):
                response = self.client.post(
                    self.url(),
                    self.valid_payload(username="no-admin-password", password=supplied),
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertFalse(get_user_model().objects.filter(username="no-admin-password").exists())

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

    def test_admin_cannot_activate_passwordless_unset_account(self):
        student = get_user_model().objects.create_user(
            username="status-unset-student", password=None,
            role=get_user_model().Role.STUDENT, is_active=False,
        )
        self.authenticate()
        response = self.client.patch(self.url(student.id), {"is_active": True}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        student.refresh_from_db()
        self.assertFalse(student.is_active)
        self.assertFalse(student.has_usable_password())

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


class AdminUserEmailAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="email-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.other_admin = user_model.objects.create_user(
            username="email-other-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="email-teacher",
            password="test-password",
            role=user_model.Role.TEACHER,
        )

    def url(self, user_id):
        return reverse("accounts:admin-user-email", kwargs={"user_id": user_id})

    def test_admin_can_set_and_clear_email(self):
        self.client.force_authenticate(user=self.admin)
        updated = self.client.patch(
            self.url(self.teacher.pk),
            {"email": "  teacher@example.com  "},
            format="json",
        )
        cleared = self.client.patch(
            self.url(self.teacher.pk),
            {"email": ""},
            format="json",
        )

        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data["email"], "teacher@example.com")
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.assertEqual(cleared.data["email"], "")
        self.teacher.refresh_from_db()
        self.assertEqual(self.teacher.email, "")

    def test_invalid_and_unknown_fields_are_rejected(self):
        self.client.force_authenticate(user=self.admin)
        invalid = self.client.patch(
            self.url(self.teacher.pk),
            {"email": "invalid"},
            format="json",
        )
        unknown = self.client.patch(
            self.url(self.teacher.pk),
            {"email": "teacher@example.com", "role": "ADMIN"},
            format="json",
        )

        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("email", invalid.data)
        self.assertEqual(unknown.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("non_field_errors", unknown.data)

    def test_non_admin_and_anonymous_are_rejected(self):
        self.client.force_authenticate(user=self.teacher)
        forbidden = self.client.patch(
            self.url(self.teacher.pk),
            {"email": "teacher@example.com"},
            format="json",
        )
        self.client.force_authenticate(user=None)
        unauthorized = self.client.patch(
            self.url(self.teacher.pk),
            {"email": "teacher@example.com"},
            format="json",
        )

        self.assertEqual(forbidden.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(unauthorized.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_admin_and_missing_targets_are_the_same_generic_404(self):
        self.client.force_authenticate(user=self.admin)
        for target_id in (self.other_admin.pk, 999999):
            with self.subTest(target_id=target_id):
                response = self.client.patch(
                    self.url(target_id),
                    {"email": "person@example.com"},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_only_patch_is_allowed(self):
        self.client.force_authenticate(user=self.admin)
        for method in (
            self.client.get,
            self.client.post,
            self.client.put,
            self.client.delete,
        ):
            with self.subTest(method=method.__name__):
                response = method(
                    self.url(self.teacher.pk),
                    {"email": "teacher@example.com"},
                    format="json",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )
