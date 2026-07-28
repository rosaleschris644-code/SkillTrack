from django.contrib import admin
from django.contrib.auth import get_user_model

from .models import Assessment
from .models import Choice
from .models import Question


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
class AssessmentAdmin(admin.ModelAdmin):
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
