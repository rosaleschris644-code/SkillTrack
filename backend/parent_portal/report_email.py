"""Best-effort supporting delivery after a Parent report approval commits."""

import logging
from math import isfinite
from urllib.parse import urlsplit

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.mail import send_mail
from django.core.validators import URLValidator, validate_email
from django.db.models import Exists, OuterRef

from accounts.models import User
from assessments.services import result_visibility_q

from .models import ParentReportRequest, ParentStudentLink

logger = logging.getLogger(__name__)
SMTP_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
LOCMEM_BACKEND = "django.core.mail.backends.locmem.EmailBackend"


def _report_url(request_id):
    base = settings.SKILLTRACK_FRONTEND_BASE_URL.rstrip("/")
    try:
        URLValidator(schemes=["https"])(base)
        parsed = urlsplit(base)
        if parsed.username is not None or parsed.path or parsed.query or parsed.fragment:
            return None
    except (ValueError, ValidationError):
        return None
    return f"https://{parsed.netloc}/workspace/reports/{request_id}"


def send_report_ready_email(request_id):
    """Attempt delivery once; never let a post-commit failure break approval."""
    try:
        backend = settings.EMAIL_BACKEND
        if backend not in (SMTP_BACKEND, LOCMEM_BACKEND):
            return
        if backend == SMTP_BACKEND and (
            not isinstance(settings.EMAIL_TIMEOUT, (int, float))
            or not isfinite(settings.EMAIL_TIMEOUT)
            or settings.EMAIL_TIMEOUT <= 0
        ):
            logger.warning("parent_report_email.invalid_timeout")
            return
        url = _report_url(request_id)
        if url is None:
            logger.warning("parent_report_email.invalid_frontend_origin")
            return
        # Match report access, not current-official selection: an approved
        # historical report remains readable after a later retake.
        verified_link = ParentStudentLink.objects.filter(
            parent_id=OuterRef("parent_id"),
            student_id=OuterRef("submission__assignment__student_id"),
            is_verified=True,
        )
        email = (
            ParentReportRequest.objects.filter(
                result_visibility_q("submission__assignment__assessment__"),
                Exists(verified_link),
                pk=request_id,
                status=ParentReportRequest.Status.APPROVED,
                parent__role=User.Role.PARENT,
                parent__is_active=True,
            )
            .values_list("parent__email", flat=True)
            .first()
        )
        if not email:
            return
        try:
            validate_email(email)
        except ValidationError:
            logger.warning("parent_report_email.invalid_recipient_address")
            return
        sent_count = send_mail(
            subject="Your SkillTrack report is ready",
            message=(
                "Your requested report is ready in SkillTrack.\n\n"
                f"View your report: {url}\n\n"
                "If prompted, sign in with your SkillTrack Parent account, "
                "then open the report link again if needed."
            ),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[email],
            fail_silently=False,
        )
        if sent_count != 1:
            logger.warning("parent_report_email.not_sent")
    except Exception:
        # Do not log exception text or tracebacks: provider and database errors
        # can include addresses, URLs, credentials, or report identifiers.
        logger.warning("parent_report_email.delivery_failed")
