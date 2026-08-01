from django import forms
from django.contrib import admin
from django.db import transaction
from django.db.models import Q

from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Subject
from .models import TeachingClass
from .services import activate_academic_year


class AcademicYearAdminForm(forms.ModelForm):
    activate = forms.BooleanField(required=False, label="Active")

    class Meta:
        model = AcademicYear
        fields = ("name", "starts_on", "ends_on")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["activate"].initial = self.instance.is_active


class SectionAdminForm(forms.ModelForm):
    class Meta:
        model = Section
        fields = ("academic_year", "grade_level", "name")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        academic_year_query = Q(is_active=True)
        if self.instance.academic_year_id is not None:
            academic_year_query |= Q(pk=self.instance.academic_year_id)
        self.fields["academic_year"].queryset = (
            AcademicYear.objects.filter(academic_year_query)
            .order_by("-starts_on", "-id")
        )
        self.fields["academic_year"].error_messages["invalid_choice"] = (
            "Select an active academic year."
        )

        grade_level_query = Q(is_active=True)
        if self.instance.grade_level_id is not None:
            grade_level_query |= Q(pk=self.instance.grade_level_id)
        self.fields["grade_level"].queryset = (
            GradeLevel.objects.filter(grade_level_query)
            .order_by("position", "id")
        )
        self.fields["grade_level"].error_messages["invalid_choice"] = (
            "Select an active grade level."
        )


class TeachingClassAdminForm(forms.ModelForm):
    class Meta:
        model = TeachingClass
        fields = ("section", "subject", "is_active")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)

        section_query = Q(
            academic_year__is_active=True,
            grade_level__is_active=True,
        )
        if self.instance.section_id is not None:
            section_query |= Q(pk=self.instance.section_id)
        self.fields["section"].queryset = Section.objects.filter(
            section_query
        ).order_by(
            "-academic_year__starts_on",
            "-academic_year__id",
            "grade_level__position",
            "grade_level__id",
            "name",
            "id",
        )
        self.fields["section"].error_messages["invalid_choice"] = (
            "Select a section whose academic year and grade level are active."
        )

        subject_query = Q(is_active=True)
        if self.instance.subject_id is not None:
            subject_query |= Q(pk=self.instance.subject_id)
        self.fields["subject"].queryset = Subject.objects.filter(
            subject_query
        ).order_by("name", "id")
        self.fields["subject"].error_messages["invalid_choice"] = (
            "Select an active subject."
        )


@admin.register(AcademicYear)
class AcademicYearAdmin(admin.ModelAdmin):
    form = AcademicYearAdminForm
    list_display = ("name", "starts_on", "ends_on", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name",)
    ordering = ("-starts_on", "-id")
    fieldsets = (
        (
            None,
            {
                "fields": ("name", "starts_on", "ends_on", "activate"),
            },
        ),
    )

    def save_model(self, request, obj, form, change):
        requested_active = form.cleaned_data["activate"]

        with transaction.atomic():
            if requested_active and not obj.is_active:
                obj.is_active = False
                super().save_model(request, obj, form, change)
                activated = activate_academic_year(year_id=obj.pk)
                obj.is_active = activated.is_active
                return

            if not requested_active and obj.is_active:
                obj.is_active = False

            super().save_model(request, obj, form, change)


@admin.register(GradeLevel)
class GradeLevelAdmin(admin.ModelAdmin):
    list_display = ("position", "name", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name",)
    ordering = ("position", "id")


@admin.register(Section)
class SectionAdmin(admin.ModelAdmin):
    form = SectionAdminForm
    list_display = ("name", "grade_level", "academic_year")
    list_filter = ("academic_year", "grade_level")
    search_fields = ("name", "grade_level__name", "academic_year__name")
    ordering = (
        "-academic_year__starts_on",
        "-academic_year__id",
        "grade_level__position",
        "grade_level__id",
        "name",
        "id",
    )
    list_select_related = ("academic_year", "grade_level")


@admin.register(Subject)
class SubjectAdmin(admin.ModelAdmin):
    list_display = ("name", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name",)
    ordering = ("name", "id")


@admin.register(TeachingClass)
class TeachingClassAdmin(admin.ModelAdmin):
    form = TeachingClassAdminForm
    list_display = ("display_name", "section", "subject", "is_active")
    list_filter = (
        "is_active",
        "section__academic_year",
        "section__grade_level",
    )
    search_fields = ("section__name", "subject__name")
    ordering = TeachingClass._meta.ordering
    list_select_related = (
        "section__academic_year",
        "section__grade_level",
        "subject",
    )

    @admin.display(description="Class")
    def display_name(self, obj):
        return str(obj)
