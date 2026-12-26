"""Writing notifications.

One entry point, :func:`notify`, so every event lands in one place and a future
push or email channel hangs off the same call instead of being sprinkled through
the marketplace services.
"""

from __future__ import annotations

from typing import Any

from apps.notifications.models import Notification, NotificationKind

#: Events that must never notify the person who caused them.
SELF_NOTIFY_GUARD = True


def notify(user, kind: str, payload: dict[str, Any] | None = None) -> Notification | None:
    """Record one notification for *user*.

    A missing user is not an error: some transitions have no human actor (the
    platform opening an offer window), and nobody is waiting for that.
    """
    if user is None or getattr(user, "pk", None) is None:
        return None
    return Notification.objects.create(user=user, kind=kind, payload=payload or {})


def notify_new_offer(*, task, offer) -> Notification | None:
    return notify(
        task.customer,
        NotificationKind.NEW_OFFER,
        {
            "task_id": task.pk,
            "task_title": task.title,
            "offer_id": offer.pk,
            "amount_piasters": offer.amount_piasters,
        },
    )


def notify_offer_selected(*, task, offer) -> Notification | None:
    return notify(
        offer.executor,
        NotificationKind.OFFER_ACCEPTED,
        {
            "task_id": task.pk,
            "task_title": task.title,
            "offer_id": offer.pk,
            "amount_piasters": offer.amount_piasters,
        },
    )


def notify_status_changed(*, task, to_status: str, recipient, extra: dict | None = None):
    payload = {"task_id": task.pk, "task_title": task.title, "status": to_status}
    if extra:
        payload.update(extra)
    return notify(recipient, NotificationKind.TASK_STATUS_CHANGED, payload)


def notify_verification(*, user) -> Notification | None:
    return notify(user, NotificationKind.ACCOUNT_VERIFICATION, {"status": "VERIFIED"})


def notify_task_message(*, task, message, recipient) -> Notification | None:
    return notify(
        recipient,
        NotificationKind.TASK_MESSAGE,
        {
            "task_id": task.pk,
            "task_title": task.title,
            "message_id": message.pk,
            "sender_name": message.sender.name,
        },
    )


def notify_customer_unreachable(*, task, executor) -> Notification | None:
    """Tell the customer the person doing their errand cannot reach them.

    It names the executor because the customer already knows who took the task,
    and it carries no phone number: the two sides talk inside the task.
    """
    return notify(
        task.customer,
        NotificationKind.CUSTOMER_UNREACHABLE,
        {
            "task_id": task.pk,
            "task_title": task.title,
            "executor_name": getattr(executor, "name", "") or "",
            #: Where the executor was when they sent it, so the sentence can
            #: say "on the way" or "has the parcel" instead of guessing.
            "status": task.status,
        },
    )
