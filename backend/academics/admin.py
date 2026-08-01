from django import forms
from django.contrib import admin
from django.db import transaction

from .models import AcademicYear
from .models import GradeLevel
from .services import activate_academic_year


class AcademicYearAdminForm(forms.ModelForm):
    activate = forms.BooleanField(required=False, label="Active")

    class Meta:
        model = AcademicYear
        fields = ("name", "starts_on", "ends_on")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["activate"].initial = self.instance.is_active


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
