"""Drops the friend code columns 0005 left in the table for one deploy (their fields come back only to be removed)."""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0005_no_friend_codes"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.AddField("player", "friend_code", models.CharField(blank=True, max_length=80, null=True, unique=True)),
            migrations.AddField("player", "friend_code_issued_at", models.DateTimeField(blank=True, null=True)),
        ]),
        migrations.RemoveField("player", "friend_code"),
        migrations.RemoveField("player", "friend_code_issued_at"),
    ]
