from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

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
