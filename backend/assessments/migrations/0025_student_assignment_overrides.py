from django.db import migrations, models
from django.core.validators import MinValueValidator, MaxValueValidator


class Migration(migrations.Migration):
    dependencies = [("assessments", "0024_recommendation_cloudflare_source")]
    operations = [
        migrations.AddField(model_name="studentassessmentassignment", name="due_at_override", field=models.DateTimeField(null=True, blank=True)),
        migrations.AddField(model_name="studentassessmentassignment", name="duration_minutes_override", field=models.PositiveIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(600)])),
        migrations.AddField(model_name="studentassessmentassignment", name="attempt_limit_override", field=models.PositiveSmallIntegerField(null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(2)])),
        migrations.AddConstraint(model_name="studentassessmentassignment", constraint=models.CheckConstraint(condition=models.Q(duration_minutes_override__isnull=True) | models.Q(duration_minutes_override__gte=1, duration_minutes_override__lte=600), name="student_override_duration_range")),
        migrations.AddConstraint(model_name="studentassessmentassignment", constraint=models.CheckConstraint(condition=models.Q(attempt_limit_override__isnull=True) | models.Q(attempt_limit_override__in=(1, 2)), name="student_override_attempt_range")),
        migrations.AddConstraint(model_name="studentassessmentassignment", constraint=models.CheckConstraint(condition=models.Q(due_at_override__isnull=True) | models.Q(available_from__isnull=True) | models.Q(due_at_override__gt=models.F("available_from")), name="student_override_schedule_order")),
    ]
