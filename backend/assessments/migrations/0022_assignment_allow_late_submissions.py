from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0021_assessment_answer_review_policy")]

    operations = [
        migrations.AddField(
            model_name="assessmentclassassignment",
            name="allow_late_submissions",
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name="studentassessmentassignment",
            name="allow_late_submissions",
            field=models.BooleanField(default=False),
        ),
    ]
