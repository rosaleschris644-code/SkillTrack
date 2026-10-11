from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.db import IntegrityError
from django.db import close_old_connections
from django.db import transaction
from django.test import TransactionTestCase
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from .models import AccountSetupToken
from .services import ACCOUNT_SETUP_TOKEN_TTL
from .services import AccountSetupTargetError
from .services import InvalidAccountSetupToken
from .services import consume_account_setup_token
from .services import digest_account_setup_token
from .services import issue_account_setup_token


VALID_PASSWORD = "Violet-Orbit-93-Lantern!"


class AccountSetupAPITests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="setup-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.other_admin = user_model.objects.create_user(
            username="setup-other-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="setup-teacher",
            password=None,
            role=user_model.Role.TEACHER,
            first_name="Terry",
            last_name="Teacher",
            is_active=False,
        )
        cls.student = user_model.objects.create_user(
            username="setup-student",
            password=None,
            role=user_model.Role.STUDENT,
        )
        cls.parent = user_model.objects.create_user(
            username="setup-parent",
            password=None,
            role=user_model.Role.PARENT,
        )

    def issue_url(self, user):
        return reverse(
            "accounts:admin-user-setup-token",
            kwargs={"user_id": user.pk},
        )

    def complete_url(self):
        return reverse("accounts:account-setup-complete")

    def issue(self, user=None):
        self.client.force_authenticate(user=self.admin)
        return self.client.post(self.issue_url(user or self.teacher), {}, format="json")

    def test_admin_can_issue_for_each_managed_role_with_narrow_one_time_response(self):
        for target in (self.teacher, self.student, self.parent):
            with self.subTest(role=target.role):
                response = self.issue(target)
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(set(response.data), {"token", "expires_at"})
                self.assertTrue(response.data["token"])
                self.assertNotIn("digest", response.data)
                record = AccountSetupToken.objects.get(user=target)
                self.assertEqual(record.issued_by, self.admin)
                self.assertNotEqual(record.token_digest, response.data["token"])
                self.assertEqual(
                    record.token_digest,
                    digest_account_setup_token(response.data["token"]),
                )

    def test_issue_rejects_unauthenticated_non_admin_admin_and_missing_targets(self):
        response = self.client.post(self.issue_url(self.teacher), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        for actor in (self.teacher, self.student, self.parent):
            with self.subTest(actor=actor.role):
                self.client.force_authenticate(user=actor)
                response = self.client.post(
                    self.issue_url(self.teacher),
                    {},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.force_authenticate(user=self.admin)
        response = self.client.post(self.issue_url(self.other_admin), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        response = self.client.post(
            reverse(
                "accounts:admin-user-setup-token",
                kwargs={"user_id": 999999},
            ),
            {},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_issue_rejects_unexpected_fields(self):
        self.client.force_authenticate(user=self.admin)
        response = self.client.post(
            self.issue_url(self.teacher),
            {"purpose": "ACCOUNT_SETUP"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("non_field_errors", response.data)
        self.assertFalse(AccountSetupToken.objects.filter(user=self.teacher).exists())

    def test_locked_target_role_race_is_a_generic_404(self):
        self.client.force_authenticate(user=self.admin)
        with patch(
            "accounts.views.issue_account_setup_token",
            side_effect=AccountSetupTargetError,
        ):
            response = self.client.post(
                self.issue_url(self.teacher),
                {},
                format="json",
            )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_reissue_invalidates_old_token_and_only_newest_completes(self):
        first = self.issue()
        second = self.issue()
        records = list(AccountSetupToken.objects.filter(user=self.teacher))
        self.assertEqual(len(records), 2)
        first_record = AccountSetupToken.objects.get(
            token_digest=digest_account_setup_token(first.data["token"]),
        )
        self.assertIsNotNone(first_record.invalidated_at)

        self.client.force_authenticate(user=None)
        old_response = self.client.post(
            self.complete_url(),
            {"token": first.data["token"], "password": VALID_PASSWORD},
            format="json",
        )
        self.assertEqual(old_response.status_code, status.HTTP_400_BAD_REQUEST)
        new_response = self.client.post(
            self.complete_url(),
            {"token": second.data["token"], "password": VALID_PASSWORD},
            format="json",
        )
        self.assertEqual(new_response.status_code, status.HTTP_204_NO_CONTENT)

    def test_valid_setup_preserves_admin_status_and_consumes_without_session_data(self):
        original = {
            "username": self.teacher.username,
            "role": self.teacher.role,
            "is_active": self.teacher.is_active,
            "first_name": self.teacher.first_name,
            "last_name": self.teacher.last_name,
        }
        issued = self.issue()
        raw_token = issued.data["token"]
        old_password_hash = self.teacher.password
        self.client.force_authenticate(user=None)

        response = self.client.post(
            self.complete_url(),
            {"token": raw_token, "password": VALID_PASSWORD},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertIsNone(response.data)
        self.teacher.refresh_from_db()
        self.assertNotEqual(self.teacher.password, old_password_hash)
        self.assertNotEqual(self.teacher.password, VALID_PASSWORD)
        self.assertTrue(self.teacher.check_password(VALID_PASSWORD))
        self.assertEqual(
            {
                "username": self.teacher.username,
                "role": self.teacher.role,
                "is_active": self.teacher.is_active,
                "first_name": self.teacher.first_name,
                "last_name": self.teacher.last_name,
            },
            original,
        )
        token = AccountSetupToken.objects.get(
            token_digest=digest_account_setup_token(raw_token),
        )
        self.assertIsNotNone(token.consumed_at)

    def test_consumed_token_cannot_be_reused(self):
        issued = self.issue()
        raw_token = issued.data["token"]
        self.client.force_authenticate(user=None)
        first = self.client.post(
            self.complete_url(),
            {"token": raw_token, "password": VALID_PASSWORD},
            format="json",
        )
        second = self.client.post(
            self.complete_url(),
            {"token": raw_token, "password": "Second-Violet-Orbit-94!"},
            format="json",
        )
        self.assertEqual(first.status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            second.data,
            {"token": ["This setup link is invalid or expired."]},
        )

    def test_all_unusable_token_states_have_the_same_public_error(self):
        now = timezone.now()
        cases = {
            "random": "random-unrecognized-token",
            "expired": "expired-setup-token",
            "invalidated": "invalidated-setup-token",
            "consumed": "consumed-setup-token",
            "wrong-purpose": "wrong-purpose-setup-token",
            "unmanaged-target": "unmanaged-target-setup-token",
        }
        AccountSetupToken.objects.create(
            user=self.student,
            token_digest=digest_account_setup_token(cases["expired"]),
            expires_at=now - timedelta(seconds=1),
        )
        AccountSetupToken.objects.create(
            user=self.student,
            token_digest=digest_account_setup_token(cases["invalidated"]),
            expires_at=now + timedelta(hours=1),
            invalidated_at=now,
        )
        AccountSetupToken.objects.create(
            user=self.student,
            token_digest=digest_account_setup_token(cases["consumed"]),
            expires_at=now + timedelta(hours=1),
            consumed_at=now,
        )
        wrong_purpose = AccountSetupToken.objects.create(
            user=self.student,
            token_digest=digest_account_setup_token(cases["wrong-purpose"]),
            expires_at=now + timedelta(hours=1),
        )
        AccountSetupToken.objects.filter(pk=wrong_purpose.pk).update(
            purpose="PASSWORD_RESET",
        )
        AccountSetupToken.objects.create(
            user=self.parent,
            token_digest=digest_account_setup_token(cases["unmanaged-target"]),
            expires_at=now + timedelta(hours=1),
        )
        get_user_model().objects.filter(pk=self.parent.pk).update(
            role=get_user_model().Role.ADMIN,
        )

        expected = {"token": ["This setup link is invalid or expired."]}
        for label, raw_token in cases.items():
            with self.subTest(state=label):
                response = self.client.post(
                    self.complete_url(),
                    {"token": raw_token, "password": VALID_PASSWORD},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data, expected)

    def test_blank_missing_and_unknown_fields_are_structured_errors(self):
        for payload, expected_field in (
            ({"password": VALID_PASSWORD}, "token"),
            ({"token": "", "password": VALID_PASSWORD}, "token"),
            ({"token": "unknown"}, "password"),
            (
                {
                    "token": "unknown",
                    "password": VALID_PASSWORD,
                    "username": "probe",
                },
                "non_field_errors",
            ),
        ):
            with self.subTest(payload_keys=set(payload)):
                response = self.client.post(self.complete_url(), payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(expected_field, response.data)

    def test_password_policy_errors_do_not_consume_token(self):
        issued = self.issue(self.student)
        self.client.force_authenticate(user=None)
        response = self.client.post(
            self.complete_url(),
            {"token": issued.data["token"], "password": "password"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(set(response.data), {"password"})
        token = AccountSetupToken.objects.get(user=self.student)
        self.assertIsNone(token.consumed_at)
        self.student.refresh_from_db()
        self.assertFalse(self.student.has_usable_password())

    def test_password_save_failure_rolls_back_password_and_consumption(self):
        issued = self.issue(self.parent)
        token = AccountSetupToken.objects.get(user=self.parent)
        original_password_hash = self.parent.password
        self.client.force_authenticate(user=None)

        with patch.object(get_user_model(), "save", side_effect=RuntimeError("save failed")):
            with self.assertRaises(RuntimeError):
                consume_account_setup_token(
                    raw_token=issued.data["token"],
                    new_password=VALID_PASSWORD,
                )

        token.refresh_from_db()
        self.parent.refresh_from_db()
        self.assertIsNone(token.consumed_at)
        self.assertEqual(self.parent.password, original_password_hash)


class AccountSetupTokenModelTests(APITestCase):
    @classmethod
    def setUpTestData(cls):
        user_model = get_user_model()
        cls.admin = user_model.objects.create_user(
            username="token-model-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        cls.teacher = user_model.objects.create_user(
            username="token-model-teacher",
            password=None,
            role=user_model.Role.TEACHER,
        )

    def test_raw_token_is_not_stored_and_digest_expiry_and_state_are_correct(self):
        before = timezone.now()
        token, raw_token = issue_account_setup_token(
            user=self.teacher,
            issued_by=self.admin,
        )
        after = timezone.now()
        self.assertRegex(token.token_digest, r"^[0-9a-f]{64}$")
        self.assertNotEqual(raw_token, token.token_digest)
        self.assertNotIn(raw_token, str(token))
        self.assertEqual(token.purpose, AccountSetupToken.Purpose.ACCOUNT_SETUP)
        self.assertIsNone(token.consumed_at)
        self.assertIsNone(token.invalidated_at)
        self.assertGreaterEqual(token.expires_at, before + ACCOUNT_SETUP_TOKEN_TTL)
        self.assertLessEqual(token.expires_at, after + ACCOUNT_SETUP_TOKEN_TTL)

    def test_digest_is_unique(self):
        digest = digest_account_setup_token("unique-token")
        AccountSetupToken.objects.create(
            user=self.teacher,
            token_digest=digest,
            expires_at=timezone.now() + timedelta(hours=1),
        )
        with self.assertRaises(IntegrityError):
            with transaction.atomic():
                AccountSetupToken.objects.create(
                    user=self.teacher,
                    token_digest=digest,
                    expires_at=timezone.now() + timedelta(hours=1),
                )


class AccountSetupServiceConcurrencyTests(TransactionTestCase):
    reset_sequences = True

    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            username="concurrent-setup-admin",
            password="test-password",
            role=user_model.Role.ADMIN,
        )
        self.student = user_model.objects.create_user(
            username="concurrent-setup-student",
            password=None,
            role=user_model.Role.STUDENT,
        )

    def run_in_thread(self, operation):
        close_old_connections()
        try:
            return operation()
        finally:
            close_old_connections()

    def test_concurrent_reissues_leave_only_one_usable_token(self):
        def issue():
            user_model = get_user_model()
            return issue_account_setup_token(
                user=user_model.objects.get(pk=self.student.pk),
                issued_by=user_model.objects.get(pk=self.admin.pk),
            )

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(
                executor.map(
                    lambda _index: self.run_in_thread(issue),
                    range(2),
                ),
            )

        usable = AccountSetupToken.objects.filter(
            user=self.student,
            consumed_at__isnull=True,
            invalidated_at__isnull=True,
            expires_at__gt=timezone.now(),
        )
        self.assertEqual(usable.count(), 1)
        raw_by_id = {record.pk: raw for record, raw in results}
        usable_record = usable.get()
        consume_account_setup_token(
            raw_token=raw_by_id[usable_record.pk],
            new_password=VALID_PASSWORD,
        )
        for record, raw_token in results:
            if record.pk == usable_record.pk:
                continue
            with self.assertRaises(InvalidAccountSetupToken):
                consume_account_setup_token(
                    raw_token=raw_token,
                    new_password="Second-Violet-Orbit-94!",
                )

    def test_concurrent_consumption_succeeds_at_most_once(self):
        _token, raw_token = issue_account_setup_token(
            user=self.student,
            issued_by=self.admin,
        )

        def consume(password):
            try:
                consume_account_setup_token(
                    raw_token=raw_token,
                    new_password=password,
                )
                return "success"
            except InvalidAccountSetupToken:
                return "invalid"

        with ThreadPoolExecutor(max_workers=2) as executor:
            results = list(
                executor.map(
                    lambda password: self.run_in_thread(lambda: consume(password)),
                    (VALID_PASSWORD, "Second-Violet-Orbit-94!"),
                ),
            )

        self.assertCountEqual(results, ["success", "invalid"])
        token = AccountSetupToken.objects.get()
        self.assertIsNotNone(token.consumed_at)

    def test_concurrent_reissue_and_consume_use_one_lock_order_without_deadlock(self):
        old_token, old_raw_token = issue_account_setup_token(
            user=self.student,
            issued_by=self.admin,
        )
        start = Barrier(2)

        def reissue():
            user_model = get_user_model()
            start.wait()
            try:
                return issue_account_setup_token(
                    user=user_model.objects.get(pk=self.student.pk),
                    issued_by=user_model.objects.get(pk=self.admin.pk),
                )
            except AccountSetupTargetError:
                return None

        def consume_old():
            start.wait()
            try:
                consume_account_setup_token(
                    raw_token=old_raw_token,
                    new_password=VALID_PASSWORD,
                )
                return "success"
            except InvalidAccountSetupToken:
                return "invalid"

        with ThreadPoolExecutor(max_workers=2) as executor:
            reissue_future = executor.submit(self.run_in_thread, reissue)
            consume_future = executor.submit(self.run_in_thread, consume_old)
            replacement_result = reissue_future.result(timeout=15)
            consume_result = consume_future.result(timeout=15)

        self.assertIn(consume_result, {"success", "invalid"})
        outstanding = AccountSetupToken.objects.filter(
            user=self.student,
            consumed_at__isnull=True,
            invalidated_at__isnull=True,
            expires_at__gt=timezone.now(),
        )
        if replacement_result is None:
            self.assertEqual(consume_result, "success")
            self.assertFalse(outstanding.exists())
            return
        replacement, replacement_raw_token = replacement_result
        self.assertEqual(consume_result, "invalid")
        self.assertEqual(list(outstanding.values_list("pk", flat=True)), [replacement.pk])

        with transaction.atomic():
            consumed_replacement = consume_account_setup_token(
                raw_token=replacement_raw_token,
                new_password="Replacement-Violet-Orbit-95!",
            )
            self.assertEqual(consumed_replacement.pk, replacement.pk)
            transaction.set_rollback(True)

        with self.assertRaises(InvalidAccountSetupToken):
            consume_account_setup_token(
                raw_token=old_raw_token,
                new_password="Old-Token-Reuse-96!",
            )
        old_token.refresh_from_db()
        self.assertTrue(
            old_token.consumed_at is not None
            or old_token.invalidated_at is not None,
        )
        self.assertEqual(outstanding.count(), 1)
