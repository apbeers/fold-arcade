"""One-time move of the old online server's tables (always-on game servers, before the platform design)
out of the way, into the Postgres schema `legacy`, so this app's migrations can create its own tables.
Nothing is dropped. Runs on every release (Procfile) and does nothing once done or on a fresh database."""

from django.core.management.base import BaseCommand
from django.db import connection, transaction

OLD_TABLES = ["accounts_device", "saves_cloudsave", "saves_saverevision", "servers_gameserver",
              "servers_membership", "servers_worldentry"]
OLD_APPS = ["accounts", "saves", "servers"]


class Command(BaseCommand):
    help = "Move the old server's tables into the 'legacy' schema (Postgres, once)."

    def handle(self, *args, **options):
        if connection.vendor != "postgresql":
            return
        tables = set(connection.introspection.table_names())
        if "servers_gameserver" not in tables:
            self.stdout.write("retire_old_schema: nothing to do")
            return
        with transaction.atomic(), connection.cursor() as cur:
            cur.execute("CREATE SCHEMA IF NOT EXISTS legacy")
            for table in OLD_TABLES:
                if table in tables:
                    cur.execute(f'ALTER TABLE public."{table}" SET SCHEMA legacy')
            cur.execute("DELETE FROM django_migrations WHERE app = ANY(%s)", [OLD_APPS])
        self.stdout.write("retire_old_schema: moved the old server's tables into schema 'legacy'")
