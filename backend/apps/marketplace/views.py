"""Task APIs."""

from __future__ import annotations

from rest_framework import status
from rest_framework.generics import ListCreateAPIView, RetrieveAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.marketplace.models import Task
from apps.marketplace.serializers import (
    AcceptSerializer,
    TaskCreateSerializer,
    TaskDetailSerializer,
    TaskListSerializer,
    TransitionSerializer,
)
from apps.marketplace.services import (
    accept_task,
    can_view_task,
    create_task,
    publish_task,
    visible_tasks_for,
)
from apps.marketplace.state_service import apply_transition
from core.exceptions import NotFound, RoleNotAllowed
from core.statuses import TaskStatus


PUBLIC_STATUSES = [
    "PUBLISHED",
    "RECEIVING_OFFERS",
    "OFFER_SELECTED",
    "GOING_TO_PICKUP",
    "PICKED_UP",
    "IN_TRANSIT",
]


class TaskListCreateView(ListCreateAPIView):
    """The list is public read (that is the live map); creating needs a login."""

    def get_permissions(self):
        if self.request.method == "GET":
            return []
        return [IsAuthenticated()]

    def get_serializer_class(self):
        return TaskCreateSerializer if self.request.method == "POST" else TaskListSerializer

    def get_queryset(self):
        if not self.request.user.is_authenticated:
            return Task.objects.filter(status__in=PUBLIC_STATUSES).select_related(
                "category", "customer", "accepted_offer"
            )
        queryset = visible_tasks_for(self.request.user).select_related(
            "category", "customer", "accepted_offer"
        )
        status_filter = self.request.query_params.getlist("status")
        if status_filter:
            queryset = queryset.filter(status__in=status_filter)
        category = self.request.query_params.get("category")
        if category:
            queryset = queryset.filter(category__slug=category)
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
            category_data=data.get("category_data", {}),
            pickup_address=data["pickup_address"],
            destination_address=data.get("destination_address", ""),
            pickup_lat=data.get("pickup_lat"),
            pickup_lng=data.get("pickup_lng"),
            destination_lat=data.get("destination_lat"),
            destination_lng=data.get("destination_lng"),
            scheduled_at=data.get("scheduled_at"),
            budget_egp=data["budget_egp"],
            approved_purchase_amount_egp=data.get("approved_purchase_amount_egp"),
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(
            TaskDetailSerializer(task).data, status=status.HTTP_201_CREATED
        )


class TaskDetailView(RetrieveAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = TaskDetailSerializer

    def get_object(self):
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


class TaskPublishView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        task = publish_task(task_id=pk, customer=request.user)
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task).data)


class TaskAcceptView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        serializer = AcceptSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        task = accept_task(
            task_id=pk, executor=request.user, message=serializer.validated_data.get("message", "")
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task).data, status=status.HTTP_200_OK)


class TaskTransitionView(APIView):
    """Request an arbitrary status change.

    The state machine and the role policy decide whether it is allowed; a
    request that skips steps is rejected and changes nothing.
    """

    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        serializer = TransitionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        task = apply_transition(
            task_id=pk,
            to_status=data["to_status"],
            actor=request.user,
            reason=data.get("reason", ""),
        )
        task = Task.objects.select_related("category", "customer").get(pk=task.pk)
        return Response(TaskDetailSerializer(task).data)
