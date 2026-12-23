"""`manage.py check_saves`, run on a restored backup in public: says when a save can't be read, and nothing but numbers."""

from io import StringIO

import pytest
from django.core.management import call_command
from django.core.management.base import CommandError

from saves.models import Piece, Store
from tests.conftest import App

pytestmark = pytest.mark.django_db


def run():
    out = StringIO()
    try:
        call_command("check_saves", stdout=out)
        return True, out.getvalue()
    except CommandError as e:
        return False, out.getvalue() + str(e)


def test_whole_saves_pass_and_only_numbers_are_printed():
    assert run()[0] is False  # an empty database isn't a good backup
    ann = App.new_player("Annabel")
    _, w = ann.post("/api/worlds", {"game": "cragmoor", "name": "Misty Heath"})
    path = f"/api/worlds/{w['world']['id']}/saves"
    ann.post(path, {"pieces": [{"key": "meta", "data": {"name": "Misty Heath"}}, {"key": "0,0", "data": [1, 2]}]})
    ann.post(path, {"pieces": [{"key": "0,0", "deleted": True}]})
    ok, said = run()
    assert ok, said
    assert "pieces: 2" in said and "worlds: 1" in said
    assert "Annabel" not in said and "Misty" not in said and w["world"]["id"] not in said


def test_a_damaged_save_fails_without_showing_it():
    ann = App.new_player("Ann")
    ann.post("/api/me/saves/snake", {"pieces": [{"key": "save/slot", "data": {"secret": "word"}}]})
    Piece.objects.update(data='{"secret": "wo')
    ok, said = run()
    assert not ok and "pieces that can't be read: 1" in said and "secret" not in said
    Piece.objects.update(data='{"a":1}')
    Store.objects.update(seq=0)
    assert "stores behind their own pieces: 1" in run()[1]
