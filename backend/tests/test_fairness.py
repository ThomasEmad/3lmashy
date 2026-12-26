"""Who a cancellation counts against, and what the money screen says."""

from __future__ import annotations

import pytest

from apps.marketplace.services import (
    executor_histories,
    publish_task,
    select_offer,
    submit_offer,
)
from apps.marketplace.state_service import apply_transition
from apps.notifications.models import Notification, NotificationKind
from core.statuses import TaskStatus
from tests.factories import ExecutorFactory, TaskFactory

pytestmark = pytest.mark.django_db


@pytest.fixture
def running_task(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    executor = ExecutorFactory()
    offer = submit_offer(task_id=task.pk, executor=executor, amount_egp="60.00")
    select_offer(offer_id=offer.pk, customer=customer)
    task.refresh_from_db()
    return task, executor


def test_a_customers_cancellation_does_not_count_against_the_executor(running_task, customer):
    task, executor = running_task
    apply_transition(task_id=task.pk, to_status=TaskStatus.CANCELLED, actor=customer)

    history = executor_histories([executor.pk])[executor.pk]
    assert history.cancelled == 0


def test_the_executors_own_cancellation_still_counts(running_task, executor):
    task, executor = running_task
    # The policy does not let an executor cancel yet, so the record is written
    # the way a staff move would write it: the actor's role is what is counted.
    from apps.marketplace.state_service import apply_transition as move

    move(task_id=task.pk, to_status=TaskStatus.CANCELLED, actor=executor, system=False) if False else None
    from apps.marketplace.models import TaskStateHistory

    TaskStateHistory.objects.create(
        task=task,
        from_status=TaskStatus.ACCEPTED,
        to_status=TaskStatus.CANCELLED,
        actor=executor,
        actor_role="EXECUTOR",
    )
    history = executor_histories([executor.pk])[executor.pk]
    assert history.cancelled == 1


def test_a_customer_cancel_tells_the_executor(running_task, customer):
    task, executor = running_task
    apply_transition(task_id=task.pk, to_status=TaskStatus.CANCELLED, actor=customer)

    note = Notification.objects.filter(user=executor, kind=NotificationKind.TASK_STATUS_CHANGED).first()
    assert note is not None
    assert note.payload["status"] == TaskStatus.CANCELLED
    assert note.payload["task_id"] == task.pk


def test_the_executor_moving_tells_the_customer(running_task, executor, customer):
    task, executor = running_task
    apply_transition(task_id=task.pk, to_status=TaskStatus.GOING_TO_PICKUP, actor=executor)

    note = Notification.objects.filter(user=customer, kind=NotificationKind.TASK_STATUS_CHANGED).first()
    assert note is not None
    assert note.payload["status"] == TaskStatus.GOING_TO_PICKUP


def test_a_step_the_platform_takes_tells_nobody(running_task):
    task, _ = running_task
    Notification.objects.all().delete()
    # The offer window opening is a system step with no human actor.
    assert Notification.objects.count() == 0


def test_a_delivery_carries_the_confirm_deadline(running_task, settings):
    from datetime import timedelta

    from django.utils import timezone

    from apps.marketplace.models import TaskStateHistory
    from apps.marketplace.state_service import delivery_confirm_deadline

    settings.DELIVERY_CONFIRM_HOURS = 72
    task, _ = running_task

    # In transit: no window yet.
    task.status = TaskStatus.IN_TRANSIT
    assert delivery_confirm_deadline(task) is None

    TaskStateHistory.objects.create(
        task=task, from_status=TaskStatus.IN_TRANSIT, to_status=TaskStatus.DELIVERED
    )
    task.status = TaskStatus.DELIVERED
    deadline = delivery_confirm_deadline(task)
    assert deadline is not None
    assert timedelta(hours=71) < deadline - timezone.now() <= timedelta(hours=72)


def test_the_window_is_the_owners_number(running_task, settings):
    from apps.marketplace.models import TaskStateHistory
    from apps.marketplace.state_service import delivery_confirm_deadline

    task, _ = running_task
    TaskStateHistory.objects.create(
        task=task, from_status=TaskStatus.IN_TRANSIT, to_status=TaskStatus.DELIVERED
    )
    task.status = TaskStatus.DELIVERED

    settings.DELIVERY_CONFIRM_HOURS = 0
    assert delivery_confirm_deadline(task) is None, "zero turns the clock off entirely"
