"""The suggested price, exactly as the owner's formula defines it (PRD 8)."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.catalog.models import Category
from apps.marketplace.pricing import MIN_PIASTERS, suggest_price
from apps.marketplace.services import create_task
from core.exceptions import ValidationFailed
from core.statuses import WeightClass, weight_class_for
from tests.factories import UserFactory

pytestmark = pytest.mark.django_db


def price(distance, weight, size="SMALL"):
    return suggest_price(distance_km=distance, weight_kg=weight, size_class=size)


def test_the_owners_two_worked_examples():
    # 2 km, خفيف, صغير: (15 + 10) * 1.0 * 1.0 = 25
    assert price(2, 3, "SMALL")["suggested_piasters"] == 2_500
    # 10 km, تقيل, كبير: (15 + 50) * 1.5 * 1.5 = 146.25 -> 146
    assert price(10, 15, "LARGE")["suggested_piasters"] == 14_600


def test_the_card_can_show_its_own_arithmetic():
    # The headline is rounded to the pound, so the exact product has to come
    # with it: 33 * 1.25 = 41.25 on the card, 41.00 in the price field.
    result = suggest_price(distance_km=3.6, weight_kg=8, size_class="SMALL")
    assert result["exact_piasters"] == 4_125
    assert result["suggested_piasters"] == 4_100
    assert result["exact_piasters"] >= result["suggested_piasters"]


def test_a_whole_pound_price_needs_no_rounding_line():
    result = suggest_price(distance_km=2, weight_kg=3, size_class="SMALL")
    assert result["exact_piasters"] == result["suggested_piasters"] == 2_500


def test_the_multipliers_stack():
    # (15 + 25) * 1.25 * 1.25 = 62.5 -> 63 (round half up)
    assert price(5, 8, "MEDIUM")["suggested_piasters"] == 6_300


def test_a_heavier_or_bulkier_job_costs_more():
    assert price(10, 3, "SMALL")["suggested_piasters"] < price(10, 8, "SMALL")["suggested_piasters"]
    assert price(10, 8, "SMALL")["suggested_piasters"] < price(10, 15, "SMALL")["suggested_piasters"]
    assert price(10, 8, "SMALL")["suggested_piasters"] < price(10, 8, "MEDIUM")["suggested_piasters"]
    assert price(10, 8, "MEDIUM")["suggested_piasters"] < price(10, 8, "LARGE")["suggested_piasters"]


def test_the_floor_is_twenty_five():
    assert price(0, 1)["suggested_piasters"] == MIN_PIASTERS
    assert price(0.2, 1)["suggested_piasters"] == MIN_PIASTERS


def test_above_twenty_kilos_is_a_custom_request_at_the_heavy_factor():
    # (15 + 25) * 1.5 * 1.0 = 60, and no extra multiplier for custom
    result = price(5, 25)
    assert result["custom_request"] is True
    assert result["suggested_piasters"] == 6_000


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
    assert [row["code"] for row in body["factors"]] == ["base", "distance", "weight", "size", "custom"]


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


def test_a_long_trip_has_no_suggested_price():
    result = suggest_price(distance_km=80, weight_kg=5, size_class="SMALL")
    assert result["suggested_piasters"] is None
    assert result["reason"] == "by_agreement"
    assert result["why"] == "long_distance"


def test_a_long_cross_governorate_trip_is_priced_by_agreement():
    result = suggest_price(
        distance_km=25,
        weight_kg=5,
        size_class="SMALL",
        pickup_address="٤ شارع التحرير، الدقي، الجيزة، مصر",
        destination_address="١٢ شارع ٩، المعادي، القاهرة، مصر",
    )
    assert result["suggested_piasters"] is None
    assert result["why"] == "different_governorates"


def test_a_short_cross_governorate_city_trip_keeps_its_suggestion():
    """Dokki to Maadi crosses Giza into Cairo and is still an everyday errand.

    The routed trip measures 16 km, so this is the real case.
    """
    result = suggest_price(
        distance_km=16,
        weight_kg=15,
        size_class="LARGE",
        pickup_address="٤ شارع التحرير، الدقي، الجيزة، مصر",
        destination_address="١٢ شارع ٩، المعادي، القاهرة، مصر",
    )
    assert result["reason"] == "ok"
    assert result["suggested_piasters"] is not None


def test_the_same_governorate_still_gets_the_formula():
    result = suggest_price(
        distance_km=10,
        weight_kg=15,
        size_class="LARGE",
        pickup_address="الدقي، الجيزة، مصر",
        destination_address="المهندسين، الجيزة، مصر",
    )
    assert result["reason"] == "ok"
    assert result["suggested_piasters"] == 14_600


def test_the_endpoint_answers_by_agreement_for_a_long_trip(seeded):
    response = APIClient().get(
        "/api/v1/pricing/suggestion/",
        {
            "pickup_lat": 30.0444,
            "pickup_lng": 31.2357,
            "destination_lat": 31.2001,
            "destination_lng": 29.9187,  # Alexandria
            "weight_kg": "5",
            "size": "SMALL",
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["suggested_piasters"] is None
    assert body["reason"] == "by_agreement"
