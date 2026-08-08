from django.contrib import admin

from .models import ParentReportRequest
from .models import ParentStudentLink


@admin.register(ParentStudentLink)
class ParentStudentLinkAdmin(admin.ModelAdmin):
    list_display = ("parent", "student", "is_verified", "created_at")
    list_filter = ("is_verified",)
    search_fields = (
        "parent__username",
        "parent__first_name",
        "parent__last_name",
        "student__username",
        "student__first_name",
        "student__last_name",
    )
    autocomplete_fields = ("parent", "student")


@admin.register(ParentReportRequest)
class ParentReportRequestAdmin(admin.ModelAdmin):
    """Inspection aid only — approve/reject happens through the Teacher API."""

    list_display = ("parent", "submission", "status", "reviewed_by", "created_at")
    list_filter = ("status",)
    search_fields = (
        "parent__username",
        "parent__first_name",
        "parent__last_name",
    )
    autocomplete_fields = ("parent", "reviewed_by")
    raw_id_fields = ("submission",)
    readonly_fields = ("created_at", "updated_at")
