"""Notifications: who gets told what, and who must not."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.notifications.models import Notification, NotificationKind
from tests.factories import ExecutorFactory, TaskFactory, UserFactory

pytestmark = pytest.mark.django_db


def published_task(customer):
    return publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)


def test_a_new_offer_notifies_the_customer_only(seeded, customer):
    task = published_task(customer)
    executor = ExecutorFactory()
    submit_offer(task_id=task.pk, executor=executor, amount_egp="65.00")

    rows = Notification.objects.all()
    assert rows.count() == 1
    row = rows.first()
    assert row.user_id == customer.pk
    assert row.kind == NotificationKind.NEW_OFFER
    assert row.payload["task_id"] == task.pk
    assert row.payload["amount_piasters"] == 6500


def test_selecting_an_offer_tells_the_winner(seeded, customer):
    task = published_task(customer)
    winner = ExecutorFactory()
    loser = ExecutorFactory()
    chosen = submit_offer(task_id=task.pk, executor=winner, amount_egp="65.00")
    submit_offer(task_id=task.pk, executor=loser, amount_egp="70.00")

    select_offer(offer_id=chosen.pk, customer=customer)

    kinds = list(Notification.objects.filter(user=winner).values_list("kind", flat=True))
    assert NotificationKind.OFFER_ACCEPTED in kinds
    assert not Notification.objects.filter(
        user=loser, kind=NotificationKind.OFFER_ACCEPTED
    ).exists()


def test_the_list_is_private_to_its_owner(seeded, customer):
    task = published_task(customer)
    submit_offer(task_id=task.pk, executor=ExecutorFactory(), amount_egp="65.00")

    client = APIClient()
    client.force_login(customer)
    payload = client.get("/api/v1/notifications/").json()
    assert payload["unread_count"] == 1
    assert len(payload["results"]) == 1

    stranger = UserFactory()
    other = APIClient()
    other.force_login(stranger)
    assert other.get("/api/v1/notifications/").json()["results"] == []


def test_reading_clears_the_unread_count(seeded, customer):
    task = published_task(customer)
    submit_offer(task_id=task.pk, executor=ExecutorFactory(), amount_egp="65.00")

    client = APIClient()
    client.force_login(customer)
    row = client.get("/api/v1/notifications/").json()["results"][0]

    response = client.post(f"/api/v1/notifications/{row['id']}/read/")
    assert response.status_code == 200
    assert response.json()["is_read"] is True
    assert client.get("/api/v1/notifications/").json()["unread_count"] == 0


def test_read_all(seeded, customer):
    task = published_task(customer)
    submit_offer(task_id=task.pk, executor=ExecutorFactory(), amount_egp="65.00")
    submit_offer(task_id=task.pk, executor=ExecutorFactory(), amount_egp="70.00")

    client = APIClient()
    client.force_login(customer)
    assert client.post("/api/v1/notifications/read-all/").json()["marked_read"] == 2
    assert client.get("/api/v1/notifications/").json()["unread_count"] == 0


def test_another_users_notification_cannot_be_marked(seeded, customer):
    task = published_task(customer)
    submit_offer(task_id=task.pk, executor=ExecutorFactory(), amount_egp="65.00")
    row = Notification.objects.first()

    stranger = UserFactory()
    client = APIClient()
    client.force_login(stranger)
    assert client.post(f"/api/v1/notifications/{row.pk}/read/").status_code == 404
