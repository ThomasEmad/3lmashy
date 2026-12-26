"""Put the money from tasks already finished into the wallets.

The ledger starts with the tasks that are already done: for every completed
task with a chosen offer, the amount it paid and the site's cut of it, written
as the two rows a new completion would write. Nothing is recalculated beyond
what the task itself says, and the constraint on (person, task, kind) means a
second run adds nothing.
"""

from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db import migrations


def forwards(apps, schema_editor):
    Task = apps.get_model("marketplace", "Task")
    WalletEntry = apps.get_model("marketplace", "WalletEntry")

    for task in (
        Task.objects.filter(status="COMPLETED", accepted_offer__isnull=False)
        .select_related("accepted_offer")
        .iterator()
    ):
        offer = task.accepted_offer
        if offer is None or not offer.amount_piasters:
            continue
        rate = task.commission_rate_bps or settings.COMMISSION_RATE_BPS
        exact = Decimal(offer.amount_piasters) * Decimal(rate) / Decimal(10_000)
        commission = int(exact.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        rows = [
            ("EARNING", offer.amount_piasters, "أجر مشوار"),
            ("COMMISSION", -commission, "عمولة الموقع"),
        ]
        for kind, amount, note in rows:
            if amount == 0:
                continue
            WalletEntry.objects.get_or_create(
                user_id=offer.executor_id,
                task_id=task.pk,
                kind=kind,
                defaults={"amount_piasters": amount, "note": note},
            )


def backwards(apps, schema_editor):
    """Nothing to undo: the rows are the record of money that really moved."""


class Migration(migrations.Migration):

    dependencies = [
        ("marketplace", "0018_walletentry"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
