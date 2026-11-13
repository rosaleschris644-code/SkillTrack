from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("academics", "0009_studentenrollment")]
    operations = [
        migrations.AddField(
            model_name="curriculumframework", name="version",
            field=models.CharField(blank=True, default="", max_length=50),
        ),
        migrations.AddField(
            model_name="curriculumframework", name="effective_from",
            field=models.DateField(blank=True, null=True),
        ),
    ]
