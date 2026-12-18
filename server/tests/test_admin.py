import pytest
from django.contrib import admin
from django.contrib.auth.models import User
from django.test import Client
from django.urls import reverse
from django.utils import timezone

from accounts.models import Device
from saves.models import CloudSave, SaveRevision
from saves.services import store_save
from servers.models import GameServer, Membership, WorldEntry

pytestmark = pytest.mark.django_db

MODELS = [Device, GameServer, Membership, WorldEntry, CloudSave, SaveRevision]


@pytest.fixture
def staff():
    user = User.objects.create_superuser("owner", "owner@example.com", "pw-for-tests-only")
    c = Client()
    c.force_login(user)
    return c


@pytest.mark.parametrize("model", MODELS)
def test_registered_and_no_delete(model, rf):
    model_admin = admin.site._registry[model]
    request = rf.get("/")
    request.user = User(is_superuser=True, is_staff=True)
    assert model_admin.has_delete_permission(request) is False
    assert "delete_selected" not in model_admin.get_actions(request)


def test_pages_load(staff, device):
    gs = GameServer.objects.create(game="cragmoor", name="Hill", owner=device)
    Membership.objects.create(server=gs, device=device, last_joined=timezone.now())
    WorldEntry.objects.create(server=gs, key="w1:0,0", value={"b": "AAA"})
    store_save(device, "cragmoor", "save", {"a": 1}, 1)
    store_save(device, "cragmoor", "save", {"a": 2}, 1)
    for model in MODELS:
        opts = model._meta
        r = staff.get(reverse(f"admin:{opts.app_label}_{opts.model_name}_changelist"))
        assert r.status_code == 200, model
        obj = model.all_objects.first() if hasattr(model, "all_objects") else model.objects.first()
        r = staff.get(reverse(f"admin:{opts.app_label}_{opts.model_name}_change", args=[obj.pk]))
        assert r.status_code == 200, model
        assert b"deletelink" not in r.content


def test_search_by_id_and_name(staff, device):
    other = Device.objects.create(name="Plucky Toad")
    url = reverse("admin:accounts_device_changelist")
    r = staff.get(url, {"q": "Mossy"})
    assert b"Mossy Wren" in r.content and b"Plucky Toad" not in r.content
    r = staff.get(url, {"q": str(other.id)})
    assert b"Plucky Toad" in r.content and b"Mossy Wren" not in r.content
    r = staff.get(url, {"q": other.id.hex})
    assert b"Plucky Toad" in r.content


def test_archive_and_restore_actions(staff, device):
    url = reverse("admin:accounts_device_changelist")
    r = staff.post(url, {"action": "archive_selected", "_selected_action": [str(device.id)]})
    assert r.status_code == 302
    assert Device.objects.filter(id=device.id).count() == 0
    assert Device.all_objects.get(id=device.id).archived_at is not None
    # still listed for staff, and filterable
    r = staff.get(url, {"status": "archived"})
    assert b"Mossy Wren" in r.content
    staff.post(url, {"action": "restore_selected", "_selected_action": [str(device.id)]})
    assert Device.objects.get(id=device.id).archived_at is None


def test_archiving_a_server_tells_the_worker(staff, device, monkeypatch):
    told = []
    monkeypatch.setattr("servers.admin.notify_archived", lambda ids: told.extend(ids))
    gs = GameServer.objects.create(game="cragmoor", name="Hill", owner=device)
    staff.post(reverse("admin:servers_gameserver_changelist"),
               {"action": "archive_selected", "_selected_action": [str(gs.id)]})
    assert told == [gs.id]
    assert GameServer.all_objects.get(id=gs.id).archived


def test_model_delete_archives(device):
    device.delete()
    assert Device.all_objects.get(id=device.id).archived


def test_restore_revision_from_save_page(staff, device):
    store_save(device, "cragmoor", "save", {"day": 1}, 1)
    store_save(device, "cragmoor", "save", {"day": 2}, 1)
    save = CloudSave.objects.get()
    old = save.revisions.get()
    page = staff.get(reverse("admin:saves_cloudsave_change", args=[save.id]))
    restore_url = reverse("admin:saves_cloudsave_restore", args=[save.id, old.id])
    assert restore_url.encode() in page.content
    confirm = staff.get(restore_url)
    assert confirm.status_code == 200 and b"Yes, restore it" in confirm.content
    assert CloudSave.objects.get().data == {"day": 2}  # GET changes nothing
    r = staff.post(restore_url)
    assert r.status_code == 302
    save.refresh_from_db()
    assert save.data == {"day": 1}
    assert sorted(r.data["day"] for r in save.revisions.all()) == [1, 2]  # nothing lost


def test_restore_revision_action(staff, device):
    store_save(device, "cragmoor", "save", {"day": 1}, 1)
    store_save(device, "cragmoor", "save", {"day": 2}, 1)
    rev = SaveRevision.objects.get()
    staff.post(reverse("admin:saves_saverevision_changelist"),
               {"action": "restore_selected", "_selected_action": [str(rev.id)]})
    assert CloudSave.objects.get().data == {"day": 1}


def test_non_staff_cannot_restore(device):
    store_save(device, "cragmoor", "save", {"day": 1}, 1)
    store_save(device, "cragmoor", "save", {"day": 2}, 1)
    save = CloudSave.objects.get()
    rev = save.revisions.get()
    r = Client().post(reverse("admin:saves_cloudsave_restore", args=[save.id, rev.id]))
    assert r.status_code == 302 and "/login/" in r.headers["Location"]
    assert CloudSave.objects.get().data == {"day": 2}
