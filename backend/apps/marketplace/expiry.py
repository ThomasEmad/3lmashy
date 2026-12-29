"""Tasks that ran out of time, closed when somebody looks.

There is no Celery and no cron on a free instance, so EXPIRED was only reachable
when a staff member pressed it: tasks sat in RECEIVING_OFFERS days after their
window closed, unable to be worked and still on the map, and the customer was
never told. This closes them lazily - any read that touches the list or one task
sweeps what is overdue first - which needs no worker and costs one query on the
reads that were already happening.
"""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from apps.notifications.models import NotificationKind
from apps.notifications.services import notify
from core.exceptions import DomainError
from core.statuses import TaskStatus


def expire_overdue_tasks(*, now=None, limit: int = 100) -> int:
    """Move published and offer-taking tasks past their window to EXPIRED.

    Returns how many were closed. Every task is closed through the normal
    transition, so the history says when and why, and the customer gets the same
    notice any other status change sends.
    """
    from django.db import transaction

    from apps.marketplace.models import Task
    from apps.marketplace.offers import offer_window_closes_at
    from apps.marketplace.state_service import apply_transition_locked

    hours = getattr(settings, "OFFER_WINDOW_HOURS", 0)
    if not hours:
        return 0
    now = now or timezone.now()
    cutoff = now - timedelta(hours=float(hours))
    candidates = list(
        Task.objects.filter(
            status__in=(TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS),
            published_at__isnull=False,
            published_at__lte=cutoff,
        )
        .order_by("published_at")
        .values_list("pk", "customer_id", "title")[:limit]
    )

    closed = 0
    for task_id, customer_id, title in candidates:
        try:
            with transaction.atomic():
                task = Task.objects.select_for_update().filter(pk=task_id).first()
                if task is None or task.status not in (
                    TaskStatus.PUBLISHED,
                    TaskStatus.RECEIVING_OFFERS,
                ):
                    #: Somebody moved it between the query and the lock -
                    #: cancelled it, chose an offer, started work. That is a
                    #: better answer than expired, so leave it alone.
                    continue
                if offer_window_closes_at(task) is None or offer_window_closes_at(task) > now:
                    continue
                apply_transition_locked(
                    task,
                    TaskStatus.EXPIRED,
                    actor=None,
                    reason="انتهت مدة استقبال العروض",
                    system=True,
                )
        except DomainError:
            continue
        closed += 1
        from apps.accounts.models import User

        customer = User.objects.filter(pk=customer_id).first()
        if customer is not None:
            notify(
                customer,
                NotificationKind.TASK_STATUS_CHANGED,
                {
                    "task_id": task_id,
                    "task_title": title,
                    "status": TaskStatus.EXPIRED,
                    "expired": True,
                },
            )
    return closed
