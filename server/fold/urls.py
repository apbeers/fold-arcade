from django.contrib import admin
from django.urls import path

from fold import api

admin.site.site_header = "Fold Arcade online"
admin.site.site_title = "Fold Arcade admin"
admin.site.index_title = "Accounts, servers and saves"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/health", api.health),
    path("api/devices", api.devices),
    path("api/devices/<uuid:device_id>", api.device),
    path("api/devices/<uuid:device_id>/saves", api.saves_list),
    path("api/devices/<uuid:device_id>/saves/<str:game>/<str:slot>", api.save),
    path("api/devices/<uuid:device_id>/servers", api.device_servers),
    path("api/servers", api.servers),
    path("api/servers/<uuid:server_id>", api.server),
]
