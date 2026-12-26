"""The executor cannot reach the customer.

Standing at a pickup with nobody answering is ordinary on real streets, and the
executor has three choices today: keep calling, cancel, or mark a failed
delivery. None of them tells the customer anything. This gives them one tap
that says "your phone" without ending the task, and it is rate limited so the
customer's phone cannot be used as a pager.
"""

from __future__ import annotations

from datetime import timedelta

from django.utils import timezone

from apps.marketplace.models import Task
from apps.notifications.services import notify_customer_unreachable
from core.exceptions import BusinessRuleViolation, NotFound, RoleNotAllowed
from core.statuses import TaskStatus

#: Only while the executor is on their way, at the pickup, or carrying the
#: parcel. Before that there is nothing to answer about, and after delivery the
#: task is finished.
REACHABLE_STATUSES = {
    TaskStatus.GOING_TO_PICKUP,
    TaskStatus.PICKED_UP,
    TaskStatus.IN_TRANSIT,
}

#: One nudge per quarter of an hour per task. Two taps in a row do not send two
#: notifications, and the executor is told why instead of being silently ignored.
MINUTES_BETWEEN_NUDGES = 15


def flag_customer_unreachable(*, task_id: int, actor) -> Task:
    task = (
        Task.objects.select_related("customer", "accepted_offer")
        .filter(pk=task_id)
        .first()
    )
    if task is None:
        raise NotFound("Task not found.")

    offer = task.accepted_offer
    if offer is None or offer.executor_id != getattr(actor, "pk", None):
        raise RoleNotAllowed("Only the executor on this task can flag the customer.")

    if task.status not in REACHABLE_STATUSES:
        raise BusinessRuleViolation(
            "مش وقته: البلاغ ده بيشتغل وانت في السكة أو عند الاستلام أو معاك الحاجة.",
            code="not_on_the_way",
        )

    now = timezone.now()
    if task.unreachable_flagged_at and now - task.unreachable_flagged_at < timedelta(
        minutes=MINUTES_BETWEEN_NUDGES
    ):
        raise BusinessRuleViolation(
            "بلّغت صاحب المشوار قريب. استنى شوية قبل ما تبعت تاني.",
            code="nudge_too_soon",
        )

    task.unreachable_flagged_at = now
    task.save(update_fields=["unreachable_flagged_at", "updated_at"])
    notify_customer_unreachable(task=task, executor=actor)
    return task
