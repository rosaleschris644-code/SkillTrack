import re
from unittest.mock import patch
from urllib.parse import unquote

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AccountSetupToken
from .services import ACCOUNT_SETUP_TOKEN_TTL
from .services import AccountSetupInvitationDeliveryError
from .services import InvalidAccountSetupToken
from .services import build_account_setup_url
from .services import consume_account_setup_token
from .services import digest_account_setup_token
from .services import issue_account_setup_token
from .services import send_account_setup_invitation


VALID_PASSWORD = "Invitation-Violet-Orbit-93!"


@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    DEFAULT_FROM_EMAIL="SkillTrack <no-reply@example.com>",
    SKILLTRACK_FRONTEND_BASE_URL="https://skilltrack.example",
)
class AccountSetupInvitationAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="invitation-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.other_admin = user_model.objects.create_user(
            username="invitation-other-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
            email="other-admin@example.com",
        )
        cls.teacher = user_model.objects.create_user(
            username="invitation-teacher",
            password="old-test-password",
            role=user_model.Role.TEACHER,
            email="teacher@example.com",
        )
        cls.student = user_model.objects.create_user(
            username="invitation-student",
            password="old-test-password",
            role=user_model.Role.STUDENT,
            email="student@example.com",
        )
        cls.parent = user_model.objects.create_user(
            username="invitation-parent",
            password="old-test-password",
            role=user_model.Role.PARENT,
            email="parent@example.com",
            is_active=False,
        )
        cls.no_email = user_model.objects.create_user(
            username="invitation-no-email",
            password="old-test-password",
            role=user_model.Role.STUDENT,
        )

    def setUp(self):
        mail.outbox.clear()

    def url(self, user):
        return reverse(
            "accounts:admin-user-setup-invitation",
            kwargs={"user_id": user.pk},
        )

    def send(self, user, payload=None):
        self.client.force_authenticate(user=self.admin)
        return self.client.post(
            self.url(user),
            {} if payload is None else payload,
            format="json",
        )

    @staticmethod
    def raw_token_from_email(message):
        match = re.search(r"/setup#token=([^\s]+)", message.body)
        if match is None:
            raise AssertionError("Invitation did not contain a setup fragment")
        return unquote(match.group(1))

    def test_admin_can_invite_each_managed_role_including_inactive_target(self):
        for target in (self.teacher, self.student, self.parent):
            with self.subTest(role=target.role, active=target.is_active):
                mail.outbox.clear()
                response = self.send(target)
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(set(response.data), {"expires_at"})
                self.assertEqual(len(mail.outbox), 1)
                self.assertEqual(mail.outbox[0].to, [target.email])

    def test_success_response_and_email_do_not_expose_secret_material(self):
        before = AccountSetupToken.objects.count()
        response = self.send(self.teacher)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        serialized = str(response.data)
        for forbidden in ("token", "token_digest", "setup_url", "/setup#token="):
            self.assertNotIn(forbidden, serialized)
        self.assertEqual(AccountSetupToken.objects.count(), before + 1)
        message = mail.outbox[0]
        self.assertEqual(message.subject, "Set up your SkillTrack account")
        self.assertIn("/setup#token=", message.body)
        self.assertNotIn("?token=", message.body)
        self.assertIn("expires at", message.body)
        self.assertIn("never send your password", message.body)

        raw_token = self.raw_token_from_email(message)
        token = AccountSetupToken.objects.get(user=self.teacher)
        self.assertNotEqual(token.token_digest, raw_token)
        self.assertEqual(token.token_digest, digest_account_setup_token(raw_token))
        self.assertRegex(token.token_digest, r"^[0-9a-f]{64}$")
        self.assertAlmostEqual(
            (token.expires_at - token.created_at).total_seconds(),
            ACCOUNT_SETUP_TOKEN_TTL.total_seconds(),
            delta=1,
        )

        consume_account_setup_token(
            raw_token=raw_token,
            new_password=VALID_PASSWORD,
        )
        self.teacher.refresh_from_db()
        self.assertTrue(self.teacher.check_password(VALID_PASSWORD))

    def test_no_or_invalid_stored_email_is_safe_and_issues_no_token(self):
        invalid_email = get_user_model().objects.create_user(
            username="invitation-invalid-email",
            password="old-test-password",
            role=get_user_model().Role.PARENT,
        )
        get_user_model().objects.filter(pk=invalid_email.pk).update(
            email="legacy-invalid",
        )

        for target in (self.no_email, invalid_email):
            with self.subTest(target=target.username):
                response = self.send(target)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(
                    response.data,
                    {
                        "email": [
                            "Add a valid email address before sending a setup invitation."
                        ],
                    },
                )
                self.assertFalse(
                    AccountSetupToken.objects.filter(user=target).exists(),
                )
        self.assertEqual(mail.outbox, [])

    def test_empty_body_is_accepted_and_unknown_fields_are_rejected(self):
        accepted = self.send(self.teacher, {})
        self.assertEqual(accepted.status_code, status.HTTP_201_CREATED)

        before = AccountSetupToken.objects.filter(user=self.student).count()
        rejected = self.send(self.student, {"purpose": "ACCOUNT_SETUP"})
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("non_field_errors", rejected.data)
        self.assertEqual(
            AccountSetupToken.objects.filter(user=self.student).count(),
            before,
        )

    def test_permissions_and_generic_target_not_found_behavior(self):
        for actor in (self.teacher, self.student, self.parent):
            with self.subTest(actor=actor.role):
                self.client.force_authenticate(user=actor)
                response = self.client.post(self.url(self.teacher), {}, format="json")
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=None)
        anonymous = self.client.post(self.url(self.teacher), {}, format="json")
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(user=self.admin)
        for target_id in (self.other_admin.pk, 999999):
            with self.subTest(target_id=target_id):
                response = self.client.post(
                    reverse(
                        "accounts:admin-user-setup-invitation",
                        kwargs={"user_id": target_id},
                    ),
                    {},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_post_is_the_only_allowed_method(self):
        self.client.force_authenticate(user=self.admin)
        for method in (self.client.get, self.client.patch, self.client.put, self.client.delete):
            with self.subTest(method=method.__name__):
                response = method(self.url(self.teacher), {}, format="json")
                self.assertEqual(
                    response.status_code,
                    status.HTTP_405_METHOD_NOT_ALLOWED,
                )

    def test_reissue_invalidates_the_previous_link(self):
        first = self.send(self.teacher)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        first_raw = self.raw_token_from_email(mail.outbox[-1])
        second = self.send(self.teacher)
        self.assertEqual(second.status_code, status.HTTP_201_CREATED)
        second_raw = self.raw_token_from_email(mail.outbox[-1])

        with self.assertRaises(InvalidAccountSetupToken):
            consume_account_setup_token(
                raw_token=first_raw,
                new_password=VALID_PASSWORD,
            )
        consume_account_setup_token(
            raw_token=second_raw,
            new_password=VALID_PASSWORD,
        )

    def test_synchronous_send_failure_rolls_back_reissue(self):
        prior, prior_raw = issue_account_setup_token(
            user=self.teacher,
            issued_by=self.admin,
        )
        with patch(
            "accounts.services.send_mail",
            side_effect=RuntimeError("smtp-provider-private-detail"),
        ):
            response = self.send(self.teacher)

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(
            response.data,
            {"detail": "We could not send the setup invitation. Please try again."},
        )
        self.assertNotIn("smtp-provider-private-detail", str(response.data))
        self.assertNotIn("/setup#token=", str(response.data))
        prior.refresh_from_db()
        self.assertIsNone(prior.invalidated_at)
        self.assertEqual(AccountSetupToken.objects.filter(user=self.teacher).count(), 1)

        consume_account_setup_token(
            raw_token=prior_raw,
            new_password=VALID_PASSWORD,
        )

    def test_send_failure_logs_only_safe_structural_diagnostics(self):
        class ProviderPrivateError(RuntimeError):
            smtp_code = 535

        raw_token = "raw-setup-token-that-must-not-be-logged"
        provider_detail = "smtp-provider-private-detail-that-must-not-be-logged"

        with (
            patch("accounts.services.secrets.token_urlsafe", return_value=raw_token),
            patch(
                "accounts.services.send_mail",
                side_effect=ProviderPrivateError(provider_detail),
            ),
            self.assertLogs("accounts.services", level="ERROR") as captured,
            self.assertRaises(AccountSetupInvitationDeliveryError),
        ):
            send_account_setup_invitation(
                user=self.teacher,
                issued_by=self.admin,
            )

        log_output = "\n".join(captured.output)
        self.assertIn("exception_class=ProviderPrivateError", log_output)
        self.assertIn("smtp_code=535", log_output)
        self.assertNotIn(provider_detail, log_output)
        self.assertNotIn(raw_token, log_output)
        self.assertNotIn("/setup#token=", log_output)
        self.assertNotIn(self.teacher.email, log_output)


class AccountSetupURLTests(APITestCase):
    @override_settings(SKILLTRACK_FRONTEND_BASE_URL="http://localhost:3000")
    def test_builds_fragment_url_and_percent_encodes_token(self):
        self.assertEqual(
            build_account_setup_url("A/b c?d#e%"),
            "http://localhost:3000/setup#token=A%2Fb%20c%3Fd%23e%25",
        )

    @override_settings(SKILLTRACK_FRONTEND_BASE_URL="https://example.com/")
    def test_trailing_slash_does_not_duplicate_separator(self):
        self.assertEqual(
            build_account_setup_url("raw-token"),
            "https://example.com/setup#token=raw-token",
        )
