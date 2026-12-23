"""Is every save in this database whole? `python manage.py check_saves`: reads only, and prints only numbers, because
.github/workflows/try-backup.yml runs it on a restored backup and that log is public. Fails when something is wrong,
or when there is nothing to check."""

import json

from django.core.management.base import BaseCommand, CommandError
from django.db.models import F

from accounts.models import Player
from saves.models import Piece, PieceRevision, Store
from worlds.models import World


def _bad_json(rows):
    n = 0
    for text in rows.values_list("data", flat=True).iterator(chunk_size=200):
        try:
            json.loads(text)
        except ValueError:
            n += 1
    return n


class Command(BaseCommand):
    help = "Checks that every save in this database can be read. Prints only counts."

    def handle(self, *args, **options):
        counts = {
            "players": Player.all_objects.count(), "worlds": World.all_objects.filter(persistent=True).count(), "stores": Store.objects.count(),
            "pieces": Piece.objects.count(), "older versions": PieceRevision.objects.count(),
        }
        for name, n in counts.items():
            self.stdout.write(f"{name}: {n}")
        wrong = {
            "pieces that can't be read": _bad_json(Piece.objects.all()),
            "older versions that can't be read": _bad_json(PieceRevision.objects.all()),
            "stores behind their own pieces": Store.objects.filter(pieces__rev__gt=F("seq")).distinct().count(),
        }
        for name, n in wrong.items():
            self.stdout.write(f"{name}: {n}")
        if any(wrong.values()):
            raise CommandError("some saves are not whole")
        if not (counts["players"] and counts["pieces"]):
            raise CommandError("there is nothing in it")
        self.stdout.write("every save can be read")
