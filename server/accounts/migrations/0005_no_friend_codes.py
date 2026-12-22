"""Friend codes are gone (friends come from playing together). The columns stay in the table for one deploy: the
version before this one is still running while this migrates, and it reads them. 0006 drops them."""

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_drop_linkrequest"),
    ]

    operations = [
        migrations.SeparateDatabaseAndState(state_operations=[
            migrations.RemoveField(model_name="player", name="friend_code"),
            migrations.RemoveField(model_name="player", name="friend_code_issued_at"),
        ]),
    ]
