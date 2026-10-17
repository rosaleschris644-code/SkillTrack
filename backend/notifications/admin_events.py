"""Best-effort alerts AFTER handled Admin source transactions have rolled back.

The four producing views opt out of ATOMIC_REQUESTS; their source services
remain atomic. Never call this inside the failed source transaction.

Retry policy: coalesce the same actor/action/resource within a fixed five-minute
UTC bucket, not indefinite logical-operation idempotency. Different uploads,
import contexts, targets and actions remain distinct. A retry across a bucket
boundary may alert again. Only an opaque keyed identity is persisted.
"""

import hashlib
import json
import logging
import traceback
from pathlib import Path
from uuid import UUID

from django.contrib.auth import get_user_model
from django.db import transaction
from django.utils import timezone
from django.utils.crypto import salted_hmac

from accounts.imports import MAX_IMPORT_UPLOAD_BYTES
from .models import Notification
from .services import create_notification


logger = logging.getLogger(__name__)
RETRY_WINDOW_SECONDS = 300
KINDS = {
    "import_confirm": Notification.Kind.ADMIN_IMPORT_FAILED,
    "setup_invitation": Notification.Kind.ADMIN_ACCOUNT_FAILED,
    "password_reset": Notification.Kind.ADMIN_ACCOUNT_FAILED,
    "year_activation": Notification.Kind.ADMIN_SETUP_FAILED,
}


def _log_failure(message, operation, error):
    # Keep the failure call stack, but never exception messages, source lines,
    # locals, SQL, SMTP responses, tokens, or chained provider payloads.
    frames = []
    seen = set()
    while error is not None and id(error) not in seen:
        seen.add(id(error))
        frames.append(type(error).__name__)
        frames.extend(f"{Path(frame.f_code.co_filename).name}:{line}:{frame.f_code.co_name}"
                      for frame, line in traceback.walk_tb(error.__traceback__))
        error = error.__cause__
    logger.error("%s; operation=%s; stack=%s", message, operation, " > ".join(frames))


def _import_identity(data):
    upload = data.get("file")
    position = upload.tell()
    try:
        upload.seek(0)
        content = upload.read(MAX_IMPORT_UPLOAD_BYTES + 1)
    finally:
        upload.seek(position)
    if len(content) > MAX_IMPORT_UPLOAD_BYTES:
        raise ValueError("Import identity exceeds bound.")
    context = {key: data.get(key) for key in (
        "kind", "section_id", "start_date", "end_date", "verify_relationships",
    )}
    # No filename or raw rows leave this function or enter any logs/database.
    return [context, hashlib.sha256(content).hexdigest()]


def record_admin_failure(*, actor, operation, error, target_id=None, import_data=None):
    """Preserve the original failed HTTP outcome even if alert delivery fails.

    This narrowly bounded secondary operation is best-effort, including during
    database outages. It must never convert a source failure into a success.
    """
    _log_failure("Admin source operation failed", operation, error)
    try:
        kind = KINDS[operation]
        if not actor.is_authenticated or not actor.is_active or actor.role != "ADMIN":
            return
        resource = _import_identity(import_data) if operation == "import_confirm" else target_id
        at = timezone.now()
        identity = json.dumps([actor.pk, operation, resource,
                               int(at.timestamp()) // RETRY_WINDOW_SECONDS], sort_keys=True)
        operation_id = UUID(hex=salted_hmac("notifications.admin.failure.v1", identity,
                                           algorithm="sha256").hexdigest()[:32])
        with transaction.atomic():
            # Recheck current role/status, including stale authenticated actors.
            recipient = get_user_model().objects.select_for_update().filter(
                pk=actor.pk, role="ADMIN", is_active=True,
            ).first()
            if recipient is not None:
                create_notification(recipient=recipient, kind=kind, occurred_at=at,
                                    operation_id=operation_id)
    except Exception as secondary_error:
        # Deliberately scoped ONLY to alert persistence/identity preparation;
        # source business exceptions are never caught here or reclassified.
        _log_failure("Admin failure notification could not be persisted", operation, secondary_error)
