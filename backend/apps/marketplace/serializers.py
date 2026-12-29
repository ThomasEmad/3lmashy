from __future__ import annotations

from django.conf import settings
from rest_framework import serializers

from apps.marketplace.models import (
    Task,
    TaskEvidence,
    TaskMessage,
    TaskOffer,
    TaskRating,
    TaskStateHistory,
)
from apps.marketplace.services import location_visibility
from apps.trust.models import Dispute
from core.money import format_egp
from core.statuses import DisputeCategory, EvidenceKind, TaskStatus


class TaskStateHistorySerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = TaskStateHistory
        fields = [
            "id",
            "from_status",
            "to_status",
            "actor",
            "actor_name",
            "actor_role",
            "reason",
            "metadata",
            "created_at",
        ]

    def get_actor_name(self, obj: TaskStateHistory) -> str | None:
        return obj.actor.name if obj.actor_id else None


class TaskOfferSerializer(serializers.ModelSerializer):
    amount_egp = serializers.SerializerMethodField()
    executor_name = serializers.SerializerMethodField()
    executor_rating = serializers.SerializerMethodField()

    class Meta:
        model = TaskOffer
        fields = [
            "id",
            "executor",
            "executor_name",
            "executor_rating",
            "amount_piasters",
            "amount_egp",
            "eta_minutes",
            "message",
            "status",
            "created_at",
        ]

    def get_amount_egp(self, obj: TaskOffer) -> str:
        return format_egp(obj.amount_piasters)

    def get_executor_name(self, obj: TaskOffer) -> str | None:
        return obj.executor.name if obj.executor_id else None

    def get_executor_rating(self, obj: TaskOffer) -> dict:
        """The executor's standing, so the chosen-executor card can show it.

        The view attaches one summary for the whole page, so this never runs a
        query per row.
        """
        summaries = self.context.get("rating_summaries") or {}
        average, count = summaries.get(obj.executor_id, (0.0, 0))
        return {"average": average, "count": count}


class TaskCreateSerializer(serializers.Serializer):
    category = serializers.IntegerField()
    title = serializers.CharField(max_length=200)
    #: The cap is the same one the update path uses, so a description cannot be
    #: longer on the way in than on the way out. A 50,000-character body was
    #: reaching the database and tying up the worker.
    description = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=2000
    )
    delivery_notes = serializers.CharField(
        required=False, allow_blank=True, default="", max_length=500
    )
    category_data = serializers.JSONField(required=False, default=dict)
    pickup_address = serializers.CharField(max_length=300)
    #: Required: a task with no destination cannot be priced on distance and
    #: tells the executor nothing about where he is going.
    destination_address = serializers.CharField(max_length=300)
    pickup_lat = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True, default=None
    )
    pickup_lng = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True, default=None
    )
    destination_lat = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True, default=None
    )
    destination_lng = serializers.DecimalField(
        max_digits=9, decimal_places=6, required=False, allow_null=True, default=None
    )
    #: The name the map gave the place, when it has one. Optional: a pin on a
    #: plain street has no name, and the address is then the whole answer.
    pickup_place_name = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default=""
    )
    destination_place_name = serializers.CharField(
        max_length=200, required=False, allow_blank=True, default=""
    )
    #: Required: the suggested price and the weight band both hang off it.
    weight_kg = serializers.DecimalField(max_digits=6, decimal_places=2, required=True)
    size_class = serializers.ChoiceField(choices=["SMALL", "MEDIUM", "LARGE"], required=False, default="SMALL")
    scheduled_at = serializers.DateTimeField(required=False, allow_null=True, default=None)
    budget_egp = serializers.DecimalField(max_digits=9, decimal_places=2)
    approved_purchase_amount_egp = serializers.DecimalField(
        max_digits=9, decimal_places=2, required=False, default="0.00"
    )


DEMO_PHONE_PREFIX = getattr(settings, "DEMO_PHONE_PREFIX", "+2010000000")


def is_demo_owner(task) -> bool:
    """True when the task belongs to one of the reserved demo accounts."""
    phone = getattr(getattr(task, "customer", None), "phone", "") or ""
    return phone.startswith(DEMO_PHONE_PREFIX)


class TaskListSerializer(serializers.ModelSerializer):
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    category_name_ar = serializers.CharField(source="category.name_ar", read_only=True)
    budget_egp = serializers.SerializerMethodField()
    order_value_egp = serializers.SerializerMethodField()
    customer_name = serializers.SerializerMethodField()
    agreed_amount_piasters = serializers.SerializerMethodField()
    #: Demo data is data created by one of the reserved demo accounts, not a
    #: string scattered through the text: the flag follows the owner, so every
    #: screen can label it and one query can find all of it.
    is_demo = serializers.SerializerMethodField()
    #: The exact addresses and coordinates belong to the two people on the task
    #: and to staff. Everybody else gets the area the map can show, which is the
    #: place's own name and a coordinate rounded to about a kilometre - never
    #: the door.
    pickup_address = serializers.SerializerMethodField()
    destination_address = serializers.SerializerMethodField()
    pickup_lat = serializers.SerializerMethodField()
    pickup_lng = serializers.SerializerMethodField()
    destination_lat = serializers.SerializerMethodField()
    destination_lng = serializers.SerializerMethodField()
    location_is_approximate = serializers.SerializerMethodField()

    class Meta:
        model = Task
        fields = [
            "id",
            "title",
            "status",
            "category",
            "category_slug",
            "category_name_ar",
            "customer",
            "customer_name",
            "is_demo",
            "budget_piasters",
            "budget_egp",
            "order_value_piasters",
            "order_value_egp",
            "agreed_amount_piasters",
            "pickup_address",
            "pickup_lat",
            "pickup_lng",
            "destination_address",
            "destination_lat",
            "destination_lng",
            "pickup_place_name",
            "destination_place_name",
            "location_is_approximate",
            "scheduled_at",
            "weight_kg",
            "weight_class",
            "size_class",
            "is_custom_request",
            "created_at",
        ]

    def get_customer_name(self, obj: Task) -> str:
        """A poster's name is not public.

        The map and the list show what the task is, what it pays and where it
        is; who posted it is only for the customer themselves, staff, and the
        executor who has been accepted for it. Publishing the name would expose
        people on a public map and hand anyone a way around the platform.
        """
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not getattr(user, "is_authenticated", False):
            return ""
        if user.id == obj.customer_id or getattr(user, "role", "") == "STAFF":
            return obj.customer.name
        accepted = getattr(obj, "accepted_offer", None)
        if accepted is not None and getattr(accepted, "executor_id", None) == user.id:
            return obj.customer.name
        return ""

    def get_is_demo(self, obj: Task) -> bool:
        return is_demo_owner(obj)

    def get_agreed_amount_piasters(self, obj: Task) -> int | None:
        """What the customer and the executor actually agreed, once they have.

        The budget is what he asked to pay; this is what the trip costs. A list
        row that showed only the budget would disagree with the task page.
        """
        offer = obj.accepted_offer
        return offer.amount_piasters if offer is not None else None

    def get_budget_egp(self, obj: Task) -> str:
        return format_egp(obj.budget_piasters)

    def get_order_value_egp(self, obj: Task) -> str:
        return format_egp(obj.order_value_piasters)


    # --- where the task is, for this viewer ---------------------------------
    def _viewer(self):
        request = self.context.get("request")
        return getattr(request, "user", None)

    def get_pickup_address(self, obj) -> str:
        return location_visibility(self._viewer(), obj)["pickup_address"]

    def get_destination_address(self, obj) -> str:
        return location_visibility(self._viewer(), obj)["destination_address"]

    def get_pickup_lat(self, obj):
        return location_visibility(self._viewer(), obj)["pickup_lat"]

    def get_pickup_lng(self, obj):
        return location_visibility(self._viewer(), obj)["pickup_lng"]

    def get_destination_lat(self, obj):
        return location_visibility(self._viewer(), obj)["destination_lat"]

    def get_destination_lng(self, obj):
        return location_visibility(self._viewer(), obj)["destination_lng"]

    def get_location_is_approximate(self, obj) -> bool:
        return location_visibility(self._viewer(), obj)["location_is_approximate"]


class TaskDetailSerializer(TaskListSerializer):
    state_history = TaskStateHistorySerializer(many=True, read_only=True)
    confirm_deadline = serializers.SerializerMethodField()
    #: Offers on the task page follow the same rule as the offers endpoint: the
    #: customer and staff see every offer, an executor sees his own and nothing
    #: else, and a stranger sees none. Embedding the list for everybody broke
    #: blind bidding.
    offers = serializers.SerializerMethodField()
    category_data_spec = serializers.JSONField(source="category.required_fields", read_only=True)
    #: See get_delivery_notes: the customer's door instructions are not part of
    #: what a browsing executor gets to read.
    delivery_notes = serializers.SerializerMethodField()

    class Meta(TaskListSerializer.Meta):
        fields = TaskListSerializer.Meta.fields + [
            "description",
            "delivery_notes",
            "category_data",
            "category_data_spec",
            "approved_purchase_amount_piasters",
            "commission_rate_bps",
            "commission_piasters",
            "service_fee_piasters",
            "currency",
            "fraud_review_origin",
            "accepted_offer",
            "published_at",
            "unreachable_flagged_at",
            "confirm_deadline",
            "updated_at",
            "state_history",
            "offers",
        ]


    def get_delivery_notes(self, obj) -> str:
        """The door instructions belong to the two people on the task.

        A published task is readable by every executor who might take it, and
        the notes are what the customer writes about the gate, the floor and
        which bell to ring. Masking the address while publishing that paragraph
        hid the street and handed out the flat.
        """
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not getattr(user, "is_authenticated", False):
            return ""
        if user.pk == obj.customer_id or getattr(user, "role", "") == "STAFF":
            return obj.delivery_notes or ""
        accepted = getattr(obj, "accepted_offer", None)
        if accepted is not None and getattr(accepted, "executor_id", None) == user.pk:
            return obj.delivery_notes or ""
        return ""

    def get_offers(self, obj) -> list:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is None or not getattr(user, "is_authenticated", False):
            return []
        if user.pk == obj.customer_id or getattr(user, "role", "") == "STAFF":
            return TaskOfferSerializer(obj.offers.all(), many=True).data
        mine = [offer for offer in obj.offers.all() if offer.executor_id == user.pk]
        return TaskOfferSerializer(mine, many=True).data

    def get_confirm_deadline(self, obj) -> str | None:
        """When the customer's window to confirm the delivery runs out."""
        from apps.marketplace.state_service import delivery_confirm_deadline

        deadline = delivery_confirm_deadline(obj)
        return deadline.isoformat() if deadline else None


class TransitionSerializer(serializers.Serializer):
    to_status = serializers.ChoiceField(choices=TaskStatus.choices)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")
    #: Required when the move is a hand-over: PICKED_UP and DELIVERED.
    code = serializers.CharField(required=False, allow_blank=True, max_length=12, default="")


class EvidenceCreateSerializer(serializers.Serializer):
    kind = serializers.ChoiceField(choices=EvidenceKind.choices)
    file_reference = serializers.CharField(max_length=500)
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")


class TaskEvidenceSerializer(serializers.ModelSerializer):
    uploaded_by_name = serializers.SerializerMethodField()

    class Meta:
        model = TaskEvidence
        fields = ["id", "kind", "file_reference", "note", "uploaded_by", "uploaded_by_name", "created_at"]

    def get_uploaded_by_name(self, obj) -> str | None:
        return obj.uploaded_by.name if obj.uploaded_by_id else None


class AcceptSerializer(serializers.Serializer):
    message = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")


class OfferCreateSerializer(serializers.Serializer):
    """What an executor sends to offer on a task."""

    amount_egp = serializers.DecimalField(max_digits=9, decimal_places=2)
    eta_minutes = serializers.IntegerField(required=False, allow_null=True, min_value=1, max_value=10080)
    message = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")


class RankedOfferSerializer(serializers.Serializer):
    """One offer as the customer sees it: the facts plus why it ranks there."""

    id = serializers.IntegerField()
    executor = serializers.IntegerField()
    executor_name = serializers.CharField()
    amount_piasters = serializers.IntegerField()
    amount_egp = serializers.CharField()
    eta_minutes = serializers.IntegerField(allow_null=True)
    message = serializers.CharField()
    status = serializers.CharField()
    created_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField(allow_null=True)
    score = serializers.FloatField()
    factors = serializers.DictField(child=serializers.FloatField())
    executor_rating = serializers.DictField()
    executor_history = serializers.DictField()
    rank = serializers.IntegerField()

    @staticmethod
    def from_ranked(ranked, position: int) -> dict:
        offer = ranked.offer
        return {
            "id": offer.pk,
            "executor": offer.executor_id,
            "executor_name": offer.executor.name if offer.executor_id else "",
            "amount_piasters": offer.amount_piasters,
            "amount_egp": format_egp(offer.amount_piasters),
            "eta_minutes": offer.eta_minutes,
            "message": offer.message,
            "status": offer.status,
            "created_at": offer.created_at,
            "expires_at": offer.expires_at,
            "score": round(ranked.score, 4),
            "factors": ranked.factors,
            "executor_rating": {
                "average": ranked.history.rating_average,
                "count": ranked.history.rating_count,
            },
            "executor_history": {
                "completed": ranked.history.completed,
                "cancelled": ranked.history.cancelled,
                "is_new": ranked.history.is_new,
            },
            "rank": position,
        }


class DisputeSerializer(serializers.ModelSerializer):
    opened_by_name = serializers.SerializerMethodField()
    resolved_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Dispute
        fields = [
            "id",
            "task",
            "opened_by",
            "opened_by_name",
            "category",
            "description",
            "status",
            "resolution",
            "resolved_by_name",
            "resolved_at",
            "created_at",
        ]

    def get_opened_by_name(self, obj: Dispute) -> str | None:
        return obj.opened_by.name if obj.opened_by_id else None

    def get_resolved_by_name(self, obj: Dispute) -> str | None:
        return obj.resolved_by.name if obj.resolved_by_id else None


class DisputeCreateSerializer(serializers.Serializer):
    category = serializers.ChoiceField(choices=DisputeCategory.choices)
    details = serializers.CharField()


class DisputeResolveSerializer(serializers.Serializer):
    outcome = serializers.ChoiceField(choices=["COMPLETED", "CANCELLED"])
    note = serializers.CharField()


class TaskRatingSerializer(serializers.ModelSerializer):
    rater_name = serializers.SerializerMethodField()
    ratee_name = serializers.SerializerMethodField()

    class Meta:
        model = TaskRating
        fields = ["id", "task", "rater", "rater_name", "ratee", "ratee_name", "score", "comment", "created_at"]

    def get_rater_name(self, obj: TaskRating) -> str | None:
        return obj.rater.name if obj.rater_id else None

    def get_ratee_name(self, obj: TaskRating) -> str | None:
        return obj.ratee.name if obj.ratee_id else None


class RatingCreateSerializer(serializers.Serializer):
    score = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(required=False, allow_blank=True, default="")


class LocationPingSerializer(serializers.Serializer):
    lat = serializers.DecimalField(max_digits=9, decimal_places=6)
    lng = serializers.DecimalField(max_digits=9, decimal_places=6)
    accuracy_m = serializers.IntegerField(required=False, allow_null=True, min_value=0)


class TaskMessageSerializer(serializers.ModelSerializer):
    """One message, with who wrote it and whether it was me."""

    sender_name = serializers.CharField(source="sender.name", read_only=True)
    sender_role = serializers.CharField(source="sender.role", read_only=True)
    mine = serializers.SerializerMethodField()

    class Meta:
        model = TaskMessage
        fields = ["id", "task", "sender", "sender_name", "sender_role", "body", "created_at", "mine"]
        read_only_fields = fields

    def get_mine(self, obj) -> bool:
        request = self.context.get("request")
        return bool(request and request.user.pk == obj.sender_id)


class TaskMessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=1000, allow_blank=False, trim_whitespace=True)


class TaskUpdateSerializer(serializers.Serializer):
    """The parts of a task a customer can still change before anyone commits."""

    title = serializers.CharField(required=False, max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    delivery_notes = serializers.CharField(required=False, allow_blank=True, max_length=500)
    pickup_address = serializers.CharField(required=False, max_length=300)
    destination_address = serializers.CharField(required=False, allow_blank=False, max_length=300)
    pickup_lat = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    pickup_lng = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    destination_lat = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    destination_lng = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    pickup_place_name = serializers.CharField(required=False, allow_blank=True, max_length=200)
    destination_place_name = serializers.CharField(required=False, allow_blank=True, max_length=200)
    scheduled_at = serializers.DateTimeField(required=False, allow_null=True)
    weight_kg = serializers.DecimalField(max_digits=6, decimal_places=2, required=False)
    size_class = serializers.ChoiceField(choices=["SMALL", "MEDIUM", "LARGE"], required=False)
    budget_egp = serializers.DecimalField(max_digits=9, decimal_places=2, required=False)
    approved_purchase_amount_egp = serializers.DecimalField(
        max_digits=9, decimal_places=2, required=False
    )
    category_data = serializers.JSONField(required=False)


class ReleaseSerializer(serializers.Serializer):
    """Why the executor is handing the errand back."""

    reason = serializers.CharField(min_length=10, max_length=500)
