"""Tasks accepted before the commission followed the agreed amount.

The site's cut used to be computed from the budget at creation and never
recomputed, so every task whose executor agreed to a different number kept the
commission of a price nobody paid. This puts those rows on the amount they
actually agreed to. It is a correction of a stored total that was wrong when it
was written, not a rewrite of what anyone said: the agreed amount is untouched.
"""

from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.db import migrations


def forwards(apps, schema_editor):
    Task = apps.get_model("marketplace", "Task")
    for task in Task.objects.exclude(accepted_offer__isnull=True).iterator():
        offer = task.accepted_offer
        if offer is None or offer.amount_piasters is None:
            continue
        rate = task.commission_rate_bps or settings.COMMISSION_RATE_BPS
        if not rate:
            continue
        exact = Decimal(offer.amount_piasters) * Decimal(rate) / Decimal(10_000)
        commission = int(exact.quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        if commission != task.commission_piasters:
            Task.objects.filter(pk=task.pk).update(commission_piasters=commission)


def backwards(apps, schema_editor):
    """Nothing to undo: the old number was the wrong one."""


class Migration(migrations.Migration):

    dependencies = [
        ("marketplace", "0016_task_place_names"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
