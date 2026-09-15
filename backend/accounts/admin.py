from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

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
