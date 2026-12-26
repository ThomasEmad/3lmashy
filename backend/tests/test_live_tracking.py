"""Live tracking while a task is running (PRD 8.4)."""

from __future__ import annotations

import pytest
from django.utils import timezone
from datetime import timedelta
from rest_framework.test import APIClient

from apps.marketplace.models import TaskLocationPing
from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.marketplace.state_service import apply_transition
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db

CAIRO = {"lat": "30.044400", "lng": "31.235700"}


@pytest.fixture
def running_task(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)
    apply_transition(task_id=task.pk, to_status=TaskStatus.GOING_TO_PICKUP, actor=executor)
    task.refresh_from_db()
    return task, executor


def client_for(user):
    client = APIClient()
    client.force_login(user)
    return client


def test_the_executor_shares_a_position_and_the_customer_reads_it(running_task, customer):
    task, executor = running_task
    posted = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json"
    )
    assert posted.status_code == 201, posted.json()

    seen = client_for(customer).get(f"/api/v1/tasks/{task.pk}/location/").json()
    assert seen["active"] is True
    assert seen["ping"]["user_id"] == executor.pk
    assert float(seen["ping"]["lat"]) == pytest.approx(30.0444)


def test_you_never_read_your_own_ping_back(running_task, executor):
    task, executor = running_task
    client_for(executor).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    seen = client_for(executor).get(f"/api/v1/tasks/{task.pk}/location/").json()
    assert seen["ping"] is None


def test_a_task_that_is_not_running_has_no_tracking(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    response = client_for(customer).get(f"/api/v1/tasks/{task.pk}/location/")
    assert response.status_code == 200
    assert response.json()["active"] is False

    posted = client_for(customer).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    assert posted.status_code == 422
    assert posted.json()["error"]["code"] == "tracking_not_active"


def test_a_finished_task_stops_showing_the_trail(running_task, customer):
    task, executor = running_task
    client_for(executor).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    for status in (TaskStatus.PICKED_UP, TaskStatus.IN_TRANSIT, TaskStatus.DELIVERED):
        apply_transition(task_id=task.pk, to_status=status, actor=executor)
    seen = client_for(customer).get(f"/api/v1/tasks/{task.pk}/location/").json()
    assert seen["active"] is False
    assert seen["ping"] is None


def test_a_stranger_cannot_post_or_read(running_task):
    task, _ = running_task
    stranger = ExecutorFactory()
    assert client_for(stranger).post(
        f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json"
    ).status_code == 403
    assert client_for(stranger).get(f"/api/v1/tasks/{task.pk}/location/").status_code == 403


def test_a_stale_position_is_not_shown(running_task, customer):
    task, executor = running_task
    client_for(executor).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    TaskLocationPing.objects.filter(task=task).update(
        recorded_at=timezone.now() - timedelta(minutes=25)
    )
    seen = client_for(customer).get(f"/api/v1/tasks/{task.pk}/location/").json()
    assert seen["ping"] is None


def test_old_pings_are_dropped_when_a_new_one_arrives(running_task, customer):
    task, executor = running_task
    client_for(executor).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    TaskLocationPing.objects.filter(task=task).update(
        recorded_at=timezone.now() - timedelta(minutes=120)
    )
    client_for(executor).post(f"/api/v1/tasks/{task.pk}/location/", CAIRO, format="json")
    assert TaskLocationPing.objects.filter(task=task).count() == 1


def test_a_nonsense_position_is_refused(running_task, executor):
    task, executor = running_task
    response = client_for(executor).post(
        f"/api/v1/tasks/{task.pk}/location/", {"lat": "91", "lng": "0"}, format="json"
    )
    # The serializer rejects an impossible latitude before the service sees it.
    assert response.status_code == 400
