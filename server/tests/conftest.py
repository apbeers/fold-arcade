import pytest
from channels.layers import channel_layers
from django.core.cache import cache


@pytest.fixture(autouse=True)
def fresh_state(settings):
    settings.WORLD_TOKEN = "test-token"
    settings.IDLE_SECS = 0.2
    settings.STORAGES = {
        **settings.STORAGES,
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    }
    cache.clear()
    channel_layers.backends.clear()
    yield
    cache.clear()
    channel_layers.backends.clear()


@pytest.fixture
def device(db):
    from accounts.models import Device

    return Device.objects.create(name="Mossy Wren")
