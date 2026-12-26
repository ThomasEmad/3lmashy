"""Escrow rows marked released before this have no release time.

A released row with no timestamp and no claimed transfer is a task whose money
was settled before escrow existed - the ledger holds the earning - or a row a
release call flipped without one. Either way it says the same thing: the money
is the executor's and the platform is not holding it. This stamps the release so
the record reads as a fact with a time, not a state with no history.
"""

from django.db import migrations
from django.utils import timezone


def forwards(apps, schema_editor):
    EscrowPayment = apps.get_model("marketplace", "EscrowPayment")
    EscrowPayment.objects.filter(state="RELEASED", released_at__isnull=True).update(
        released_at=timezone.now(),
        note="اتحرر قبل ما نسجل وقت التحرير، والمبلغ في محفظة المنفّذ",
    )


def backwards(apps, schema_editor):
    """The stamp is a fact about the past; it stays."""


class Migration(migrations.Migration):

    dependencies = [
        ("marketplace", "0023_commission_rate_recorded"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
