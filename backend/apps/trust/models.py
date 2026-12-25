"""Disputes and risk signals (workflows arrive in a later stage)."""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils import timezone

from core.statuses import DisputeCategory, DisputeStatus


class Dispute(models.Model):
    task = models.ForeignKey(
        "marketplace.Task", on_delete=models.CASCADE, related_name="disputes"
    )
    opened_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="disputes_opened"
    )
    category = models.CharField(max_length=32, choices=DisputeCategory.choices)
    status = models.CharField(max_length=16, choices=DisputeStatus.choices, default=DisputeStatus.OPEN)
    description = models.TextField()
    resolution = models.TextField(blank=True)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="disputes_resolved",
    )
    resolved_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "dispute"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["task", "status"], name="dispute_task_status_idx"),
        ]


class RiskSignal(models.Model):
    """A single fraud/risk indicator. One signal never proves fraud (PRD 10.1)."""

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, null=True, blank=True,
        related_name="risk_signals",
    )
    task = models.ForeignKey(
        "marketplace.Task", on_delete=models.CASCADE, null=True, blank=True,
        related_name="risk_signals",
    )
    code = models.CharField(max_length=64)
    score = models.SmallIntegerField(default=0)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "risk_signal"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(score__gte=-100, score__lte=100), name="risk_signal_score_range"
            ),
        ]
