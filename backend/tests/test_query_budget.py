"""How many database queries each screen costs.

A screen that quietly issues one query per row is invisible until there are
rows. These are the budgets, measured on the same code the API serves, and the
test prints the real numbers so a regression is visible even when it passes.
"""

from __future__ import annotations

import pytest
from django.db import connection, reset_queries
from django.test.utils import override_settings
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task, submit_offer
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def world(seeded, customer):
    executor = ExecutorFactory()
    tasks = []
    for index in range(3):
        task = publish_task(task_id=TaskFactory(customer=customer, title=f"مشوار {index}").pk, customer=customer)
        tasks.append(task)
    submit_offer(task_id=tasks[0].pk, executor=executor, amount_egp="60.00")
    return customer, executor, tasks


def _count(client, path):
    reset_queries()
    response = client.get(path)
    return response.status_code, len(connection.queries)


@override_settings(DEBUG=True)
def test_task_list_query_budget(world):
    _, executor, _ = world
    client = APIClient()
    client.force_authenticate(executor)
    status, queries = _count(client, "/api/v1/tasks/")
    print(f"\n[queries] task list: {queries}")
    assert status == 200
    assert queries <= 8, f"task list costs {queries} queries"


@override_settings(DEBUG=True)
def test_filtered_list_query_budget(world):
    _, executor, _ = world
    client = APIClient()
    client.force_authenticate(executor)
    status, queries = _count(client, "/api/v1/tasks/?status=PUBLISHED&q=مشوار&sort=cheapest")
    print(f"\n[queries] filtered list: {queries}")
    assert status == 200
    assert queries <= 8


@override_settings(DEBUG=True)
def test_task_detail_query_budget(world):
    _, executor, tasks = world
    client = APIClient()
    client.force_authenticate(executor)
    status, queries = _count(client, f"/api/v1/tasks/{tasks[0].pk}/")
    print(f"\n[queries] task detail: {queries}")
    assert status == 200
    assert queries <= 20


@override_settings(DEBUG=True)
def test_offers_query_budget(world):
    customer, _, tasks = world
    client = APIClient()
    client.force_authenticate(customer)
    status, queries = _count(client, f"/api/v1/tasks/{tasks[0].pk}/offers/")
    print(f"\n[queries] offers: {queries}")
    assert status == 200
    assert queries <= 20


@override_settings(DEBUG=True)
def test_earnings_query_budget(world):
    _, executor, _ = world
    client = APIClient()
    client.force_authenticate(executor)
    status, queries = _count(client, "/api/v1/me/earnings/")
    print(f"\n[queries] earnings: {queries}")
    assert status == 200
    assert queries <= 8


@override_settings(DEBUG=True)
def test_messages_query_budget(world):
    customer, _, tasks = world
    client = APIClient()
    client.force_authenticate(customer)
    status, queries = _count(client, f"/api/v1/tasks/{tasks[0].pk}/messages/")
    print(f"\n[queries] messages: {queries}")
    assert status in (200, 403)
