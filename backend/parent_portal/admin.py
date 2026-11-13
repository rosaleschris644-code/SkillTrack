from django.contrib import admin
from audit_logs.admin_support import TransitionAuditAdminMixin

from .models import ParentReportRequest
from .models import ParentStudentLink


@admin.register(ParentStudentLink)
class ParentStudentLinkAdmin(TransitionAuditAdminMixin, admin.ModelAdmin):
    audit_field = "is_verified"
    audit_actions = {True: "PARENT_LINK_VERIFIED"}
    audit_target = "PARENT_STUDENT_LINK"
    audit_identity_fields = ("parent_id", "student_id")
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
class ParentReportRequestAdmin(TransitionAuditAdminMixin, admin.ModelAdmin):
    """Advanced inspection aid; any existing Admin decision writes are audited."""
    audit_actions = {"APPROVED": "REPORT_APPROVED", "REJECTED": "REPORT_REJECTED"}
    audit_target = "PARENT_REPORT_REQUEST"
    # Keeping a reviewed status on a different relationship applies that
    # decision to the new Parent/Submission, even when status is unchanged.
    audit_identity_fields = ("parent_id", "submission_id")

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
