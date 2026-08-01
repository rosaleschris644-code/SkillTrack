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
