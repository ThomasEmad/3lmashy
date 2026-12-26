"""In-app notifications.

The PRD (section 15) asks for notifications on verification, offers, offer
acceptance, task status changes, pickup, delivery, disputes and security. The
model deliberately stores a machine ``kind`` plus a small ``payload`` rather
than a rendered sentence: the text is system generated, so it is written in
Arabic for display only and the stored record never carries a person's words.
"""

from __future__ import annotations

from django.conf import settings
from django.db import models
from django.utils import timezone


class NotificationKind(models.TextChoices):
    ACCOUNT_VERIFICATION = "ACCOUNT_VERIFICATION", "Account verification"
    TASK_STATUS_CHANGED = "TASK_STATUS_CHANGED", "Task status changed"
    NEW_OFFER = "NEW_OFFER", "New offer"
    OFFER_ACCEPTED = "OFFER_ACCEPTED", "Offer accepted"
    SECURITY_ALERT = "SECURITY_ALERT", "Security alert"
    DISPUTE_OPENED = "DISPUTE_OPENED", "Dispute opened"
    DISPUTE_RESOLVED = "DISPUTE_RESOLVED", "Dispute resolved"
    RATING_RECEIVED = "RATING_RECEIVED", "Rating received"
    TASK_MESSAGE = "TASK_MESSAGE", "New message on a task"
    CUSTOMER_UNREACHABLE = "CUSTOMER_UNREACHABLE", "The executor cannot reach the customer"


class Notification(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="notifications"
    )
    kind = models.CharField(max_length=32, choices=NotificationKind.choices)
    payload = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "notification"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["user", "read_at"], name="notification_user_read_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.kind} for {self.user_id}"

    @property
    def is_read(self) -> bool:
        return self.read_at is not None

    def mark_read(self) -> None:
        if self.read_at is None:
            self.read_at = timezone.now()
            self.save(update_fields=["read_at"])
