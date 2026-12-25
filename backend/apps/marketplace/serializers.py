from __future__ import annotations

from rest_framework import serializers

from apps.marketplace.models import Task, TaskOffer, TaskStateHistory
from core.money import format_egp
from core.statuses import TaskStatus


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

    class Meta:
        model = TaskOffer
        fields = [
            "id",
            "executor",
            "executor_name",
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


class TaskCreateSerializer(serializers.Serializer):
    category = serializers.IntegerField()
    title = serializers.CharField(max_length=200)
    description = serializers.CharField(required=False, allow_blank=True, default="")
    category_data = serializers.JSONField(required=False, default=dict)
    pickup_address = serializers.CharField(max_length=300)
    destination_address = serializers.CharField(
        max_length=300, required=False, allow_blank=True, default=""
    )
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
    scheduled_at = serializers.DateTimeField(required=False, allow_null=True, default=None)
    budget_egp = serializers.DecimalField(max_digits=9, decimal_places=2)
    approved_purchase_amount_egp = serializers.DecimalField(
        max_digits=9, decimal_places=2, required=False, default="0.00"
    )


class TaskListSerializer(serializers.ModelSerializer):
    category_slug = serializers.CharField(source="category.slug", read_only=True)
    category_name_ar = serializers.CharField(source="category.name_ar", read_only=True)
    budget_egp = serializers.SerializerMethodField()
    order_value_egp = serializers.SerializerMethodField()
    customer_name = serializers.CharField(source="customer.name", read_only=True)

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
            "budget_piasters",
            "budget_egp",
            "order_value_piasters",
            "order_value_egp",
            "pickup_address",
            "pickup_lat",
            "pickup_lng",
            "destination_address",
            "destination_lat",
            "destination_lng",
            "scheduled_at",
            "created_at",
        ]

    def get_budget_egp(self, obj: Task) -> str:
        return format_egp(obj.budget_piasters)

    def get_order_value_egp(self, obj: Task) -> str:
        return format_egp(obj.order_value_piasters)


class TaskDetailSerializer(TaskListSerializer):
    state_history = TaskStateHistorySerializer(many=True, read_only=True)
    offers = TaskOfferSerializer(many=True, read_only=True)
    category_data_spec = serializers.JSONField(source="category.required_fields", read_only=True)

    class Meta(TaskListSerializer.Meta):
        fields = TaskListSerializer.Meta.fields + [
            "description",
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
            "updated_at",
            "state_history",
            "offers",
        ]


class TransitionSerializer(serializers.Serializer):
    to_status = serializers.ChoiceField(choices=TaskStatus.choices)
    reason = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")


class AcceptSerializer(serializers.Serializer):
    message = serializers.CharField(required=False, allow_blank=True, max_length=1000, default="")
