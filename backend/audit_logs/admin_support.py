"""Explicit Django Admin producers. No signals or anonymous attribution."""

from django.db import transaction

from .services import curriculum_snapshot, record_success


def curriculum_target(instance):
    return {"gradelevel": "GRADE_LEVEL", "subject": "SUBJECT", "skill": "SKILL",
            "curriculumframework": "CURRICULUM_FRAMEWORK",
            "curriculumsubject": "CURRICULUM_SUBJECT"}[instance._meta.model_name]


class CurriculumAuditAdminMixin:
    def save_model(self, request, obj, form, change):
        current = type(obj).objects.select_for_update().filter(pk=obj.pk).first() if change else None
        obj._audit_curriculum_before = curriculum_snapshot(current) if current else None
        super().save_model(request, obj, form, change)

    def save_related(self, request, form, formsets, change):
        super().save_related(request, form, formsets, change)
        obj = form.instance
        if obj._audit_curriculum_before != curriculum_snapshot(obj):
            record_success(actor=request.user, action="CURRICULUM_CHANGED",
                           target_type=curriculum_target(obj), target_id=obj.pk, channel="INTERNAL")

    def delete_model(self, request, obj):
        with transaction.atomic():
            current = type(obj).objects.select_for_update().get(pk=obj.pk)
            record_success(actor=request.user, action="CURRICULUM_CHANGED",
                           target_type=curriculum_target(current), target_id=current.pk, channel="INTERNAL")
            super().delete_model(request, current)

    def delete_queryset(self, request, queryset):
        with transaction.atomic():
            objects = list(queryset.select_for_update().order_by("pk"))
            for obj in objects:
                record_success(actor=request.user, action="CURRICULUM_CHANGED",
                               target_type=curriculum_target(obj), target_id=obj.pk, channel="INTERNAL")
            # Freeze exactly the audited selection, including select-across
            # actions. A new matching row must not be silently deleted.
            super().delete_queryset(request, queryset.filter(pk__in=[obj.pk for obj in objects]))


class TransitionAuditAdminMixin:
    """Admin's change form supplies the outer transaction (including inlines)."""
    audit_field = "status"
    audit_actions = {}
    audit_target = None
    audit_identity_fields = ()

    def save_model(self, request, obj, form, change):
        current = type(obj).objects.select_for_update().filter(pk=obj.pk).first() if change else None
        previous = getattr(current, self.audit_field, None)
        super().save_model(request, obj, form, change)
        value = getattr(obj, self.audit_field)
        identity_changed = current is not None and any(getattr(current, field) != getattr(obj, field) for field in self.audit_identity_fields)
        if (value != previous or identity_changed) and value in self.audit_actions:
            record_success(actor=request.user, action=self.audit_actions[value],
                           target_type=self.audit_target, target_id=obj.pk, channel="INTERNAL")
