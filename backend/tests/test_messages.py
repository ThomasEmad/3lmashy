"""Messages between the two sides of a task."""

from __future__ import annotations

import pytest

from apps.marketplace.messaging import list_task_messages, send_task_message
from apps.marketplace.models import TaskMessage
from apps.marketplace.services import publish_task, select_offer, submit_offer
from core.exceptions import BusinessRuleViolation, RoleNotAllowed, ValidationFailed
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


def test_both_sides_can_write_and_read(running_task, customer):
    task, executor = running_task
    first = send_task_message(task_id=task.pk, sender=customer, body="هتوصّل امتى؟")
    second = send_task_message(task_id=task.pk, sender=executor, body="بعد ساعة إن شاء الله")

    rows = list(list_task_messages(task_id=task.pk, reader=executor))
    assert [row.pk for row in rows] == [first.pk, second.pk]
    assert TaskMessage.objects.filter(task=task).count() == 2


def test_a_stranger_cannot_read_or_write(running_task):
    task, _ = running_task
    stranger = ExecutorFactory()
    with pytest.raises(RoleNotAllowed):
        send_task_message(task_id=task.pk, sender=stranger, body="أنا مين")
    with pytest.raises(RoleNotAllowed):
        list_task_messages(task_id=task.pk, reader=stranger)


def test_phone_numbers_are_blocked_in_messages(running_task, customer):
    task, _ = running_task
    with pytest.raises(ValidationFailed) as excinfo:
        send_task_message(task_id=task.pk, sender=customer, body="كلمني على 01012345678")
    assert excinfo.value.code == "contact_details_blocked"
    assert TaskMessage.objects.filter(task=task).count() == 0


def test_an_empty_message_is_refused(running_task, customer):
    task, _ = running_task
    with pytest.raises(BusinessRuleViolation) as excinfo:
        send_task_message(task_id=task.pk, sender=customer, body="   ")
    assert excinfo.value.code == "message_empty"


def test_messaging_waits_until_someone_is_doing_the_task(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    with pytest.raises(BusinessRuleViolation) as excinfo:
        send_task_message(task_id=task.pk, sender=customer, body="في حد؟")
    assert excinfo.value.code == "message_thread_not_open"


def test_sending_notifies_the_other_side_only(running_task, customer):
    task, executor = running_task
    send_task_message(task_id=task.pk, sender=customer, body="جاهز؟")
    assert executor.notifications.filter(kind="TASK_MESSAGE").count() == 1
    assert customer.notifications.filter(kind="TASK_MESSAGE").count() == 0
