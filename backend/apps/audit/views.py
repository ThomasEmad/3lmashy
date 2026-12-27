"""Staff administration API."""

from __future__ import annotations

from django.db.models import Count, Q
from rest_framework.generics import ListAPIView
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.serializers import (
    AdminDisputeSerializer,
    AdminTaskDetailSerializer,
    AdminTaskListSerializer,
    AdminUserSerializer,
    AuditLogSerializer,
    InterventionSerializer,
)
from apps.audit.services import intervene_on_task, record_audit
from apps.catalog.models import Category
from apps.marketplace.models import Task
from apps.trust.models import Dispute
from core.exceptions import NotFound
from core.permissions import IsStaffMember, require_role
from core.statuses import TaskStatus, UserRole, VerificationStatus


class StaffAPIView(APIView):
    permission_classes = [IsStaffMember]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.user.is_authenticated:
            require_role(request.user, UserRole.STAFF)


class StaffListAPIView(ListAPIView):
    permission_classes = [IsStaffMember]

    def initial(self, request, *args, **kwargs):
        super().initial(request, *args, **kwargs)
        if request.user.is_authenticated:
            require_role(request.user, UserRole.STAFF)


class DashboardView(StaffAPIView):
    def get(self, request):
        task_counts = dict(
            Task.objects.values_list("status")
            .annotate(total=Count("id"))
            .values_list("status", "total")
        )
        user_counts = dict(
            User.objects.values_list("role")
            .annotate(total=Count("id"))
            .values_list("role", "total")
        )
        counters = {
            "users": {
                "total": User.objects.count(),
                "by_role": user_counts,
                "pending_verification": User.objects.filter(
                    verification_status__in=[
                        VerificationStatus.PENDING,
                        VerificationStatus.UNDER_REVIEW,
                    ]
                ).count(),
                "unverified": User.objects.filter(
                    verification_status=VerificationStatus.UNVERIFIED
                ).count(),
            },
            "tasks": {
                "total": Task.objects.count(),
                "by_status": task_counts,
                "published": task_counts.get(TaskStatus.PUBLISHED, 0),
                "active": Task.objects.filter(
                    status__in=[
                        TaskStatus.ACCEPTED,
                        TaskStatus.GOING_TO_PICKUP,
                        TaskStatus.PICKED_UP,
                        TaskStatus.IN_TRANSIT,
                    ]
                ).count(),
                "intervention_required": task_counts.get(TaskStatus.INTERVENTION_REQUIRED, 0),
                "fraud_review": task_counts.get(TaskStatus.FRAUD_REVIEW, 0),
                "disputed": task_counts.get(TaskStatus.DISPUTED, 0),
                "completed": task_counts.get(TaskStatus.COMPLETED, 0),
            },
            "categories": {
                "total": Category.objects.count(),
                "active": Category.objects.filter(is_active=True).count(),
            },
        }
        record_audit(
            actor=request.user,
            action="admin.dashboard.view",
            entity_type="Dashboard",
            request=request,
        )
        return Response(counters)


class AdminUserListView(StaffListAPIView):
    serializer_class = AdminUserSerializer

    def get_queryset(self):
        queryset = User.objects.all()
        role = self.request.query_params.get("role")
        if role:
            queryset = queryset.filter(role=role)
        verification = self.request.query_params.get("verification_status")
        if verification:
            queryset = queryset.filter(verification_status=verification)
        search = self.request.query_params.get("search")
        if search:
            queryset = queryset.filter(Q(phone__icontains=search) | Q(name__icontains=search))
        return queryset.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        record_audit(
            actor=request.user,
            action="admin.user.list",
            entity_type="User",
            request=request,
        )
        return response


class AdminTaskListView(StaffListAPIView):
    serializer_class = AdminTaskListSerializer

    def get_queryset(self):
        queryset = Task.objects.select_related("category", "customer", "accepted_offer")
        status_filter = self.request.query_params.getlist("status")
        if status_filter:
            queryset = queryset.filter(status__in=status_filter)
        category = self.request.query_params.get("category")
        if category:
            queryset = queryset.filter(category__slug=category)
        search = self.request.query_params.get("search")
        if search:
            if search.isdigit():
                queryset = queryset.filter(Q(pk=int(search)) | Q(customer__phone__icontains=search))
            else:
                queryset = queryset.filter(
                    Q(title__icontains=search) | Q(customer__phone__icontains=search)
                )
        return queryset.order_by("-created_at", "-id")

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        record_audit(
            actor=request.user,
            action="admin.task.list",
            entity_type="Task",
            request=request,
        )
        return response


class AdminTaskDetailView(StaffAPIView):
    def get(self, request, pk: int):
        task = (
            Task.objects.select_related("category", "customer", "accepted_offer")
            .prefetch_related("state_history__actor", "offers__executor")
            .filter(pk=pk)
            .first()
        )
        if task is None:
            raise NotFound("Task not found.")
        record_audit(
            actor=request.user,
            action="admin.task.view",
            entity_type="Task",
            entity_id=str(task.pk),
            request=request,
        )
        #: The request travels with the serializer: the staff member is a
        #: participant, and the address on the task is theirs to read. Without
        #: it the serializer sees no viewer and redacts it for staff too.
        return Response(AdminTaskDetailSerializer(task, context={"request": request}).data)


class InterventionView(StaffAPIView):
    def post(self, request, pk: int):
        serializer = InterventionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        task = intervene_on_task(
            staff=request.user,
            task_id=pk,
            reason=data["reason"],
            target_status=data.get("target_status", TaskStatus.INTERVENTION_REQUIRED),
            request=request,
        )
        task = (
            Task.objects.select_related("category", "customer", "accepted_offer")
            .prefetch_related("state_history__actor", "offers__executor")
            .get(pk=task.pk)
        )
        #: The request travels with the serializer: the staff member is a
        #: participant, and the address on the task is theirs to read. Without
        #: it the serializer sees no viewer and redacts it for staff too.
        return Response(AdminTaskDetailSerializer(task, context={"request": request}).data)


class AuditLogListView(StaffListAPIView):
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        queryset = AuditLog.objects.select_related("actor")
        action = self.request.query_params.get("action")
        if action:
            queryset = queryset.filter(action=action)
        entity_type = self.request.query_params.get("entity_type")
        if entity_type:
            queryset = queryset.filter(entity_type=entity_type)
        return queryset.order_by("-created_at", "-id")


class AdminDisputeListView(StaffListAPIView):
    """Disputes waiting for a decision, newest first."""

    serializer_class = AdminDisputeSerializer

    def get_queryset(self):
        status_filter = self.request.query_params.get("status", "OPEN")
        rows = Dispute.objects.select_related("task", "opened_by").order_by("-created_at")
        if status_filter and status_filter.upper() != "ALL":
            rows = rows.filter(status=status_filter.upper())
        return rows


class StaffUnlockAccountView(StaffAPIView):
    """Staff lift a sign-in lock after checking who is asking.

    The lockout is real - ten wrong passwords and the account rests - and the
    first thing it needed in production was a way to lift it for a person who
    proved who they are. Staff with their authenticator clear the count and the
    lock; the number is the only thing this touches.
    """

    def post(self, request):
        from apps.accounts.serializers import StaffUnlockSerializer
        from apps.accounts.services import clear_login_lockout

        serializer = StaffUnlockSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = clear_login_lockout(phone=serializer.validated_data["phone"], staff=request.user)
        record_audit(
            actor=request.user,
            action="account.unlock",
            entity_type="user",
            entity_id=str(user.pk),
            after_state={"locked": False, "phone": user.phone},
        )
        return Response(
            {
                "phone": user.phone,
                "failed_login_count": user.failed_login_count,
                "locked": False,
            }
        )
