"""Tasks that ran out of time: closed on read, and the customer told."""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.marketplace.expiry import expire_overdue_tasks
from apps.marketplace.services import publish_task
from apps.notifications.models import Notification
from core.statuses import TaskStatus
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def window(settings):
    settings.OFFER_WINDOW_HOURS = 24
    return settings


def _published(customer, hours_ago: float):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    task.published_at = timezone.now() - timedelta(hours=hours_ago)
    task.save(update_fields=["published_at"])
    return task


def test_a_task_past_its_window_is_closed_and_the_customer_is_told(customer, window):
    old = _published(customer, 44)
    fresh = _published(customer, 2)

    assert expire_overdue_tasks() == 1

    old.refresh_from_db()
    fresh.refresh_from_db()
    assert old.status == TaskStatus.EXPIRED
    assert fresh.status == TaskStatus.PUBLISHED
    assert old.state_history.filter(to_status=TaskStatus.EXPIRED).exists()
    assert Notification.objects.filter(
        user=customer, payload__task_id=old.pk, payload__expired=True
    ).exists()


def test_a_task_with_offers_in_it_expires_too(customer, executor, window):
    from apps.marketplace.services import submit_offer

    #: Published inside the window so the offer is allowed, then the clock is
    #: moved back under it - which is what a task nobody answered looks like.
    task = _published(customer, 1)
    submit_offer(task_id=task.pk, executor=executor, amount_egp="50.00")
    task.refresh_from_db()
    task.published_at = timezone.now() - timedelta(hours=30)
    task.save(update_fields=["published_at"])
    assert task.status == TaskStatus.RECEIVING_OFFERS

    assert expire_overdue_tasks() == 1
    task.refresh_from_db()
    assert task.status == TaskStatus.EXPIRED


def test_nothing_expires_while_the_window_is_open(customer, window):
    _published(customer, 1)
    assert expire_overdue_tasks() == 0


def test_the_list_sweeps_before_it_answers(customer, window, staff_client):
    old = _published(customer, 50)
    staff_client.get("/api/v1/tasks/")
    old.refresh_from_db()
    assert old.status == TaskStatus.EXPIRED


# --- the search parameter the web app will reach for -----------------------


def test_search_is_the_same_parameter_as_q(customer, staff_client):
    from apps.marketplace.services import publish_task
    from tests.factories import TaskFactory

    wanted = publish_task(
        task_id=TaskFactory(customer=customer, title="أنبوبة بوتاجاز من الدقي").pk,
        customer=customer,
    )
    publish_task(task_id=TaskFactory(customer=customer, title="شنطة من المهندسين").pk, customer=customer)

    found = staff_client.get("/api/v1/tasks/?search=بوتاجاز")
    assert found.status_code == 200
    ids = [row["id"] for row in found.data["results"]]
    assert ids == [wanted.pk]

    #: And a search that matches nothing returns nothing, instead of the list.
    empty = staff_client.get("/api/v1/tasks/?search=zzzqqqxxx")
    assert empty.data["results"] == []
