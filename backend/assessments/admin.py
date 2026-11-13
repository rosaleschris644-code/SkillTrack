from django import forms
from django.contrib import admin
from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q
from audit_logs.admin_support import TransitionAuditAdminMixin

from .models import Assessment
from .models import Choice
from .models import Question
from .models import StudentAssessmentAssignment
from .services import ensure_initial_assessment_attempt


class StudentAssessmentAssignmentAdminForm(forms.ModelForm):
    class Meta:
        model = StudentAssessmentAssignment
        fields = ("assessment", "student")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        assessment_query = Q(status=Assessment.Status.PUBLISHED)
        if self.instance.assessment_id is not None:
            assessment_query |= Q(pk=self.instance.assessment_id)
        self.fields["assessment"].queryset = Assessment.objects.filter(
            assessment_query
        ).order_by("title", "id")
        self.fields["assessment"].error_messages["invalid_choice"] = (
            "Select a published assessment."
        )

        user_model = StudentAssessmentAssignment._meta.get_field(
            "student"
        ).remote_field.model
        student_query = Q(is_active=True, role=user_model.Role.STUDENT)
        if self.instance.student_id is not None:
            student_query |= Q(pk=self.instance.student_id)
        self.fields["student"].queryset = user_model.objects.filter(
            student_query
        ).order_by("last_name", "first_name", "username", "id")
        self.fields["student"].error_messages["invalid_choice"] = (
            "Select an active student."
        )


class QuestionInline(admin.TabularInline):
    model = Question
    extra = 0
    fields = ("position", "prompt", "points", "explanation")
    ordering = ("position", "id")


class ChoiceInline(admin.TabularInline):
    model = Choice
    extra = 0
    fields = ("position", "text", "is_correct")
    ordering = ("position", "id")


@admin.register(Assessment)
class AssessmentAdmin(TransitionAuditAdminMixin, admin.ModelAdmin):
    audit_actions = {"PUBLISHED": "ASSESSMENT_PUBLISHED"}
    audit_target = "ASSESSMENT"
    list_display = (
        "title",
        "subject",
        "status",
        "created_by",
        "updated_at",
    )
    list_filter = ("status", "subject", "created_by__role")
    search_fields = ("title", "subject", "created_by__username")
    readonly_fields = ("created_at", "updated_at")
    ordering = ("-updated_at", "-id")
    inlines = (QuestionInline,)

    def formfield_for_foreignkey(self, db_field, request, **kwargs):
        if db_field.name == "created_by":
            user_model = get_user_model()
            kwargs["queryset"] = user_model.objects.filter(
                role__in=(
                    user_model.Role.ADMIN,
                    user_model.Role.TEACHER,
                )
            ).order_by("username")
        return super().formfield_for_foreignkey(
            db_field,
            request,
            **kwargs,
        )


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = ("assessment", "position", "points", "prompt_preview")
    list_filter = ("assessment__status",)
    search_fields = ("prompt", "assessment__title")
    ordering = ("assessment", "position", "id")
    inlines = (ChoiceInline,)

    @admin.display(description="Prompt", ordering="prompt")
    def prompt_preview(self, obj):
        return obj.prompt[:80]


@admin.register(Choice)
class ChoiceAdmin(admin.ModelAdmin):
    list_display = ("question", "position", "is_correct", "text_preview")
    list_filter = ("is_correct",)
    search_fields = ("text", "question__prompt", "question__assessment__title")
    ordering = ("question", "position", "id")

    @admin.display(description="Choice text", ordering="text")
    def text_preview(self, obj):
        return obj.text[:80]


@admin.register(StudentAssessmentAssignment)
class StudentAssessmentAssignmentAdmin(admin.ModelAdmin):
    form = StudentAssessmentAssignmentAdminForm
    list_display = ("student", "assessment", "assigned_at")
    list_filter = ("assessment__subject", "assessment__grade_level")
    search_fields = (
        "student__username",
        "student__first_name",
        "student__last_name",
        "student__email",
        "assessment__title",
    )
    readonly_fields = ("assigned_at",)
    ordering = StudentAssessmentAssignment._meta.ordering
    list_select_related = ("assessment", "student")

    def save_model(self, request, obj, form, change):
        with transaction.atomic():
            super().save_model(request, obj, form, change)
            ensure_initial_assessment_attempt(obj)
