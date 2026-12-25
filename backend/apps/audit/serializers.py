from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.marketplace.serializers import TaskDetailSerializer, TaskListSerializer
from core.statuses import TaskStatus


class AdminUserSerializer(serializers.ModelSerializer):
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
