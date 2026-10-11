import re
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core import mail
from django.db import close_old_connections, connection
from django.test import TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase, APIClient
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken
from rest_framework_simplejwt.tokens import RefreshToken

from .models import AccountSetupToken
from .services import digest_account_setup_token
from .services import issue_account_setup_token
from .services import consume_password_reset_token, InvalidPasswordResetToken, send_password_reset


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="no-reply@example.com",
    SKILLTRACK_FRONTEND_BASE_URL="https://skilltrack.example",
)
class PasswordResetTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        cls.teacher = get_user_model().objects.create_user(
            username="reset-teacher", password="Old-Password-23!",
            role=get_user_model().Role.TEACHER, email="teacher@example.com",
        )
        cls.admin = get_user_model().objects.create_user(
            username="reset-admin", password="Admin-Password-23!",
            role=get_user_model().Role.ADMIN,
        )

    def setUp(self):
        cache.clear()
        mail.outbox.clear()

    def request_link(self):
        return self.client.post(reverse("accounts:password-reset-request"), {
            "username": self.teacher.username, "email": self.teacher.email,
        }, format="json")

    def token_from_mail(self):
        return re.search(r"/reset-password#token=([^\s]+)", mail.outbox[-1].body).group(1)

    def complete(self, token, password="New-Password-93!"):
        return self.client.post(reverse("accounts:password-reset-complete"), {
            "token": token, "password": password,
        }, format="json")

    def test_public_request_is_generic_and_sends_fragment_link_only_for_match(self):
        self.assertEqual(self.request_link().status_code, 204)
        self.assertEqual(len(mail.outbox), 1)
        self.assertNotIn("?token=", mail.outbox[0].body)
        self.assertEqual(AccountSetupToken.objects.get(user=self.teacher).purpose,
                         AccountSetupToken.Purpose.PASSWORD_RESET)
        missing = self.client.post(reverse("accounts:password-reset-request"), {
            "username": self.teacher.username, "email": "other@example.com",
        }, format="json")
        self.assertEqual(missing.status_code, 204)
        self.assertEqual(len(mail.outbox), 1)

    def test_authenticated_reset_requests_are_throttled(self):
        self.client.force_authenticate(user=self.admin)
        url = reverse("accounts:password-reset-request")
        body = {"username": "unknown-user", "email": "unknown@example.com"}
        for _ in range(5):
            self.assertEqual(self.client.post(url, body, format="json").status_code, 204)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 429)
        self.assertFalse(mail.outbox)

    def test_anonymous_and_authenticated_requests_share_the_same_ip_limit(self):
        url = reverse("accounts:password-reset-request")
        body = {"username": "unknown-user", "email": "unknown@example.com"}
        for _ in range(4):
            self.assertEqual(self.client.post(url, body, format="json").status_code, 204)
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 204)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 429)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 429)
        self.assertFalse(mail.outbox)

    def test_reset_is_single_use_and_blacklists_all_outstanding_refreshes(self):
        first = RefreshToken.for_user(self.teacher)
        second = RefreshToken.for_user(self.teacher)
        self.request_link()
        raw_token = self.token_from_mail()
        self.assertEqual(self.complete(raw_token).status_code, 204)
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.check_password("New-Password-93!"))
        self.assertFalse(self.teacher.check_password("Old-Password-23!"))
        for refresh in (first, second):
            self.assertTrue(BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists())
            response = self.client.post(reverse("accounts:refresh"), {
                "refresh": str(refresh),
            }, format="json")
            self.assertEqual(response.status_code, 401)
        self.assertEqual(self.complete(raw_token).status_code, 400)

    def test_expired_and_setup_tokens_cannot_reset_password(self):
        self.request_link()
        token = self.token_from_mail()
        AccountSetupToken.objects.filter(token_digest=digest_account_setup_token(token)).update(
            expires_at=timezone.now() - timedelta(seconds=1),
        )
        self.assertEqual(self.complete(token).status_code, 400)
        passwordless = get_user_model().objects.create_user(
            username="passwordless-reset-purpose", password=None,
            role=get_user_model().Role.STUDENT,
        )
        _, setup_token = issue_account_setup_token(user=passwordless, issued_by=self.admin)
        self.assertEqual(self.complete(setup_token).status_code, 400)
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.check_password("Old-Password-23!"))

    def test_legacy_setup_token_cannot_change_existing_password_or_bypass_revocation(self):
        refresh = RefreshToken.for_user(self.teacher)
        raw = "unused-legacy-setup-token"
        AccountSetupToken.objects.create(
            user=self.teacher,
            token_digest=digest_account_setup_token(raw),
            expires_at=timezone.now() + timedelta(hours=1),
        )
        setup_url = reverse("accounts:account-setup-complete")
        response = self.client.post(setup_url, {
            "token": raw, "password": "New-Password-93!",
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.check_password("Old-Password-23!"))
        self.assertFalse(BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists())
        self.client.force_authenticate(user=self.admin)
        for name in ("accounts:admin-user-setup-token", "accounts:admin-user-setup-invitation"):
            with self.subTest(name=name):
                denial = self.client.post(reverse(name, kwargs={"user_id": self.teacher.pk}), {}, format="json")
                self.assertEqual(denial.status_code, 404)

    def test_new_request_invalidates_previous_link(self):
        self.request_link()
        old = self.token_from_mail()
        self.request_link()
        self.assertEqual(self.complete(old).status_code, 400)
        self.assertEqual(self.complete(self.token_from_mail()).status_code, 204)

    def test_invalid_password_does_not_consume_link_or_revoke_refresh(self):
        refresh = RefreshToken.for_user(self.teacher)
        self.request_link()
        token = self.token_from_mail()
        self.assertEqual(self.complete(token, "short").status_code, 400)
        self.assertFalse(BlacklistedToken.objects.filter(token__jti=refresh["jti"]).exists())
        self.assertEqual(self.complete(token).status_code, 204)

    def test_delivery_failure_rolls_back_link_without_account_enumeration(self):
        with patch("accounts.services.send_mail", side_effect=RuntimeError("secret delivery detail")):
            response = self.request_link()
        self.assertEqual(response.status_code, 204)
        self.assertFalse(AccountSetupToken.objects.filter(user=self.teacher).exists())

    def test_admin_reset_requires_admin_and_valid_managed_target(self):
        url = reverse("accounts:admin-user-password-reset", kwargs={"user_id": self.teacher.pk})
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 401)
        self.client.force_authenticate(user=self.teacher)
        self.assertEqual(self.client.post(url, {}, format="json").status_code, 403)
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(url, {}, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(set(response.data), {"expires_at"})
        self.assertEqual(len(mail.outbox), 1)
        other_admin = reverse("accounts:admin-user-password-reset", kwargs={"user_id": self.admin.pk})
        self.assertEqual(self.client.post(other_admin, {}, format="json").status_code, 404)

    def test_account_setup_does_not_override_admin_inactive_status(self):
        student = get_user_model().objects.create_user(
            username="new-student", password=None, role=get_user_model().Role.STUDENT,
            is_active=False,
        )
        _, raw = issue_account_setup_token(user=student, issued_by=self.admin)
        response = self.client.post(reverse("accounts:account-setup-complete"), {
            "token": raw, "password": "Student-New-Password-93!",
        }, format="json")
        self.assertEqual(response.status_code, 204)
        student.refresh_from_db()
        self.assertFalse(student.is_active)
        self.assertTrue(student.check_password("Student-New-Password-93!"))

    def test_admin_can_create_passwordless_inactive_student_for_school_assisted_setup(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(reverse("accounts:admin-user-list-create"), {
            "username": "school-assisted-student", "role": "STUDENT", "email": "",
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertFalse(response.data["is_active"])
        student = get_user_model().objects.get(pk=response.data["id"])
        self.assertFalse(student.has_usable_password())
        issue_response = self.client.post(
            reverse("accounts:admin-user-setup-token", kwargs={"user_id": student.pk}),
            {}, format="json",
        )
        self.assertEqual(issue_response.status_code, 201)
        self.client.force_authenticate(user=None)
        complete_response = self.client.post(reverse("accounts:account-setup-complete"), {
            "token": issue_response.data["token"],
            "password": "Student-New-Password-93!",
        }, format="json")
        self.assertEqual(complete_response.status_code, 204)
        student.refresh_from_db()
        self.assertFalse(student.is_active)
        self.assertTrue(student.check_password("Student-New-Password-93!"))
        self.client.force_authenticate(user=self.admin)
        activation = self.client.patch(
            reverse("accounts:admin-user-status", kwargs={"user_id": student.pk}),
            {"is_active": True}, format="json",
        )
        self.assertEqual(activation.status_code, 200)
        student.refresh_from_db()
        self.assertTrue(student.is_active)

    def test_existing_active_passwordless_roster_account_keeps_its_active_status(self):
        student = get_user_model().objects.create_user(
            username="imported-style-student", password=None,
            role=get_user_model().Role.STUDENT, is_active=True,
        )
        _, raw = issue_account_setup_token(user=student, issued_by=self.admin)
        response = self.client.post(reverse("accounts:account-setup-complete"), {
            "token": raw, "password": "Student-New-Password-93!",
        }, format="json")
        self.assertEqual(response.status_code, 204)
        student.refresh_from_db()
        self.assertTrue(student.is_active)
        self.assertTrue(student.has_usable_password())


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    SKILLTRACK_FRONTEND_BASE_URL="https://skilltrack.example",
)
class PasswordResetConcurrencyTests(TransactionTestCase):
    def setUp(self):
        mail.outbox.clear()

    def prepare(self, username):
        user = get_user_model().objects.create_user(
            username=username, password="Old-Password-23!",
            role=get_user_model().Role.TEACHER, email=f"{username}@example.com",
        )
        send_password_reset(user=user)
        raw = re.search(r"/reset-password#token=([^\s]+)", mail.outbox[-1].body).group(1)
        return user, raw

    def test_one_time_token_concurrent_consumption(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-locking regression requires PostgreSQL")
        _user, raw = self.prepare("concurrent-reset")
        barrier = Barrier(2)

        def consume():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                consume_password_reset_token(raw_token=raw, new_password="New-Password-93!")
                return "success"
            except InvalidPasswordResetToken:
                return "rejected"
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = [future.result(timeout=20) for future in (pool.submit(consume), pool.submit(consume))]
        self.assertCountEqual(outcomes, ["success", "rejected"])

    def test_concurrent_refresh_is_rejected_or_its_rotation_is_blacklisted(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-locking regression requires PostgreSQL")
        user, raw = self.prepare("refresh-race")
        original = RefreshToken.for_user(user)
        barrier = Barrier(2)

        def refresh():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                response = APIClient().post(reverse("accounts:refresh"), {
                    "refresh": str(original),
                }, format="json")
                return response.status_code, response.data.get("refresh")
            finally:
                close_old_connections()

        def reset():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                consume_password_reset_token(raw_token=raw, new_password="New-Password-93!")
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            refresh_future, reset_future = pool.submit(refresh), pool.submit(reset)
            status_code, rotated = refresh_future.result(timeout=20)
            reset_future.result(timeout=20)
        self.assertIn(status_code, (200, 401))
        self.assertTrue(BlacklistedToken.objects.filter(token__jti=original["jti"]).exists())
        if rotated:
            self.assertTrue(BlacklistedToken.objects.filter(token__token=rotated).exists())

    def test_concurrent_old_password_login_is_rejected_or_its_refresh_is_blacklisted(self):
        if connection.vendor != "postgresql":
            self.skipTest("Row-locking regression requires PostgreSQL")
        user, raw = self.prepare("login-race")
        barrier = Barrier(2)

        def login():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                response = APIClient().post(reverse("accounts:login"), {
                    "username": user.username, "password": "Old-Password-23!",
                }, format="json")
                return response.status_code, response.data.get("refresh")
            finally:
                close_old_connections()

        def reset():
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                consume_password_reset_token(raw_token=raw, new_password="New-Password-93!")
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            login_future, reset_future = pool.submit(login), pool.submit(reset)
            status_code, issued = login_future.result(timeout=20)
            reset_future.result(timeout=20)
        self.assertIn(status_code, (200, 401))
        if issued:
            self.assertTrue(BlacklistedToken.objects.filter(token__token=issued).exists())
