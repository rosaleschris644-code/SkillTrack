import hashlib
import secrets
from datetime import timedelta

from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone

from .models import AccountSetupToken
from .models import User


ACCOUNT_SETUP_TOKEN_TTL = timedelta(hours=24)
_MANAGED_ACCOUNT_ROLES = {
    User.Role.TEACHER,
    User.Role.STUDENT,
    User.Role.PARENT,
}


class AccountSetupTargetError(Exception):
    """The requested target is outside the managed account scope."""


class AccountSetupIssuerError(Exception):
    """The requested issuer is not authorized to issue setup access."""


class InvalidAccountSetupToken(Exception):
    """Publicly indistinguishable unusable setup-token state."""


def digest_account_setup_token(raw_token):
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


@transaction.atomic
def issue_account_setup_token(*, user, issued_by):
    if issued_by is not None and issued_by.role != User.Role.ADMIN:
        raise AccountSetupIssuerError

    target = User.objects.select_for_update().get(pk=user.pk)
    if target.role not in _MANAGED_ACCOUNT_ROLES:
        raise AccountSetupTargetError

    now = timezone.now()
    AccountSetupToken.objects.filter(
        user=target,
        purpose=AccountSetupToken.Purpose.ACCOUNT_SETUP,
        consumed_at__isnull=True,
        invalidated_at__isnull=True,
    ).update(invalidated_at=now)

    raw_token = secrets.token_urlsafe(32)
    token = AccountSetupToken.objects.create(
        user=target,
        token_digest=digest_account_setup_token(raw_token),
        purpose=AccountSetupToken.Purpose.ACCOUNT_SETUP,
        expires_at=now + ACCOUNT_SETUP_TOKEN_TTL,
        issued_by=issued_by,
    )
    return token, raw_token


@transaction.atomic
def consume_account_setup_token(*, raw_token, new_password):
    token_identity = AccountSetupToken.objects.filter(
        token_digest=digest_account_setup_token(raw_token),
    ).values("pk", "user_id").first()
    if token_identity is None:
        raise InvalidAccountSetupToken

    try:
        target = User.objects.select_for_update().get(
            pk=token_identity["user_id"],
        )
        token = AccountSetupToken.objects.select_for_update().get(
            pk=token_identity["pk"],
        )
    except (User.DoesNotExist, AccountSetupToken.DoesNotExist) as exc:
        raise InvalidAccountSetupToken from exc

    now = timezone.now()
    if (
        token.user_id != target.pk
        or token.purpose != AccountSetupToken.Purpose.ACCOUNT_SETUP
        or token.expires_at <= now
        or token.consumed_at is not None
        or token.invalidated_at is not None
        or target.role not in _MANAGED_ACCOUNT_ROLES
    ):
        raise InvalidAccountSetupToken

    validate_password(new_password, user=target)
    target.set_password(new_password)
    target.save(update_fields=["password"])
    token.consumed_at = now
    token.save(update_fields=["consumed_at"])
    return token
