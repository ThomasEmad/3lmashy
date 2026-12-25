"""Append-only financial ledger.

Rows are never updated or deleted; the database enforces that with a trigger
(see migrations/0002_append_only.py). A correction is a new, opposite entry.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.statuses import LedgerAccount, LedgerDirection, LedgerKind


class LedgerEntry(models.Model):
    task = models.ForeignKey(
        "marketplace.Task", on_delete=models.PROTECT, null=True, blank=True,
        related_name="ledger_entries",
    )
    account = models.CharField(max_length=24, choices=LedgerAccount.choices)
    direction = models.CharField(max_length=8, choices=LedgerDirection.choices)
    amount_piasters = models.BigIntegerField()
    kind = models.CharField(max_length=32, choices=LedgerKind.choices)
    reference = models.CharField(max_length=120, blank=True)
    currency = models.CharField(max_length=3, default="EGP")
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
        related_name="ledger_entries",
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "ledger_entry"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount_piasters__gte=1), name="ledger_amount_positive"
            ),
        ]
        indexes = [
            models.Index(fields=["task", "created_at"], name="ledger_task_created_idx"),
            models.Index(fields=["account", "kind"], name="ledger_account_kind_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.direction} {self.amount_piasters} {self.kind} ({self.account})"
