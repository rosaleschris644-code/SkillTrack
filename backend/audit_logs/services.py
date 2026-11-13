"""Explicit internal writer and bounded reads. No producers or model signals."""

from datetime import datetime
from uuid import UUID, uuid4

from django.contrib.auth import get_user_model
from django.core import signing
from django.core.exceptions import PermissionDenied, ValidationError
from django.db import DEFAULT_DB_ALIAS, IntegrityError, connection, transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.exceptions import ValidationError as QueryValidationError

from .models import AuditAction, AuditRecord, AuditResult, AuditTarget, valid_id, validate_payload


CURSOR_SALT = "audit_logs.page.v1"
CURSOR_MAX_AGE = 3600


class AuditWriteError(Exception):
    """Abort the source transaction without exposing storage diagnostics."""


def record_success(*, actor, action, target_type, target_id, channel):
    """Trusted producers only. Actorless maintenance is not attributed to a user.

    Authenticated entry points must explicitly propagate their actor; this
    preserves existing actorless internal callers without fabricating identity.
    """
    if actor is None:
        return
    try:
        return record_audit_event(actor=actor, action=action, target_type=target_type,
                                  target_id=target_id, result=AuditResult.SUCCESS,
                                  context={"channel": channel})
    except Exception:
        raise AuditWriteError("The change could not be audited.") from None


def curriculum_snapshot(instance):
    """Compare persisted curriculum facts locally; never store their contents."""
    values = tuple(getattr(instance, field.attname) for field in instance._meta.concrete_fields)
    if instance._meta.model_name == "skill":
        values += (tuple(instance.curriculum_subjects.order_by("pk").values_list("pk", flat=True)),)
    return values


def record_audit_event(*, actor, action, target_type, target_id, result, context=None, event_id=None):
    """Call inside the source operation's DEFAULT database atomic block.

    Failure recording after a rollback requires a separate explicit atomic block.
    The caller authorizes the operation/target and supplies a trusted actor, not
    browser identities. Target IDs may refer to deleted records. No source lookup
    or business action occurs here. Do not catch writer failure and commit a
    supposedly audited successful source operation anyway.

    A fresh call without event_id is a distinct event. Supply one stable UUID per
    logical event for a genuine retry (not one UUID for every event in a batch).
    Reuse with different facts fails closed. No automatic operation deduplication.
    """
    if not transaction.get_connection(DEFAULT_DB_ALIAS).in_atomic_block:
        raise ValidationError("Audit recording requires the source transaction.")
    User = get_user_model()
    if (not isinstance(actor, User) or actor._state.adding or not valid_id(actor.pk)
            or actor._state.db != DEFAULT_DB_ALIAS or not actor.is_authenticated):
        raise ValidationError("Provide a persisted audit actor.")
    current = User.objects.filter(pk=actor.pk, is_active=True).values("id", "role").first()
    if current is None:
        raise ValidationError("Provide an active audit actor.")
    if event_id is None:
        event_id = uuid4()
    if not isinstance(event_id, UUID):
        raise ValidationError("Provide an audit event UUID.")
    payload = dict(actor_id=current["id"], actor_role=current["role"], action=action,
                   target_type=target_type, target_id=target_id, result=result,
                   context={} if context is None else context)
    validate_payload(**payload)
    payload["context"] = payload["context"].copy()
    # Savepoint keeps a unique UUID race from poisoning the source transaction.
    try:
        with transaction.atomic(using=DEFAULT_DB_ALIAS):
            return AuditRecord.objects.create(event_id=event_id, **payload)
    except IntegrityError as exc:
        cause = exc.__cause__
        postgres_uuid = (getattr(cause, "sqlstate", None) == "23505"
                         and getattr(getattr(cause, "diag", None), "constraint_name", None) == "audit_event_uuid_uniq")
        sqlite_uuid = (connection.vendor == "sqlite"
                       and getattr(cause, "sqlite_errorname", None) == "SQLITE_CONSTRAINT_UNIQUE"
                       and "audit_logs_auditrecord.event_id" in str(cause))
        if not (postgres_uuid or sqlite_uuid):
            raise
        existing = AuditRecord.objects.filter(event_id=event_id).first()
        if existing is None:
            raise  # Never disguise another constraint/storage failure as a retry.
        if any(getattr(existing, key) != value for key, value in payload.items()):
            raise ValidationError("Audit event UUID conflicts with existing facts.") from None
        return existing


def invalid_query():
    return QueryValidationError({"code": "audit.invalid_query", "detail": "Audit log query is invalid."})


def _positive(value, maximum):
    if type(value) is not str or len(value) > 16 or not value.isascii() or not value.isdecimal():
        raise invalid_query()
    parsed = int(value)
    if not 1 <= parsed <= maximum:
        raise invalid_query()
    return parsed


def list_audit_events(actor, params):
    if not get_user_model().objects.filter(pk=actor.pk, is_active=True, role="ADMIN").exists():
        raise PermissionDenied
    allowed = {"page_size", "cursor", "action", "result", "target_type", "target_id", "actor_id"}
    if set(params) - allowed or any(len(params.getlist(key)) != 1 for key in params):
        raise invalid_query()
    size = _positive(params.get("page_size", "25"), 50)
    filters = {}
    for key, choices in (("action", AuditAction.values), ("result", AuditResult.values), ("target_type", AuditTarget.values)):
        if key in params:
            if params[key] not in choices:
                raise invalid_query()
            filters[key] = params[key]
    for key in ("actor_id", "target_id"):
        if key in params:
            filters[key] = _positive(params[key], 9_007_199_254_740_991)
    rows = AuditRecord.objects.filter(**filters)
    if "cursor" in params:
        raw = params["cursor"]
        if len(raw) > 2048:
            raise invalid_query()
        try:
            token = signing.loads(raw, salt=CURSOR_SALT, max_age=CURSOR_MAX_AGE)
            if (type(token) is not dict or set(token) != {"v", "admin", "filters", "size", "at", "id"}
                    or type(token["v"]) is not int or token["v"] != 1
                    or type(token["admin"]) is not int or token["admin"] != actor.pk
                    or type(token["filters"]) is not dict or token["filters"] != filters
                    or type(token["size"]) is not int or token["size"] != size
                    or not valid_id(token["id"]) or type(token["at"]) is not str or len(token["at"]) > 40):
                raise ValueError
            at = parse_datetime(token["at"])
            if not isinstance(at, datetime) or timezone.is_naive(at):
                raise ValueError
        except (signing.BadSignature, ValueError, TypeError, OverflowError):
            raise invalid_query() from None
        rows = rows.filter(Q(recorded_at__lt=at) | Q(recorded_at=at, id__lt=token["id"]))
    items = list(rows.order_by("-recorded_at", "-id")[:size + 1])
    # Defense in depth: do not emit unexpected metadata even after an out-of-band
    # database edit. These bounded checks perform no per-item database queries.
    for item in items:
        item.clean()
    cursor = None
    if len(items) > size:
        last = items[size - 1]
        cursor = signing.dumps({"v": 1, "admin": actor.pk, "filters": filters, "size": size,
                                "at": last.recorded_at.isoformat(), "id": last.pk}, salt=CURSOR_SALT)
    return {"results": items[:size], "next_cursor": cursor}
