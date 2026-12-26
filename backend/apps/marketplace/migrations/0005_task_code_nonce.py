from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("marketplace", "0004_task_codes")]

    operations = [
        migrations.AddField(
            model_name="taskcode",
            name="nonce",
            field=models.CharField(blank=True, default="", max_length=64),
        ),
    ]
