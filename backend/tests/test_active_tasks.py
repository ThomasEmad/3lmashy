"""What an executor is already carrying."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task, select_offer, submit_offer
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


def test_an_idle_executor_has_nothing_running(seeded):
    executor = ExecutorFactory()
    client = APIClient()
    client.force_authenticate(executor)
    assert client.get("/api/v1/me/active-tasks/").json() == {"count": 0, "rows": []}


def test_a_running_task_shows_up_so_a_second_one_is_a_choice_not_a_surprise(seeded, customer):
    executor = ExecutorFactory()
    task = publish_task(task_id=TaskFactory(customer=customer, title="شنطة للزمالك").pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)

    client = APIClient()
    client.force_authenticate(executor)
    body = client.get("/api/v1/me/active-tasks/").json()
    assert body["count"] == 1
    assert body["rows"][0]["title"] == "شنطة للزمالك"


def test_a_finished_task_stops_counting(seeded, customer):
    from apps.marketplace.state_service import apply_transition
    from core.statuses import TaskStatus

    executor = ExecutorFactory()
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)
    apply_transition(task_id=task.pk, to_status=TaskStatus.CANCELLED, actor=customer)

    client = APIClient()
    client.force_authenticate(executor)
    assert client.get("/api/v1/me/active-tasks/").json()["count"] == 0


def test_a_customer_gets_an_empty_answer_not_an_error(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    assert client.get("/api/v1/me/active-tasks/").json() == {"count": 0, "rows": []}
