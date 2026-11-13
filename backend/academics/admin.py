from django import forms
from django.contrib import admin
from django.db import transaction
from django.db.models import Q
from audit_logs.admin_support import CurriculumAuditAdminMixin

from .models import AcademicYear
from .models import GradeLevel
from .models import Section
from .models import Skill
from .models import StudentEnrollment
from .models import Subject
from .models import TeachingClass
from .models import TeacherClassAssignment
from .services import activate_academic_year
from .services import create_teacher_class_assignment
from .services import create_student_enrollment
from .services import delete_teacher_class_assignment
from .services import update_teacher_class_assignment
from .services import update_student_enrollment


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


class TeacherClassAssignmentAdminForm(forms.ModelForm):
    class Meta:
        model = TeacherClassAssignment
        fields = ("teaching_class", "teacher", "role", "start_date", "end_date")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        user_model = TeacherClassAssignment._meta.get_field("teacher").remote_field.model
        teacher_query = Q(is_active=True, role=user_model.Role.TEACHER)
        if self.instance.teacher_id is not None:
            teacher_query |= Q(pk=self.instance.teacher_id)
        self.fields["teacher"].queryset = user_model.objects.filter(teacher_query).order_by(
            "last_name", "first_name", "username", "id"
        )
        self.fields["teacher"].error_messages["invalid_choice"] = "Select an active teacher."

        class_query = Q(
            is_active=True,
            subject__is_active=True,
            section__academic_year__is_active=True,
            section__grade_level__is_active=True,
        )
        if self.instance.teaching_class_id is not None:
            class_query |= Q(pk=self.instance.teaching_class_id)
        self.fields["teaching_class"].queryset = TeachingClass.objects.filter(
            class_query
        ).order_by(*TeachingClass._meta.ordering)
        self.fields["teaching_class"].error_messages["invalid_choice"] = (
            "Select an active class whose subject, academic year, and grade level are active."
        )


class StudentEnrollmentAdminForm(forms.ModelForm):
    class Meta:
        model = StudentEnrollment
        fields = ("student", "section", "start_date", "end_date")

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        user_model = StudentEnrollment._meta.get_field("student").remote_field.model
        student_query = Q(is_active=True, role=user_model.Role.STUDENT)
        if self.instance.student_id is not None:
            student_query |= Q(pk=self.instance.student_id)
        self.fields["student"].queryset = user_model.objects.filter(
            student_query
        ).order_by("last_name", "first_name", "username", "id")
        self.fields["student"].error_messages["invalid_choice"] = (
            "Select an active student."
        )

        section_query = Q(
            academic_year__is_active=True,
            grade_level__is_active=True,
        )
        if self.instance.section_id is not None:
            section_query |= Q(pk=self.instance.section_id)
        self.fields["section"].queryset = Section.objects.filter(
            section_query
        ).order_by(*Section._meta.ordering)
        self.fields["section"].error_messages["invalid_choice"] = (
            "Select a section whose academic year and grade level are active."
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
class GradeLevelAdmin(CurriculumAuditAdminMixin, admin.ModelAdmin):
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
class SubjectAdmin(CurriculumAuditAdminMixin, admin.ModelAdmin):
    list_display = ("name", "is_active")
    list_filter = ("is_active",)
    search_fields = ("name",)
    ordering = ("name", "id")


@admin.register(Skill)
class SkillAdmin(CurriculumAuditAdminMixin, admin.ModelAdmin):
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


@admin.register(TeacherClassAssignment)
class TeacherClassAssignmentAdmin(admin.ModelAdmin):
    form = TeacherClassAssignmentAdminForm
    list_display = (
        "display_class",
        "display_teacher",
        "role",
        "start_date",
        "end_date",
        "display_status",
    )
    list_filter = (
        "role",
        "teaching_class__section__academic_year",
        "teaching_class__section__grade_level",
        "teaching_class",
        "teacher",
    )
    search_fields = (
        "teacher__username",
        "teacher__first_name",
        "teacher__last_name",
        "teacher__email",
        "teaching_class__section__name",
        "teaching_class__subject__name",
    )
    ordering = TeacherClassAssignment._meta.ordering
    list_select_related = (
        "teaching_class__section__academic_year",
        "teaching_class__section__grade_level",
        "teaching_class__subject",
        "teacher",
    )

    @staticmethod
    def _is_assignment_admin(request):
        return bool(
            request.user.is_authenticated
            and request.user.is_active
            and request.user.is_staff
            and request.user.role == request.user.Role.ADMIN
        )

    def has_module_permission(self, request):
        return self._is_assignment_admin(request)

    def has_view_permission(self, request, obj=None):
        return self._is_assignment_admin(request)

    def has_add_permission(self, request):
        return self._is_assignment_admin(request)

    def has_change_permission(self, request, obj=None):
        return self._is_assignment_admin(request)

    def has_delete_permission(self, request, obj=None):
        return self._is_assignment_admin(request)

    def save_model(self, request, obj, form, change):
        values = {
            field_name: form.cleaned_data[field_name]
            for field_name in ("teaching_class", "teacher", "role", "start_date", "end_date")
        }
        if change:
            saved = update_teacher_class_assignment(assignment_id=obj.pk, actor=request.user, **values)
        else:
            saved = create_teacher_class_assignment(actor=request.user, **values)
        obj.pk = saved.pk
        obj._state.adding = False

    def delete_model(self, request, obj):
        delete_teacher_class_assignment(assignment_id=obj.pk, actor=request.user)

    def get_actions(self, request):
        actions = super().get_actions(request)
        actions.pop("delete_selected", None)
        return actions

    @admin.display(description="Class")
    def display_class(self, obj):
        return str(obj.teaching_class)

    @admin.display(description="Teacher")
    def display_teacher(self, obj):
        return obj.teacher_display_name()

    @admin.display(description="Status")
    def display_status(self, obj):
        return obj.status


@admin.register(StudentEnrollment)
class StudentEnrollmentAdmin(admin.ModelAdmin):
    form = StudentEnrollmentAdminForm
    list_display = (
        "display_student",
        "section",
        "display_academic_year",
        "start_date",
        "end_date",
        "display_status",
    )
    list_filter = (
        "section__academic_year",
        "section__grade_level",
        "section",
    )
    search_fields = (
        "student__username",
        "student__first_name",
        "student__last_name",
        "student__email",
        "section__name",
    )
    ordering = StudentEnrollment._meta.ordering
    list_select_related = (
        "student",
        "section__academic_year",
        "section__grade_level",
    )

    @staticmethod
    def _is_enrollment_admin(request):
        return bool(
            request.user.is_authenticated
            and request.user.is_active
            and request.user.is_staff
            and request.user.role == request.user.Role.ADMIN
        )

    def has_module_permission(self, request):
        return self._is_enrollment_admin(request)

    def has_view_permission(self, request, obj=None):
        return self._is_enrollment_admin(request)

    def has_add_permission(self, request):
        return self._is_enrollment_admin(request)

    def has_change_permission(self, request, obj=None):
        return self._is_enrollment_admin(request)

    def has_delete_permission(self, request, obj=None):
        return False

    def save_model(self, request, obj, form, change):
        values = {
            field_name: form.cleaned_data[field_name]
            for field_name in ("student", "section", "start_date", "end_date")
        }
        if change:
            saved = update_student_enrollment(enrollment_id=obj.pk, actor=request.user, **values)
        else:
            saved = create_student_enrollment(actor=request.user, **values)
        obj.pk = saved.pk
        obj._state.adding = False

    @admin.display(description="Student")
    def display_student(self, obj):
        return obj.student_display_name()

    @admin.display(description="School Year")
    def display_academic_year(self, obj):
        return obj.section.academic_year

    @admin.display(description="Status")
    def display_status(self, obj):
        return obj.status
