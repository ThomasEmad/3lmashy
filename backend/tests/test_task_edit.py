"""Changing a task before anybody is committed to it."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task, select_offer, submit_offer
from core.exceptions import BusinessRuleViolation, OrderValueExceeded, RoleNotAllowed
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def published(seeded, customer):
    return publish_task(task_id=TaskFactory(customer=customer, budget_piasters=5000).pk, customer=customer)


def test_the_customer_can_raise_the_budget_while_nobody_has_been_chosen(published, customer):
    client = APIClient()
    client.force_authenticate(customer)
    response = client.patch(
        f"/api/v1/tasks/{published.pk}/edit/", {"budget_egp": "80.00"}, format="json"
    )
    assert response.status_code == 200
    published.refresh_from_db()
    assert published.budget_piasters == 8000
    assert response.json()["order_value_piasters"] == published.order_value_piasters


def test_the_customer_can_move_the_time_to_tomorrow(published, customer):
    client = APIClient()
    client.force_authenticate(customer)
    when = "2026-12-27T10:00:00+02:00"
    response = client.patch(
        f"/api/v1/tasks/{published.pk}/edit/", {"scheduled_at": when}, format="json"
    )
    assert response.status_code == 200
    published.refresh_from_db()
    assert published.scheduled_at is not None


def test_a_heavier_weight_re_flags_a_custom_request(published, customer):
    client = APIClient()
    client.force_authenticate(customer)
    client.patch(f"/api/v1/tasks/{published.pk}/edit/", {"weight_kg": "24.00"}, format="json")
    published.refresh_from_db()
    assert published.is_custom_request is True


def test_a_phone_number_cannot_be_smuggled_in_an_edit(published, customer):
    client = APIClient()
    client.force_authenticate(customer)
    response = client.patch(
        f"/api/v1/tasks/{published.pk}/edit/",
        {"title": "شنطة كلمني 01012345678"},
        format="json",
    )
    assert response.status_code == 400
    published.refresh_from_db()
    assert "01012345678" not in published.title


def test_the_ceiling_still_applies_to_an_edit(published, customer):
    client = APIClient()
    client.force_authenticate(customer)
    response = client.patch(
        f"/api/v1/tasks/{published.pk}/edit/", {"budget_egp": "5000.00"}, format="json"
    )
    assert response.status_code == 422
    published.refresh_from_db()
    assert published.budget_piasters == 5000


def test_an_executor_cannot_edit_someone_elses_task(published):
    executor = ExecutorFactory()
    client = APIClient()
    client.force_authenticate(executor)
    response = client.patch(
        f"/api/v1/tasks/{published.pk}/edit/", {"budget_egp": "90.00"}, format="json"
    )
    assert response.status_code in (403, 404)


def test_once_an_offer_is_accepted_the_task_is_locked(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)

    client = APIClient()
    client.force_authenticate(customer)
    response = client.patch(f"/api/v1/tasks/{task.pk}/edit/", {"budget_egp": "90.00"}, format="json")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "task_not_editable"
