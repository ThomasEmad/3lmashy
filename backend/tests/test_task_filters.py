"""Narrowing a growing task list."""

from __future__ import annotations

import pytest
from django.utils import timezone

from apps.marketplace.services import publish_task
from apps.catalog.models import Category
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def published(seeded, customer):
    category = Category.objects.get(slug="delivery")
    rows = []
    for title, pickup, budget in (
        ("شنطة من الدقي", "الدقي، الجيزة", 5000),
        ("مفتاح من المعادي", "المعادي، القاهرة", 15000),
        ("دوا من مدينة نصر", "مدينة نصر، القاهرة", 8000),
    ):
        task = TaskFactory(
            customer=customer,
            category=category,
            title=title,
            pickup_address=pickup,
            budget_piasters=budget,
            order_value_piasters=budget,
        )
        rows.append(publish_task(task_id=task.pk, customer=customer))
    return rows


def test_search_matches_the_words_a_person_typed(executor_client, published):
    body = executor_client.get("/api/v1/tasks/?q=المعادي").json()
    titles = [row["title"] for row in body["results"]]
    assert titles == ["مفتاح من المعادي"]


def test_search_matches_the_pickup_address(executor_client, published):
    body = executor_client.get("/api/v1/tasks/?q=الدقي").json()
    assert [row["title"] for row in body["results"]] == ["شنطة من الدقي"]


def test_price_band_narrows_the_list(executor_client, published):
    body = executor_client.get("/api/v1/tasks/?min_egp=60&max_egp=100").json()
    assert [row["title"] for row in body["results"]] == ["دوا من مدينة نصر"]


def test_cheapest_sorts_by_the_money(executor_client, published):
    body = executor_client.get("/api/v1/tasks/?sort=cheapest").json()
    assert [row["budget_piasters"] for row in body["results"]] == [5000, 8000, 15000]


def test_scheduled_filter_separates_now_from_later(executor_client, customer, published):
    later = TaskFactory(customer=customer, title="مشوار بكرة")
    later.scheduled_at = timezone.now() + timezone.timedelta(days=1)
    later.save(update_fields=["scheduled_at"])
    publish_task(task_id=later.pk, customer=customer)

    now = executor_client.get("/api/v1/tasks/?scheduled=now").json()
    tomorrow = executor_client.get("/api/v1/tasks/?scheduled=later").json()
    assert "مشوار بكرة" not in [row["title"] for row in now["results"]]
    assert [row["title"] for row in tomorrow["results"]] == ["مشوار بكرة"]


def test_a_bad_price_is_ignored_rather_than_breaking_the_list(executor_client, published):
    body = executor_client.get("/api/v1/tasks/?min_egp=abc")
    assert body.status_code == 200
    assert body.json()["count"] == 3
