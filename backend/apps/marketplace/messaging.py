"""Messages between the two sides of a task.

Only the customer and the executor who was actually chosen can read or write
them, plus staff when a dispute needs the record. Everyone else is refused
before a single row is touched.
"""

from __future__ import annotations

from apps.marketplace.contact_guard import assert_no_contact_details
from apps.marketplace.models import Task, TaskMessage
from apps.notifications.services import notify_task_message
from apps.accounts.models import UserRole
from core.exceptions import BusinessRuleViolation, NotFound, RoleNotAllowed

#: One message, so a conversation cannot be used to dump a wall of text.
MAX_BODY_LENGTH = 1000


def _load_task(task_id: int) -> Task:
    task = Task.objects.select_related("customer", "accepted_offer").filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    return task


def is_participant(user, task: Task) -> bool:
    """Whether *user* is one of the two sides of this task."""
    if getattr(user, "role", "") == UserRole.STAFF:
        return True
    if task.customer_id == getattr(user, "pk", None):
        return True
    offer = task.accepted_offer
    return bool(offer is not None and offer.executor_id == getattr(user, "pk", None))


def require_participant(user, task: Task) -> None:
    if not is_participant(user, task):
        raise RoleNotAllowed("Only the two sides of this task can message each other.")


def other_side(task: Task, sender):
    """The person on the other end of the conversation, or None."""
    offer = task.accepted_offer
    if offer is None:
        return None
    if getattr(sender, "pk", None) == task.customer_id:
        return offer.executor
    if getattr(sender, "pk", None) == offer.executor_id:
        return task.customer
    return None


def send_task_message(*, task_id: int, sender, body: str) -> TaskMessage:
    task = _load_task(task_id)
    require_participant(sender, task)
    text = (body or "").strip()
    if not text:
        raise BusinessRuleViolation("Write something first.", code="message_empty")
    if len(text) > MAX_BODY_LENGTH:
        raise BusinessRuleViolation(
            f"A message is at most {MAX_BODY_LENGTH} characters.",
            code="message_too_long",
            details={"max_length": MAX_BODY_LENGTH},
        )
    if task.accepted_offer is None:
        raise BusinessRuleViolation(
            "Messaging opens once someone is doing the task.",
            code="message_thread_not_open",
        )
    assert_no_contact_details([("body", text)])
    message = TaskMessage.objects.create(task=task, sender=sender, body=text)
    recipient = other_side(task, sender)
    notify_task_message(task=task, message=message, recipient=recipient)
    return message


def list_task_messages(*, task_id: int, reader):
    task = _load_task(task_id)
    require_participant(reader, task)
    return task.messages.select_related("sender").all()
