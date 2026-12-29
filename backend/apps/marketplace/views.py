"""Task APIs."""

from __future__ import annotations

from django.db.models import Count
from rest_framework import status
from rest_framework.generics import ListCreateAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from django.conf import settings
from django.db.models import Q
from django.utils import timezone

from apps.marketplace.models import Task, TaskCode, TaskOffer, Withdrawal
from apps.marketplace.offers import RANKING_FACTORS, offer_window_closes_at, rank_offers, ranking_weights
from apps.marketplace.pricing import routed_distance_km, suggest_price
from core.money import compute_commission_piasters, resolved_commission_rate
from apps.marketplace.serializers import (
    AcceptSerializer,
    ReleaseSerializer,
    DisputeCreateSerializer,
    DisputeResolveSerializer,
    OfferCreateSerializer,
    RankedOfferSerializer,
    TaskCreateSerializer,
    TaskDetailSerializer,
    DisputeSerializer,
    LocationPingSerializer,
    RatingCreateSerializer,
    TaskRatingSerializer,
    EvidenceCreateSerializer,
    TaskEvidenceSerializer,
    TaskListSerializer,
    TaskMessageCreateSerializer,
    TaskUpdateSerializer,
    TaskMessageSerializer,
    TransitionSerializer,
)
from apps.marketplace.messaging import list_task_messages, send_task_message
from apps.marketplace.nudges import flag_customer_unreachable
from apps.marketplace.services import (
    current_task_code,
    latest_location,
    open_dispute,
    rate_task,
    record_location_ping,
    resolve_dispute,
    EXECUTOR_VISIBLE_STATUSES,
    accept_task,
    can_view_task,
    create_task,
    executor_histories,
    issue_task_code,
    live_task_code,
    publish_task,
    record_evidence,
    verify_task_code,
    ranked_offers_for,
    select_offer,
    submit_offer,
    update_task,
    visible_tasks_for,
    withdraw_offer,
)
from apps.marketplace.state_service import apply_transition
from core import state_machine
from core.exceptions import BusinessRuleViolation, NotFound, RoleNotAllowed, ValidationFailed
from core.statuses import OfferStatus, TaskStatus, UserRole


PUBLIC_STATUSES = [
    "PUBLISHED",
    "RECEIVING_OFFERS",
    "OFFER_SELECTED",
    "GOING_TO_PICKUP",
    "PICKED_UP",
    "IN_TRANSIT",
]


def _piasters_param(raw):
    """Read a pounds figure from the query string, or None when it is not one."""
    if raw in (None, ""):
        return None
    try:
        return int(round(float(raw) * 100))
    except (TypeError, ValueError):
        return None


class OpenTaskCountView(APIView):
    """How many errands are open, for a visitor who is not signed in.

    The list needs an account now, so a signed-out landing page had nothing to
    show but an empty map. A number tells a stranger the place is alive without
    telling them where anybody lives.
    """

    permission_classes = [AllowAny]
    authentication_classes = []

    def get(self, request):
        return Response(
            {
                "open_tasks": Task.objects.filter(status__in=PUBLIC_STATUSES).count(),
                "categories": list(
                    Task.objects.filter(status__in=PUBLIC_STATUSES)
                    .values("category__slug")
                    .annotate(total=Count("id"))
                    .order_by("-total")
                    .values_list("category__slug", "total")[:8]
                ),
            }
        )


class TaskListCreateView(ListCreateAPIView):
    """The list needs a signed-in account.

    It used to be public because it is the live map, and that put every task's
    exact pickup and destination address on an open list with coordinates: in a
    real city that is somebody's home, published to anyone with the URL. Reading
    now needs an account, and the addresses themselves are only for the people
    on the task - see ``location_visibility``.
    """

    permission_classes = [IsAuthenticated]

    def get_serializer_class(self):
        return TaskCreateSerializer if self.request.method == "POST" else TaskListSerializer

    def get_queryset(self):
        #: Nothing on a free instance runs a clock, so the sweep happens on the
        #: reads that were going to touch these rows anyway.
        from apps.marketplace.expiry import expire_overdue_tasks

        expire_overdue_tasks()
        if not self.request.user.is_authenticated:
            queryset = Task.objects.filter(status__in=PUBLIC_STATUSES).select_related(
                "category", "customer", "accepted_offer"
            )
        else:
            queryset = visible_tasks_for(self.request.user).select_related(
                "category", "customer", "accepted_offer"
            )
        params = self.request.query_params
        status_filter = params.getlist("status")
        if status_filter:
            queryset = queryset.filter(status__in=status_filter)
        category = params.get("category")
        if category:
            queryset = queryset.filter(category__slug=category)
        # A growing list is only usable if people can narrow it. The search is a
        # plain case-insensitive match on the words a person typed, not a
        # ranking: the map and the list both read the same rows.
        #: `search` is the name every search box reaches for, and it used to be
        #: ignored in silence: the first screen that wired a field to it would
        #: have shown every task in the city and looked like it was working.
        query = (params.get("q") or params.get("search") or "").strip()
        if query:
            queryset = queryset.filter(
                Q(title__icontains=query)
                | Q(pickup_address__icontains=query)
                | Q(destination_address__icontains=query)
            )
        cheapest = _piasters_param(params.get("min_egp"))
        if cheapest is not None:
            queryset = queryset.filter(budget_piasters__gte=cheapest)
        dearest = _piasters_param(params.get("max_egp"))
        if dearest is not None:
            queryset = queryset.filter(budget_piasters__lte=dearest)
        scheduled = params.get("scheduled")
        if scheduled == "now":
            queryset = queryset.filter(scheduled_at__isnull=True)
        elif scheduled == "later":
            queryset = queryset.filter(scheduled_at__isnull=False)
        sort = params.get("sort")
        if sort == "cheapest":
            queryset = queryset.order_by("budget_piasters", "-id")
        elif sort == "dearest":
            queryset = queryset.order_by("-budget_piasters", "-id")
        elif sort == "newest":
            queryset = queryset.order_by("-created_at", "-id")
        return queryset

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        task = create_task(
            customer=request.user,
            category_id=data["category"],
            title=data["title"],
            description=data.get("description", ""),
            delivery_notes=data.get("delivery_notes", ""),
            category_data=data.get("category_data", {}),
            pickup_address=data["pickup_address"],
            destination_address=data.get("destination_address", ""),
            pickup_lat=data.get("pickup_lat"),
            pickup_lng=data.get("pickup_lng"),
            destination_lat=data.get("destination_lat"),
            destination_lng=data.get("destination_lng"),
            pickup_place_name=data.get("pickup_place_name", ""),
            destination_place_name=data.get("destination_place_name", ""),
            scheduled_at=data.get("scheduled_at"),
            budget_egp=data["budget_egp"],
            approved_purchase_amount_egp=data.get("approved_purchase_amount_egp"),
            weight_kg=data.get("weight_kg"),
            size_class=data.get("size_class", "SMALL"),
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(
            TaskDetailSerializer(task, context={"request": request}).data, status=status.HTTP_201_CREATED
        )


class TaskDetailView(RetrieveAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskDetailSerializer

    def get_serializer_context(self):
        # One rating query for every offer on the page, attached here so the
        # serializer never runs a query per row.
        from apps.marketplace.services import rating_summary

        context = super().get_serializer_context()
        task = self.get_object()
        executor_ids = {offer.executor_id for offer in task.offers.all()}
        context["rating_summaries"] = rating_summary(executor_ids)
        return context

    def get_object(self):
        from apps.marketplace.expiry import expire_overdue_tasks

        expire_overdue_tasks()
        task = (
            Task.objects.select_related("category", "customer", "accepted_offer")
            .prefetch_related("state_history__actor", "offers__executor")
            .filter(pk=self.kwargs["pk"])
            .first()
        )
        if task is None:
            raise NotFound("Task not found.")
        if not can_view_task(self.request.user, task):
            raise RoleNotAllowed("You do not have access to this task.")
        return task


class TaskUpdateView(APIView):
    """Change a task before anybody is committed to it."""

    permission_classes = [IsAuthenticated]

    def patch(self, request, pk: int):
        serializer = TaskUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = update_task(
            task_id=pk, customer=request.user, changes=serializer.validated_data
        )
        fresh = Task.objects.select_related("category", "customer", "accepted_offer").get(pk=task.pk)
        return Response(TaskDetailSerializer(fresh, context={"request": request}).data)


class TaskPublishView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        task = publish_task(task_id=pk, customer=request.user)
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task, context={"request": request}).data)


class TaskAcceptView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        serializer = AcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = accept_task(
            task_id=pk, executor=request.user, message=serializer.validated_data.get("message", "")
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task, context={"request": request}).data, status=status.HTTP_200_OK)


class TaskReleaseView(APIView):
    """An executor hands an accepted task back instead of pretending to start."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        from apps.marketplace.services import release_task

        serializer = ReleaseSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = release_task(
            task_id=pk, executor=request.user, reason=serializer.validated_data["reason"]
        )
        fresh = Task.objects.select_related("category", "customer", "accepted_offer").get(pk=task.pk)
        return Response(TaskDetailSerializer(fresh, context={"request": request}).data)


class TaskTransitionView(APIView):
    """Request an arbitrary status change.

    The state machine and the role policy decide whether it is allowed; a
    request that skips steps is rejected and changes nothing.
    """

    permission_classes = [IsAuthenticated]

    #: Moves that hand something over and therefore need the other side's code.
    HANDOVER_CODES = {
        TaskStatus.PICKED_UP: "PICKUP",
        TaskStatus.DELIVERED: "DELIVERY",
    }

    def post(self, request, pk: int):
        serializer = TransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        to_status = data["to_status"]

        #: DISPUTED is reached by opening a dispute, which writes the record
        #: staff act on. Reaching it through a bare status change froze the
        #: money with nothing for anyone to review.
        if to_status == TaskStatus.DISPUTED:
            raise BusinessRuleViolation(
                "افتح نزاع من صفحة الطلب، عشان يتسجل ويتشاف.",
                code="dispute_requires_record",
            )

        kind = self.HANDOVER_CODES.get(to_status)
        if kind:
            task_row = Task.objects.filter(pk=pk).first()
            if task_row is None:
                raise NotFound("Task not found.")
            #: Who may see this task is answered first. The machine used to
            #: answer before it, so any signed-in account could read any task's
            #: status from the error alone.
            if not can_view_task(request.user, task_row):
                raise RoleNotAllowed("You do not have access to this task.")
            # The state machine answers next: a move that skips steps is an
            # invalid transition, not a missing code.
            state_machine.assert_allowed(
                task_row.status, to_status, task_row.fraud_review_origin, task_row.intervention_origin
            )
            #: Only the executor carrying the task may try its code. Before this,
            #: a stranger could burn five wrong tries and lock the real executor
            #: out of his own hand-over.
            accepted = task_row.accepted_offer
            if accepted is None or accepted.executor_id != request.user.pk:
                raise RoleNotAllowed("هذا الكود للمنفّذ اللي شايل الطلب.")
            verify_task_code(task=task_row, kind=kind, code=data.get("code", ""))

        task = apply_transition(
            task_id=pk,
            to_status=to_status,
            actor=request.user,
            reason=data.get("reason", ""),
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task, context={"request": request}).data)


class TaskCodeView(APIView):
    """The customer's hand-over code for this task.

    Reading it again gives the same digits, so a page reload never leaves the
    executor typing a code that stopped working. An explicit
    ``?regenerate=1`` replaces it.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int, kind: str):
        kind = kind.upper()
        if kind not in {"PICKUP", "DELIVERY"}:
            raise NotFound("Unknown code kind.")
        task = Task.objects.filter(pk=pk).first()
        if task is None:
            raise NotFound("Task not found.")
        if task.customer_id != request.user.id and request.user.role != UserRole.STAFF:
            raise RoleNotAllowed("Only the customer sees the hand-over code.")

        wants_new = str(request.query_params.get("regenerate", "")).lower() in {"1", "true", "yes"}
        if wants_new:
            code = issue_task_code(task, kind)
            record = live_task_code(task, kind)
        else:
            code, record = current_task_code(task, kind)
        return Response(
            {
                "task": task.pk,
                "kind": kind,
                "code": code,
                "expires_at": record.expires_at if record else None,
            }
        )


class TaskEvidenceView(APIView):
    """Evidence on a task: who is on the task can add it, and read it back."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        task = _offer_task_or_raise(request.user, pk)
        rows = task.evidence.select_related("uploaded_by").all()
        return Response(TaskEvidenceSerializer(rows, many=True).data)

    def post(self, request, pk: int):
        task = _offer_task_or_raise(request.user, pk)
        serializer = EvidenceCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        row = record_evidence(
            task=task,
            uploader=request.user,
            kind=data["kind"],
            file_reference=data["file_reference"],
            note=data.get("note", ""),
        )
        return Response(TaskEvidenceSerializer(row).data, status=status.HTTP_201_CREATED)


class TaskEvidenceDetailView(APIView):
    """Taking back one piece of evidence.

    The person who put it there can remove it, and staff can remove any of it -
    a link that turned out to be wrong, or one a stranger managed to plant
    before writing was closed. Nothing is removed while a dispute is open on the
    task: that is when the record matters most.
    """

    permission_classes = [IsAuthenticated]

    def delete(self, request, pk: int, evidence_id: int):
        from apps.marketplace.models import TaskEvidence
        from apps.trust.models import Dispute

        row = TaskEvidence.objects.filter(pk=evidence_id, task_id=pk).first()
        if row is None:
            raise NotFound("Evidence not found.")
        is_uploader = row.uploaded_by_id == request.user.pk
        is_staff = getattr(request.user, "role", "") == UserRole.STAFF
        if not (is_uploader or is_staff):
            raise RoleNotAllowed("الحاجات دي بتتشال من اللي ضافها.")
        if is_staff:
            from core.permissions import require_staff_device

            require_staff_device(request.user)
        if Dispute.objects.filter(task_id=pk, status="OPEN").exists():
            raise BusinessRuleViolation(
                "فيه نزاع مفتوح على الطلب، فالسجل بيفضل زي ما هو لحد ما يتحل.",
                code="evidence_locked_by_dispute",
            )
        row.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class TaskOfferListCreateView(APIView):
    """Offers on one task.

    An executor sends an offer here. The task's customer (and staff) read the
    ranked list; an executor reading it sees only their own offer, because a
    competing price is not theirs to see.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        task = _offer_task_or_raise(request.user, pk)
        if request.user.role == UserRole.EXECUTOR and task.customer_id != request.user.id:
            own = TaskOffer.objects.filter(task=task, executor=request.user).first()
            payload = {
                "task": task.pk,
                "task_status": task.status,
                "can_offer": task.status in EXECUTOR_VISIBLE_STATUSES,
                "offers": (
                    [RankedOfferSerializer.from_ranked(_single_ranked(own, task), 1)] if own else []
                ),
                "weights": ranking_weights(),
                "ranking_factors": list(RANKING_FACTORS),
            }
            return Response(payload)

        ranked = ranked_offers_for(task)
        return Response(
            {
                "task": task.pk,
                "task_status": task.status,
                "can_offer": False,
                "offers": [
                    RankedOfferSerializer.from_ranked(item, position)
                    for position, item in enumerate(ranked, start=1)
                ],
                "weights": ranking_weights(),
                "ranking_factors": list(RANKING_FACTORS),
                "offer_window_closes_at": offer_window_closes_at(task),
            }
        )

    def post(self, request, pk: int):
        serializer = OfferCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        offer = submit_offer(
            task_id=pk,
            executor=request.user,
            amount_egp=data["amount_egp"],
            eta_minutes=data.get("eta_minutes"),
            message=data.get("message", ""),
        )
        task = Task.objects.get(pk=pk)
        return Response(
            RankedOfferSerializer.from_ranked(_single_ranked(offer, task), 1),
            status=status.HTTP_201_CREATED,
        )


class OfferWithdrawView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        offer = withdraw_offer(offer_id=pk, executor=request.user)
        return Response({"id": offer.pk, "status": offer.status})


class OfferSelectView(APIView):
    """The customer chooses one offer; the task is assigned in the same call."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        offer = TaskOffer.objects.filter(pk=pk).only("task_id").first()
        if offer is None:
            raise NotFound("Offer not found.")
        task = select_offer(offer_id=pk, customer=request.user)
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task, context={"request": request}).data, status=status.HTTP_200_OK)


def _offer_task_or_raise(user, pk: int):
    task = Task.objects.filter(pk=pk).select_related("category", "customer").first()
    if task is None:
        raise NotFound("Task not found.")
    if not can_view_task(user, task):
        raise RoleNotAllowed("You do not have access to this task.")
    return task


def _single_ranked(offer, task):
    histories = executor_histories({offer.executor_id})
    ranked = rank_offers([offer], task=task, histories=histories)
    return ranked[0]


class MyActiveTasksView(APIView):
    """What this executor is already doing.

    A person can take two tasks, but he should know he is doing it: the moment
    he offers on a second one, the app tells him what he already has.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if getattr(request.user, "role", "") != UserRole.EXECUTOR:
            return Response({"count": 0, "rows": []})
        rows = (
            Task.objects.filter(
                accepted_offer__executor=request.user,
                status__in=[
                    TaskStatus.ACCEPTED,
                    TaskStatus.GOING_TO_PICKUP,
                    TaskStatus.PICKED_UP,
                    TaskStatus.IN_TRANSIT,
                ],
            )
            .only("id", "title", "status", "scheduled_at")
            .order_by("scheduled_at", "id")
        )
        return Response(
            {
                "count": len(rows),
                "rows": [
                    {
                        "task_id": row.pk,
                        "title": row.title,
                        "status": row.status,
                        "scheduled_at": row.scheduled_at,
                    }
                    for row in rows
                ],
            }
        )


class MyOffersView(APIView):
    """Every offer an executor has made, and where each one stands.

    عروضي: the executor's own record. An offer is pending while the customer has
    not chosen, chosen when his offer is the accepted one, and gone when he
    withdrew it — the three states a person actually asks about.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if getattr(request.user, "role", "") != UserRole.EXECUTOR:
            raise RoleNotAllowed("Offers are the executor's own record.")

        rows = (
            TaskOffer.objects.filter(executor=request.user)
            .select_related("task", "task__category")
            .order_by("-created_at", "-id")[:60]
        )
        payload = []
        for offer in rows:
            task = offer.task
            rate = resolved_commission_rate(task.commission_rate_bps, settings.COMMISSION_RATE_BPS)
            commission = compute_commission_piasters(offer.amount_piasters, rate)
            if offer.status == OfferStatus.ACCEPTED:
                #: An accepted offer follows its task: a task that is done,
                #: disputed or cancelled is not still "accepted".
                if task.status == TaskStatus.COMPLETED:
                    state = "DONE"
                elif task.status == TaskStatus.DISPUTED:
                    state = "DISPUTED"
                elif task.status == TaskStatus.CANCELLED:
                    state = "CANCELLED"
                else:
                    state = "CHOSEN"
            elif offer.status == OfferStatus.WITHDRAWN:
                state = "WITHDRAWN"
            elif offer.status == OfferStatus.REJECTED:
                state = "NOT_CHOSEN"
            elif task.accepted_offer_id is not None:
                #: Somebody else was chosen, so this offer can no longer be it.
                state = "NOT_CHOSEN"
            else:
                state = "WAITING"
            payload.append(
                {
                    "id": offer.id,
                    "task_id": task.id,
                    "title": task.title,
                    "category": task.category.name_ar if task.category else "",
                    "task_status": task.status,
                    "amount_piasters": offer.amount_piasters,
                    #: What the site takes out of this offer, and what is left.
                    #: Sent for a pending offer too, because the number a person
                    #: needs before he bids is the one he will actually keep.
                    "commission_piasters": commission,
                    "net_piasters": offer.amount_piasters - commission,
                    "commission_rate_bps": rate,
                    "state": state,
                    "created_at": offer.created_at,
                    "can_withdraw": state == "WAITING",
                }
            )
        return Response({"count": len(payload), "rows": payload})


class MyWithdrawalsView(APIView):
    """An executor's withdrawals: what he can take out, and what he asked for."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.marketplace.wallet import wallet_balance

        if getattr(request.user, "role", "") != "EXECUTOR":
            raise RoleNotAllowed("Withdrawals are for executors.")
        rows = Withdrawal.objects.filter(user=request.user).order_by("-requested_at", "-id")[:40]
        return Response(
            {
                "available_piasters": wallet_balance(request.user.pk),
                "instapay_address": request.user.instapay_address,
                "rows": [
                    {
                        "id": row.pk,
                        "amount_piasters": row.amount_piasters,
                        "state": row.state,
                        "instapay_address": row.instapay_address,
                        "reference": row.reference,
                        "requested_at": row.requested_at,
                        "decided_at": row.decided_at,
                        "note": row.note,
                    }
                    for row in rows
                ],
            }
        )

    def post(self, request):
        from apps.marketplace.withdrawals import request_withdrawal
        from core.money import MoneyError, egp_to_piasters

        try:
            amount = egp_to_piasters(request.data.get("amount_egp"))
        except (MoneyError, TypeError, ValueError):
            raise ValidationFailed("اكتب المبلغ بالأرقام.", details={"field": "amount_egp"})
        withdrawal = request_withdrawal(
            user=request.user,
            amount_piasters=amount,
            instapay_address=request.data.get("instapay_address", ""),
        )
        return Response(
            {
                "id": withdrawal.pk,
                "amount_piasters": withdrawal.amount_piasters,
                "state": withdrawal.state,
                "instapay_address": withdrawal.instapay_address,
            },
            status=status.HTTP_201_CREATED,
        )


class WithdrawalDecisionView(APIView):
    """Staff record that a withdrawal was transferred, or refuse it."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        from apps.marketplace.withdrawals import mark_withdrawal_paid, reject_withdrawal

        action = (request.data.get("action") or "").strip()
        if action == "paid":
            row = mark_withdrawal_paid(
                withdrawal_id=pk, staff=request.user, reference=request.data.get("reference", "")
            )
        elif action == "reject":
            row = reject_withdrawal(
                withdrawal_id=pk, staff=request.user, note=request.data.get("note", "")
            )
        else:
            raise ValidationFailed(
                "إجراء مش معروف.", details={"field": "action", "allowed": ["paid", "reject"]}
            )
        return Response({"id": row.pk, "state": row.state, "reference": row.reference})


class MyWalletView(APIView):
    """What moved in this person's wallet, and what it adds up to.

    The balance is the sum of the rows, computed on read: there is no stored
    total that can drift from the tasks behind it.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        from apps.marketplace.wallet import wallet_balance, wallet_rows

        rows = [
            {
                "id": entry.pk,
                "kind": entry.kind,
                "amount_piasters": entry.amount_piasters,
                "task_id": entry.task_id,
                "task_title": entry.task.title if entry.task_id else "",
                "note": entry.note,
                "created_at": entry.created_at,
            }
            for entry in wallet_rows(request.user.pk)
        ]
        return Response(
            {
                "balance_piasters": wallet_balance(request.user.pk),
                "currency": settings.EGP,
                "rows": rows,
            }
        )


class MyEarningsView(APIView):
    """What an executor has actually earned, from the tasks he completed.

    The money is read from the offer he was chosen on and the task's own
    completion state, not from a stored total, so it can never drift from the
    tasks themselves.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        if getattr(request.user, "role", "") != UserRole.EXECUTOR:
            raise RoleNotAllowed("Earnings are the executor's own record.")
        rows = (
            TaskOffer.objects.filter(executor=request.user, status=OfferStatus.ACCEPTED)
            .select_related("task")
            .order_by("-task__updated_at", "-id")
        )
        # A dispute freezes the money, it does not un-earn it: the task stays
        # finished, so it is counted apart from both "earned" and "still running".
        completed = [row for row in rows if row.task.status == TaskStatus.COMPLETED]
        held = [row for row in rows if row.task.status == TaskStatus.DISPUTED]
        #: A cancelled task is not work he is still doing. It used to fall into
        #: the running bucket, so his money screen reported an errand that no
        #: longer existed as in progress.
        cancelled = [row for row in rows if row.task.status == TaskStatus.CANCELLED]
        running = [
            row
            for row in rows
            if row.task.status
            not in (TaskStatus.COMPLETED, TaskStatus.DISPUTED, TaskStatus.CANCELLED)
        ]
        def commission_for(row) -> int:
            """The site's cut of this row's agreed amount, at the task's own rate."""
            rate = resolved_commission_rate(
                row.task.commission_rate_bps, settings.COMMISSION_RATE_BPS
            )
            return compute_commission_piasters(row.amount_piasters, rate)

        month_start = timezone.now().replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        this_month = sum(
            row.amount_piasters
            for row in completed
            if row.task.updated_at and row.task.updated_at >= month_start
        )
        return Response(
            {
                "completed_count": len(completed),
                "completed_piasters": sum(row.amount_piasters for row in completed),
                "this_month_piasters": this_month,
                "running_count": len(running),
                "running_piasters": sum(row.amount_piasters for row in running),
                "held_count": len(held),
                "held_piasters": sum(row.amount_piasters for row in held),
                "cancelled_count": len(cancelled),
                "cancelled_piasters": sum(row.amount_piasters for row in cancelled),
                #: Earned is gross minus the site's cut. Both numbers are sent
                #: so the screen can show the subtraction rather than assert a
                #: total nobody can check.
                "commission_piasters": sum(commission_for(row) for row in completed),
                "net_piasters": sum(
                    row.amount_piasters - commission_for(row) for row in completed
                ),
                "rows": [
                    {
                        "task_id": row.task_id,
                        "title": row.task.title,
                        "amount_piasters": row.amount_piasters,
                        "commission_piasters": commission_for(row),
                        "net_piasters": row.amount_piasters - commission_for(row),
                        "status": row.task.status,
                        "finished_at": row.task.updated_at,
                    }
                    for row in (completed + held + running + cancelled)
                ],
            }
        )


class TaskEscrowView(APIView):
    """The customer's money on one task: what state it is in, and what moved it.

    The customer marks his transfer with its reference, staff confirm it
    arrived, and the money releases to the executor once the task is finished
    and the window has run. Nobody here moves money: each action records a fact
    a person established outside the app.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        from apps.marketplace.escrow import escrow_view

        task = Task.objects.filter(pk=pk).first()
        if task is None:
            raise NotFound("Task not found.")
        if not can_view_task(request.user, task):
            raise RoleNotAllowed("You do not have access to this task.")
        return Response(_escrow_payload(task))

    def post(self, request, pk: int):
        from apps.marketplace.escrow import (
            claim_escrow,
            confirm_escrow,
            refund_escrow,
            release_escrow,
        )

        action = (request.data.get("action") or "").strip()
        task = Task.objects.filter(pk=pk).first()
        if task is None:
            raise NotFound("Task not found.")
        #: The same scope as the read. Without it a stranger could release a
        #: task's money by guessing its id, which is exactly what happened.
        if not can_view_task(request.user, task):
            raise RoleNotAllowed("You do not have access to this task.")
        if action in {"confirm", "refund", "release", "void_release"} and getattr(request.user, "role", "") != "STAFF":
            raise RoleNotAllowed("Only staff record money moving on a task.")

        if action == "claim":
            claim_escrow(
                task_id=pk, customer=request.user, reference=request.data.get("reference", "")
            )
        elif action == "confirm":
            confirm_escrow(
                task_id=pk, staff=request.user, note=request.data.get("note", "")
            )
        elif action == "release":
            release_escrow(task_id=pk, actor=request.user)
        elif action == "refund":
            refund_escrow(task_id=pk, staff=request.user, note=request.data.get("note", ""))
        elif action == "void_release":
            from apps.marketplace.escrow import void_uncollected_release

            void_uncollected_release(
                task_id=pk, staff=request.user, note=request.data.get("note", "")
            )
        else:
            raise ValidationFailed(
                "إجراء مش معروف.", details={"field": "action", "allowed": ["claim", "confirm", "release", "refund"]}
            )

        task.refresh_from_db()
        return Response(_escrow_payload(task), status=status.HTTP_200_OK)


def _escrow_payload(task) -> dict:
    from apps.marketplace.escrow import escrow_view

    view = escrow_view(task)
    return {
        key: (value.isoformat() if hasattr(value, "isoformat") else value)
        for key, value in view.items()
    }


class TaskNoAnswerView(APIView):
    """The executor tells the customer they cannot reach them.

    It is not a status change: the task carries on, the customer's phone tells
    them to look, and the executor is not forced to cancel an errand that is
    only waiting on an unanswered call.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        task = flag_customer_unreachable(task_id=pk, actor=request.user)
        return Response(
            {
                "task_id": task.pk,
                "unreachable_flagged_at": task.unreachable_flagged_at,
            },
            status=status.HTTP_201_CREATED,
        )


class TaskMessageListCreateView(APIView):
    """The conversation on one task.

    Only the customer and the executor who was chosen can read or write it;
    staff read it when a dispute needs the record.
    """

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        rows = list_task_messages(task_id=pk, reader=request.user)
        return Response(
            TaskMessageSerializer(rows, many=True, context={"request": request}).data
        )

    def post(self, request, pk: int):
        serializer = TaskMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = send_task_message(
            task_id=pk, sender=request.user, body=serializer.validated_data["body"]
        )
        return Response(
            TaskMessageSerializer(message, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class TaskDisputeListCreateView(APIView):
    """Disputes on one task: either side opens one, both sides read them."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        task = _offer_task_or_raise(request.user, pk)
        rows = task.disputes.select_related("opened_by", "resolved_by").all()
        return Response(DisputeSerializer(rows, many=True).data)

    def post(self, request, pk: int):
        serializer = DisputeCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        dispute = open_dispute(
            task_id=pk,
            opener=request.user,
            category=data["category"],
            details=data["details"],
        )
        return Response(DisputeSerializer(dispute).data, status=status.HTTP_201_CREATED)


class DisputeResolveView(APIView):
    """Staff closes a dispute, and the task moves with it."""

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        if getattr(request.user, "role", "") != UserRole.STAFF:
            raise RoleNotAllowed("Only staff resolve disputes.")
        serializer = DisputeResolveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        dispute = resolve_dispute(
            dispute_id=pk,
            staff=request.user,
            outcome=data["outcome"],
            note=data["note"],
        )
        return Response(DisputeSerializer(dispute).data)


class TaskRatingListCreateView(APIView):
    """Ratings on one task: each side rates the other once it is completed."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        task = _offer_task_or_raise(request.user, pk)
        rows = task.ratings.select_related("rater", "ratee").all()
        return Response(TaskRatingSerializer(rows, many=True).data)

    def post(self, request, pk: int):
        serializer = RatingCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        rating = rate_task(
            task_id=pk,
            rater=request.user,
            score=serializer.validated_data["score"],
            comment=serializer.validated_data.get("comment", ""),
        )
        return Response(TaskRatingSerializer(rating).data, status=status.HTTP_201_CREATED)


class TaskLocationView(APIView):
    """Where the other person is, while a task is actually running."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        return Response(latest_location(task_id=pk, viewer=request.user))

    def post(self, request, pk: int):
        serializer = LocationPingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        ping = record_location_ping(
            task_id=pk,
            user=request.user,
            lat=data["lat"],
            lng=data["lng"],
            accuracy_m=data.get("accuracy_m"),
        )
        return Response(
            {"task": ping.task_id, "recorded_at": ping.recorded_at}, status=status.HTTP_201_CREATED
        )


class PriceSuggestionView(APIView):
    """What we would suggest for this trip, and why.

    A suggestion only: the customer types whatever number they want.
    """

    permission_classes = [AllowAny]

    def get(self, request):
        def pair(lat_key, lng_key):
            lat, lng = request.query_params.get(lat_key), request.query_params.get(lng_key)
            if lat in (None, "") or lng in (None, ""):
                return None
            try:
                return (float(lat), float(lng))
            except ValueError:
                return None

        scheduled_raw = request.query_params.get("scheduled_at")
        scheduled = None
        if scheduled_raw:
            from django.utils.dateparse import parse_datetime

            scheduled = parse_datetime(scheduled_raw)
        weight_raw = request.query_params.get("weight_kg")
        weight_kg = None
        if weight_raw not in (None, ""):
            try:
                weight_kg = float(weight_raw)
            except ValueError:
                weight_kg = None
        distance, source = routed_distance_km(
            pair("pickup_lat", "pickup_lng"), pair("destination_lat", "destination_lng")
        )
        result = suggest_price(
            distance_km=distance,
            weight_kg=weight_kg,
            size_class=request.query_params.get("size", "SMALL"),
            distance_source=source,
            pickup_address=request.query_params.get("pickup_address"),
            destination_address=request.query_params.get("destination_address"),
        )
        return Response(result)
