"""Drops the invite kind column 0004 left in the table for one deploy (its field comes back only to be removed)."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("worlds", "0004_remove_invite_mode"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.AddField("invite", "mode", models.CharField(max_length=6, null=True)),
        ]),
        migrations.RemoveField("invite", "mode"),
    ]
