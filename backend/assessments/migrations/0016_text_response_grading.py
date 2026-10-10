import django.core.validators
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("assessments", "0015_question_question_type"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AlterField(
            model_name="question",
            name="question_type",
            field=models.CharField(
                choices=[
                    ("MCQ", "Multiple choice"),
                    ("TRUE_FALSE", "True / False"),
                    ("SHORT_ANSWER", "Short answer"),
                    ("ENUMERATION", "Enumeration"),
                ],
                default="MCQ",
                max_length=16,
            ),
        ),
        migrations.RemoveConstraint(
            model_name="question",
            name="question_type_valid",
        ),
        migrations.AddConstraint(
            model_name="question",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    ("question_type__in", ("MCQ", "TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION"))
                ),
                name="question_type_valid",
            ),
        ),
        migrations.CreateModel(
            name="AcceptedAnswerGroup",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("position", models.PositiveIntegerField(validators=[django.core.validators.MinValueValidator(1)])),
                ("question", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="accepted_answer_groups", to="assessments.question")),
            ],
            options={"ordering": ("position", "id")},
        ),
        migrations.CreateModel(
            name="AcceptedAnswerAlternative",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("text", models.TextField()),
                ("group", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="alternatives", to="assessments.acceptedanswergroup")),
            ],
            options={"ordering": ("id",)},
        ),
        migrations.AddConstraint(
            model_name="acceptedanswergroup",
            constraint=models.UniqueConstraint(fields=("question", "position"), name="acceptedanswergroup_question_position_uniq"),
        ),
        migrations.AddConstraint(
            model_name="acceptedanswergroup",
            constraint=models.CheckConstraint(condition=models.Q(("position__gte", 1)), name="acceptedanswergroup_position_gte_1"),
        ),
        migrations.AddConstraint(
            model_name="acceptedansweralternative",
            constraint=models.CheckConstraint(condition=models.Q(("text", ""), _negated=True), name="acceptedansweralternative_text_not_empty"),
        ),
        migrations.AlterField(
            model_name="studentassessmentdraftanswer",
            name="selected_choice",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="student_draft_answers", to="assessments.choice"),
        ),
        migrations.AddField(model_name="studentassessmentdraftanswer", name="text_response", field=models.TextField(blank=True, null=True)),
        migrations.AddField(model_name="studentassessmentdraftanswer", name="enumeration_response", field=models.JSONField(blank=True, null=True)),
        migrations.AddConstraint(
            model_name="studentassessmentdraftanswer",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(("enumeration_response__isnull", True), ("selected_choice__isnull", False), ("text_response__isnull", True)),
                    models.Q(("enumeration_response__isnull", True), ("selected_choice__isnull", True), ("text_response__isnull", False)),
                    models.Q(("enumeration_response__isnull", False), ("selected_choice__isnull", True), ("text_response__isnull", True)),
                    _connector="OR",
                ),
                name="studentdraftanswer_one_response_kind",
            ),
        ),
        migrations.AlterField(
            model_name="studentanswer",
            name="selected_choice",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="student_answers", to="assessments.choice"),
        ),
        migrations.AlterField(model_name="studentanswer", name="is_correct", field=models.BooleanField(blank=True, null=True)),
        migrations.AlterField(model_name="studentanswer", name="points_awarded", field=models.PositiveIntegerField(blank=True, null=True)),
        migrations.AddField(model_name="studentanswer", name="text_response", field=models.TextField(blank=True, null=True)),
        migrations.AddField(model_name="studentanswer", name="enumeration_response", field=models.JSONField(blank=True, null=True)),
        migrations.AddField(
            model_name="studentanswer",
            name="reviewed_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name="studentanswer",
            name="reviewed_by",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.PROTECT, related_name="reviewed_student_answers", to=settings.AUTH_USER_MODEL),
        ),
        migrations.AddConstraint(
            model_name="studentanswer",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(("enumeration_response__isnull", True), ("selected_choice__isnull", False), ("text_response__isnull", True)),
                    models.Q(("enumeration_response__isnull", True), ("selected_choice__isnull", True), ("text_response__isnull", False)),
                    models.Q(("enumeration_response__isnull", False), ("selected_choice__isnull", True), ("text_response__isnull", True)),
                    _connector="OR",
                ),
                name="studentanswer_one_response_kind",
            ),
        ),
        migrations.AddConstraint(
            model_name="studentanswer",
            constraint=models.CheckConstraint(
                condition=models.Q(
                    models.Q(("is_correct__isnull", True), ("points_awarded__isnull", True), ("reviewed_at__isnull", True), ("reviewed_by__isnull", True)),
                    models.Q(
                        ("is_correct__isnull", False),
                        ("points_awarded__isnull", False),
                        models.Q(
                            models.Q(("reviewed_at__isnull", True), ("reviewed_by__isnull", True)),
                            models.Q(("reviewed_at__isnull", False), ("reviewed_by__isnull", False)),
                            _connector="OR",
                        ),
                    ),
                    _connector="OR",
                ),
                name="studentanswer_grading_state_valid",
            ),
        ),
    ]
