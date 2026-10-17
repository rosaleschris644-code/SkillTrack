import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0018_class_assignment_provenance")]

    operations = [
        migrations.AddField(model_name="assessment", name="track_focus_changes", field=models.BooleanField(default=False, editable=False)),
        migrations.CreateModel(
            name="AssessmentIntegritySignal",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("event_id", models.UUIDField()),
                ("event_type", models.CharField(choices=[("PAGE_HIDDEN", "Page hidden")], default="PAGE_HIDDEN", max_length=16)),
                ("recorded_at", models.DateTimeField(auto_now_add=True)),
                ("attempt", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="integrity_signals", to="assessments.studentassessmentattempt")),
            ],
            options={
                "ordering": ("recorded_at", "id"),
                "indexes": [models.Index(fields=["attempt", "recorded_at", "id"], name="integrity_attempt_time_idx")],
                "constraints": [
                    models.UniqueConstraint(fields=("attempt", "event_id"), name="integrity_attempt_event_uniq"),
                    models.CheckConstraint(condition=models.Q(event_type="PAGE_HIDDEN"), name="integrity_event_type_valid"),
                ],
            },
        ),
    ]
