from django.contrib.postgres.constraints import ExclusionConstraint
from django.contrib.postgres.fields import DateRangeField
from django.contrib.postgres.fields import RangeOperators
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import F
from django.db.models import Q
from django.db.models.functions import Lower
from django.db.models.functions import Trim


class GradeLevel(models.Model):
    name = models.CharField(max_length=100)
    position = models.PositiveIntegerField(
        validators=[MinValueValidator(1)],
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("position", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_grade_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_grade_name_trimmed",
            ),
            models.CheckConstraint(
                condition=Q(position__gte=1),
                name="academics_grade_position_gte_1",
            ),
            models.UniqueConstraint(
                fields=("position",),
                name="academics_grade_position_uniq",
            ),
        ]

    def clean(self):
        super().clean()
        self.name = self.name.strip()
        if not self.name:
            raise ValidationError({"name": "Enter a grade level name."})

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class AcademicYear(models.Model):
    name = models.CharField(max_length=100)
    starts_on = models.DateField()
    ends_on = models.DateField()
    is_active = models.BooleanField(default=False)

    class Meta:
        ordering = ("-starts_on", "-id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_year_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_year_name_trimmed",
            ),
            models.CheckConstraint(
                condition=Q(starts_on__lt=F("ends_on")),
                name="academics_year_start_before_end",
            ),
            ExclusionConstraint(
                name="academics_year_no_overlap",
                expressions=[
                    (
                        models.Func(
                            F("starts_on"),
                            F("ends_on"),
                            models.Value("[]"),
                            function="DATERANGE",
                            output_field=DateRangeField(),
                        ),
                        RangeOperators.OVERLAPS,
                    ),
                ],
            ),
            models.UniqueConstraint(
                fields=("is_active",),
                condition=Q(is_active=True),
                name="academics_one_active_year",
            ),
        ]

    def clean(self):
        super().clean()
        self.name = self.name.strip()
        if not self.name:
            raise ValidationError({"name": "Enter an academic year name."})

        if not self.starts_on or not self.ends_on:
            return

        if self.starts_on >= self.ends_on:
            raise ValidationError(
                {"ends_on": "The end date must be after the start date."}
            )

        overlaps = AcademicYear.objects.filter(
            starts_on__lte=self.ends_on,
            ends_on__gte=self.starts_on,
        )
        if self.pk:
            overlaps = overlaps.exclude(pk=self.pk)
        if overlaps.exists():
            raise ValidationError(
                {"starts_on": "This academic year overlaps another year."}
            )

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class Subject(models.Model):
    name = models.CharField(max_length=100)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ("name", "id")
        constraints = [
            models.UniqueConstraint(
                Lower("name"),
                name="academics_subject_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_subject_name_trimmed",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.name = self.name.strip()
        if not self.name:
            errors["name"] = "Enter a subject name."
        else:
            duplicates = Subject.objects.filter(name__iexact=self.name)
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["name"] = "A subject with this name already exists."

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class TeachingClass(models.Model):
    section = models.ForeignKey(
        "Section",
        on_delete=models.PROTECT,
        related_name="teaching_classes",
    )
    subject = models.ForeignKey(
        Subject,
        on_delete=models.PROTECT,
        related_name="teaching_classes",
    )
    is_active = models.BooleanField(default=True)

    class Meta:
        verbose_name = "Class"
        verbose_name_plural = "Classes"
        ordering = (
            "-section__academic_year__starts_on",
            "-section__academic_year__id",
            "section__grade_level__position",
            "section__grade_level__id",
            "section__name",
            "section__id",
            "subject__name",
            "subject__id",
            "id",
        )
        constraints = [
            models.UniqueConstraint(
                fields=("section", "subject"),
                name="academics_teaching_class_section_subject_uniq",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}
        original = None

        if self.pk and not self._state.adding:
            original = (
                TeachingClass.objects.filter(pk=self.pk)
                .values("section_id", "subject_id", "is_active")
                .first()
            )

        is_new = self._state.adding or original is None
        identity_changed = not is_new and (
            self.section_id != original["section_id"]
            or self.subject_id != original["subject_id"]
        )
        reactivating = (
            not is_new
            and not original["is_active"]
            and self.is_active
        )
        require_active_parents = is_new or identity_changed or reactivating

        if require_active_parents and self.section_id is not None:
            section_is_valid = Section.objects.filter(
                pk=self.section_id,
                academic_year__is_active=True,
                grade_level__is_active=True,
            ).exists()
            if not section_is_valid:
                errors["section"] = (
                    "Select a section whose academic year and grade level "
                    "are active."
                )

        if require_active_parents and self.subject_id is not None:
            subject_is_active = Subject.objects.filter(
                pk=self.subject_id,
                is_active=True,
            ).exists()
            if not subject_is_active:
                errors.setdefault("subject", []).append(
                    "Select an active subject."
                )

        if self.section_id is not None and self.subject_id is not None:
            duplicates = TeachingClass.objects.filter(
                section_id=self.section_id,
                subject_id=self.subject_id,
            )
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors.setdefault("subject", []).append(
                    "A class for this section and subject already exists."
                )

        if errors:
            raise ValidationError(errors)

    def __str__(self):
        return f"{self.section} / {self.subject}"


class Section(models.Model):
    academic_year = models.ForeignKey(
        AcademicYear,
        on_delete=models.PROTECT,
        related_name="sections",
    )
    grade_level = models.ForeignKey(
        GradeLevel,
        on_delete=models.PROTECT,
        related_name="sections",
    )
    name = models.CharField(max_length=100)

    class Meta:
        ordering = (
            "-academic_year__starts_on",
            "-academic_year__id",
            "grade_level__position",
            "grade_level__id",
            "name",
            "id",
        )
        constraints = [
            models.UniqueConstraint(
                F("academic_year"),
                F("grade_level"),
                Lower("name"),
                name="academics_section_scope_name_ci_uniq",
            ),
            models.CheckConstraint(
                condition=Q(name=Trim(F("name"))) & ~Q(name=""),
                name="academics_section_name_trimmed",
            ),
        ]

    def clean(self):
        super().clean()
        errors = {}

        self.name = self.name.strip()
        if not self.name:
            errors["name"] = "Enter a section name."

        original = None
        if (
            self.pk
            and not self._state.adding
            and (
                self.academic_year_id is not None
                or self.grade_level_id is not None
            )
        ):
            original = (
                Section.objects.filter(pk=self.pk)
                .values("academic_year_id", "grade_level_id")
                .first()
            )

        is_new = self._state.adding or original is None

        def require_active_parent(
            *,
            field_name,
            parent_id,
            original_id,
            model,
            message,
        ):
            if parent_id is None:
                return
            if not is_new and parent_id == original_id:
                return

            is_active = (
                model.objects.filter(pk=parent_id)
                .values_list("is_active", flat=True)
                .first()
            )
            if is_active is False:
                errors[field_name] = message

        require_active_parent(
            field_name="academic_year",
            parent_id=self.academic_year_id,
            original_id=(
                original["academic_year_id"] if original else None
            ),
            model=AcademicYear,
            message="Select an active academic year.",
        )
        require_active_parent(
            field_name="grade_level",
            parent_id=self.grade_level_id,
            original_id=original["grade_level_id"] if original else None,
            model=GradeLevel,
            message="Select an active grade level.",
        )

        if (
            self.name
            and self.academic_year_id is not None
            and self.grade_level_id is not None
        ):
            duplicates = Section.objects.filter(
                academic_year_id=self.academic_year_id,
                grade_level_id=self.grade_level_id,
                name__iexact=self.name,
            )
            if self.pk:
                duplicates = duplicates.exclude(pk=self.pk)
            if duplicates.exists():
                errors["name"] = (
                    "A section with this name already exists for the "
                    "selected academic year and grade level."
                )

        if errors:
            raise ValidationError(errors)

    def save(self, *args, **kwargs):
        self.name = self.name.strip()
        return super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.academic_year} / {self.grade_level} / {self.name}"
