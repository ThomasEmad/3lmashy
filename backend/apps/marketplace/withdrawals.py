"""Taking money out of a wallet.

The rule: asking holds the money. A request writes a negative ledger row the
moment it is made, so the balance a person can ask for again is already smaller
and the same pound cannot be withdrawn twice - no flag to keep in step with a
number. The platform transfers by hand from its own InstaPay app and records the
reference; nothing here moves money by itself.
"""

from __future__ import annotations

from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.marketplace.models import WalletEntry, Withdrawal
from apps.marketplace.wallet import wallet_balance
from core.exceptions import BusinessRuleViolation, NotFound, RoleNotAllowed, ValidationFailed
from core.statuses import WalletEntryKind, WithdrawalState

MIN_WITHDRAWAL_PIASTERS = 1_000


@transaction.atomic
def request_withdrawal(*, user, amount_piasters: int, instapay_address: str) -> Withdrawal:
    """Ask for money out. The amount is held before the row exists."""
    if getattr(user, "role", "") != "EXECUTOR":
        raise RoleNotAllowed("Withdrawals are for executors.")
    try:
        amount = int(amount_piasters)
    except (TypeError, ValueError):
        raise ValidationFailed("اكتب المبلغ بالأرقام.", details={"field": "amount_egp"})
    if amount < MIN_WITHDRAWAL_PIASTERS:
        raise ValidationFailed(
            f"أقل مبلغ للسحب {MIN_WITHDRAWAL_PIASTERS // 100} ج.م.",
            details={"field": "amount_egp", "min_piasters": MIN_WITHDRAWAL_PIASTERS},
        )

    address = (instapay_address or user.instapay_address or "").strip()
    if len(address) < 5:
        raise ValidationFailed(
            "اكتب عنوان إنستاباي اللي عايز الفلوس تروح له.",
            details={"field": "instapay_address"},
        )

    #: Lock the person's wallet rows for the duration, so two requests made at
    #: the same moment cannot both read the old balance and both pass.
    list(WalletEntry.objects.select_for_update().filter(user_id=user.pk).values_list("pk", flat=True))
    available = wallet_balance(user.pk)
    if amount > available:
        raise BusinessRuleViolation(
            f"الرصيد المتاح {available // 100:,} ج.م، ومش ممكن تسحب أكتر منه.",
            code="withdrawal_over_balance",
            details={"available_piasters": available, "requested_piasters": amount},
        )

    withdrawal = Withdrawal.objects.create(
        user=user, amount_piasters=amount, instapay_address=address
    )
    #: The hold is the debit: from here the money is out of the balance.
    WalletEntry.objects.create(
        user=user,
        kind=WalletEntryKind.WITHDRAWAL_HOLD,
        amount_piasters=-amount,
        note=f"سحب #{withdrawal.pk}",
    )
    if not user.instapay_address:
        User.objects.filter(pk=user.pk).update(instapay_address=address)
    return withdrawal


@transaction.atomic
def mark_withdrawal_paid(*, withdrawal_id: int, staff, reference: str) -> Withdrawal:
    """The platform transferred it. The money left the balance when he asked."""
    if getattr(staff, "role", "") != "STAFF":
        raise RoleNotAllowed("Only staff record a transfer out.")
    withdrawal = Withdrawal.objects.select_for_update().filter(pk=withdrawal_id).first()
    if withdrawal is None:
        raise NotFound("Withdrawal not found.")
    if withdrawal.state != WithdrawalState.REQUESTED:
        raise BusinessRuleViolation("طلب السحب ده اتحسم خلاص.", code="withdrawal_already_decided")
    cleaned = (reference or "").strip()
    if len(cleaned) < 4:
        raise ValidationFailed(
            "اكتب رقم عملية التحويل.", details={"field": "reference"}
        )
    withdrawal.state = WithdrawalState.PAID
    withdrawal.reference = cleaned
    withdrawal.decided_by = staff
    withdrawal.decided_at = timezone.now()
    withdrawal.save(
        update_fields=["state", "reference", "decided_by", "decided_at"]
    )
    return withdrawal


@transaction.atomic
def reject_withdrawal(*, withdrawal_id: int, staff, note: str = "") -> Withdrawal:
    """Refused: the held money goes back into the wallet."""
    if getattr(staff, "role", "") != "STAFF":
        raise RoleNotAllowed("Only staff refuse a withdrawal.")
    withdrawal = Withdrawal.objects.select_for_update().filter(pk=withdrawal_id).first()
    if withdrawal is None:
        raise NotFound("Withdrawal not found.")
    if withdrawal.state != WithdrawalState.REQUESTED:
        raise BusinessRuleViolation("طلب السحب ده اتحسم خلاص.", code="withdrawal_already_decided")
    withdrawal.state = WithdrawalState.REJECTED
    withdrawal.decided_by = staff
    withdrawal.decided_at = timezone.now()
    withdrawal.note = (note or "")[:300]
    withdrawal.save(update_fields=["state", "decided_by", "decided_at", "note"])
    WalletEntry.objects.create(
        user_id=withdrawal.user_id,
        kind=WalletEntryKind.REFUND,
        amount_piasters=withdrawal.amount_piasters,
        note=f"سحب #{withdrawal.pk} اترفض",
    )
    return withdrawal
