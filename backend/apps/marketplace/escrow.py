"""Escrow: the customer's money while the task is being carried.

The rule the whole file keeps: the platform never moves money by itself. The
customer transfers from his own InstaPay app and gives a reference, staff
confirm the transfer arrived, and the release is a record - the executor's
wallet was already credited when the task finished, so releasing escrow writes
nothing to it and the two can never pay twice.
"""

from __future__ import annotations

from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from apps.marketplace.models import EscrowClaim, EscrowPayment, Task
from core.money import resolved_commission_rate
from apps.marketplace.state_service import delivery_confirm_deadline
from core.exceptions import BusinessRuleViolation, NotFound, RoleNotAllowed, ValidationFailed
from core.permissions import require_staff_device
from core.statuses import EscrowState, TaskStatus


def escrow_amount_for(task: Task) -> int:
    """What the customer owes: the agreed amount plus purchase money and the fee.

    The site's commission is not in it - it comes out of the executor's side.
    """
    offer = task.accepted_offer
    agreed = offer.amount_piasters if offer is not None else task.budget_piasters
    return int(agreed) + int(task.approved_purchase_amount_piasters or 0) + int(
        task.service_fee_piasters or 0
    )


def ensure_escrow(task: Task) -> EscrowPayment:
    """The task's escrow row, created the first time it is needed."""
    escrow, _ = EscrowPayment.objects.get_or_create(
        task=task, defaults={"amount_piasters": escrow_amount_for(task)}
    )
    return escrow


@transaction.atomic
def claim_escrow(*, task_id: int, customer, reference: str) -> EscrowPayment:
    """The customer says he transferred the money, and gives the reference."""
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    if task.customer_id != customer.pk:
        raise RoleNotAllowed("This task belongs to another customer.")
    if task.status in {TaskStatus.CREATED, TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS}:
        raise BusinessRuleViolation(
            "Nobody has been chosen for this task yet, so there is nothing to pay.",
            code="escrow_not_due",
        )
    cleaned = (reference or "").strip()
    if len(cleaned) < 4:
        raise ValidationFailed(
            "اكتب رقم عملية التحويل من تطبيق إنستاباي.", details={"field": "reference"}
        )

    #: A transfer reference belongs to one transfer. The same reference on two
    #: tasks is either a typo or one transfer claimed twice.
    duplicate = (
        EscrowPayment.objects.filter(reference=cleaned, state__in=[EscrowState.CLAIMED, EscrowState.HELD])
        .exclude(task_id=task.pk)
        .exists()
    )
    if duplicate:
        raise BusinessRuleViolation(
            "رقم العملية ده مستخدم على طلب تاني. اتأكد من الرقم.",
            code="escrow_reference_reused",
            details={"field": "reference"},
        )

    escrow = ensure_escrow(task)
    if escrow.state == EscrowState.RELEASED:
        raise BusinessRuleViolation("المبلغ اتحرر خلاص للمنفّذ.", code="escrow_released")
    if escrow.state == EscrowState.HELD:
        raise BusinessRuleViolation("المبلغ اتأكد عندنا خلاص.", code="escrow_already_held")
    #: Every claim keeps its own row. A second reference used to overwrite the
    #: first, so the number staff confirmed could be one the money never went
    #: with; now both are on the task and the newest one is the current claim.
    EscrowClaim.objects.get_or_create(
        task=task, reference=cleaned, defaults={"claimed_by": customer}
    )
    escrow.reference = cleaned
    escrow.state = EscrowState.CLAIMED
    escrow.claimed_at = timezone.now()
    escrow.save(update_fields=["reference", "state", "claimed_at", "updated_at"])
    return escrow


@transaction.atomic
def confirm_escrow(*, task_id: int, staff, note: str = "") -> EscrowPayment:
    """Staff confirm the transfer arrived: the money is now held by the platform."""
    require_staff_device(staff)
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    escrow = ensure_escrow(task)
    if escrow.state != EscrowState.CLAIMED:
        raise BusinessRuleViolation(
            "مفيش تحويل مطلوب تأكيده على الطلب ده.", code="escrow_not_claimed"
        )
    escrow.state = EscrowState.HELD
    escrow.confirmed_by = staff
    escrow.confirmed_at = timezone.now()
    if note:
        escrow.note = note[:300]
    escrow.save(
        update_fields=["state", "confirmed_by", "confirmed_at", "note", "updated_at"]
    )
    return escrow


def release_due_at(task: Task):
    """When a finished task's money stops being holdable, or None.

    Measured from the moment the task was completed, which is in the state
    history, so the window cannot drift from the record of what happened.
    """
    if task.status != TaskStatus.COMPLETED:
        return None
    hours = float(getattr(settings, "ESCROW_HOLD_HOURS", 6) or 0)
    if hours <= 0:
        return None
    from apps.marketplace.models import TaskStateHistory

    finished = (
        TaskStateHistory.objects.filter(task=task, to_status=TaskStatus.COMPLETED)
        .order_by("-created_at")
        .values_list("created_at", flat=True)
        .first()
    )
    if finished is None:
        return None
    return finished + timedelta(hours=hours)


@transaction.atomic
def release_escrow(*, task_id: int, actor=None) -> EscrowPayment:
    """The executor's money is his.

    Refused while the task is not finished, while the six-hour window is still
    running, and while a dispute is open. Writes nothing to the wallet: the
    ledger credited him when the task finished, and this row only records that
    the money is no longer held.
    """
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    #: A release is a staff act on money. Checked here, not only in the view, so
    #: a staff account without a confirmed authenticator cannot do it either.
    if actor is not None:
        require_staff_device(actor)
    if task.status == TaskStatus.DISPUTED:
        raise BusinessRuleViolation("فيه نزاع مفتوح، والفلوس بتفضل محجوزة لحد ما يتحل.", code="escrow_disputed")
    if task.status != TaskStatus.COMPLETED:
        raise BusinessRuleViolation("الطلب لسه مخلصش.", code="escrow_task_unfinished")
    escrow = ensure_escrow(task)
    if escrow.state == EscrowState.RELEASED:
        return escrow
    #: Money can only be released if it was actually collected. Checked before
    #: the window, because a task whose transfer was never claimed has nothing
    #: to release and must not report the window as the reason.
    if escrow.state != EscrowState.HELD:
        raise BusinessRuleViolation(
            "المبلغ مش محجوز عندنا، فمفيش حاجة تتحرر.", code="escrow_not_held"
        )
    due = release_due_at(task)
    if due is not None and timezone.now() < due:
        raise BusinessRuleViolation(
            "لسه في مدة سماح، وبعدها الفلوس بتتحرر لوحدها.",
            code="escrow_window_open",
            details={"release_due_at": due.isoformat()},
        )
    escrow.state = EscrowState.RELEASED
    escrow.released_at = timezone.now()
    escrow.save(update_fields=["state", "released_at", "updated_at"])
    return escrow


@transaction.atomic
def refund_escrow(*, task_id: int, staff, note: str = "") -> EscrowPayment:
    """The customer's money goes back, for a task that never got carried."""
    require_staff_device(staff)
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    if task.status not in {TaskStatus.CANCELLED, TaskStatus.EXPIRED}:
        raise BusinessRuleViolation(
            "مينفعش نرجّع الفلوس والطلب لسه شغّال.", code="escrow_refund_needs_cancel"
        )
    #: A task cancelled after the executor picked the goods up owes him
    #: something for the trip, and that number is the owner's to set. Until it
    #: is set the money does not move at all - not back to the customer, and not
    #: to the executor. Settling it as zero would be a decision nobody made.
    if (
        task.status == TaskStatus.CANCELLED
        and task.post_pickup_cancel_fee_piasters is None
        and task.state_history.filter(to_status=TaskStatus.PICKED_UP).exists()
        #: A dispute the staff already decided is a settlement with an author:
        #: the officer's ruling replaces the fee nobody has set yet.
        and not task.disputes.filter(status="RESOLVED").exists()
    ):
        raise BusinessRuleViolation(
            "الطلب ده اتلغى بعد ما المنفّذ استلم، ولازم يتحدد مبلغ تعويضه قبل التسوية.",
            code="post_pickup_fee_unset",
            details={"field": "post_pickup_cancel_fee_piasters"},
        )

    escrow = ensure_escrow(task)
    if escrow.state == EscrowState.RELEASED:
        raise BusinessRuleViolation("المبلغ اتحرر للمنفّذ خلاص.", code="escrow_released")
    #: If the task had already paid the executor, the refund has to take that
    #: money back - as a new ledger row, never by editing the old ones.
    from apps.marketplace.wallet import reverse_task_earnings

    reverse_task_earnings(task, staff=staff, note=note or "استرجاع ضمان بعد قرار الموظف")
    escrow.state = EscrowState.REFUNDED
    escrow.refunded_at = timezone.now()
    if note:
        escrow.note = note[:300]
    escrow.save(update_fields=["state", "refunded_at", "note", "updated_at"])
    return escrow


@transaction.atomic
def void_uncollected_release(*, task_id: int, staff, note: str = "") -> EscrowPayment:
    """Undo a release that recorded money nobody ever transferred.

    A row can say RELEASED with no reference, no claim and no confirmation - the
    shape a stranger's release call left behind. Nothing was ever collected, so
    the record is wrong, not the money: the escrow goes back to AWAITING, the
    release time is cleared, and whatever the completion paid the executor is
    taken back with a new reversing row. Refused the moment there is any evidence
    a transfer happened.
    """
    require_staff_device(staff)
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    escrow = ensure_escrow(task)
    if escrow.state != EscrowState.RELEASED:
        raise BusinessRuleViolation(
            "مفيش تحرير محتاج تصحيح على الطلب ده.", code="escrow_not_released"
        )
    if escrow.reference or escrow.claimed_at or escrow.confirmed_at:
        raise BusinessRuleViolation(
            "الطلب ده فيه تحويل اتسجل، فمينفعش نلغيه من هنا.",
            code="escrow_release_has_a_transfer",
        )
    from apps.marketplace.wallet import reverse_task_earnings

    reverse_task_earnings(task, staff=staff, note=note or "تصحيح تحرير من غير تحويل")
    escrow.state = EscrowState.AWAITING
    escrow.released_at = None
    escrow.note = (note or "اتصلح: مفيش تحويل اتسجل على الطلب، فمفيش حاجة اتحررت")[:300]
    escrow.save(update_fields=["state", "released_at", "note", "updated_at"])
    return escrow


def escrow_for(task: Task) -> EscrowPayment | None:
    return EscrowPayment.objects.filter(task=task).first()


def escrow_view(task: Task) -> dict:
    """The escrow as both sides read it, with the sentence that goes with it."""
    escrow = escrow_for(task)
    due = release_due_at(task)
    return {
        "state": escrow.state if escrow else EscrowState.AWAITING,
        "amount_piasters": escrow.amount_piasters if escrow else escrow_amount_for(task),
        "reference": escrow.reference if escrow else "",
        "claimed_at": escrow.claimed_at if escrow else None,
        "confirmed_at": escrow.confirmed_at if escrow else None,
        "released_at": escrow.released_at if escrow else None,
        "refunded_at": escrow.refunded_at if escrow else None,
        "release_due_at": due,
        "confirm_deadline": delivery_confirm_deadline(task),
        #: Every reference the customer gave, newest first. Staff confirming a
        #: transfer see all of them, not only the last one typed.
        "claims": [
            {"reference": row.reference, "claimed_at": row.claimed_at}
            for row in EscrowClaim.objects.filter(task=task).order_by("-claimed_at", "-id")
        ],
        #: Where to transfer, or empty when the platform has not set an address:
        #: an invented address would take real money to nobody.
        "pay_to": getattr(settings, "PLATFORM_INSTAPAY_ADDRESS", "") or "",
    }
