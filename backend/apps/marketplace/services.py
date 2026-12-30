"""Task application services."""

from __future__ import annotations

import hashlib
import hmac
import secrets
from decimal import Decimal, InvalidOperation
from datetime import timedelta
from typing import Any

from django.conf import settings
from django.db import transaction
from django.contrib.auth.hashers import check_password, make_password
from django.db.models import Avg, Count, F, Q
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Category
from apps.catalog.validators import validate_category_data
from apps.marketplace.contact_guard import assert_no_contact_details
from apps.marketplace.models import (
    Task,
    TaskCode,
    TaskEvidence,
    TaskLocationPing,
    TaskOffer,
    TaskRating,
    TaskStateHistory,
    code_from_nonce,
)
from apps.trust.models import Dispute
from apps.marketplace.offers import (
    ExecutorHistory,
    RankedOffer,
    assert_eta_allowed,
    assert_offer_amount_allowed,
    assert_offer_window_open,
    rank_offers,
)
from apps.marketplace.state_service import (
    MIN_CANCEL_REASON,
    apply_transition,
    apply_transition_locked,
    assert_actor_may_reach,
)
from apps.notifications.models import NotificationKind
from apps.notifications.services import (
    notify,
    notify_new_offer,
    notify_offer_selected,
)
from core import state_machine
from core.exceptions import (
    BusinessRuleViolation,
    InvalidTransition,
    NotFound,
    OrderValueExceeded,
    RoleNotAllowed,
    ValidationFailed,
)
from core.money import (
    MoneyError,
    compute_commission_piasters,
    resolved_commission_rate,
    compute_order_value_piasters,
    egp_to_piasters,
)
from core.permissions import require_role, require_staff_device
from core.statuses import (
    CUSTOM_WEIGHT_OVER_KG,
    DisputeCategory,
    DisputeStatus,
    OfferStatus,
    TaskStatus,
    UserRole,
    VerificationStatus,
    weight_class_for,
)

EXECUTOR_VISIBLE_STATUSES = (TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS)


def _clean_place_name(value: Any) -> str:
    """The map's name for a place, as it goes onto a record.

    Whitespace collapsed and cut to the column, and nothing else: this is the
    geocoder's own label for a mosque or a pharmacy, not something the customer
    typed, so it is kept as the map said it. The contact guard does not run over
    it for the same reason - refusing a real place because its OSM name happens
    to contain digits would block a person from publishing a real errand.
    """
    return " ".join(str(value or "").split())[:200]


def _money(value: Any, field: str) -> int:
    try:
        return egp_to_piasters(value)
    except MoneyError as exc:
        raise ValidationFailed(str(exc), details={"field": field}) from exc


def _require_phone(user, what: str) -> None:
    """A phone is needed to post or take a task, not to look around.

    The gate sits here rather than at sign-up so a Google account can browse the
    map first and add a number only when it actually needs one.
    """
    if not getattr(user, "phone", None):
        raise BusinessRuleViolation(
            f"ضيف رقم موبايل لحسابك قبل ما {what}.",
            code="phone_required",
            status_code=422,
            details={"next": "/settings/phone"},
        )


def _require_verified(user, what: str) -> None:
    """A confirmed contact, which today means the email.

    The message used to say "verify your phone number", and the phone cannot be
    proved at all until an SMS provider exists: the code goes to the email. The
    sentence now says what actually happened, so nobody is told to do something
    the product does not offer. The gate itself stays where it is until there is
    a channel to prove a number with.
    """
    if user.verification_status != VerificationStatus.VERIFIED:
        raise BusinessRuleViolation(
            f"أكّد حسابك (كود الإيميل) قبل ما {what}.",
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
    delivery_notes: str = "",
    category_data: Any = None,
    pickup_address: str,
    destination_address: str = "",
    pickup_lat: Decimal | None = None,
    pickup_lng: Decimal | None = None,
    destination_lat: Decimal | None = None,
    destination_lng: Decimal | None = None,
    pickup_place_name: str = "",
    destination_place_name: str = "",
    scheduled_at=None,
    budget_egp: Any,
    approved_purchase_amount_egp: Any = Decimal("0.00"),
    weight_kg=None,
    size_class: str = "SMALL",
) -> Task:
    """Create a task in CREATED status after every business rule passes."""
    require_role(customer, UserRole.CUSTOMER)
    _require_phone(customer, "تنشر طلب")
    _require_verified(customer, "تنشر طلب")

    category = Category.objects.filter(pk=category_id, is_active=True).first()
    if category is None:
        raise ValidationFailed(
            "Choose an active service category.", details={"field": "category"}
        )

    # The owner's weight bands. A weight is required, because the suggestion and
    # the band both hang off it.
    # The API requires a weight (the serializer enforces it). This default only
    # covers internal callers — the seed and the tests — so an old code path
    # cannot create a task whose price was never grounded in anything.
    if weight_kg is None:
        weight_kg = Decimal("3")
    try:
        weight_kg = Decimal(str(weight_kg))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationFailed("اكتب الوزن بالكيلو بالأرقام.", details={"field": "weight_kg"})
    if weight_kg < 0:
        raise ValidationFailed("الوزن مش ممكن يكون بالسالب.", details={"field": "weight_kg"})
    # Above the top band the errand is not refused: it is flagged as a custom
    # request, priced on the weight that was entered, and keeps its category so
    # the category's own questions still make sense.
    is_custom_request = weight_kg > CUSTOM_WEIGHT_OVER_KG

    cleaned_title = (title or "").strip()
    if len(cleaned_title) < 3:
        raise ValidationFailed("Give the task a title.", details={"field": "title"})

    cleaned_pickup = (pickup_address or "").strip()
    if not cleaned_pickup:
        raise ValidationFailed("A pickup address is required.", details={"field": "pickup_address"})

    cleaned_category_data = validate_category_data(category.required_fields, category_data)

    cleaned_description = (description or "").strip()
    cleaned_notes = (delivery_notes or "").strip()
    if len(cleaned_notes) > 500:
        raise ValidationFailed(
            "تعليمات التسليم طويلة أوي. اختصرها في 500 حرف.",
            details={"field": "delivery_notes"},
        )
    cleaned_destination = (destination_address or "").strip()
    #: A task with nowhere to go is not a task: it cannot be priced on distance,
    #: the executor cannot see where he is taking it, and the customer was left
    #: choosing a number with no trip behind it.
    if not cleaned_destination:
        raise ValidationFailed(
            "حدد توصل فين الأول.", details={"field": "destination_address"}
        )
    cleaned_pickup_place = _clean_place_name(pickup_place_name)
    cleaned_destination_place = _clean_place_name(destination_place_name)
    # Nothing that lets a deal leave the platform: no phone numbers, emails or
    # handles in any free-text field the customer controls.
    assert_no_contact_details(
        [
            ("title", cleaned_title),
            ("description", cleaned_description),
            ("delivery_notes", cleaned_notes),
            ("pickup_address", cleaned_pickup),
            ("destination_address", cleaned_destination),
            #: A place name arrives from the client, so it is free text like any
            #: other: a task with a phone number in its place name is a way to
            #: publish a contact detail on the public map.
            ("pickup_place_name", cleaned_pickup_place),
            ("destination_place_name", cleaned_destination_place),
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
        delivery_notes=cleaned_notes,
        category_data=cleaned_category_data,
        status=TaskStatus.CREATED,
        pickup_address=cleaned_pickup,
        pickup_lat=pickup_lat,
        pickup_lng=pickup_lng,
        destination_address=cleaned_destination,
        destination_lat=destination_lat,
        destination_lng=destination_lng,
        pickup_place_name=cleaned_pickup_place,
        destination_place_name=cleaned_destination_place,
        scheduled_at=scheduled_at,
        weight_kg=weight_kg,
        weight_class=weight_class_for(weight_kg),
        size_class=size_class if size_class in {"SMALL", "MEDIUM", "LARGE"} else "SMALL",
        is_custom_request=is_custom_request,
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


@transaction.atomic
def release_task(*, task_id: int, executor, reason: str = "") -> Task:
    """An executor who cannot do the errand puts it back on the table.

    Before this his only move from ACCEPTED was to pretend he had set off, which
    left the customer waiting on somebody who was never coming. The offer is
    withdrawn rather than deleted, so the record shows he took it and handed it
    back, and the task reopens for other offers.
    """
    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    require_role(executor, UserRole.EXECUTOR)
    assert_actor_may_reach(task, executor)

    accepted = task.accepted_offer
    #: Only the executor who is holding this task may ask to hand it back, and
    #: that is answered before the state machine speaks. It used to answer
    #: first, so any account could read a stranger's task one error at a time:
    #: 409 with the status inside, and a message that called somebody else's
    #: task "your errand".
    if accepted is None or accepted.executor_id != executor.pk:
        raise RoleNotAllowed("This task is not assigned to you.")
    if task.status != TaskStatus.ACCEPTED:
        raise InvalidTransition(
            "مشوارك ما بقاش في مرحلة تقدر تسيبه منها.",
            details={"from": task.status},
        )

    reason = (reason or "").strip()
    if len(reason) < MIN_CANCEL_REASON:
        raise ValidationFailed(
            "اكتب سبب في كلمتين، عشان صاحب الطلب يعرف.",
            details={"field": "reason", "min_length": MIN_CANCEL_REASON},
        )

    #: The move is recorded while the offer is still his, then the offer is
    #: withdrawn: the history keeps the name, the task goes back to the market.
    apply_transition_locked(
        task,
        TaskStatus.RECEIVING_OFFERS,
        actor=executor,
        reason=f"المنفّذ ساب المشوار: {reason}",
    )
    accepted.status = OfferStatus.WITHDRAWN
    accepted.save(update_fields=["status", "updated_at"])
    task.accepted_offer = None
    task.save(update_fields=["accepted_offer", "updated_at"])
    notify(
        task.customer,
        NotificationKind.TASK_STATUS_CHANGED,
        {
            "task_id": task.pk,
            "task_title": task.title,
            "status": TaskStatus.RECEIVING_OFFERS,
            "reason": reason,
            "released_by_executor": True,
        },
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
    _require_phone(executor, "تاخد مشوار")
    _require_verified(executor, "تاخد مشوار")
    assert_no_contact_details([("message", message)])

    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")

    #: Who may reach this task is answered before the machine says anything.
    #: The refusal used to carry the status and the whole list of legal moves,
    #: so an id was enough to read a stranger's task one error at a time.
    assert_actor_may_reach(task, executor)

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
    #: The commission is the site's cut of what the executor actually earns, so
    #: it is taken from the amount he agreed to, not from the budget the
    #: customer guessed before anyone bid. Recomputing here is what keeps a
    #: "net after commission" line honest when the two numbers differ.
    #: The rate the task is charged at is written down here, so the page and the
    #: charge cannot disagree about it later.
    rate = resolved_commission_rate(task.commission_rate_bps, settings.COMMISSION_RATE_BPS)
    task.commission_rate_bps = rate
    task.commission_piasters = compute_commission_piasters(offer.amount_piasters, rate)
    task.save(
        update_fields=[
            "accepted_offer",
            "commission_rate_bps",
            "commission_piasters",
            "updated_at",
        ]
    )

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


#: How far a stranger's map pin is from the real place. Two decimals is about a
#: kilometre in Cairo: the neighbourhood, not the building.
APPROXIMATE_LOCATION_DECIMALS = 2


def is_task_participant(user, task: Task) -> bool:
    """The two people on the task, and staff. Nobody else."""
    if user is None or not getattr(user, "is_authenticated", False):
        return False
    if getattr(user, "role", "") == UserRole.STAFF:
        return True
    if task.customer_id == getattr(user, "pk", None):
        return True
    accepted = task.accepted_offer
    return accepted is not None and accepted.executor_id == getattr(user, "pk", None)


def location_visibility(user, task: Task) -> dict:
    """What this viewer may know about where the task actually is.

    A task list used to publish every pickup and destination address with its
    coordinates, unauthenticated, to anybody who asked: somebody's home on an
    open list. The people on the task get the address they need; everyone else
    gets the area, which is what browsing the map needs and nothing more.
    """
    if is_task_participant(user, task):
        return {
            "pickup_address": task.pickup_address,
            "destination_address": task.destination_address,
            "pickup_lat": task.pickup_lat,
            "pickup_lng": task.pickup_lng,
            "destination_lat": task.destination_lat,
            "destination_lng": task.destination_lng,
            "location_is_approximate": False,
        }

    def coarse(value):
        if value is None:
            return None
        return round(float(value), APPROXIMATE_LOCATION_DECIMALS)

    return {
        "pickup_address": task.pickup_place_name or "منطقة قريبة من نقطة الاستلام",
        "destination_address": task.destination_place_name or "منطقة قريبة من التسليم",
        "pickup_lat": coarse(task.pickup_lat),
        "pickup_lng": coarse(task.pickup_lng),
        "destination_lat": coarse(task.destination_lat),
        "destination_lng": coarse(task.destination_lng),
        "location_is_approximate": True,
    }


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


# ---------------------------------------------------------------------------
# Offers (PRD section 7)
# ---------------------------------------------------------------------------


def _offer_expiry(now=None):
    minutes = int(getattr(settings, "OFFER_TTL_MINUTES", 0) or 0)
    if not minutes:
        return None
    return (now or timezone.now()) + timedelta(minutes=minutes)


def expire_stale_offers(task: Task, now=None) -> int:
    """Mark this task's timed-out offers EXPIRED. Returns how many changed."""
    now = now or timezone.now()
    return TaskOffer.objects.filter(
        task=task, status=OfferStatus.PENDING, expires_at__isnull=False, expires_at__lte=now
    ).update(status=OfferStatus.EXPIRED, updated_at=now)


def executor_histories(executor_ids) -> dict[int, ExecutorHistory]:
    """Completed and cancelled work per executor, in two queries."""
    ids = [int(pk) for pk in executor_ids]
    if not ids:
        return {}
    completed = dict(
        Task.objects.filter(accepted_offer__executor_id__in=ids, status=TaskStatus.COMPLETED)
        .values_list("accepted_offer__executor_id")
        .annotate(total=Count("id"))
    )
    #: Only the executor's own cancellations count against him. A customer who
    #: changes his mind used to lower the executor's reliability on every future
    #: offer, because this counted any cancelled task he had been chosen for.
    cancelled = dict(
        TaskStateHistory.objects.filter(
            to_status=TaskStatus.CANCELLED,
            actor_role=UserRole.EXECUTOR,
            task__accepted_offer__executor_id__in=ids,
        )
        .values_list("task__accepted_offer__executor_id")
        .annotate(total=Count("id"))
    )
    ratings = rating_summary(ids)
    histories: dict[int, ExecutorHistory] = {}
    for user in User.objects.filter(pk__in=ids).only(
        "pk", "risk_score", "verification_status"
    ):
        average, count = ratings.get(user.pk, (0.0, 0))
        histories[user.pk] = ExecutorHistory(
            completed=completed.get(user.pk, 0),
            cancelled=cancelled.get(user.pk, 0),
            risk_score=user.risk_score,
            verification_status=user.verification_status,
            rating_average=average,
            rating_count=count,
        )
    return histories


@transaction.atomic
def submit_offer(
    *,
    task_id: int,
    executor,
    amount_egp,
    eta_minutes: int | None = None,
    message: str = "",
) -> TaskOffer:
    """An executor offers to do a published task.

    One row per executor per task, so a second offer replaces the first while it
    is still pending; an offer that was accepted, rejected or expired cannot be
    reopened.
    """
    require_role(executor, UserRole.EXECUTOR)
    _require_phone(executor, "تبعت عرض")
    _require_verified(executor, "تبعت عرض")
    assert_no_contact_details([("message", message)])

    amount_piasters = _money(amount_egp, "amount_egp")
    assert_offer_amount_allowed(amount_piasters)
    assert_eta_allowed(eta_minutes)

    task = Task.objects.select_for_update().filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    if task.customer_id == executor.id:
        raise BusinessRuleViolation(
            "You cannot send an offer on your own task.", code="own_task_offer"
        )
    if task.status not in EXECUTOR_VISIBLE_STATUSES:
        raise InvalidTransition(
            f"A task in {task.status} is not taking offers.",
            code="offer_window_closed",
            details={"from": task.status},
        )
    assert_offer_window_open(task)

    active = TaskOffer.objects.filter(executor=executor, status=OfferStatus.PENDING).exclude(
        task=task
    ).count()
    limit = int(getattr(settings, "OFFER_MAX_ACTIVE_PER_EXECUTOR", 0) or 0)
    if limit and active >= limit:
        raise BusinessRuleViolation(
            "You are already offering on as many tasks as one executor may.",
            code="offer_limit_reached",
            details={"limit": limit},
        )

    offer = TaskOffer.objects.select_for_update().filter(task=task, executor=executor).first()
    if offer is not None and offer.status not in (OfferStatus.PENDING, OfferStatus.WITHDRAWN):
        raise BusinessRuleViolation(
            "This offer is closed and cannot be changed.",
            code="offer_not_reopenable",
            details={"status": offer.status},
        )

    if task.status == TaskStatus.PUBLISHED:
        apply_transition_locked(
            task,
            TaskStatus.RECEIVING_OFFERS,
            actor=None,
            reason="Offers opened",
            system=True,
        )

    fields = {
        "amount_piasters": amount_piasters,
        "eta_minutes": eta_minutes,
        "message": message or "",
        "status": OfferStatus.PENDING,
        "expires_at": _offer_expiry(),
    }
    if offer is None:
        offer = TaskOffer.objects.create(task=task, executor=executor, **fields)
    else:
        for key, value in fields.items():
            setattr(offer, key, value)
        offer.save(update_fields=[*fields, "updated_at"])
    notify_new_offer(task=task, offer=offer)
    return offer


@transaction.atomic
def withdraw_offer(*, offer_id: int, executor) -> TaskOffer:
    offer = TaskOffer.objects.select_for_update().filter(pk=offer_id).first()
    if offer is None:
        raise NotFound("Offer not found.")
    if offer.executor_id != executor.id:
        raise RoleNotAllowed("This offer belongs to another executor.")
    if offer.status != OfferStatus.PENDING:
        raise BusinessRuleViolation(
            "Only a pending offer can be withdrawn.",
            code="offer_not_pending",
            details={"status": offer.status},
        )
    offer.status = OfferStatus.WITHDRAWN
    offer.save(update_fields=["status", "updated_at"])
    return offer


@transaction.atomic
def select_offer(*, offer_id: int, customer) -> Task:
    """The customer picks one offer; the rest close and the task is assigned.

    The task walks RECEIVING_OFFERS -> OFFER_SELECTED -> ACCEPTED in the same
    transaction, which is the path the transition table already defines for a
    chosen offer.
    """
    require_role(customer, UserRole.CUSTOMER)
    offer = TaskOffer.objects.select_for_update().filter(pk=offer_id).first()
    if offer is None:
        raise NotFound("Offer not found.")

    task = Task.objects.select_for_update().filter(pk=offer.task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    if task.customer_id != customer.id:
        raise RoleNotAllowed("This task belongs to another customer.")
    if task.status != TaskStatus.RECEIVING_OFFERS:
        raise InvalidTransition(
            f"A task in {task.status} cannot have an offer selected.",
            details={"from": task.status},
        )

    expire_stale_offers(task)
    offer.refresh_from_db()
    if offer.status != OfferStatus.PENDING:
        raise BusinessRuleViolation(
            "That offer is no longer available.",
            code="offer_not_pending",
            details={"status": offer.status},
        )

    offer.status = OfferStatus.ACCEPTED
    offer.save(update_fields=["status", "updated_at"])
    TaskOffer.objects.filter(task=task, status=OfferStatus.PENDING).exclude(pk=offer.pk).update(
        status=OfferStatus.REJECTED, updated_at=timezone.now()
    )

    task.accepted_offer = offer
    #: The rate the task is charged at is written down when the amount is fixed,
    #: so the page and the charge read the same number. A stored 0 is "not
    #: recorded", never "free".
    rate = resolved_commission_rate(task.commission_rate_bps, settings.COMMISSION_RATE_BPS)
    task.commission_rate_bps = rate
    task.commission_piasters = compute_commission_piasters(offer.amount_piasters, rate)
    task.save(
        update_fields=[
            "accepted_offer",
            "commission_rate_bps",
            "commission_piasters",
            "updated_at",
        ]
    )

    notify_offer_selected(task=task, offer=offer)

    apply_transition_locked(
        task,
        TaskStatus.OFFER_SELECTED,
        actor=customer,
        reason="Customer selected an offer",
        metadata={"offer_id": offer.pk, "amount_piasters": offer.amount_piasters},
    )
    apply_transition_locked(
        task,
        TaskStatus.ACCEPTED,
        actor=customer,
        reason="Selected offer accepted",
        metadata={"offer_id": offer.pk},
    )
    task.refresh_from_db()
    return task


def ranked_offers_for(task: Task) -> list[RankedOffer]:
    """This task's live offers, best first, with the factor breakdown."""
    expire_stale_offers(task)
    offers = list(
        TaskOffer.objects.filter(task=task, status=OfferStatus.PENDING).select_related("executor")
    )
    histories = executor_histories({offer.executor_id for offer in offers})
    return rank_offers(offers, task=task, histories=histories)


# ---------------------------------------------------------------------------
# Hand-over codes (pickup and delivery) and evidence
# ---------------------------------------------------------------------------


def _task_code_ttl_minutes() -> int:
    return int(getattr(settings, "TASK_CODE_TTL_MINUTES", 240) or 240)


def issue_task_code(task: Task, kind: str) -> str:
    """Create a fresh code for *kind* and return the digits.

    Any code already waiting for this kind stops working first, so there is
    only ever one live code. The digits are not stored: they come back from a
    random nonce plus the server key, which lets the customer see the same code
    again on a page reload without the executor's copy going stale.
    """
    TaskCode.objects.filter(task=task, kind=kind, consumed_at__isnull=True).update(
        consumed_at=timezone.now()
    )
    nonce = secrets.token_hex(16)
    code = code_from_nonce(task.pk, kind, nonce)
    TaskCode.objects.create(
        task=task,
        kind=kind,
        nonce=nonce,
        code_hash=make_password(code),
        expires_at=timezone.now() + timedelta(minutes=_task_code_ttl_minutes()),
    )
    return code


def current_task_code(task: Task, kind: str) -> tuple[str, TaskCode]:
    """The live code for this task, issued only if there is not one already."""
    record = live_task_code(task, kind)
    if record is not None and record.is_live and record.digits is not None:
        return record.digits, record
    code = issue_task_code(task, kind)
    record = live_task_code(task, kind)
    assert record is not None
    return code, record


def live_task_code(task: Task, kind: str) -> TaskCode | None:
    return (
        TaskCode.objects.filter(task=task, kind=kind, consumed_at__isnull=True)
        .order_by("-created_at")
        .first()
    )


def verify_task_code(*, task: Task, kind: str, code: str) -> None:
    """Raise unless *code* is the live code for this task and kind."""
    record = live_task_code(task, kind)
    if record is None:
        raise BusinessRuleViolation(
            "No hand-over code is waiting for this task.",
            code="task_code_missing",
            details={"kind": kind},
        )
    if record.expires_at <= timezone.now():
        raise BusinessRuleViolation(
            "That hand-over code has expired.", code="task_code_expired", details={"kind": kind}
        )
    limit = int(getattr(settings, "TASK_CODE_MAX_ATTEMPTS", 5) or 5)
    if record.attempts >= limit:
        raise BusinessRuleViolation(
            "Too many wrong tries on this code.", code="task_code_locked", details={"kind": kind}
        )
    expected = record.digits
    given = (code or "").strip()
    if expected is None:
        matches = check_password(given, record.code_hash)
    else:
        matches = hmac.compare_digest(expected, given)
    if not matches:
        TaskCode.objects.filter(pk=record.pk).update(attempts=F("attempts") + 1)
        raise BusinessRuleViolation(
            "That code is not right.", code="task_code_invalid", details={"kind": kind}
        )
    TaskCode.objects.filter(pk=record.pk).update(consumed_at=timezone.now())


def record_evidence(*, task: Task, uploader, kind: str, file_reference: str, note: str = ""):
    """Attach one piece of evidence to a task.

    Only the two sides of this errand write here: the customer who owns it and
    the executor who was chosen for it. Reading stays open to whoever may see
    the task, staff included. Before this, the check was ``can_view_task``,
    which is true for every executor on every published task, so any stranger
    could put a link of his choosing on somebody else's errand with his own name
    under it - a phishing slot for one API call.
    """
    from apps.marketplace.models import TaskEvidence
    from urllib.parse import urlparse

    accepted = task.accepted_offer
    is_customer = task.customer_id == uploader.pk
    is_assigned = accepted is not None and accepted.executor_id == uploader.pk
    if not (is_customer or is_assigned):
        raise RoleNotAllowed("الحاجات دي بتتضاف من صاحب الطلب أو اللي شايله.")

    if not file_reference or len(file_reference) > 500:
        raise ValidationFailed(
            "Give the evidence a reference of up to 500 characters.",
            details={"field": "file_reference"},
        )
    #: A reference is a link to a picture or a receipt, not a sentence. Only a
    #: web address is accepted, so the field cannot be used to type a message -
    #: least of all a payment instruction - onto another person's task.
    parsed = urlparse(file_reference.strip())
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise ValidationFailed(
            "حط لينك الصورة أو الإيصال (يبدأ بـ http).",
            details={"field": "file_reference"},
        )
    assert_no_contact_details([("note", note), ("file_reference", file_reference)])
    return TaskEvidence.objects.create(
        task=task,
        kind=kind,
        file_reference=file_reference,
        note=note or "",
        uploaded_by=uploader,
    )


# ---------------------------------------------------------------------------
# Disputes (PRD 12)
# ---------------------------------------------------------------------------

MIN_DISPUTE_DETAILS = 15
MAX_DISPUTE_DETAILS = 2000


def task_dispute_people(task: Task) -> list:
    """The two people on a task: the customer and the accepted executor."""
    people = [task.customer]
    accepted = TaskOffer.objects.filter(task=task, status=OfferStatus.ACCEPTED).select_related("executor").first()
    if accepted is not None and accepted.executor_id:
        people.append(accepted.executor)
    return [person for person in people if person is not None]


def open_dispute(*, task_id: int, opener, category: str, details: str) -> Dispute:
    """Raise a dispute on a delivered or completed task.

    The transition table decides whether this task can be disputed at all, and
    it answers before anything else: a task still on the way cannot be
    disputed, and the error says so instead of quietly creating a record.
    """
    details = (details or "").strip()
    if len(details) < MIN_DISPUTE_DETAILS:
        raise ValidationFailed(
            "Say what went wrong in a few more words.",
            details={"field": "details", "min_length": MIN_DISPUTE_DETAILS},
        )
    if len(details) > MAX_DISPUTE_DETAILS:
        raise ValidationFailed(
            "That is longer than we can store.",
            details={"field": "details", "max_length": MAX_DISPUTE_DETAILS},
        )
    if category not in DisputeCategory.values:
        raise ValidationFailed("Pick what went wrong from the list.", details={"field": "category"})

    task = Task.objects.filter(pk=task_id).select_related("customer").first()
    if task is None:
        raise NotFound("Task not found.")
    people = task_dispute_people(task)
    if opener.pk not in {person.pk for person in people}:
        raise RoleNotAllowed("Only the two people on this task can dispute it.")

    existing = Dispute.objects.filter(task=task, status=DisputeStatus.OPEN).first()
    if existing is not None:
        raise BusinessRuleViolation(
            "There is already an open dispute on this task.", code="dispute_already_open"
        )

    state_machine.assert_allowed(task.status, TaskStatus.DISPUTED, task.fraud_review_origin, None)

    with transaction.atomic():
        dispute = Dispute.objects.create(
            task=task, opened_by=opener, category=category, description=details
        )
        apply_transition(
            task_id=task.pk,
            to_status=TaskStatus.DISPUTED,
            actor=opener,
            reason=f"{category}: {details[:200]}",
        )
        task.refresh_from_db()
        for person in people:
            if person.pk == opener.pk:
                continue
            notify(
                person,
                NotificationKind.DISPUTE_OPENED,
                {"task_id": task.pk, "task_title": task.title, "dispute_id": dispute.pk},
            )
    return dispute


def resolve_dispute(*, dispute_id: int, staff, outcome: str, note: str) -> Dispute:
    """Close a dispute as completed or cancelled, with the officer's reason."""
    #: Closing a dispute moves money: it decides whether the executor is paid or
    #: the customer is refunded. Staff with no confirmed authenticator cannot.
    require_staff_device(staff)
    note = (note or "").strip()
    if outcome not in {TaskStatus.COMPLETED, TaskStatus.CANCELLED}:
        raise ValidationFailed(
            "A dispute closes as completed or cancelled.", details={"field": "outcome"}
        )
    if len(note) < MIN_DISPUTE_DETAILS:
        raise ValidationFailed(
            "Write why it was decided this way.", details={"field": "note", "min_length": MIN_DISPUTE_DETAILS}
        )
    dispute = Dispute.objects.filter(pk=dispute_id).select_related("task").first()
    if dispute is None:
        raise NotFound("Dispute not found.")
    if dispute.status != DisputeStatus.OPEN:
        raise BusinessRuleViolation("That dispute is already closed.", code="dispute_closed")

    with transaction.atomic():
        task = dispute.task
        apply_transition(
            task_id=task.pk,
            to_status=outcome,
            actor=staff,
            reason=f"dispute {dispute.pk}: {note[:200]}",
        )
        dispute.status = DisputeStatus.RESOLVED
        dispute.resolution = f"{outcome}: {note}"
        dispute.resolved_by = staff
        dispute.resolved_at = timezone.now()
        dispute.save(update_fields=["status", "resolution", "resolved_by", "resolved_at", "updated_at"])
        task.refresh_from_db()
        for person in task_dispute_people(task):
            notify(
                person,
                NotificationKind.DISPUTE_RESOLVED,
                {
                    "task_id": task.pk,
                    "task_title": task.title,
                    "dispute_id": dispute.pk,
                    "outcome": outcome,
                },
            )
    return dispute


# ---------------------------------------------------------------------------
# Ratings (PRD 5)
# ---------------------------------------------------------------------------

MAX_RATING_COMMENT = 1000


def rate_task(*, task_id: int, rater, score: int, comment: str = "") -> TaskRating:
    """Rate the other person on a finished task.

    Only a completed task can be rated, only by the two people on it, and only
    once each. The task answers for its own state first, so a task still on the
    way is refused as not rateable rather than as a permission problem.
    """
    task = Task.objects.filter(pk=task_id).select_related("customer").first()
    if task is None:
        raise NotFound("Task not found.")
    if task.status != TaskStatus.COMPLETED:
        raise BusinessRuleViolation(
            "Only a finished task can be rated.", code="task_not_rateable"
        )
    try:
        score = int(score)
    except (TypeError, ValueError):
        raise ValidationFailed("Give a score from 1 to 5.", details={"field": "score"})
    if score < TaskRating.MIN_SCORE or score > TaskRating.MAX_SCORE:
        raise ValidationFailed("Give a score from 1 to 5.", details={"field": "score"})
    comment = (comment or "").strip()
    if len(comment) > MAX_RATING_COMMENT:
        raise ValidationFailed(
            "That comment is longer than we can store.",
            details={"field": "comment", "max_length": MAX_RATING_COMMENT},
        )

    accepted = (
        TaskOffer.objects.filter(task=task, status=OfferStatus.ACCEPTED)
        .select_related("executor")
        .first()
    )
    executor = accepted.executor if accepted is not None else None
    if rater.pk == task.customer_id:
        ratee = executor
    elif executor is not None and rater.pk == executor.pk:
        ratee = task.customer
    else:
        raise RoleNotAllowed("Only the two people on this task can rate it.")
    if ratee is None:
        raise BusinessRuleViolation("There is nobody to rate on this task.", code="task_not_rateable")

    if TaskRating.objects.filter(task=task, rater=rater).exists():
        raise BusinessRuleViolation(
            "You already rated this task.", code="rating_already_given"
        )
    rating = TaskRating.objects.create(
        task=task, rater=rater, ratee=ratee, score=score, comment=comment
    )
    notify(
        ratee,
        NotificationKind.RATING_RECEIVED,
        {"task_id": task.pk, "task_title": task.title, "score": score},
    )
    return rating


def rating_summary(user_ids) -> dict[int, tuple[float, int]]:
    """Average score and number of ratings for each person, in one query."""
    ids = [int(pk) for pk in user_ids]
    if not ids:
        return {}
    rows = (
        TaskRating.objects.filter(ratee_id__in=ids)
        .values("ratee_id")
        .annotate(total=Count("id"), average=Avg("score"))
    )
    return {row["ratee_id"]: (round(float(row["average"]), 2), row["total"]) for row in rows}


# ---------------------------------------------------------------------------
# Live tracking while a task is running (PRD 8.4)
# ---------------------------------------------------------------------------

#: Statuses where the two people are actually on the move.
TRACKING_STATUSES = (
    TaskStatus.GOING_TO_PICKUP,
    TaskStatus.PICKED_UP,
    TaskStatus.IN_TRANSIT,
)

#: A position older than this is not "where they are", so it is not shown.
PING_FRESH_MINUTES = 10

#: Nothing older than this is kept at all.
PING_KEEP_MINUTES = 60


def _tracking_people(task: Task):
    accepted = (
        TaskOffer.objects.filter(task=task, status=OfferStatus.ACCEPTED)
        .select_related("executor")
        .first()
    )
    return task.customer, (accepted.executor if accepted is not None else None)


def record_location_ping(*, task_id: int, user, lat, lng, accuracy_m=None) -> TaskLocationPing:
    """Store one position for one of the two people on a running task."""
    task = Task.objects.filter(pk=task_id).select_related("customer").first()
    if task is None:
        raise NotFound("Task not found.")
    customer, executor = _tracking_people(task)
    if user.pk not in {customer.pk, getattr(executor, "pk", None)}:
        raise RoleNotAllowed("Only the two people on this task can share a position.")
    if task.status not in TRACKING_STATUSES:
        raise BusinessRuleViolation(
            "This task is not running, so there is nothing to track.", code="tracking_not_active"
        )
    try:
        lat = Decimal(str(lat))
        lng = Decimal(str(lng))
    except (InvalidOperation, TypeError, ValueError):
        raise ValidationFailed("That is not a position.", details={"field": "lat"})
    if not (-90 <= lat <= 90) or not (-180 <= lng <= 180):
        raise ValidationFailed("That is not a position.", details={"field": "lat"})

    ping = TaskLocationPing.objects.create(
        task=task, user=user, lat=lat, lng=lng, accuracy_m=accuracy_m or None
    )
    # The trail is only useful while the task runs; anything older is dropped.
    cutoff = timezone.now() - timedelta(minutes=PING_KEEP_MINUTES)
    TaskLocationPing.objects.filter(task=task, recorded_at__lt=cutoff).delete()
    return ping


def latest_location(*, task_id: int, viewer):
    """The other person's freshest position on a running task, if any."""
    task = Task.objects.filter(pk=task_id).select_related("customer").first()
    if task is None:
        raise NotFound("Task not found.")
    customer, executor = _tracking_people(task)
    if viewer.pk not in {customer.pk, getattr(executor, "pk", None)}:
        raise RoleNotAllowed("Only the two people on this task can see a position.")
    if task.status not in TRACKING_STATUSES:
        return {"task": task.pk, "active": False, "ping": None}
    cutoff = timezone.now() - timedelta(minutes=PING_FRESH_MINUTES)
    ping = (
        TaskLocationPing.objects.filter(task=task, recorded_at__gte=cutoff)
        .exclude(user_id=viewer.pk)
        .select_related("user")
        .order_by("-recorded_at")
        .first()
    )
    if ping is None:
        return {"task": task.pk, "active": True, "ping": None}
    return {
        "task": task.pk,
        "active": True,
        "ping": {
            "lat": str(ping.lat),
            "lng": str(ping.lng),
            "accuracy_m": ping.accuracy_m,
            "recorded_at": ping.recorded_at,
            "user_id": ping.user_id,
            "user_name": ping.user.name if ping.user_id else None,
        },
    }


#: A task can still be changed while nobody is committed to it. Once an offer is
#: accepted the agreement is the agreement, and a change is a cancellation.
EDITABLE_STATUSES = (TaskStatus.CREATED, TaskStatus.PUBLISHED, TaskStatus.RECEIVING_OFFERS)


@transaction.atomic
def update_task(
    *,
    task_id: int,
    customer,
    changes: dict,
) -> Task:
    """Change a task the customer has not yet agreed with anybody on.

    "My budget was too low" and "I want it tomorrow after all" are both real, and
    both used to mean cancelling and starting again. Everything the create path
    checks is checked again here: the contact guard, the weight, the ceiling and
    the recomputed order value.
    """
    task = Task.objects.select_for_update().select_related("category").filter(pk=task_id).first()
    if task is None:
        raise NotFound("Task not found.")
    if task.customer_id != customer.pk:
        raise RoleNotAllowed("Only the customer can change this task.")
    if task.status not in EDITABLE_STATUSES:
        raise BusinessRuleViolation(
            "المشوار ده اتقفل للتعديل. تقدر تلغيه وتنشر واحد جديد.",
            code="task_not_editable",
            details={"status": task.status},
        )

    touched = set(changes)

    if "title" in touched:
        cleaned = (changes["title"] or "").strip()
        if len(cleaned) < 3:
            raise ValidationFailed("Give the task a title.", details={"field": "title"})
        task.title = cleaned
    if "description" in touched:
        task.description = (changes["description"] or "").strip()
    if "delivery_notes" in touched:
        notes = (changes["delivery_notes"] or "").strip()
        if len(notes) > 500:
            raise ValidationFailed(
                "تعليمات التسليم طويلة أوي. اختصرها في 500 حرف.",
                details={"field": "delivery_notes"},
            )
        task.delivery_notes = notes
    if "pickup_address" in touched:
        cleaned = (changes["pickup_address"] or "").strip()
        if not cleaned:
            raise ValidationFailed("A pickup address is required.", details={"field": "pickup_address"})
        task.pickup_address = cleaned
    if "destination_address" in touched:
        cleaned = (changes["destination_address"] or "").strip()
        if not cleaned:
            raise ValidationFailed(
                "حدد توصل فين الأول.", details={"field": "destination_address"}
            )
        task.destination_address = cleaned
    for key in ("pickup_place_name", "destination_place_name"):
        if key in touched:
            setattr(task, key, _clean_place_name(changes[key]))
    for key in ("pickup_lat", "pickup_lng", "destination_lat", "destination_lng"):
        if key in touched:
            setattr(task, key, changes[key])
    if "scheduled_at" in touched:
        task.scheduled_at = changes["scheduled_at"]
    if "category_data" in touched:
        task.category_data = validate_category_data(task.category.required_fields, changes["category_data"])

    if "weight_kg" in touched:
        try:
            weight_kg = Decimal(str(changes["weight_kg"]))
        except (InvalidOperation, TypeError, ValueError):
            raise ValidationFailed("اكتب الوزن بالكيلو بالأرقام.", details={"field": "weight_kg"})
        if weight_kg < 0:
            raise ValidationFailed("الوزن مش ممكن يكون بالسالب.", details={"field": "weight_kg"})
        task.weight_kg = weight_kg
        task.weight_class = weight_class_for(weight_kg)
        task.is_custom_request = weight_kg > CUSTOM_WEIGHT_OVER_KG
    if "size_class" in touched and changes["size_class"] in {"SMALL", "MEDIUM", "LARGE"}:
        task.size_class = changes["size_class"]

    if "budget_egp" in touched:
        budget_piasters = _money(changes["budget_egp"], "budget_egp")
        if budget_piasters <= 0:
            raise ValidationFailed(
                "The budget must be greater than zero.", details={"field": "budget_egp"}
            )
        task.budget_piasters = budget_piasters
        task.commission_piasters = compute_commission_piasters(
            budget_piasters, settings.COMMISSION_RATE_BPS
        )
    if "approved_purchase_amount_egp" in touched:
        task.approved_purchase_amount_piasters = _money(
            changes["approved_purchase_amount_egp"] or Decimal("0.00"),
            "approved_purchase_amount_egp",
        )

    task.order_value_piasters = compute_order_value_piasters(
        budget_piasters=task.budget_piasters,
        approved_purchase_amount_piasters=task.approved_purchase_amount_piasters,
        service_fee_piasters=task.service_fee_piasters,
    )
    limit = settings.MAX_ORDER_VALUE_PIASTERS
    if task.order_value_piasters > limit:
        raise OrderValueExceeded(
            f"The task's total value exceeds the platform limit of {limit // 100:,} EGP.",
            details={"limit_piasters": limit, "order_value_piasters": task.order_value_piasters},
        )

    assert_no_contact_details(
        [
            ("title", task.title),
            ("description", task.description),
            ("delivery_notes", task.delivery_notes),
            ("pickup_address", task.pickup_address),
            ("destination_address", task.destination_address),
            ("pickup_place_name", task.pickup_place_name),
            ("destination_place_name", task.destination_place_name),
            *[(f"category_data.{key}", value) for key, value in task.category_data.items()],
        ]
    )

    task.save()
    return task
