"""Planned trips and route matching (PRD 8)."""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task
from apps.trips.models import Trip
from apps.trips.services import distance_km, matches_for_trip
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db

#: Dokki and Maadi, about 10 km apart in a straight line.
DOKKI = (30.0384, 31.2117)
MAADI = (29.9602, 31.2569)
#: A point far from both, in Alexandria.
ALEX = (31.2001, 29.9187)


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


def a_trip(executor, **overrides):
    body = {
        "origin_address": "الدقي، الجيزة",
        "origin_lat": DOKKI[0],
        "origin_lng": DOKKI[1],
        "destination_address": "المعادي، القاهرة",
        "destination_lat": MAADI[0],
        "destination_lng": MAADI[1],
        "departure_at": (timezone.now() + timedelta(hours=3)).isoformat(),
        "capacity_kg": "5.00",
        "transport_mode": "مترو",
    }
    body.update(overrides)
    return client_for(executor).post("/api/v1/trips/", body, format="json")


def task_near(customer, pickup=DOKKI, dropoff=MAADI, **kwargs):
    task = TaskFactory(customer=customer, **kwargs)
    task.pickup_lat, task.pickup_lng = pickup
    task.destination_lat, task.destination_lng = dropoff
    task.save(update_fields=["pickup_lat", "pickup_lng", "destination_lat", "destination_lng"])
    return publish_task(task_id=task.pk, customer=customer)


def test_an_executor_registers_a_trip(seeded):
    executor = ExecutorFactory()
    response = a_trip(executor)
    assert response.status_code == 201, response.json()
    trip = Trip.objects.get(pk=response.json()["id"])
    assert trip.executor_id == executor.pk
    assert trip.status == "PLANNED"


def test_a_trip_in_the_past_is_refused(seeded):
    executor = ExecutorFactory()
    response = a_trip(executor, departure_at=(timezone.now() - timedelta(hours=1)).isoformat())
    assert response.status_code == 400
    assert response.json()["error"]["details"]["field"] == "departure_at"


def test_a_customer_cannot_register_a_trip(seeded, customer):
    response = a_trip(customer)
    assert response.status_code == 403


def test_tasks_on_the_route_are_matched(seeded, customer):
    executor = ExecutorFactory()
    trip = Trip.objects.get(pk=a_trip(executor).json()["id"])
    near = task_near(customer)
    far = task_near(customer, pickup=ALEX, dropoff=ALEX)

    rows = matches_for_trip(trip)
    matched_ids = [row["task"].pk for row in rows]
    assert near.pk in matched_ids
    assert far.pk not in matched_ids


def test_the_match_endpoint_explains_the_distance(seeded, customer):
    executor = ExecutorFactory()
    trip_id = a_trip(executor).json()["id"]
    near = task_near(customer)
    payload = client_for(executor).get(f"/api/v1/trips/{trip_id}/matches/").json()
    row = next(item for item in payload["matches"] if item["task_id"] == near.pk)
    assert row["pickup_distance_km"] < 3
    assert row["dropoff_distance_km"] < 5
    assert 0 < row["score"] <= 1


def test_another_executor_cannot_read_my_matches(seeded):
    owner = ExecutorFactory()
    trip_id = a_trip(owner).json()["id"]
    response = client_for(ExecutorFactory()).get(f"/api/v1/trips/{trip_id}/matches/")
    assert response.status_code == 403


def test_cancelling_a_trip_keeps_the_row(seeded):
    executor = ExecutorFactory()
    trip_id = a_trip(executor).json()["id"]
    response = client_for(executor).post(f"/api/v1/trips/{trip_id}/cancel/")
    assert response.status_code == 200
    assert response.json()["status"] == "CANCELLED"
    assert Trip.objects.filter(pk=trip_id).exists()


def test_distance_between_two_cairo_points():
    km = distance_km(DOKKI[0], DOKKI[1], MAADI[0], MAADI[1])
    assert 9 < km < 11
