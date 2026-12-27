from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.marketplace.serializers import TaskDetailSerializer, TaskListSerializer
from apps.trust.models import Dispute
from core.statuses import TaskStatus


class AdminUserSerializer(serializers.ModelSerializer):
    #: Whether the number itself was proved. Separate from the account's
    #: verification: today a code goes to the email, so an account can be
    #: verified with a number nobody has ever confirmed.
    is_phone_verified = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "phone",
            "name",
            "role",
            "staff_role",
            "verification_status",
            "phone_verified_at",
            "is_phone_verified",
            "risk_score",
            "is_active",
            "created_at",
        ]


class AdminTaskListSerializer(TaskListSerializer):
    class Meta(TaskListSerializer.Meta):
        fields = TaskListSerializer.Meta.fields + ["fraud_review_origin"]


class AdminTaskDetailSerializer(TaskDetailSerializer):
    class Meta(TaskDetailSerializer.Meta):
        fields = TaskDetailSerializer.Meta.fields + ["fraud_review_origin"]


class InterventionSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=1000)
    target_status = serializers.ChoiceField(
        choices=[
            TaskStatus.INTERVENTION_REQUIRED,
            TaskStatus.FRAUD_REVIEW,
            TaskStatus.EXPIRED,
            TaskStatus.COMPLETED,
            TaskStatus.CANCELLED,
        ],
        default=TaskStatus.INTERVENTION_REQUIRED,
        required=False,
    )


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.name", read_only=True, default=None)

    class Meta:
        model = AuditLog
        fields = [
            "id",
            "actor",
            "actor_name",
            "action",
            "entity_type",
            "entity_id",
            "before_state",
            "after_state",
            "reason",
            "created_at",
        ]


class AdminDisputeSerializer(serializers.ModelSerializer):
    """One dispute as the staff console reads it."""

    task_title = serializers.CharField(source="task.title", read_only=True)
    task_status = serializers.CharField(source="task.status", read_only=True)
    opened_by_name = serializers.SerializerMethodField()
    opened_by_phone = serializers.SerializerMethodField()

    class Meta:
        model = Dispute
        fields = [
            "id",
            "task",
            "task_title",
            "task_status",
            "opened_by",
            "opened_by_name",
            "opened_by_phone",
            "category",
            "description",
            "status",
            "resolution",
            "resolved_at",
            "created_at",
        ]

    def get_opened_by_name(self, obj) -> str | None:
        return obj.opened_by.name if obj.opened_by_id else None

    def get_opened_by_phone(self, obj) -> str | None:
        return obj.opened_by.phone if obj.opened_by_id else None
