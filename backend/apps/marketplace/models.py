"""Task, offers, state history and evidence."""

from __future__ import annotations

import hashlib
import hmac

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.db.models import F, Q
from django.utils import timezone

from apps.catalog.models import Category
from core.statuses import (
    EscrowState,
    WithdrawalState,
    EvidenceKind,
    OfferStatus,
    SizeClass,
    TaskStatus,
    WalletEntryKind,
    WeightClass,
)

#: PRD 6.2. Mirrors settings.MAX_ORDER_VALUE_PIASTERS; the database enforces it
#: independently of the application so an application bug cannot store an
#: over-limit order. A test asserts the two values agree.
MAX_ORDER_VALUE_PIASTERS = 100_000


class Task(models.Model):
    customer = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="tasks"
    )
    category = models.ForeignKey(Category, on_delete=models.PROTECT, related_name="tasks")

    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    category_data = models.JSONField(default=dict, blank=True)

    status = models.CharField(
        max_length=24, choices=TaskStatus.choices, default=TaskStatus.CREATED
    )

    pickup_address = models.CharField(max_length=300)
    pickup_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    pickup_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    destination_address = models.CharField(max_length=300, blank=True)
    destination_lat = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)
    destination_lng = models.DecimalField(max_digits=9, decimal_places=6, null=True, blank=True)

    #: The place's own name as the map knows it: "صيدلية العزبي", "مسجد نور".
    #: Kept beside the address because the two answer different questions - the
    #: name is what a person on the street says, the address is where it is -
    #: and empty when the pin landed on a plain stretch of road with no name.
    pickup_place_name = models.CharField(max_length=200, blank=True)
    destination_place_name = models.CharField(max_length=200, blank=True)

    scheduled_at = models.DateTimeField(null=True, blank=True)

    #: Part of what the suggested price is built on, so it is a real field and
    #: not a note in the free-text category data. The band is derived from the
    #: kilograms on write; both are kept so a later band change can be applied
    #: to old tasks deliberately rather than silently.
    weight_kg = models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True)
    weight_class = models.CharField(
        max_length=8, choices=WeightClass.choices, default=WeightClass.MEDIUM
    )
    size_class = models.CharField(
        max_length=8, choices=SizeClass.choices, default=SizeClass.SMALL
    )
    #: Over the top weight band the errand is a custom request: same category,
    #: priced higher, and flagged so every list can say so.
    is_custom_request = models.BooleanField(default=False)

    budget_piasters = models.BigIntegerField()
    approved_purchase_amount_piasters = models.BigIntegerField(default=0)
    #: The rate this task is charged at, written when the amount is fixed.
    #: NULL means "not recorded yet" and falls back to the configured rate; a
    #: stored 0 means free, which the owner may well want for a launch period.
    #: The two used to be the same value, so a page could read 0% while the
    #: charge fell back to 25%.
    commission_rate_bps = models.PositiveIntegerField(null=True, blank=True, default=None)
    commission_piasters = models.BigIntegerField(default=0)
    service_fee_piasters = models.BigIntegerField(default=0)
    order_value_piasters = models.BigIntegerField()
    currency = models.CharField(max_length=3, default="EGP")

    fraud_review_origin = models.CharField(max_length=24, blank=True)
    intervention_origin = models.CharField(max_length=24, blank=True)
    accepted_offer = models.ForeignKey(
        "marketplace.TaskOffer",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )

    #: What to do at the door: which floor, whose name, leave it with the
    #: doorman. The customer's own words, shown to the executor at the pickup and
    #: at the hand-over, where a message thread is not open in his hand.
    delivery_notes = models.TextField(blank=True)
    #: What the executor is owed when the customer calls a task off after the
    #: goods are already in his hands. It is deliberately empty: the owner has
    #: not decided the number, and a settlement that guesses - especially one
    #: that guesses zero - is the same trap with better manners. The refund path
    #: reads this field and refuses to settle a post-pickup cancellation until
    #: somebody sets it.
    post_pickup_cancel_fee_piasters = models.BigIntegerField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)
    #: The last time the executor said they cannot reach the customer. It is a
    #: timestamp on the task rather than a message so both sides can see it on
    #: the page they already have open, and so the nudge can be rate limited.
    unreachable_flagged_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "marketplace_task"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(budget_piasters__gte=1, budget_piasters__lte=MAX_ORDER_VALUE_PIASTERS),
                name="task_budget_within_limit",
            ),
            models.CheckConstraint(
                condition=Q(approved_purchase_amount_piasters__gte=0),
                name="task_approved_purchase_non_negative",
            ),
            models.CheckConstraint(
                condition=Q(commission_piasters__gte=0), name="task_commission_non_negative"
            ),
            models.CheckConstraint(
                condition=Q(service_fee_piasters__gte=0), name="task_service_fee_non_negative"
            ),
            models.CheckConstraint(
                condition=Q(
                    order_value_piasters=(
                        #: The commission is the site's cut of the executor's
                        #: side, not part of what the customer pays.
                        F("budget_piasters")
                        + F("approved_purchase_amount_piasters")
                        + F("service_fee_piasters")
                    )
                ),
                name="task_order_value_matches_components",
            ),
            models.CheckConstraint(
                condition=Q(
                    order_value_piasters__gte=1,
                    order_value_piasters__lte=MAX_ORDER_VALUE_PIASTERS,
                ),
                name="task_order_value_within_limit",
            ),
            models.CheckConstraint(
                condition=Q(pickup_lat__isnull=True)
                | Q(pickup_lat__gte=-90, pickup_lat__lte=90),
                name="task_pickup_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(pickup_lng__isnull=True)
                | Q(pickup_lng__gte=-180, pickup_lng__lte=180),
                name="task_pickup_lng_range",
            ),
            models.CheckConstraint(
                condition=Q(destination_lat__isnull=True)
                | Q(destination_lat__gte=-90, destination_lat__lte=90),
                name="task_destination_lat_range",
            ),
            models.CheckConstraint(
                condition=Q(destination_lng__isnull=True)
                | Q(destination_lng__gte=-180, destination_lng__lte=180),
                name="task_destination_lng_range",
            ),
            models.CheckConstraint(
                condition=~Q(status=TaskStatus.FRAUD_REVIEW) | ~Q(fraud_review_origin=""),
                name="task_fraud_review_records_origin",
            ),
            models.CheckConstraint(
                condition=~Q(status=TaskStatus.INTERVENTION_REQUIRED)
                | ~Q(intervention_origin=""),
                name="task_intervention_records_origin",
            ),
        ]
        indexes = [
            models.Index(fields=["customer", "status"], name="task_customer_status_idx"),
            models.Index(fields=["status", "created_at"], name="task_status_created_idx"),
            models.Index(fields=["category", "status"], name="task_category_status_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"Task {self.pk} [{self.status}]"

    @property
    def is_terminal(self) -> bool:
        return self.status in {TaskStatus.COMPLETED, TaskStatus.CANCELLED, TaskStatus.EXPIRED}


class TaskOffer(models.Model):
    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="offers")
    executor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="offers"
    )
    amount_piasters = models.BigIntegerField()
    eta_minutes = models.PositiveIntegerField(null=True, blank=True)
    message = models.TextField(blank=True)
    status = models.CharField(
        max_length=16, choices=OfferStatus.choices, default=OfferStatus.PENDING
    )
    #: When this offer stops counting. Set from ``OFFER_TTL_MINUTES`` at submit
    #: time; a PENDING offer past it is marked EXPIRED and drops out of ranking.
    expires_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "marketplace_task_offer"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["task", "executor"], name="task_offer_unique_executor"),
            models.CheckConstraint(
                condition=Q(amount_piasters__gte=1), name="task_offer_amount_positive"
            ),
        ]
        indexes = [
            models.Index(fields=["task", "status"], name="offer_task_status_idx"),
            models.Index(fields=["executor", "status"], name="offer_executor_status_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"Offer {self.pk} on task {self.task_id}"


class TaskStateHistory(models.Model):
    """One row per status change. Written only by the state machine."""

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="state_history")
    from_status = models.CharField(max_length=24, blank=True)
    to_status = models.CharField(max_length=24, choices=TaskStatus.choices)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="task_state_changes",
    )
    actor_role = models.CharField(max_length=16, blank=True)
    reason = models.TextField(blank=True)
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_task_state_history"
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["task", "created_at"], name="history_task_created_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.from_status or 'NEW'} -> {self.to_status}"


class TaskEvidence(models.Model):
    """Evidence attached to a task (receipts, photos, approvals).

    Stage 1 stores a reference rather than uploading files; the storage backend
    arrives with the evidence milestone.
    """

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="evidence")
    kind = models.CharField(max_length=32, choices=EvidenceKind.choices)
    file_reference = models.CharField(max_length=500)
    note = models.TextField(blank=True)
    uploaded_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="uploaded_evidence",
    )
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_task_evidence"
        ordering = ["-created_at", "-id"]


def code_from_nonce(task_id: int, kind: str, nonce: str) -> str:
    """Derive the six digits for one hand-over code.

    Keyed on the server secret, so a copy of the database alone cannot produce
    a code that works.
    """
    digest = hmac.new(
        str(settings.SECRET_KEY).encode(),
        f"{task_id}:{kind}:{nonce}".encode(),
        hashlib.sha256,
    ).digest()
    return f"{int.from_bytes(digest[:8], 'big') % 1_000_000:06d}"


class TaskCode(models.Model):
    """A hand-over code for pickup or delivery.

    The customer reads it out; the executor types it to prove the hand-over
    happened. Only the hash is stored, and a code stops working the moment it is
    used, so a code cannot be replayed or read back out of the database.
    """

    PICKUP = "PICKUP"
    DELIVERY = "DELIVERY"
    KIND_CHOICES = [(PICKUP, "Pickup"), (DELIVERY, "Delivery")]

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="codes")
    kind = models.CharField(max_length=16, choices=KIND_CHOICES)
    code_hash = models.CharField(max_length=128)
    #: The digits are derived from this nonce with the server key, so the same
    #: code can be shown to the customer again without ever storing it.
    nonce = models.CharField(max_length=64, blank=True, default="")
    expires_at = models.DateTimeField()
    consumed_at = models.DateTimeField(null=True, blank=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_task_code"
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["task", "kind"], name="task_code_task_kind_idx")]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.kind} code for task {self.task_id}"

    @property
    def is_live(self) -> bool:
        return self.consumed_at is None and self.expires_at > timezone.now()

    @property
    def digits(self) -> str | None:
        """The code as the customer sees it, recomputed from the nonce.

        Old rows written before nonces existed have no way back to the digits;
        they are treated as expired and replaced.
        """
        if not self.nonce:
            return None
        return code_from_nonce(self.task_id, self.kind, self.nonce)



class TaskRating(models.Model):
    """One side of a finished task rating the other (PRD 5).

    Both people rate once, after the task is completed, and neither sees the
    other's words until they have written their own. The score is what the
    ranking uses; the words are for the person reading their record.
    """

    MIN_SCORE = 1
    MAX_SCORE = 5

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="ratings")
    rater = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="ratings_given"
    )
    ratee = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="ratings_received"
    )
    score = models.PositiveSmallIntegerField()
    comment = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_task_rating"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.UniqueConstraint(fields=["task", "rater"], name="rating_once_per_task_rater"),
            models.CheckConstraint(
                condition=Q(score__gte=1, score__lte=5), name="rating_score_range"
            ),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"{self.score} on task {self.task_id}"


class TaskLocationPing(models.Model):
    """Where one of the two people on a task was, while it was running (PRD 8.4).

    Only the executor's position is ever asked for, only while the task is
    active, and only the other person on that task can read it. Pings older
    than the window are dropped rather than kept, so finishing a task ends the
    trail instead of leaving a history behind.
    """

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="location_pings")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="location_pings"
    )
    lat = models.DecimalField(max_digits=9, decimal_places=6)
    lng = models.DecimalField(max_digits=9, decimal_places=6)
    accuracy_m = models.PositiveIntegerField(null=True, blank=True)
    recorded_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_task_location_ping"
        ordering = ["-recorded_at", "-id"]
        indexes = [
            models.Index(fields=["task", "recorded_at"], name="task_ping_task_recorded_idx"),
        ]


class TaskMessage(models.Model):
    """One message between the two sides of a task.

    The interface promises that talking and agreeing happens inside عالماشي, so
    this is where it happens. A message belongs to the task, not to a pair of
    people: the customer and whoever is doing the task are the only readers, and
    the same rule that keeps phone numbers out of offers keeps them out here.
    """

    task = models.ForeignKey(Task, on_delete=models.CASCADE, related_name="messages")
    sender = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="task_messages"
    )
    body = models.TextField()
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "task_message"
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["task", "created_at"], name="task_message_task_time_idx"),
        ]

    def __str__(self) -> str:  # pragma: no cover - representation only
        return f"message {self.pk} on task {self.task_id}"


class WalletEntry(models.Model):
    """One movement of money in a person's wallet.

    The balance is the sum of these rows and nothing else: there is no stored
    total that can drift from the work behind it, and every pound can be
    pointed at the task, the commission or the withdrawal that moved it.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="wallet_entries"
    )
    kind = models.CharField(max_length=24, choices=WalletEntryKind.choices)
    #: Signed: money in is positive, money out is negative. In piasters, always.
    amount_piasters = models.BigIntegerField()
    task = models.ForeignKey(
        Task, on_delete=models.PROTECT, null=True, blank=True, related_name="wallet_entries"
    )
    note = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)

    class Meta:
        db_table = "marketplace_wallet_entry"
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=~Q(amount_piasters=0), name="wallet_entry_moves_money"
            ),
            #: One earning and one commission per task per person: a completion
            #: applied twice cannot pay twice.
            models.UniqueConstraint(
                fields=["user", "task", "kind"],
                condition=Q(task__isnull=False),
                name="wallet_entry_once_per_task_kind",
            ),
        ]
        indexes = [
            models.Index(fields=["user", "created_at"], name="wallet_user_created_idx"),
        ]


class EscrowPayment(models.Model):
    """The customer's money, from his transfer to the executor's hand.

    One row per task. The platform never moves money by itself: the customer
    transfers, staff confirm the transfer arrived, and the release is the record
    that the executor's money is his. Nothing here writes to a wallet - the
    ledger already credited the executor when the task was finished - so the two
    cannot pay twice.
    """

    task = models.OneToOneField(
        Task, on_delete=models.PROTECT, related_name="escrow", primary_key=True
    )
    amount_piasters = models.BigIntegerField()
    state = models.CharField(
        max_length=16, choices=EscrowState.choices, default=EscrowState.AWAITING
    )
    #: The reference the customer typed from his own InstaPay app.
    reference = models.CharField(max_length=120, blank=True)
    claimed_at = models.DateTimeField(null=True, blank=True)
    confirmed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    confirmed_at = models.DateTimeField(null=True, blank=True)
    released_at = models.DateTimeField(null=True, blank=True)
    refunded_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now, editable=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "marketplace_escrow_payment"
        constraints = [
            models.CheckConstraint(
                condition=Q(amount_piasters__gte=1), name="escrow_amount_positive"
            ),
        ]


class EscrowClaim(models.Model):
    """One statement by the customer that he transferred the money.

    Its own row, so a second claim with a different reference does not erase the
    first: before this, the newest reference simply overwrote the old one and
    staff confirming the transfer could be looking at a number the money was
    never sent with. Every reference the customer gave stays on the task, and
    the escrow points at the newest one.
    """

    task = models.ForeignKey(
        Task, on_delete=models.CASCADE, related_name="escrow_claims"
    )
    reference = models.CharField(max_length=120)
    claimed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    claimed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        db_table = "marketplace_escrow_claim"
        ordering = ["-claimed_at", "-id"]
        constraints = [
            models.UniqueConstraint(
                fields=["task", "reference"], name="escrow_claim_task_reference_unique"
            ),
        ]


class Withdrawal(models.Model):
    """An executor taking his money out.

    The money is held the moment he asks - a ledger row, not a flag - so the
    balance he can ask for again is already smaller. The platform transfers by
    hand from its own InstaPay app and records the reference; nothing here
    claims money moves by itself.
    """

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="withdrawals"
    )
    amount_piasters = models.BigIntegerField()
    state = models.CharField(
        max_length=16, choices=WithdrawalState.choices, default=WithdrawalState.REQUESTED
    )
    #: Where it should go, as he gave it at the time of asking.
    instapay_address = models.CharField(max_length=120)
    #: The reference of the transfer the platform made.
    reference = models.CharField(max_length=120, blank=True)
    requested_at = models.DateTimeField(default=timezone.now, editable=False)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="+",
    )
    decided_at = models.DateTimeField(null=True, blank=True)
    note = models.CharField(max_length=300, blank=True)

    class Meta:
        db_table = "marketplace_withdrawal"
        ordering = ["-requested_at", "-id"]
        constraints = [
            models.CheckConstraint(
                condition=Q(amount_piasters__gte=1), name="withdrawal_amount_positive"
            ),
        ]
        indexes = [
            models.Index(fields=["user", "requested_at"], name="withdrawal_user_requested_idx"),
        ]
