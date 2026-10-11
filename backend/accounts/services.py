import hashlib
import logging
import secrets
from datetime import timedelta
from urllib.parse import quote

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.core.mail import send_mail
from django.core.validators import validate_email
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken

from .models import AccountSetupToken
from .models import User


logger = logging.getLogger(__name__)


ACCOUNT_SETUP_TOKEN_TTL = timedelta(hours=24)
PASSWORD_RESET_TOKEN_TTL = timedelta(hours=1)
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


class AccountSetupInvitationEmailError(Exception):
    """The managed target has no usable invitation email address."""


class AccountSetupInvitationDeliveryError(Exception):
    """Synchronous invitation delivery failed without exposing provider data."""


class InvalidPasswordResetToken(Exception):
    """Publicly indistinguishable unusable reset-token state."""


def digest_account_setup_token(raw_token):
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def build_account_setup_url(raw_token):
    base_url = settings.SKILLTRACK_FRONTEND_BASE_URL.rstrip("/")
    encoded_token = quote(raw_token, safe="-_.!~*'()")
    return f"{base_url}/setup#token={encoded_token}"


def build_password_reset_url(raw_token):
    base_url = settings.SKILLTRACK_FRONTEND_BASE_URL.rstrip("/")
    encoded_token = quote(raw_token, safe="-_.!~*'()")
    return f"{base_url}/reset-password#token={encoded_token}"


@transaction.atomic
def send_password_reset(*, user, issued_by=None):
    """Issue one reset link, or roll issuance back if delivery fails."""
    target = User.objects.select_for_update().get(pk=user.pk)
    if issued_by is not None and issued_by.role != User.Role.ADMIN:
        raise AccountSetupIssuerError
    if not target.is_active or not target.has_usable_password():
        raise AccountSetupTargetError
    try:
        validate_email(target.email)
    except DjangoValidationError as exc:
        raise AccountSetupInvitationEmailError from exc

    now = timezone.now()
    AccountSetupToken.objects.filter(
        user=target,
        purpose=AccountSetupToken.Purpose.PASSWORD_RESET,
        consumed_at__isnull=True,
        invalidated_at__isnull=True,
    ).update(invalidated_at=now)
    raw_token = secrets.token_urlsafe(32)
    token = AccountSetupToken.objects.create(
        user=target,
        token_digest=digest_account_setup_token(raw_token),
        purpose=AccountSetupToken.Purpose.PASSWORD_RESET,
        expires_at=now + PASSWORD_RESET_TOKEN_TTL,
        issued_by=issued_by,
    )
    message = (
        "A password reset was requested for your SkillTrack account.\n\n"
        f"Use this one-time link: {build_password_reset_url(raw_token)}\n\n"
        "This link expires in one hour. If you did not request it, ignore this email."
    )
    try:
        sent_count = send_mail(
            subject="Reset your SkillTrack password",
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[target.email],
            fail_silently=False,
        )
    except Exception as exc:
        logger.error("Password reset delivery failed: exception_class=%s", type(exc).__name__)
        raise AccountSetupInvitationDeliveryError from exc
    if sent_count != 1:
        raise AccountSetupInvitationDeliveryError
    return token


@transaction.atomic
def consume_password_reset_token(*, raw_token, new_password):
    identity = AccountSetupToken.objects.filter(
        token_digest=digest_account_setup_token(raw_token),
        purpose=AccountSetupToken.Purpose.PASSWORD_RESET,
    ).values("pk", "user_id").first()
    if identity is None:
        raise InvalidPasswordResetToken
    try:
        target = User.objects.select_for_update().get(pk=identity["user_id"])
        token = AccountSetupToken.objects.select_for_update().get(pk=identity["pk"])
    except (User.DoesNotExist, AccountSetupToken.DoesNotExist) as exc:
        raise InvalidPasswordResetToken from exc
    now = timezone.now()
    if (
        token.user_id != target.pk
        or token.purpose != AccountSetupToken.Purpose.PASSWORD_RESET
        or token.expires_at <= now
        or token.consumed_at is not None
        or token.invalidated_at is not None
        or not target.is_active
        or not target.has_usable_password()
    ):
        raise InvalidPasswordResetToken
    validate_password(new_password, user=target)
    target.set_password(new_password)
    target.save(update_fields=["password"])
    # The User lock serializes this sweep with login and refresh issuance.
    for outstanding in OutstandingToken.objects.filter(user=target, expires_at__gt=now):
        BlacklistedToken.objects.get_or_create(token=outstanding)
    AccountSetupToken.objects.filter(
        user=target,
        consumed_at__isnull=True,
        invalidated_at__isnull=True,
    ).exclude(pk=token.pk).update(invalidated_at=now)
    token.consumed_at = now
    token.save(update_fields=["consumed_at"])
    return token


@transaction.atomic
def issue_account_setup_token(*, user, issued_by):
    if issued_by is not None and issued_by.role != User.Role.ADMIN:
        raise AccountSetupIssuerError

    target = User.objects.select_for_update().get(pk=user.pk)
    if target.role not in _MANAGED_ACCOUNT_ROLES or target.has_usable_password():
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
def send_account_setup_invitation(*, user, issued_by):
    try:
        target = User.objects.select_for_update().get(pk=user.pk)
    except User.DoesNotExist as exc:
        raise AccountSetupTargetError from exc
    if target.role not in _MANAGED_ACCOUNT_ROLES or target.has_usable_password():
        raise AccountSetupTargetError

    try:
        validate_email(target.email)
    except DjangoValidationError as exc:
        raise AccountSetupInvitationEmailError from exc

    token, raw_token = issue_account_setup_token(
        user=target,
        issued_by=issued_by,
    )
    setup_url = build_account_setup_url(raw_token)
    expiry = timezone.localtime(token.expires_at).isoformat()
    message = (
        "You have been invited to set up access to SkillTrack.\n\n"
        f"Use this one-time setup link:\n{setup_url}\n\n"
        f"This link expires at {expiry}.\n\n"
        "If you were not expecting this invitation, you may ignore this message. "
        "SkillTrack will never send your password by email."
    )

    try:
        sent_count = send_mail(
            subject="Set up your SkillTrack account",
            message=message,
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[target.email],
            fail_silently=False,
        )
    except Exception as exc:
        smtp_code = getattr(exc, "smtp_code", None)
        if isinstance(smtp_code, bool) or not isinstance(smtp_code, int):
            smtp_code = None
        logger.error(
            "Account setup invitation send failed: exception_class=%s smtp_code=%s",
            type(exc).__name__,
            smtp_code,
        )
        raise AccountSetupInvitationDeliveryError from exc
    if sent_count != 1:
        raise AccountSetupInvitationDeliveryError

    return token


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
        or target.has_usable_password()
    ):
        raise InvalidAccountSetupToken

    validate_password(new_password, user=target)
    target.set_password(new_password)
    target.save(update_fields=["password"])
    token.consumed_at = now
    token.save(update_fields=["consumed_at"])
    return token
