from django.db import migrations
from django.utils import timezone


def revoke(apps, schema_editor):
    """One-time codes are gone: one that was made and maybe used mustn't turn into a code that always works."""
    apps.get_model("worlds", "Invite").objects.filter(mode="once", revoked_at__isnull=True).update(revoked_at=timezone.now())


class Migration(migrations.Migration):

    dependencies = [
        ("worlds", "0002_removed"),
    ]

    operations = [
        migrations.RunPython(revoke, migrations.RunPython.noop),
    ]
