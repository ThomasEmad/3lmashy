"""Planned trips and the tasks that sit on their route (PRD 8)."""

from __future__ import annotations

import math
from datetime import datetime

from django.utils import timezone

from apps.trips.models import Trip
from core.exceptions import NotFound, RoleNotAllowed, ValidationFailed
from core.statuses import TaskStatus, TripStatus, UserRole

#: How far from the start and the end of the journey a task may sit and still
#: be on the way. Wide enough to be useful in a city, tight enough that a trip
#: does not claim half the map.
ORIGIN_RADIUS_KM = 3.0
DESTINATION_RADIUS_KM = 5.0

EARTH_RADIUS_KM = 6371.0


def distance_km(lat1, lng1, lat2, lng2) -> float:
    """Great-circle distance between two points, in kilometres."""
    if None in (lat1, lng1, lat2, lng2):
        return float("inf")
    p1, p2 = math.radians(float(lat1)), math.radians(float(lat2))
    d_lat = p2 - p1
    d_lng = math.radians(float(lng2) - float(lng1))
    a = math.sin(d_lat / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(d_lng / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def create_trip(
    *,
    executor,
    origin_address: str,
    destination_address: str,
    departure_at: datetime,
    origin_lat=None,
    origin_lng=None,
    destination_lat=None,
    destination_lng=None,
    capacity_kg=None,
    transport_mode: str = "",
    notes: str = "",
) -> Trip:
    """Register a journey the executor already plans to make."""
    if getattr(executor, "role", "") != UserRole.EXECUTOR:
        raise RoleNotAllowed("Only executors register trips.")
    origin_address = (origin_address or "").strip()
    destination_address = (destination_address or "").strip()
    if len(origin_address) < 3:
        raise ValidationFailed("Where are you starting from?", details={"field": "origin_address"})
    if len(destination_address) < 3:
        raise ValidationFailed("Where are you going?", details={"field": "destination_address"})
    if departure_at is None:
        raise ValidationFailed("When are you leaving?", details={"field": "departure_at"})
    if departure_at <= timezone.now():
        raise ValidationFailed(
            "Pick a time that has not passed yet.", details={"field": "departure_at"}
        )
    if capacity_kg is not None and capacity_kg < 0:
        raise ValidationFailed("Capacity cannot be negative.", details={"field": "capacity_kg"})
    return Trip.objects.create(
        executor=executor,
        origin_address=origin_address,
        origin_lat=origin_lat,
        origin_lng=origin_lng,
        destination_address=destination_address,
        destination_lat=destination_lat,
        destination_lng=destination_lng,
        departure_at=departure_at,
        capacity_kg=capacity_kg,
        transport_mode=transport_mode or "",
        notes=notes or "",
    )


def matches_for_trip(trip: Trip, *, limit: int = 20) -> list[dict]:
    """Open tasks that start near this trip's start and end near its end.

    Matching is deliberately explainable: a task is on the way when its pickup
    is close to where the journey begins and its destination is close to where
    it ends. Nothing is published, and the executor's position is never shared.
    """
    from apps.marketplace.models import Task

    candidates = (
        Task.objects.filter(
            status__in=(TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS),
            pickup_lat__isnull=False,
            destination_lat__isnull=False,
        )
        .exclude(customer_id=trip.executor_id)
        .select_related("category", "customer")
    )
    matches: list[dict] = []
    for task in candidates:
        pickup_km = distance_km(trip.origin_lat, trip.origin_lng, task.pickup_lat, task.pickup_lng)
        dropoff_km = distance_km(
            trip.destination_lat, trip.destination_lng, task.destination_lat, task.destination_lng
        )
        if pickup_km > ORIGIN_RADIUS_KM or dropoff_km > DESTINATION_RADIUS_KM:
            continue
        score = 1.0 - 0.5 * (pickup_km / ORIGIN_RADIUS_KM) - 0.5 * (dropoff_km / DESTINATION_RADIUS_KM)
        matches.append(
            {
                "task": task,
                "pickup_distance_km": round(pickup_km, 2),
                "dropoff_distance_km": round(dropoff_km, 2),
                "score": round(max(0.0, score), 4),
            }
        )
    matches.sort(key=lambda row: row["score"], reverse=True)
    return matches[:limit]


def cancel_trip(*, trip_id: int, executor) -> Trip:
    trip = Trip.objects.filter(pk=trip_id).first()
    if trip is None:
        raise NotFound("Trip not found.")
    if trip.executor_id != executor.pk:
        raise RoleNotAllowed("That is not your trip.")
    if trip.status == TripStatus.CANCELLED:
        return trip
    trip.status = TripStatus.CANCELLED
    trip.save(update_fields=["status", "updated_at"])
    return trip
