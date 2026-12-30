"""The single gateway for task status changes.

Every transition in the system - API, admin intervention, or internal service -
goes through :func:`apply_transition`. It locks the task row, asks the state
machine whether the move is legal, applies the change and writes the
``TaskStateHistory`` row in the same database transaction.
"""

from __future__ import annotations

from typing import Any

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.marketplace.models import Task, TaskStateHistory
from apps.notifications.services import notify_status_changed
from core import state_machine
from core.exceptions import InvalidTransition, NotFound, RoleNotAllowed
from core.statuses import TaskStatus, UserRole

#: Tasks an executor may open before he is chosen for them. Kept here as well as
#: in the marketplace services so the state machine's gate and the read's gate
#: are the same line; both are (PUBLISHED, RECEIVING_OFFERS).
EXECUTOR_VISIBLE_STATUSES = (TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS)

#: Statuses from which a customer may cancel their own task. PRD 6.4: ordinary
#: cancellation is restricted once the executor has the goods.
CUSTOMER_CANCELLABLE = frozenset(
    {
        TaskStatus.CREATED,
        TaskStatus.PUBLISHED,
        TaskStatus.RECEIVING_OFFERS,
        TaskStatus.OFFER_SELECTED,
        TaskStatus.ACCEPTED,
        #: Before the goods are in the executor's hands the customer may still
        #: call it off. Without this, one tap of «في الطريق للاستلام» by someone
        #: who then disappeared froze the customer's task for good.
        TaskStatus.GOING_TO_PICKUP,
        #: The delivery failed and the executor is not moving: the customer can
        #: end it instead of waiting on staff.
        TaskStatus.FAILED_DELIVERY,
    }
)

#: Once the goods are in the executor's hands a plain cancel is not the
#: customer's to make. He can still end it, but through agreement or a dispute:
#: cancelling here left the executor holding somebody else's parcel on a task
#: that could not move, could not be disputed, and paid him nothing.
CANCELLED_AFTER_PICKUP = frozenset({TaskStatus.PICKED_UP, TaskStatus.IN_TRANSIT})

EXECUTOR_PROGRESS_TARGETS = frozenset(
    {
        TaskStatus.ACCEPTED,  # the executor's own acceptance step
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
        TaskStatus.DELIVERED,
        TaskStatus.FAILED_DELIVERY,
        #: IN_TRANSIT is also the second attempt after a failed delivery: the
        #: executor still has the goods and can set out again.
    }
)

STAFF_TARGETS = frozenset(
    {TaskStatus.INTERVENTION_REQUIRED, TaskStatus.FRAUD_REVIEW, TaskStatus.EXPIRED}
)

#: Statuses only staff may move a task out of. Customers and executors can never
#: drive an exit from intervention, dispute or expiry - those are the states the
#: platform opened. A failed delivery is not one of them: the executor who still
#: has the goods, and the customer whose parcel never arrived, both need a way
#: out that does not wait for staff.
STAFF_ONLY_SOURCES = frozenset(
    {
        TaskStatus.INTERVENTION_REQUIRED,
        TaskStatus.DISPUTED,
        TaskStatus.EXPIRED,
    }
)


#: Statuses that carry their own notification, so the generic "the task moved"
#: does not arrive twice for the same event.
SELF_NOTIFIED_TARGETS = frozenset(
    {
        # The dispute has its own notification with its own payload.
        TaskStatus.DISPUTED,
        # Choosing an offer already tells the executor, in more detail than
        # "the task moved" could.
        TaskStatus.OFFER_SELECTED,
        TaskStatus.ACCEPTED,
    }
)


def _notify_other_side(task, *, from_status: str, to_status: str, actor) -> None:
    """Tell the person on the other side that the task moved.

    Every status change in the system comes through this module, which is why the
    notification lives here rather than in each caller: a new caller cannot
    forget it. Nobody is told about their own action, and a step the platform
    takes by itself (actor=None) is bookkeeping, not news.
    """
    if to_status in SELF_NOTIFIED_TARGETS:
        return
    if actor is None or getattr(actor, "pk", None) is None:
        return
    role = getattr(actor, "role", "")
    offer = task.accepted_offer
    extra = None
    if to_status == TaskStatus.DELIVERED:
        # The customer's clock starts when the parcel lands, and the notification
        # carries the deadline so the sentence can name it.
        deadline = delivery_confirm_deadline(task)
        if deadline is not None:
            extra = {"confirm_deadline": deadline.isoformat()}
    if role == UserRole.CUSTOMER:
        if offer is not None:
            notify_status_changed(
                task=task, to_status=to_status, recipient=offer.executor, extra=extra
            )
        return
    if role == UserRole.EXECUTOR:
        notify_status_changed(task=task, to_status=to_status, recipient=task.customer, extra=extra)
        return
    if role == UserRole.STAFF:
        # A staff move is news to both sides.
        notify_status_changed(task=task, to_status=to_status, recipient=task.customer)
        if offer is not None:
            notify_status_changed(task=task, to_status=to_status, recipient=offer.executor)


def delivery_confirm_deadline(task: Task):
    """When the customer's window to confirm a delivery runs out, or None.

    Measured from the moment the task entered DELIVERED, which is on the state
    history, so it cannot drift from the record of what happened.
    """
    if task.status != TaskStatus.DELIVERED:
        return None
    hours = getattr(settings, "DELIVERY_CONFIRM_HOURS", 0)
    if not hours:
        return None
    entered = (
        TaskStateHistory.objects.filter(task=task, to_status=TaskStatus.DELIVERED)
        .order_by("-created_at")
        .values_list("created_at", flat=True)
        .first()
    )
    if entered is None:
        return None
    return entered + timedelta(hours=float(hours))


def _assigned_executor_id(task: Task) -> int | None:
    offer = task.accepted_offer
    return offer.executor_id if offer is not None else None


def _assert_confirm_window_closed(task: Task) -> None:
    """Only after the customer's window has run out with no dispute open."""
    from apps.trust.models import Dispute
    from core.exceptions import BusinessRuleViolation

    due = delivery_confirm_deadline(task)
    if due is None or timezone.now() < due:
        raise BusinessRuleViolation(
            "لسه صاحب الطلب معاه وقت يأكد الاستلام.",
            code="confirm_window_open",
            details={"confirm_deadline": due.isoformat() if due else None},
        )
    if Dispute.objects.filter(task=task, status="OPEN").exists():
        raise BusinessRuleViolation(
            "فيه نزاع مفتوح على الطلب، فمحدش يقفله غير الموظف.", code="dispute_open"
        )


def assert_actor_may_reach(task: Task, actor) -> None:
    """Turn a stranger away before the state machine answers.

    The machine used to answer first, so any signed-in account could read any
    task's status from the error alone: 409 for a move the machine refuses, 403
    for one it allows. Nobody outside a task learns anything about it now.
    """
    if actor is None or getattr(actor, "pk", None) is None:
        return
    from core.exceptions import AuthenticationRequired

    if not getattr(actor, "is_authenticated", False):
        raise AuthenticationRequired()
    role = getattr(actor, "role", "")
    if role == UserRole.STAFF:
        return
    if role == UserRole.CUSTOMER:
        if task.customer_id != actor.pk:
            raise RoleNotAllowed("This task belongs to another customer.")
        return
    if role == UserRole.EXECUTOR:
        #: The same line the read draws: a task an executor may open is a task
        #: whose state he may ask about, and one he may not open stays silent.
        if task.status in EXECUTOR_VISIBLE_STATUSES or _assigned_executor_id(task) == actor.pk:
            return
        raise RoleNotAllowed("This task is not assigned to you.")
    raise RoleNotAllowed()


def authorize_transition(actor, task: Task, to_status: str) -> None:
    """Role and ownership policy for a legal transition.

    Called after the state machine has accepted the move, so an illegal
    transition always fails as ``invalid_transition`` rather than as a role
    error.
    """
    if actor is None or not getattr(actor, "is_authenticated", False):
        from core.exceptions import AuthenticationRequired

        raise AuthenticationRequired()

    role = actor.role
    from_status = task.status

    if from_status in STAFF_ONLY_SOURCES and role != UserRole.STAFF:
        raise RoleNotAllowed(
            f"Only staff can move a task out of {from_status}.",
            details={"to": to_status, "from": from_status},
        )

    if role == UserRole.STAFF:
        if to_status in STAFF_TARGETS:
            return
        if from_status == TaskStatus.FAILED_DELIVERY:
            #: A failed delivery is not staff-only any more - the two sides have
            #: their own exits - but resolving it stays theirs too.
            return
        if from_status in STAFF_ONLY_SOURCES:
            # Resolving an intervention, dispute, expiry or failed delivery.
            return
        if from_status == TaskStatus.FRAUD_REVIEW:
            # Returning a task from fraud review to its recorded origin.
            return
        raise RoleNotAllowed(
            "Staff can move tasks into intervention, fraud review or expiry, and resolve "
            "intervention, dispute, expiry, failed delivery and fraud review.",
            details={"to": to_status, "from": from_status},
        )

    if role == UserRole.CUSTOMER:
        if task.customer_id != actor.id:
            raise RoleNotAllowed("This task belongs to another customer.")
        if to_status == TaskStatus.PUBLISHED and from_status == TaskStatus.CREATED:
            return
        # PRD 7.3: the customer chooses the offer. Choosing one is the step that
        # turns a reverse auction into an assignment, so the customer drives
        # RECEIVING_OFFERS -> OFFER_SELECTED -> ACCEPTED in one action.
        if to_status == TaskStatus.OFFER_SELECTED and from_status == TaskStatus.RECEIVING_OFFERS:
            return
        if to_status == TaskStatus.ACCEPTED and from_status == TaskStatus.OFFER_SELECTED:
            return
        if to_status == TaskStatus.CANCELLED and from_status in CANCELLED_AFTER_PICKUP:
            from core.exceptions import ResourceConflict

            #: 409, not 422: the request is understood and the task is in a
            #: state that conflicts with it, which is what the client keys on to
            #: offer the two real routes instead of a plain cancel.
            raise ResourceConflict(
                "البضاعة بقت في إيد المنفّذ. الإلغاء محتاج موافقته، أو نزاع يفتحه الموظف.",
                code="cancel_needs_agreement",
                details={"from": from_status},
            )
        if to_status == TaskStatus.CANCELLED and from_status in CUSTOMER_CANCELLABLE:
            return
        if from_status == TaskStatus.DELIVERED and to_status in {
            TaskStatus.COMPLETED,
            TaskStatus.DISPUTED,
        }:
            return
        if from_status == TaskStatus.COMPLETED and to_status == TaskStatus.DISPUTED:
            return
        raise RoleNotAllowed(
            "A customer cannot make that status change.",
            details={"to": to_status, "from": from_status},
        )

    if role == UserRole.EXECUTOR:
        if _assigned_executor_id(task) != actor.id:
            raise RoleNotAllowed("This task is not assigned to you.")
        if to_status == TaskStatus.COMPLETED and from_status == TaskStatus.DELIVERED:
            #: The customer's window to confirm has run out and nobody disputed
            #: it, so the executor closes it himself. There is no worker on a
            #: free instance to close it on a timer, and before this his only
            #: way out of DELIVERED was a dispute - every distracted customer
            #: became a staff ticket with the money frozen.
            _assert_confirm_window_closed(task)
            return
        if to_status == TaskStatus.RECEIVING_OFFERS and from_status == TaskStatus.ACCEPTED:
            #: «مش قادر أكمّل» - handing the errand back instead of faking a start.
            return
        if to_status == TaskStatus.DISPUTED and from_status in {
            TaskStatus.DELIVERED,
            TaskStatus.COMPLETED,
        }:
            #: The customer could always dispute and the executor never could:
            #: staff only ever heard one side of a delivery he was part of.
            return
        if to_status not in EXECUTOR_PROGRESS_TARGETS:
            raise RoleNotAllowed(
                "An executor cannot make that status change.",
                details={"to": to_status, "from": from_status},
            )
        return

    raise RoleNotAllowed(details={"to": to_status, "from": from_status})


#: Cancels that take work away from someone already on the errand need a reason:
#: the executor is told why he is not going, and the record says it.
CANCELS_NEEDING_A_REASON = frozenset(
    {
        TaskStatus.GOING_TO_PICKUP,
        TaskStatus.FAILED_DELIVERY,
        TaskStatus.PICKED_UP,
        TaskStatus.IN_TRANSIT,
    }
)
MIN_CANCEL_REASON = 10


def _require_reason_to_cancel(from_status: str, to_status: str, actor, reason: str) -> None:
    if to_status != TaskStatus.CANCELLED or from_status not in CANCELS_NEEDING_A_REASON:
        return
    if getattr(actor, "role", "") != UserRole.CUSTOMER:
        return
    from core.exceptions import ValidationFailed

    if len((reason or "").strip()) < MIN_CANCEL_REASON:
        raise ValidationFailed(
            "اكتب سبب الإلغاء في كلمتين، عشان المنفّذ يعرف إيه اللي حصل.",
            details={"field": "reason", "min_length": MIN_CANCEL_REASON},
        )


def _apply_locked(
    task: Task,
    to_status: str,
    *,
    actor,
    reason: str = "",
    metadata: dict[str, Any] | None = None,
    system: bool = False,
) -> TaskStateHistory:
    """Apply one transition to an already-locked task row.

    ``system=True`` is used only for steps the platform performs itself (for
    example opening offers when an executor accepts in stage 1, where there is
    no separate offer window). Such steps still pass through the transition
    table; they only skip the human role policy.
    """
    from_status = task.status
    #: Who may touch this task at all is answered first, before the machine says
    #: anything - including the "already in that status" answer, which named the
    #: status to a stranger who guessed the id.
    if not system:
        assert_actor_may_reach(task, actor)
    if from_status == to_status:
        raise InvalidTransition(
            f"The task is already {to_status}.", details={"from": from_status, "to": to_status}
        )

    state_machine.assert_allowed(
        from_status, to_status, task.fraud_review_origin, task.intervention_origin
    )
    if not system:
        _require_reason_to_cancel(from_status, to_status, actor, reason)
        authorize_transition(actor, task, to_status)

    update_fields = ["status", "updated_at"]
    task.status = to_status

    if to_status == TaskStatus.FRAUD_REVIEW:
        task.fraud_review_origin = from_status
        update_fields.append("fraud_review_origin")
    elif from_status == TaskStatus.FRAUD_REVIEW:
        task.fraud_review_origin = ""
        update_fields.append("fraud_review_origin")

    if to_status == TaskStatus.INTERVENTION_REQUIRED:
        task.intervention_origin = from_status
        update_fields.append("intervention_origin")
    elif from_status == TaskStatus.INTERVENTION_REQUIRED:
        task.intervention_origin = ""
        update_fields.append("intervention_origin")

    if to_status == TaskStatus.PUBLISHED and task.published_at is None:
        task.published_at = timezone.now()
        update_fields.append("published_at")

    task.save(update_fields=update_fields)

    #: A task back in the market has no executor any more. The offer used to
    #: stay ACCEPTED with the task carrying its id, so a task could be open to
    #: new offers while the money code still read the old offer as the agreed
    #: price. Cleared here, on the one path every return to the market takes.
    if to_status == TaskStatus.RECEIVING_OFFERS and task.accepted_offer_id is not None:
        from apps.marketplace.models import TaskOffer
        from core.statuses import OfferStatus

        TaskOffer.objects.filter(pk=task.accepted_offer_id).update(
            status=OfferStatus.WITHDRAWN, updated_at=timezone.now()
        )
        task.accepted_offer = None
        task.save(update_fields=["accepted_offer", "updated_at"])

    #: A finished task pays the executor. Posted here, on the one path every
    #: completion takes, so a staff resolution and a customer's own confirm pay
    #: the same way and nobody can finish a task without the money moving.
    if to_status == TaskStatus.COMPLETED:
        from apps.marketplace.wallet import post_task_earnings

        post_task_earnings(task)

    _notify_other_side(task, from_status=from_status, to_status=to_status, actor=actor)

    return TaskStateHistory.objects.create(
        task=task,
        from_status=from_status,
        to_status=to_status,
        actor=actor if getattr(actor, "pk", None) else None,
        actor_role=getattr(actor, "role", "SYSTEM") if getattr(actor, "pk", None) else "SYSTEM",
        reason=reason or "",
        metadata=metadata or {},
    )


@transaction.atomic
def apply_transition(
    *,
    task_id: int,
    to_status: str,
    actor,
    reason: str = "",
    metadata: dict[str, Any] | None = None,
) -> Task:
    """Move one task to *to_status*, or raise.

    The row is locked for the duration of the transaction, so two concurrent
    requests cannot both act on the same status.
    """
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    _apply_locked(task, to_status, actor=actor, reason=reason, metadata=metadata)
    task.refresh_from_db()
    return task


@transaction.atomic
def apply_transition_locked(
    task: Task,
    to_status: str,
    *,
    actor,
    reason: str = "",
    metadata: dict[str, Any] | None = None,
    system: bool = False,
) -> Task:
    """Apply a transition on a task row the caller already locked."""
    _apply_locked(task, to_status, actor=actor, reason=reason, metadata=metadata, system=system)
    return task
