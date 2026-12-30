from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("devices", "0002_device_token_digest_measurementsession_failure_and_more")]
    operations = [
        migrations.AddField(
            model_name="measurementsession",
            name="preview",
            field=models.JSONField(null=True, editable=False),
        ),
    ]
