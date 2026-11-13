from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from django.core.exceptions import ValidationError
from django.db import transaction
from audit_logs.services import record_success

from .models import AccountSetupToken
from .models import User


@admin.register(User)
class SkillTrackUserAdmin(UserAdmin):
    # The standard UserAdmin ModelForm invokes User.clean(); User.save()
    # performs the transactional persistence guard without a duplicate hook.
    list_display = (*UserAdmin.list_display, "role")
    fieldsets = (
        *UserAdmin.fieldsets,
        ("SkillTrack", {"fields": ("role",)}),
    )
    add_fieldsets = (
        *UserAdmin.add_fieldsets,
        ("SkillTrack", {"fields": ("role",)}),
    )

    def save_model(self, request, obj, form, change):
        # Same staffing-scope -> User order as User.save and the status API.
        from academics.models import TeacherClassAssignment
        from academics.services import lock_teacher_assignment_scope
        with transaction.atomic():
            if change:
                classes = set(TeacherClassAssignment.objects.filter(teacher_id=obj.pk).values_list("teaching_class_id", flat=True))
                lock_teacher_assignment_scope(teaching_class_ids=classes, teacher_ids=(obj.pk,))
                original = User.objects.select_for_update().get(pk=obj.pk)
                current_classes = set(TeacherClassAssignment.objects.filter(teacher_id=obj.pk).values_list("teaching_class_id", flat=True))
                if not current_classes.issubset(classes):
                    # Never let nested User.save() lock a newly discovered Class
                    # after this User lock. Match the account-status API guard.
                    raise ValidationError("Teaching assignments changed. Please try again.")
            else:
                original = None
            if original is not None and original.is_active != obj.is_active:
                # Record within the same transaction before a possible self-
                # deactivation; the writer must still see an active actor.
                # Any later validation/save failure rolls the event back too.
                record_success(actor=request.user,
                               action="USER_ACTIVATED" if obj.is_active else "USER_DEACTIVATED",
                               target_type="USER", target_id=obj.pk, channel="INTERNAL")
            super().save_model(request, obj, form, change)


@admin.register(AccountSetupToken)
class AccountSetupTokenAdmin(admin.ModelAdmin):
    list_display = (
        "id",
        "user",
        "purpose",
        "created_at",
        "expires_at",
        "consumed_at",
        "invalidated_at",
        "issued_by",
    )
    list_filter = ("purpose", "consumed_at", "invalidated_at")
    search_fields = ("user__username", "issued_by__username")
    readonly_fields = (
        "user",
        "token_digest",
        "purpose",
        "created_at",
        "expires_at",
        "consumed_at",
        "invalidated_at",
        "issued_by",
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
