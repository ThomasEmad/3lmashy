"""The suggested price, exactly as the owner's formula defines it (PRD 8)."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import Category
from apps.marketplace.pricing import (
    BASE_PIASTERS,
    MIN_PIASTERS,
    PER_KM_PIASTERS,
    suggest_price,
)
from apps.marketplace.services import create_task
from core.exceptions import ValidationFailed
from core.statuses import WeightClass, weight_class_for
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def price(distance, weight, size="SMALL"):
    return suggest_price(distance_km=distance, weight_kg=weight, size_class=size)


def test_the_formula_is_fifteen_plus_six_a_kilometre():
    result = price(5, 3)
    assert result["suggested_piasters"] == BASE_PIASTERS + 5 * PER_KM_PIASTERS
    assert result["suggested_piasters"] == 4_500


def test_the_weight_surcharge_is_zero_ten_or_twenty_five():
    assert price(5, 3)["suggested_piasters"] == 4_500       # خفيف
    assert price(5, 7)["suggested_piasters"] == 5_500       # متوسط +10
    assert price(5, 15)["suggested_piasters"] == 7_000      # تقيل +25


def test_the_size_surcharge_is_zero_five_or_fifteen():
    assert price(5, 3, "SMALL")["suggested_piasters"] == 4_500
    assert price(5, 3, "MEDIUM")["suggested_piasters"] == 5_000
    assert price(5, 3, "LARGE")["suggested_piasters"] == 6_000


def test_the_two_surcharges_add_up():
    # 15 + 6*4 = 39, متوسط +10, كبير +15 -> 64
    assert price(4, 8, "LARGE")["suggested_piasters"] == 6_400


def test_the_floor_is_twenty_five():
    assert price(0, 1)["suggested_piasters"] == MIN_PIASTERS
    assert price(0.2, 1)["suggested_piasters"] == MIN_PIASTERS


def test_above_twenty_kilos_is_a_custom_request_on_the_same_formula():
    # 15 + 6*5 = 45, تقيل +25 = 70, custom adds 15 + 3*5 = 30 -> 100
    result = price(5, 25)
    assert result["custom_request"] is True
    assert result["suggested_piasters"] == 10_000


def test_the_bands_are_half_open_at_every_boundary():
    assert weight_class_for(4.99) == WeightClass.SMALL
    assert weight_class_for(5) == WeightClass.MEDIUM
    assert weight_class_for(11.99) == WeightClass.MEDIUM
    assert weight_class_for(12) == WeightClass.HEAVY
    assert weight_class_for(20) == WeightClass.HEAVY
    assert weight_class_for(20.01) == WeightClass.CUSTOM


def test_a_missing_distance_or_weight_has_no_number():
    assert suggest_price(distance_km=None, weight_kg=3, size_class="SMALL")["reason"] == "needs_locations"
    assert suggest_price(distance_km=5, weight_kg=None, size_class="SMALL")["reason"] == "needs_weight"


def test_the_endpoint_reports_which_distance_it_used(seeded):
    response = APIClient().get(
        "/api/v1/pricing/suggestion/",
        {
            "pickup_lat": 30.0384,
            "pickup_lng": 31.2117,
            "destination_lat": 29.9602,
            "destination_lng": 31.2569,
            "weight_kg": "15",
            "size": "MEDIUM",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["distance_source"] in {"routed", "straight"}
    assert body["suggested_piasters"] >= MIN_PIASTERS
    assert [row["code"] for row in body["factors"]] == ["distance", "weight", "size"]


def test_the_weight_and_size_are_stored_with_the_task(seeded):
    customer = UserFactory(role="CUSTOMER")
    task = create_task(
        customer=customer,
        category_id=Category.objects.first().pk,
        title="شنطة من الدقي للمعادي",
        category_data={"item_description": "شنطة", "is_fragile": False},
        pickup_address="الدقي",
        destination_address="المعادي",
        budget_egp="80.00",
        weight_kg="13",
        size_class="LARGE",
    )
    assert float(task.weight_kg) == 13
    assert task.weight_class == WeightClass.HEAVY
    assert task.size_class == "LARGE"
    assert task.is_custom_request is False


def test_above_twenty_kilos_is_flagged_and_keeps_its_category(seeded):
    customer = UserFactory(role="CUSTOMER")
    task = create_task(
        customer=customer,
        category_id=Category.objects.first().pk,
        title="دولاب من الدقي للمعادي",
        category_data={"item_description": "دولاب", "is_fragile": False},
        pickup_address="الدقي",
        destination_address="المعادي",
        budget_egp="120.00",
        weight_kg="21",
    )
    assert task.weight_class == WeightClass.CUSTOM
    assert task.is_custom_request is True


def test_the_api_requires_a_weight(seeded, customer_client):
    response = customer_client.post(
        "/api/v1/tasks/",
        {
            "category": Category.objects.first().pk,
            "title": "ظرف من الدقي للمعادي",
            "category_data": {"item_description": "ظرف", "is_fragile": False},
            "pickup_address": "الدقي",
            "destination_address": "المعادي",
            "budget_egp": "40.00",
        },
        format="json",
    )
    assert response.status_code == 400
    assert "weight_kg" in response.json()["error"]["details"]


def test_the_customer_keeps_the_last_word_on_the_price(seeded):
    customer = UserFactory(role="CUSTOMER")
    suggested = price(10, 3)["suggested_piasters"]
    task = create_task(
        customer=customer,
        category_id=Category.objects.first().pk,
        title="ظرف من الدقي للمعادي",
        category_data={"item_description": "ظرف", "is_fragile": False},
        pickup_address="الدقي",
        destination_address="المعادي",
        budget_egp="40.00",
        weight_kg="3",
    )
    assert task.budget_piasters == 4_000
    assert task.budget_piasters != suggested
