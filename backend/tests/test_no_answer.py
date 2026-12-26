"""The executor cannot reach the customer."""

from __future__ import annotations

from datetime import timedelta

import pytest
from django.utils import timezone

from apps.marketplace.models import Task
from apps.marketplace.nudges import MINUTES_BETWEEN_NUDGES, flag_customer_unreachable
from apps.marketplace.services import publish_task, select_offer, submit_offer
from apps.notifications.models import Notification, NotificationKind
from core.exceptions import BusinessRuleViolation, RoleNotAllowed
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


def test_the_executor_can_say_they_cannot_reach_the_customer(running_task, customer):
    task, executor = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.GOING_TO_PICKUP)

    flag_customer_unreachable(task_id=task.pk, actor=executor)

    task.refresh_from_db()
    assert task.unreachable_flagged_at is not None
    assert task.status == TaskStatus.GOING_TO_PICKUP, "the task carries on"
    note = Notification.objects.get(user=customer, kind=NotificationKind.CUSTOMER_UNREACHABLE)
    assert note.payload["task_id"] == task.pk
    assert note.payload["executor_name"] == executor.name
    assert note.payload["status"] == TaskStatus.GOING_TO_PICKUP


def test_the_customer_cannot_flag_themselves(running_task, customer):
    task, _ = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.GOING_TO_PICKUP)
    with pytest.raises(RoleNotAllowed):
        flag_customer_unreachable(task_id=task.pk, actor=customer)


def test_a_stranger_cannot_flag(running_task):
    task, _ = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.GOING_TO_PICKUP)
    with pytest.raises(RoleNotAllowed):
        flag_customer_unreachable(task_id=task.pk, actor=ExecutorFactory())


def test_it_only_works_once_the_executor_is_on_the_way(running_task):
    task, executor = running_task
    # OFFER_SELECTED: nobody has started moving yet.
    with pytest.raises(BusinessRuleViolation) as excinfo:
        flag_customer_unreachable(task_id=task.pk, actor=executor)
    assert excinfo.value.code == "not_on_the_way"
    assert Notification.objects.filter(kind=NotificationKind.CUSTOMER_UNREACHABLE).count() == 0


def test_it_works_while_carrying_the_parcel_too(running_task):
    task, executor = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.IN_TRANSIT)
    flag_customer_unreachable(task_id=task.pk, actor=executor)
    task.refresh_from_db()
    assert task.unreachable_flagged_at is not None


def test_a_second_tap_does_not_send_a_second_notification(running_task):
    task, executor = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.PICKED_UP)
    flag_customer_unreachable(task_id=task.pk, actor=executor)
    with pytest.raises(BusinessRuleViolation) as excinfo:
        flag_customer_unreachable(task_id=task.pk, actor=executor)
    assert excinfo.value.code == "nudge_too_soon"
    assert Notification.objects.filter(kind=NotificationKind.CUSTOMER_UNREACHABLE).count() == 1


def test_after_the_wait_it_can_be_sent_again(running_task):
    task, executor = running_task
    Task.objects.filter(pk=task.pk).update(status=TaskStatus.PICKED_UP)
    flag_customer_unreachable(task_id=task.pk, actor=executor)
    # The customer did not pick up, so the executor is allowed one more after
    # the quarter of an hour has passed.
    Task.objects.filter(pk=task.pk).update(
        unreachable_flagged_at=timezone.now() - timedelta(minutes=MINUTES_BETWEEN_NUDGES + 1)
    )
    flag_customer_unreachable(task_id=task.pk, actor=executor)
    assert Notification.objects.filter(kind=NotificationKind.CUSTOMER_UNREACHABLE).count() == 2
