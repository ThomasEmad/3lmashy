"""Planned executor journeys (route-based matching arrives in a later stage)."""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.statuses import TripStatus


class Trip(models.Model):
    executor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="trips"
    )
    origin_address = models.CharField(max_length=300)
    origin_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    origin_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    destination_address = models.CharField(max_length=300)
    destination_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    destination_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    departure_at = models.DateTimeField()
    arrival_at = models.DateTimeField(null=True, blank=True)
    capacity_kg = models.DecimalField(max_digits=8, decimal_places=2, null=True, blank=True)
    transport_mode = models.CharField(max_length=32, blank=True)
    status = models.CharField(max_length=16, choices=TripStatus.choices, default=TripStatus.PLANNED)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "trip"
        ordering = ["-departure_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(capacity_kg__isnull=True) | Q(capacity_kg__gte=0),
                name="trip_capacity_non_negative",
            ),
        ]
        indexes = [
            models.Index(fields=["executor", "departure_at"], name="trip_executor_departure_idx"),
        ]
