"""The executor's own record of what he earned."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


def _finished_task(customer, executor, amount="70.00"):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp=amount)
    select_offer(offer_id=offer.pk, customer=customer)
    for status in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=status, actor=executor)
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()
    return task


def test_earnings_add_up_the_completed_tasks(seeded, customer):
    executor = ExecutorFactory()
    _finished_task(customer, executor, "70.00")
    _finished_task(customer, executor, "30.00")
    client = APIClient()
    client.force_authenticate(executor)

    body = client.get("/api/v1/me/earnings/").json()
    assert body["completed_count"] == 2
    assert body["completed_piasters"] == 10000
    assert len(body["rows"]) == 2
    assert body["running_count"] == 0


def test_a_running_task_is_counted_apart_from_money_earned(seeded, customer):
    executor = ExecutorFactory()
    _finished_task(customer, executor, "70.00")
    running = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=running.pk, executor=executor, amount_egp="40.00")
    select_offer(offer_id=offer.pk, customer=customer)

    client = APIClient()
    client.force_authenticate(executor)
    body = client.get("/api/v1/me/earnings/").json()
    assert body["completed_piasters"] == 7000
    assert body["running_count"] == 1
    assert body["running_piasters"] == 4000


def test_a_disputed_task_is_neither_earned_nor_running(seeded, customer):
    executor = ExecutorFactory()
    task = _finished_task(customer, executor, "70.00")
    apply_transition(task_id=task.pk, to_status=TaskStatus.DISPUTED, actor=customer)

    client = APIClient()
    client.force_authenticate(executor)
    body = client.get("/api/v1/me/earnings/").json()
    assert body["completed_piasters"] == 0
    assert body["held_piasters"] == 7000
    assert body["held_count"] == 1
    assert body["running_count"] == 0


def test_a_customer_has_no_earnings_record(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    response = client.get("/api/v1/me/earnings/")
    assert response.status_code == 403
