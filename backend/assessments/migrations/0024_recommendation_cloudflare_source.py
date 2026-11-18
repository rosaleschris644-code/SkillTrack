from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("assessments", "0023_recommendation_provider_sources")]
    operations = [
        migrations.AlterField(
            model_name="resultrecommendation", name="source",
            field=models.CharField(max_length=20, choices=[
                ("GEMINI", "Gemini"), ("GROQ", "Groq"), ("CEREBRAS", "Cerebras"),
                ("CLOUDFLARE", "Cloudflare"), ("RULE_BASED", "Rule-based"),
            ]),
        ),
    ]
