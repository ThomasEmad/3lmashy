"""The wallet: money that moved, one row at a time.

The balance is the sum of the rows and nothing else. Two rows per finished
task, not one - what the trip paid and what the site took out of it - so the
subtraction a person reads on the task page is the same subtraction that moved
his money, and a reader can point at both.
"""

from __future__ import annotations

from django.conf import settings
from django.db import transaction
from django.db.models import Sum

from apps.marketplace.models import Task, WalletEntry
from core.money import compute_commission_piasters, resolved_commission_rate
from core.statuses import WalletEntryKind


@transaction.atomic
def post_task_earnings(task: Task) -> int:
    """Put a finished task's money into the executor's wallet.

    Safe to call more than once: the rows are keyed to the task and the kind,
    so a completion applied twice cannot pay twice.
    """
    offer = task.accepted_offer
    if offer is None or not offer.executor_id:
        return 0
    rate = resolved_commission_rate(task.commission_rate_bps, settings.COMMISSION_RATE_BPS)
    commission = compute_commission_piasters(offer.amount_piasters, rate)
    rows = [
        (WalletEntryKind.EARNING, offer.amount_piasters, "أجر مشوار"),
        (WalletEntryKind.COMMISSION, -commission, "عمولة الموقع"),
    ]
    created = 0
    for kind, amount, note in rows:
        if amount == 0:
            continue
        _, made = WalletEntry.objects.get_or_create(
            user_id=offer.executor_id,
            task=task,
            kind=kind,
            defaults={"amount_piasters": amount, "note": note},
        )
        created += int(made)
    return created


def reverse_task_earnings(task: Task, *, staff, note: str = "") -> int:
    """Take a task's earnings back out of the executor's wallet, as new rows.

    When staff refund a customer whose money was already paid to the executor -
    a dispute decided after the task completed, or a release that should never
    have happened - the ledger has to say so. History is not edited: one REFUND
    row of the net (the earning minus the commission it carried) puts the wallet
    back where it belongs, and the two original rows stay where they are, so
    anybody reading the page can see what happened and what undid it.
    """
    offer = task.accepted_offer
    if offer is None or not offer.executor_id:
        return 0
    already = WalletEntry.objects.filter(
        user_id=offer.executor_id, task=task, kind=WalletEntryKind.REFUND
    ).exists()
    if already:
        return 0
    credited = WalletEntry.objects.filter(
        user_id=offer.executor_id, task=task, kind__in=[WalletEntryKind.EARNING, WalletEntryKind.COMMISSION]
    )
    net = sum(row.amount_piasters for row in credited)
    if net <= 0:
        return 0
    WalletEntry.objects.create(
        user_id=offer.executor_id,
        task=task,
        kind=WalletEntryKind.REFUND,
        amount_piasters=-net,
        note=(note or "استرجاع فلوس العميل بعد مراجعة")[:300],
    )
    return 1


def wallet_balance(user_id: int) -> int:
    """Everything that ever moved, added up. Never a stored total."""
    total = WalletEntry.objects.filter(user_id=user_id).aggregate(total=Sum("amount_piasters"))
    return int(total["total"] or 0)


def wallet_rows(user_id: int, limit: int = 40):
    return (
        WalletEntry.objects.filter(user_id=user_id)
        .select_related("task")
        .order_by("-created_at", "-id")[:limit]
    )
