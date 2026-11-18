from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0022_assignment_allow_late_submissions")]

    operations = [
        migrations.AlterField(
            model_name="resultrecommendation",
            name="source",
            field=models.CharField(
                max_length=20,
                choices=[("GEMINI", "Gemini"), ("GROQ", "Groq"),
                         ("CEREBRAS", "Cerebras"), ("RULE_BASED", "Rule-based")],
            ),
        ),
    ]
