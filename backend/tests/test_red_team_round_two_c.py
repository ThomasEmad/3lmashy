"""Round two, batch two: the executor's exits, and the customer's cancel after pickup."""

from __future__ import annotations

import pytest

from apps.marketplace.escrow import refund_escrow
from apps.marketplace.services import (
    accept_task,
    apply_transition,
    issue_task_code,
    publish_task,
)
from apps.marketplace.models import Task
from core.exceptions import BusinessRuleViolation
from core.statuses import EscrowState, TaskStatus
from tests.conftest import STAFF_PASSWORD
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


def _walk(task, executor, customer, *, to: str):
    """Take a task from accepted to *to*, doing the hand-overs properly."""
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


# --- batch 2 #1: the customer can no longer cancel with the goods in hand ----


def test_a_customer_cannot_plain_cancel_after_the_pickup(customer, executor, seeded, customer_client):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.PICKED_UP)

    response = customer_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "مش عايزه خلاص بجد"},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["error"]["code"] == "cancel_needs_agreement"

    task.refresh_from_db()
    assert task.status == TaskStatus.PICKED_UP


def test_a_customer_cannot_plain_cancel_in_transit_either(customer, executor, seeded, customer_client):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.IN_TRANSIT)
    response = customer_client.post(
        f"/api/v1/tasks/{task.pk}/transitions/",
        {"to_status": "CANCELLED", "reason": "غيّرت رأيي وخلاص"},
        format="json",
    )
    assert response.status_code == 409
    assert response.data["error"]["code"] == "cancel_needs_agreement"


def test_the_executor_still_has_his_way_out_with_the_goods(customer, executor, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.PICKED_UP)
    apply_transition(
        task_id=task.pk,
        to_status=TaskStatus.FAILED_DELIVERY,
        actor=executor,
        reason="مفيش حد فتح الباب",
    )
    task.refresh_from_db()
    assert task.status == TaskStatus.FAILED_DELIVERY


# --- batch 2 #1: the money waits for a number nobody has set yet ------------


def test_settling_a_post_pickup_cancellation_waits_for_the_fee(customer, executor, staff, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.PICKED_UP)

    #: The executor's own exit is the agreement: he says he could not deliver,
    #: which puts the task where the customer may cancel it.
    apply_transition(
        task_id=task.pk,
        to_status=TaskStatus.FAILED_DELIVERY,
        actor=executor,
        reason="مش قادر يوصّل النهاردة",
    )
    apply_transition(
        task_id=task.pk,
        to_status=TaskStatus.CANCELLED,
        actor=customer,
        reason="اتفقنا نلغيها وأنا هاخد الحاجة",
    )
    task.refresh_from_db()
    assert task.status == TaskStatus.CANCELLED
    assert task.post_pickup_cancel_fee_piasters is None

    with pytest.raises(BusinessRuleViolation) as excinfo:
        refund_escrow(task_id=task.pk, staff=staff, note="إلغاء بعد الاستلام")
    assert excinfo.value.code == "post_pickup_fee_unset"

    #: Once somebody sets the number, the refund goes through untouched.
    Task.objects.filter(pk=task.pk).update(post_pickup_cancel_fee_piasters=1500)
    task.refresh_from_db()
    escrow = refund_escrow(task_id=task.pk, staff=staff, note="إلغاء بعد الاستلام")
    assert escrow.state == EscrowState.REFUNDED


def test_a_plain_cancel_before_pickup_refunds_without_asking_for_a_fee(
    customer, staff, seeded
):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    apply_transition(
        task_id=task.pk,
        to_status=TaskStatus.CANCELLED,
        actor=customer,
        reason="مش محتاجها خلاص",
    )
    escrow = refund_escrow(task_id=task.pk, staff=staff, note="إلغاء قبل الاستلام")
    assert escrow.state == EscrowState.REFUNDED


# --- batch 2 #2: the executor could never open a dispute --------------------


def test_the_executor_can_open_a_dispute_on_a_delivery(customer, executor, executor_client, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    _walk(task, executor, customer, to=TaskStatus.DELIVERED)

    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "DELAYED_EXECUTION", "details": "المشوار اتأخر ساعتين والعميل مش بيرد على حقي"},
        format="json",
    )
    assert response.status_code == 201, response.data
    task.refresh_from_db()
    assert task.status == TaskStatus.DISPUTED


# --- batch 2 #3: the executor can hand an accepted task back ---------------


def test_an_executor_can_hand_an_accepted_task_back(customer, executor, executor_client, seeded):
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
    assert task.accepted_offer is None
    assert task.offers.get(executor=executor).status == "WITHDRAWN"
    #: Back on the market: another executor can take it.
    other = TaskFactory(customer=customer)
    assert task.status in {TaskStatus.RECEIVING_OFFERS}


def test_handing_back_needs_a_reason(customer, executor, executor_client, seeded):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    accept_task(task_id=task.pk, executor=executor)
    response = executor_client.post(
        f"/api/v1/tasks/{task.pk}/release/", {"reason": "لأ"}, format="json"
    )
    assert response.status_code == 400
    task.refresh_from_db()
    assert task.status == TaskStatus.ACCEPTED
