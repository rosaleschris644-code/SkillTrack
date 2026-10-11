from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0002_accountsetuptoken")]

    operations = [
        migrations.AlterField(
            model_name="accountsetuptoken",
            name="purpose",
            field=models.CharField(
                choices=[
                    ("ACCOUNT_SETUP", "Account setup"),
                    ("PASSWORD_RESET", "Password reset"),
                ],
                default="ACCOUNT_SETUP",
                max_length=32,
            ),
        ),
    ]
