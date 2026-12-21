"""Nothing is deleted: rows are archived (archived_at set) and can be restored by staff.

`Model.objects` hides archived rows (what the API uses); `Model.all_objects` sees everything (the admin)."""

from django.db import models
from django.utils import timezone


class ActiveManager(models.Manager):
    def get_queryset(self):
        return super().get_queryset().filter(archived_at__isnull=True)


class Archivable(models.Model):
    archived_at = models.DateTimeField(null=True, blank=True, db_index=True)

    all_objects = models.Manager()
    objects = ActiveManager()

    class Meta:
        abstract = True
        default_manager_name = "all_objects"

    @property
    def archived(self):
        return self.archived_at is not None

    def archive(self):
        if self.archived_at is None:
            self.archived_at = timezone.now()
            self.save(update_fields=["archived_at"])

    def restore(self):
        if self.archived_at is not None:
            self.archived_at = None
            self.save(update_fields=["archived_at"])

    def delete(self, *args, **kwargs):  # deleting archives
        self.archive()
        return (0, {})
