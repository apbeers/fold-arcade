"""An invite has no kind any more. The column stays, nullable, for one deploy: the version before this one is still
running while this migrates, and it reads it. A later migration drops it."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("worlds", "0003_revoke_once"),
    ]

    operations = [
        migrations.AlterField(model_name="invite", name="mode", field=models.CharField(max_length=6, null=True)),
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.RemoveField(model_name="invite", name="mode"),
        ]),
    ]
