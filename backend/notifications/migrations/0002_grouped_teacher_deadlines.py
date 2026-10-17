from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("notifications", "0001_initial")]

    operations = [
        migrations.RemoveConstraint(model_name="notification", name="notif_source_shape"),
        migrations.AddField(
            model_name="notification", name="assessment",
            field=models.ForeignKey(blank=True, null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="notifications", to="assessments.assessment"),
        ),
        migrations.AddConstraint(
            model_name="notification",
            constraint=models.CheckConstraint(condition=(
                models.Q(kind__in=("TEACHER_PARENT_REQUEST", "PARENT_APPROVED", "PARENT_REJECTED"),
                    assessment__isnull=True, assignment__isnull=True, submission__isnull=True,
                    attempt__isnull=True, deadline_at__isnull=True)
                | models.Q(kind__in=("TEACHER_REVIEW", "STUDENT_RESULT"), assignment__isnull=True,
                    assessment__isnull=True, report_request__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
                | models.Q(kind="STUDENT_ASSIGNED", submission__isnull=True, report_request__isnull=True,
                    assessment__isnull=True, attempt__isnull=True, deadline_at__isnull=True)
                | models.Q(kind="STUDENT_DUE", assessment__isnull=True, submission__isnull=True,
                    report_request__isnull=True)
                | models.Q(kind="TEACHER_DEADLINE", assignment__isnull=True, attempt__isnull=True,
                    submission__isnull=True, report_request__isnull=True)
                | models.Q(kind="TEACHER_DEADLINE", assessment__isnull=True,
                    submission__isnull=True, report_request__isnull=True)
                | models.Q(kind__in=("ADMIN_IMPORT_FAILED", "ADMIN_SETUP_FAILED", "ADMIN_ACCOUNT_FAILED"),
                    assignment__isnull=True, submission__isnull=True, report_request__isnull=True,
                    attempt__isnull=True, assessment__isnull=True, deadline_at__isnull=True)
            ), name="notif_source_shape"),
        ),
    ]
