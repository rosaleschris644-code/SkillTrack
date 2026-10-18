"""Application-level append-only history; not a tamper-proof database ledger."""

from uuid import uuid4

from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q


SAFE_ID = 9_007_199_254_740_991
ACTOR_ROLES = ("ADMIN", "TEACHER", "STUDENT", "PARENT")


class AuditAction(models.TextChoices):
    USER_ACTIVATED = "USER_ACTIVATED"
    USER_DEACTIVATED = "USER_DEACTIVATED"
    ENROLLMENT_CREATED = "ENROLLMENT_CREATED"
    ENROLLMENT_TRANSFERRED = "ENROLLMENT_TRANSFERRED"
    TEACHER_ASSIGNMENT_CHANGED = "TEACHER_ASSIGNMENT_CHANGED"
    PARENT_LINK_VERIFIED = "PARENT_LINK_VERIFIED"
    ASSESSMENT_PUBLISHED = "ASSESSMENT_PUBLISHED"
    REPORT_APPROVED = "REPORT_APPROVED"
    REPORT_REJECTED = "REPORT_REJECTED"
    RECOMMENDATION_APPROVED = "RECOMMENDATION_APPROVED"
    CURRICULUM_CHANGED = "CURRICULUM_CHANGED"


class AuditTarget(models.TextChoices):
    USER = "USER"
    STUDENT_ENROLLMENT = "STUDENT_ENROLLMENT"
    TEACHER_CLASS_ASSIGNMENT = "TEACHER_CLASS_ASSIGNMENT"
    PARENT_STUDENT_LINK = "PARENT_STUDENT_LINK"
    ASSESSMENT = "ASSESSMENT"
    PARENT_REPORT_REQUEST = "PARENT_REPORT_REQUEST"
    RESULT_RECOMMENDATION = "RESULT_RECOMMENDATION"
    CURRICULUM_FRAMEWORK = "CURRICULUM_FRAMEWORK"
    CURRICULUM_SUBJECT = "CURRICULUM_SUBJECT"
    SKILL = "SKILL"
    SUBJECT = "SUBJECT"
    GRADE_LEVEL = "GRADE_LEVEL"


class AuditResult(models.TextChoices):
    SUCCESS = "SUCCESS"
    FAILURE = "FAILURE"


ACTION_TARGETS = {
    AuditAction.USER_ACTIVATED: (AuditTarget.USER,),
    AuditAction.USER_DEACTIVATED: (AuditTarget.USER,),
    AuditAction.ENROLLMENT_CREATED: (AuditTarget.STUDENT_ENROLLMENT,),
    AuditAction.ENROLLMENT_TRANSFERRED: (AuditTarget.STUDENT_ENROLLMENT,),
    AuditAction.TEACHER_ASSIGNMENT_CHANGED: (AuditTarget.TEACHER_CLASS_ASSIGNMENT,),
    AuditAction.PARENT_LINK_VERIFIED: (AuditTarget.PARENT_STUDENT_LINK,),
    AuditAction.ASSESSMENT_PUBLISHED: (AuditTarget.ASSESSMENT,),
    AuditAction.REPORT_APPROVED: (AuditTarget.PARENT_REPORT_REQUEST,),
    AuditAction.REPORT_REJECTED: (AuditTarget.PARENT_REPORT_REQUEST,),
    AuditAction.RECOMMENDATION_APPROVED: (AuditTarget.RESULT_RECOMMENDATION,),
    AuditAction.CURRICULUM_CHANGED: (AuditTarget.CURRICULUM_FRAMEWORK, AuditTarget.CURRICULUM_SUBJECT,
                                   AuditTarget.SKILL, AuditTarget.SUBJECT, AuditTarget.GRADE_LEVEL),
}
CONTEXT_VALUES = {
    "channel": ("ADMIN_UI", "TEACHER_UI", "INTERNAL"),
    "reason_code": ("VALIDATION_REJECTED", "STATE_CONFLICT", "ACCESS_DENIED", "DEPENDENCY_UNAVAILABLE"),
}


def valid_id(value):
    return type(value) is int and 1 <= value <= SAFE_ID


def validate_payload(*, actor_id, actor_role, action, target_type, target_id, result, context):
    # Validate types before membership/hash operations; never embed values in errors.
    if (not valid_id(actor_id) or not valid_id(target_id)
            or not isinstance(actor_role, str) or actor_role not in ACTOR_ROLES
            or not isinstance(action, str) or action not in AuditAction.values
            or not isinstance(target_type, str) or target_type not in ACTION_TARGETS[action]
            or not isinstance(result, str) or result not in AuditResult.values):
        raise ValidationError("Invalid audit event identity or classification.")
    if type(context) is not dict or any(
        type(key) is not str or key not in CONTEXT_VALUES
        or type(value) is not str or value not in CONTEXT_VALUES[key]
        for key, value in context.items()
    ) or ("reason_code" in context and result != AuditResult.FAILURE):
        raise ValidationError("Invalid audit technical context.")


def action_target_constraint():
    condition = Q()
    for action, targets in ACTION_TARGETS.items():
        condition |= Q(action=action, target_type__in=targets)
    return condition


class AppendOnlyQuerySet(models.QuerySet):
    def update(self, **kwargs):
        raise ValidationError("Audit history is append-only.")

    def delete(self):
        raise ValidationError("Audit history is append-only.")

    def _raw_delete(self, using):
        raise ValidationError("Audit history is append-only.")

    def bulk_update(self, objs, fields, batch_size=None):
        raise ValidationError("Audit history is append-only.")

    def bulk_create(self, objs, **kwargs):
        raise ValidationError("Create audit events through validated individual saves.")


class AuditRecord(models.Model):
    event_id = models.UUIDField(default=uuid4, editable=False)
    # Deliberately no FK: deletion/renaming must not erase or mutate snapshots.
    actor_id = models.PositiveBigIntegerField(editable=False)
    actor_role = models.CharField(max_length=16, choices=[(role, role) for role in ACTOR_ROLES], editable=False)
    action = models.CharField(max_length=32, choices=AuditAction.choices, editable=False)
    target_type = models.CharField(max_length=32, choices=AuditTarget.choices, editable=False)
    target_id = models.PositiveBigIntegerField(editable=False)
    recorded_at = models.DateTimeField(auto_now_add=True)
    result = models.CharField(max_length=16, choices=AuditResult.choices, editable=False)
    context = models.JSONField(default=dict, blank=True, editable=False)

    objects = AppendOnlyQuerySet.as_manager()

    class Meta:
        base_manager_name = "objects"
        ordering = ("-recorded_at", "-id")
        indexes = [
            models.Index(fields=("-recorded_at", "-id"), name="audit_time_idx"),
            models.Index(fields=("actor_id", "-recorded_at", "-id"), name="audit_actor_time_idx"),
            models.Index(fields=("target_type", "target_id", "-recorded_at", "-id"), name="audit_target_time_idx"),
            models.Index(fields=("action", "-recorded_at", "-id"), name="audit_action_time_idx"),
        ]
        constraints = [
            models.UniqueConstraint(fields=("event_id",), name="audit_event_uuid_uniq"),
            models.CheckConstraint(condition=Q(actor_id__gte=1, actor_id__lte=SAFE_ID), name="audit_actor_id_safe"),
            models.CheckConstraint(condition=Q(target_id__gte=1, target_id__lte=SAFE_ID), name="audit_target_id_safe"),
            models.CheckConstraint(condition=Q(actor_role__in=ACTOR_ROLES), name="audit_actor_role_known"),
            models.CheckConstraint(condition=Q(result__in=AuditResult.values), name="audit_result_known"),
            models.CheckConstraint(condition=action_target_constraint(), name="audit_action_target_known"),
        ]

    def clean(self):
        super().clean()
        validate_payload(**{name: getattr(self, name) for name in (
            "actor_id", "actor_role", "action", "target_type", "target_id", "result", "context")})

    def save(self, *args, **kwargs):
        if not self._state.adding or self.pk is not None:
            raise ValidationError("Audit history is append-only.")
        self.clean()
        self.full_clean(validate_unique=False, validate_constraints=False)
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Audit history is append-only.")
