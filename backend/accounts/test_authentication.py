from django.contrib.auth import get_user_model
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken


class AuthenticationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.password = "secure-test-password"
        cls.user = get_user_model().objects.create_user(
            username="teacher",
            password=cls.password,
            first_name="Test",
            last_name="Teacher",
            role=get_user_model().Role.TEACHER,
        )

    def login(self):
        return self.client.post(
            reverse("accounts:login"),
            {
                "username": self.user.username,
                "password": self.password,
            },
            format="json",
        )

    def authenticate(self, access_token):
        self.client.credentials(
            HTTP_AUTHORIZATION=f"Bearer {access_token}",
        )

    def test_successful_login_returns_tokens_and_safe_user(self):
        response = self.login()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(response.data),
            {"access", "refresh", "user"},
        )
        self.assertEqual(
            response.data["user"],
            {
                "id": self.user.id,
                "username": "teacher",
                "first_name": "Test",
                "last_name": "Teacher",
                "role": get_user_model().Role.TEACHER,
            },
        )

    def test_invalid_login_is_rejected(self):
        response = self.client.post(
            reverse("accounts:login"),
            {
                "username": self.user.username,
                "password": "incorrect-password",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertNotIn("access", response.data)
        self.assertNotIn("refresh", response.data)

    def test_unauthenticated_me_is_rejected(self):
        response = self.client.get(reverse("accounts:me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_authenticated_me_returns_current_user(self):
        login_response = self.login()
        self.authenticate(login_response.data["access"])

        response = self.client.get(reverse("accounts:me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data,
            {
                "id": self.user.id,
                "username": "teacher",
                "first_name": "Test",
                "last_name": "Teacher",
                "role": get_user_model().Role.TEACHER,
            },
        )

    def test_refresh_returns_new_access_and_rotated_refresh_tokens(self):
        login_response = self.login()
        original_refresh = login_response.data["refresh"]

        response = self.client.post(
            reverse("accounts:refresh"),
            {"refresh": original_refresh},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("access", response.data)
        self.assertIn("refresh", response.data)
        self.assertNotEqual(response.data["refresh"], original_refresh)

        reused_response = self.client.post(
            reverse("accounts:refresh"),
            {"refresh": original_refresh},
            format="json",
        )
        self.assertEqual(
            reused_response.status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_logout_blacklists_refresh_token(self):
        login_response = self.login()
        refresh_token = login_response.data["refresh"]
        refresh_jti = RefreshToken(refresh_token)["jti"]
        self.authenticate(login_response.data["access"])

        response = self.client.post(
            reverse("accounts:logout"),
            {"refresh": refresh_token},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertTrue(
            BlacklistedToken.objects.filter(
                token__jti=refresh_jti,
            ).exists()
        )

    def test_blacklisted_refresh_token_cannot_be_reused(self):
        login_response = self.login()
        refresh_token = login_response.data["refresh"]
        self.authenticate(login_response.data["access"])
        logout_response = self.client.post(
            reverse("accounts:logout"),
            {"refresh": refresh_token},
            format="json",
        )
        self.assertEqual(
            logout_response.status_code,
            status.HTTP_204_NO_CONTENT,
        )
        self.client.credentials()

        response = self.client.post(
            reverse("accounts:refresh"),
            {"refresh": refresh_token},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_logout_rejects_missing_or_invalid_refresh_token_safely(self):
        login_response = self.login()
        self.authenticate(login_response.data["access"])

        for payload in ({}, {"refresh": "not-a-valid-token"}):
            with self.subTest(payload=payload):
                response = self.client.post(
                    reverse("accounts:logout"),
                    payload,
                    format="json",
                )

                self.assertEqual(
                    response.status_code,
                    status.HTTP_400_BAD_REQUEST,
                )
                self.assertEqual(set(response.data), {"refresh"})

    def test_public_registration_endpoint_does_not_exist(self):
        response = self.client.post(
            "/api/auth/register/",
            {
                "username": "public-user",
                "password": "not-allowed",
                "role": get_user_model().Role.STUDENT,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
