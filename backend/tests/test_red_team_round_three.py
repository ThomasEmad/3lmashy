"""Round three, first batch: release answered a stranger before asking who he was.

``/tasks/<id>/release/`` ran the state machine first, so any signed-in account
could read a stranger's task one 409 at a time - the status in ``details``, and
a message that called somebody else's errand "your errand". The gate now runs
first, the same way it already did in ``/accept/``.
"""

from __future__ import annotations

import pytest

from apps.marketplace.services import accept_task, apply_transition, publish_task
from core.statuses import TaskStatus
from tests.factories import TaskFactory, UserFactory

pytestmark = pytest.mark.django_db


def _stranger():
    return UserFactory(role="EXECUTOR")


def _walk(task, executor, customer, *, to: str):
    """Take a task from accepted to *to*, doing the hand-overs properly."""
    from apps.marketplace.services import issue_task_code

    accept_task(task_id=task.pk, executor=executor)
    path = [
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ]
    for step in path:
        task.refresh_from_db()
        if task.status == to:
            return task
        metadata = {}
        if step == TaskStatus.PICKED_UP:
            metadata = {"code": issue_task_code(task=task, kind="PICKUP")}
        if step == TaskStatus.DELIVERED:
            metadata = {"code": issue_task_code(task=task, kind="DELIVERY")}
        apply_transition(task_id=task.pk, to_status=step, actor=executor, reason="", metadata=metadata)
        task.refresh_from_db()
        if task.status == to:
            return task
    return task


# --- #1: release no longer tells a stranger what state the task is in ------


def test_a_stranger_learns_nothing_from_release_on_a_disputed_task(
    customer, executor, executor_client, seeded, api_client
):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.DELIVERED)
    dispute = executor_client.post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "DELAYED_EXECUTION", "details": "المشوار اتأخر ساعتين والعميل مش بيرد على حقي"},
        format="json",
    )
    assert dispute.status_code == 201, dispute.data
    task.refresh_from_db()
    assert task.status == TaskStatus.DISPUTED

    stranger = _stranger()
    api_client.force_authenticate(user=stranger)
    response = api_client.post(
        f"/api/v1/tasks/{task.pk}/release/", {"reason": "مش هقدر أكمل المشوار ده"}, format="json"
    )
    body = str(response.data)
    assert response.status_code == 403, body
    assert "DISPUTED" not in body
    assert "مشوارك" not in body


def test_a_stranger_learns_nothing_from_release_on_a_completed_task(
    customer, executor, customer_client, seeded, api_client
):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.DELIVERED)
    confirm = customer_client.post(f"/api/v1/tasks/{task.pk}/transitions/", {"to_status": "COMPLETED"}, format="json")
    assert confirm.status_code == 200, confirm.data
    task.refresh_from_db()
    assert task.status == TaskStatus.COMPLETED

    stranger = _stranger()
    api_client.force_authenticate(user=stranger)
    response = api_client.post(
        f"/api/v1/tasks/{task.pk}/release/", {"reason": "مش هقدر أكمل المشوار ده"}, format="json"
    )
    body = str(response.data)
    assert response.status_code == 403, body
    assert "COMPLETED" not in body
    assert "مشوارك" not in body


def test_the_executor_holding_the_task_can_still_hand_it_back(
    customer, executor, executor_client, seeded
):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    accept_task(task_id=task.pk, executor=executor)
    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/release/",
        {"reason": "العربية باظت ومش هقدر أروح"},
        format="json",
    )
    assert response.status_code == 200, response.data
    task.refresh_from_db()
    assert task.status == TaskStatus.RECEIVING_OFFERS
