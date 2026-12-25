"""Task application services."""

from __future__ import annotations

from decimal import Decimal
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import Q

from apps.catalog.models import Category
from apps.catalog.validators import validate_category_data
from apps.marketplace.contact_guard import assert_no_contact_details
from apps.marketplace.models import Task, TaskOffer, TaskStateHistory
from apps.marketplace.state_service import apply_transition, apply_transition_locked
from core.exceptions import (
    BusinessRuleViolation,
    InvalidTransition,
    NotFound,
    OrderValueExceeded,
    ValidationFailed,
)
from core.money import (
    MoneyError,
    compute_commission_piasters,
    compute_order_value_piasters,
    egp_to_piasters,
)
from core.permissions import require_role
from core.statuses import OfferStatus, TaskStatus, UserRole, VerificationStatus

EXECUTOR_VISIBLE_STATUSES = (TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS)


def _money(value: Any, field: str) -> int:
    try:
        return egp_to_piasters(value)
    except MoneyError as exc:
        raise ValidationFailed(str(exc), details={"field": field}) from exc


def _require_verified(user, what: str) -> None:
    if user.verification_status != VerificationStatus.VERIFIED:
        raise BusinessRuleViolation(
            f"Verify your phone number before you {what}.",
            code="phone_not_verified",
            details={"verification_status": user.verification_status},
        )


@transaction.atomic
def create_task(
    *,
    customer,
    category_id: int,
    title: str,
    description: str = "",
    category_data: Any = None,
    pickup_address: str,
    destination_address: str = "",
    pickup_lat: Decimal | None = None,
    pickup_lng: Decimal | None = None,
    destination_lat: Decimal | None = None,
    destination_lng: Decimal | None = None,
    scheduled_at=None,
    budget_egp: Any,
    approved_purchase_amount_egp: Any = Decimal("0.00"),
) -> Task:
    """Create a task in CREATED status after every business rule passes."""
    require_role(customer, UserRole.CUSTOMER)
    _require_verified(customer, "can publish a task")

    category = Category.objects.filter(pk=category_id, is_active=True).first()
    if category is None:
        raise ValidationFailed(
            "Choose an active service category.", details={"field": "category"}
        )

    cleaned_title = (title or "").strip()
    if len(cleaned_title) < 3:
        raise ValidationFailed("Give the task a title.", details={"field": "title"})

    cleaned_pickup = (pickup_address or "").strip()
    if not cleaned_pickup:
        raise ValidationFailed("A pickup address is required.", details={"field": "pickup_address"})

    cleaned_category_data = validate_category_data(category.required_fields, category_data)

    cleaned_description = (description or "").strip()
    cleaned_destination = (destination_address or "").strip()
    # Nothing that lets a deal leave the platform: no phone numbers, emails or
    # handles in any free-text field the customer controls.
    assert_no_contact_details(
        [
            ("title", cleaned_title),
            ("description", cleaned_description),
            ("pickup_address", cleaned_pickup),
            ("destination_address", cleaned_destination),
            *[(f"category_data.{key}", value) for key, value in cleaned_category_data.items()],
        ]
    )

    budget_piasters = _money(budget_egp, "budget_egp")
    if budget_piasters <= 0:
        raise ValidationFailed(
            "The budget must be greater than zero.", details={"field": "budget_egp"}
        )

    approved_purchase_piasters = _money(
        approved_purchase_amount_egp or Decimal("0.00"), "approved_purchase_amount_egp"
    )

    commission_rate_bps = settings.COMMISSION_RATE_BPS
    commission_piasters = compute_commission_piasters(budget_piasters, commission_rate_bps)
    service_fee_piasters = settings.SERVICE_FEE_PIASTERS

    order_value_piasters = compute_order_value_piasters(
        budget_piasters=budget_piasters,
        approved_purchase_amount_piasters=approved_purchase_piasters,
        commission_piasters=commission_piasters,
        service_fee_piasters=service_fee_piasters,
    )
    limit = settings.MAX_ORDER_VALUE_PIASTERS
    if order_value_piasters > limit:
        raise OrderValueExceeded(
            "The task's total value exceeds the platform limit of "
            f"{limit // 100:,} EGP.",
            details={
                "limit_piasters": limit,
                "order_value_piasters": order_value_piasters,
                "components": {
                    "budget_piasters": budget_piasters,
                    "approved_purchase_amount_piasters": approved_purchase_piasters,
                    "commission_piasters": commission_piasters,
                    "service_fee_piasters": service_fee_piasters,
                },
            },
        )

    task = Task.objects.create(
        customer=customer,
        category=category,
        title=cleaned_title,
        description=cleaned_description,
        category_data=cleaned_category_data,
        status=TaskStatus.CREATED,
        pickup_address=cleaned_pickup,
        pickup_lat=pickup_lat,
        pickup_lng=pickup_lng,
        destination_address=cleaned_destination,
        destination_lat=destination_lat,
        destination_lng=destination_lng,
        scheduled_at=scheduled_at,
        budget_piasters=budget_piasters,
        approved_purchase_amount_piasters=approved_purchase_piasters,
        commission_rate_bps=commission_rate_bps,
        commission_piasters=commission_piasters,
        service_fee_piasters=service_fee_piasters,
        order_value_piasters=order_value_piasters,
        currency=settings.EGP,
    )
    TaskStateHistory.objects.create(
        task=task,
        from_status="",
        to_status=TaskStatus.CREATED,
        actor=customer,
        actor_role=customer.role,
        reason="Task created",
    )
    return task


def publish_task(*, task_id: int, customer) -> Task:
    return apply_transition(
        task_id=task_id,
        to_status=TaskStatus.PUBLISHED,
        actor=customer,
        reason="Customer published the task",
    )


@transaction.atomic
def accept_task(*, task_id: int, executor, message: str = "") -> Task:
    """An executor accepts a published task.

    Stage 1 has no separate offer window, so acceptance walks the legal path
    PUBLISHED -> RECEIVING_OFFERS -> OFFER_SELECTED -> ACCEPTED, writing a
    history row for each step. The task row is locked for the whole transaction,
    so two executors cannot both accept.
    """
    require_role(executor, UserRole.EXECUTOR)
    _require_verified(executor, "can accept a task")
    assert_no_contact_details([("message", message)])

    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")

    if task.status not in EXECUTOR_VISIBLE_STATUSES:
        raise InvalidTransition(
            f"A task in {task.status} cannot be accepted.",
            details={"from": task.status, "allowed": list(EXECUTOR_VISIBLE_STATUSES)},
        )
    if task.customer_id == executor.id:
        raise BusinessRuleViolation("You cannot accept your own task.")

    if task.status == TaskStatus.PUBLISHED:
        apply_transition_locked(
            task,
            TaskStatus.RECEIVING_OFFERS,
            actor=None,
            reason="Offers opened",
            system=True,
        )

    offer, created = TaskOffer.objects.get_or_create(
        task=task,
        executor=executor,
        defaults={
            "amount_piasters": task.budget_piasters,
            "message": message or "",
            "status": OfferStatus.ACCEPTED,
        },
    )
    if not created:
        offer.status = OfferStatus.ACCEPTED
        offer.message = message or offer.message
        offer.save(update_fields=["status", "message", "updated_at"])

    apply_transition_locked(
        task, TaskStatus.OFFER_SELECTED, actor=None, reason="Offer selected", system=True
    )
    task.accepted_offer = offer
    task.save(update_fields=["accepted_offer", "updated_at"])

    apply_transition_locked(
        task,
        TaskStatus.ACCEPTED,
        actor=executor,
        reason="Executor accepted the task",
        metadata={"offer_id": offer.pk},
    )
    task.refresh_from_db()
    return task


def visible_tasks_for(user):
    """Tasks *user* may see, as a queryset."""
    if user.role == UserRole.STAFF:
        return Task.objects.all()
    if user.role == UserRole.CUSTOMER:
        return Task.objects.filter(customer=user)
    if user.role == UserRole.EXECUTOR:
        return Task.objects.filter(
            Q(status__in=EXECUTOR_VISIBLE_STATUSES) | Q(accepted_offer__executor=user)
        )
    return Task.objects.none()


def can_view_task(user, task: Task) -> bool:
    if user.role == UserRole.STAFF:
        return True
    if user.role == UserRole.CUSTOMER:
        return task.customer_id == user.id
    if user.role == UserRole.EXECUTOR:
        if task.status in EXECUTOR_VISIBLE_STATUSES:
            return True
        return task.accepted_offer is not None and task.accepted_offer.executor_id == user.id
    return False


def task_snapshot(task: Task) -> dict:
    """A compact, audit-safe snapshot of a task's state."""
    return {
        "id": task.pk,
        "status": task.status,
        "category_id": task.category_id,
        "customer_id": task.customer_id,
        "budget_piasters": task.budget_piasters,
        "order_value_piasters": task.order_value_piasters,
        "accepted_offer_id": task.accepted_offer_id,
        "fraud_review_origin": task.fraud_review_origin or None,
        "intervention_origin": task.intervention_origin or None,
        "updated_at": task.updated_at.isoformat() if task.updated_at else None,
    }
