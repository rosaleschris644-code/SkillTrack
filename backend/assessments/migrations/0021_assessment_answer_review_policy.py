from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0020_ai_question_batch_approval")]
    operations = [
        migrations.AddField(model_name="assessment", name="answer_review_policy",
                            field=models.CharField(choices=[("IMMEDIATE", "Immediate"), ("AFTER_CLOSE", "After assessment closes"), ("HIDDEN", "Hidden")], default="AFTER_CLOSE", max_length=16)),
        migrations.AddConstraint(model_name="assessment", constraint=models.CheckConstraint(
            condition=models.Q(answer_review_policy__in=("IMMEDIATE", "AFTER_CLOSE", "HIDDEN")), name="assessment_review_policy_known")),
    ]
