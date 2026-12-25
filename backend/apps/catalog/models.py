"""Service categories."""

from __future__ import annotations

from django.db import models
from django.db.models import Q
from django.utils import timezone


class Category(models.Model):
    """A configurable service category.

    ``required_fields`` is a JSON list of field specifications the frontend uses
    to render the task form and the server uses to validate it, e.g.::

        [{"key": "item_description", "label_ar": "وصف الطلب", "label_en": "Item description",
          "type": "text", "required": true, "max_length": 300}]
    """

    slug = models.SlugField(max_length=64, unique=True)
    name_ar = models.CharField(max_length=120)
    name_en = models.CharField(max_length=120)
    description_ar = models.TextField(blank=True)
    description_en = models.TextField(blank=True)
    required_fields = models.JSONField(default=list, blank=True)
    requires_qualification = models.BooleanField(default=False)
    requires_evidence = models.BooleanField(default=False)
    deposit_min_piasters = models.BigIntegerField(default=0)
    deposit_max_piasters = models.BigIntegerField(default=0)
    sort_order = models.PositiveSmallIntegerField(default=0)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "catalog_category"
        ordering = ["sort_order", "id"]
        verbose_name_plural = "categories"
        constraints = [
            models.CheckConstraint(
                condition=Q(deposit_min_piasters__gte=0), name="category_deposit_min_non_negative"
            ),
            models.CheckConstraint(
                condition=Q(deposit_max_piasters__gte=models.F("deposit_min_piasters")),
                name="category_deposit_max_gte_min",
            ),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.name_ar} ({self.slug})"
