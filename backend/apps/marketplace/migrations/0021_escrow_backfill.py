"""Escrow for the tasks that were already moving before escrow existed.

A finished task's money has already reached the executor, so its escrow row is
RELEASED; a disputed one is still held; a cancelled one that had a chosen
executor was refunded. The rows say what is true of those tasks today rather
than pretending every task is waiting for a transfer it has long since made.
"""

from django.db import migrations
from django.utils import timezone


def forwards(apps, schema_editor):
    Task = apps.get_model("marketplace", "Task")
    EscrowPayment = apps.get_model("marketplace", "EscrowPayment")

    settled = {
        "COMPLETED": "RELEASED",
        "DISPUTED": "HELD",
        "CANCELLED": "REFUNDED",
        "EXPIRED": "REFUNDED",
    }
    for task in Task.objects.exclude(accepted_offer__isnull=True).select_related(
        "accepted_offer"
    ):
        state = settled.get(task.status)
        if state is None:
            continue
        offer = task.accepted_offer
        amount = (
            int(offer.amount_piasters)
            + int(task.approved_purchase_amount_piasters or 0)
            + int(task.service_fee_piasters or 0)
        )
        if amount < 1:
            continue
        now = timezone.now()
        defaults = {
            "amount_piasters": amount,
            "state": state,
            "note": "اتسجل من حالة الطلب قبل ما الدفع يبقى خطوة",
        }
        if state == "RELEASED":
            defaults["released_at"] = now
        elif state == "REFUNDED":
            defaults["refunded_at"] = now
        EscrowPayment.objects.get_or_create(task_id=task.pk, defaults=defaults)


def backwards(apps, schema_editor):
    """The rows describe money that really moved; they stay."""


class Migration(migrations.Migration):

    dependencies = [
        ("marketplace", "0020_escrowpayment"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
