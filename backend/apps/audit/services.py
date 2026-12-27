"""Audit recording and staff intervention."""

from __future__ import annotations

from typing import Any

from django.db import transaction

from apps.audit.models import AuditLog
from apps.marketplace.models import Task
from apps.marketplace.services import task_snapshot
from apps.marketplace.state_service import apply_transition_locked
from core.exceptions import NotFound, ValidationFailed
from core.permissions import require_role
from core.statuses import TaskStatus, UserRole

INTERVENTION_TARGETS = {
    TaskStatus.INTERVENTION_REQUIRED,
    TaskStatus.FRAUD_REVIEW,
    TaskStatus.EXPIRED,
    #: Closing it, for a task that is stuck in a state nobody can leave - a
    #: dispute with no dispute row, a delivery nobody completed. The transition
    #: table still decides whether the move is legal; this only gives staff the
    #: two outcomes a person actually needs, with a reason on the record.
    TaskStatus.COMPLETED,
    TaskStatus.CANCELLED,
}
MIN_INTERVENTION_REASON_LENGTH = 10


def _client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def record_audit(
    *,
    actor,
    action: str,
    entity_type: str,
    entity_id: str = "",
    before_state: dict[str, Any] | None = None,
    after_state: dict[str, Any] | None = None,
    reason: str = "",
    request=None,
) -> AuditLog:
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "pk", None) else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        before_state=before_state,
        after_state=after_state,
        reason=reason or "",
        ip_address=_client_ip(request),
        request_id=getattr(request, "request_id", "") if request is not None else "",
    )


@transaction.atomic
def intervene_on_task(
    *,
    staff,
    task_id: int,
    reason: str,
    target_status: str = TaskStatus.INTERVENTION_REQUIRED,
    request=None,
) -> Task:
    """Move a task into an exceptional state, with audit and history rows.

    Both the ``AuditLog`` row and the ``TaskStateHistory`` row are written in
    the same transaction: if either fails, neither is kept.
    """
    require_role(staff, UserRole.STAFF)

    cleaned_reason = (reason or "").strip()
    if len(cleaned_reason) < MIN_INTERVENTION_REASON_LENGTH:
        raise ValidationFailed(
            "A reason of at least "
            f"{MIN_INTERVENTION_REASON_LENGTH} characters is required for a staff intervention.",
            details={"field": "reason"},
        )
    if target_status not in INTERVENTION_TARGETS:
        raise ValidationFailed(
            "Staff intervention can move a task to INTERVENTION_REQUIRED, FRAUD_REVIEW or EXPIRED.",
            details={"field": "target_status", "allowed": sorted(INTERVENTION_TARGETS)},
        )

    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")

    before = task_snapshot(task)
    apply_transition_locked(
        task,
        target_status,
        actor=staff,
        reason=cleaned_reason,
        metadata={"source": "staff_intervention", "staff_id": staff.pk},
    )
    task.refresh_from_db()
    after = task_snapshot(task)

    record_audit(
        actor=staff,
        action="task.intervene",
        entity_type="Task",
        entity_id=str(task.pk),
        before_state=before,
        after_state=after,
        reason=cleaned_reason,
        request=request,
    )
    return task
