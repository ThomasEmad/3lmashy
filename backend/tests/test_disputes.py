"""Disputes on a task (PRD 12)."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.trust.models import Dispute
from apps.marketplace.services import publish_task, resolve_dispute, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, StaffFactory, TaskFactory

pytestmark = pytest.mark.django_db

DETAILS = "الشنطة وصلت مفتوحة وفيها حاجة ناقصة."


@pytest.fixture
def delivered_task(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)
    for status in (
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
    ):
        apply_transition(task_id=task.pk, to_status=status, actor=executor)
    task.refresh_from_db()
    return task, executor


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


def test_customer_opens_a_dispute_and_the_task_is_protected(delivered_task, customer):
    task, _ = delivered_task
    response = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISSING_ITEM", "details": DETAILS},
        format="json",
    )
    assert response.status_code == 201, response.json()
    task.refresh_from_db()
    assert task.status == TaskStatus.DISPUTED
    dispute = Dispute.objects.get(pk=response.json()["id"])
    assert dispute.description == DETAILS
    assert dispute.status == "OPEN"


def test_a_task_on_the_way_cannot_be_disputed(delivered_task, customer):
    task, executor = delivered_task
    apply_transition(task_id=task.pk, to_status=TaskStatus.COMPLETED, actor=customer)
    task.refresh_from_db()
    # COMPLETED can be disputed, so take a task that is still moving instead.
    other = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    response = client_for(customer).post(
        f"/api/v1/tasks/{other.pk}/disputes/",
        {"category": "DELAYED_EXECUTION", "details": DETAILS},
        format="json",
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "invalid_transition"


def test_a_stranger_cannot_dispute_someone_elses_task(delivered_task):
    task, _ = delivered_task
    stranger = ExecutorFactory()
    response = client_for(stranger).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "DAMAGED_ITEM", "details": DETAILS},
        format="json",
    )
    assert response.status_code == 403


def test_short_words_are_not_a_dispute(delivered_task, customer):
    task, _ = delivered_task
    response = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "DAMAGED_ITEM", "details": "وحش"},
        format="json",
    )
    assert response.status_code == 400
    assert Dispute.objects.count() == 0


def test_one_open_dispute_at_a_time(delivered_task, customer):
    task, executor = delivered_task
    client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISSING_ITEM", "details": DETAILS},
        format="json",
    )
    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISCONDUCT", "details": DETAILS},
        format="json",
    )
    assert response.status_code in {400, 422}
    assert response.json()["error"]["code"] == "dispute_already_open"


def test_staff_closes_a_dispute_and_both_sides_are_told(delivered_task, customer):
    task, executor = delivered_task
    created = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISSING_ITEM", "details": DETAILS},
        format="json",
    ).json()
    staff = StaffFactory()

    response = client_for(staff).post(
        f"/api/v1/disputes/{created['id']}/resolve/",
        {"outcome": "COMPLETED", "note": "اتأكدنا إن الحاجة وصلت ناقصة واتعوّض صاحب المشوار."},
        format="json",
    )
    assert response.status_code == 200, response.json()
    assert response.json()["status"] == "RESOLVED"
    task.refresh_from_db()
    assert task.status == TaskStatus.COMPLETED

    for person in (customer, executor):
        assert person.notifications.filter(kind="DISPUTE_RESOLVED").exists()


def test_only_staff_resolve(delivered_task, customer):
    task, _ = delivered_task
    created = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISSING_ITEM", "details": DETAILS},
        format="json",
    ).json()
    response = client_for(customer).post(
        f"/api/v1/disputes/{created['id']}/resolve/",
        {"outcome": "COMPLETED", "note": "أنا اللي هحلها بنفسي بقى."},
        format="json",
    )
    assert response.status_code == 403


def test_a_closed_dispute_cannot_be_closed_twice(delivered_task, customer):
    task, _ = delivered_task
    created = client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "MISSING_ITEM", "details": DETAILS},
        format="json",
    ).json()
    staff = StaffFactory()
    resolve_dispute(
        dispute_id=created["id"],
        staff=staff,
        outcome=TaskStatus.CANCELLED,
        note="اتفقنا مع الطرفين على إلغاء المشوار.",
    )
    with pytest.raises(Exception) as caught:
        resolve_dispute(
            dispute_id=created["id"],
            staff=staff,
            outcome=TaskStatus.COMPLETED,
            note="محاولة تانية بعد ما قفلناه خلاص.",
        )
    assert "dispute_closed" in str(getattr(caught.value, "code", "")) or "already" in str(caught.value).lower()


def test_staff_see_open_disputes_in_the_console(delivered_task, customer):
    task, _ = delivered_task
    client_for(customer).post(
        f"/api/v1/tasks/{task.pk}/disputes/",
        {"category": "DAMAGED_ITEM", "details": DETAILS},
        format="json",
    )
    staff = StaffFactory()
    response = client_for(staff).get("/api/v1/admin/disputes/")
    assert response.status_code == 200, response.json()
    rows = response.json()["results"] if isinstance(response.json(), dict) else response.json()
    assert any(row["task"] == task.pk for row in rows)


def test_a_customer_cannot_read_the_dispute_queue(delivered_task, customer):
    response = client_for(customer).get("/api/v1/admin/disputes/")
    assert response.status_code in {403, 401}
