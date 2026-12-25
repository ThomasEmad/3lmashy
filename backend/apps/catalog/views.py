"""Public category browsing and staff activation."""

from __future__ import annotations

from rest_framework import status
from rest_framework.generics import ListAPIView, RetrieveAPIView
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.audit.services import record_audit
from apps.catalog.models import Category
from apps.catalog.serializers import CategoryActivationSerializer, CategorySerializer
from core.exceptions import NotFound
from core.permissions import IsStaffMember, require_role
from core.statuses import UserRole


class CategoryListView(ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = CategorySerializer
    pagination_class = None

    def get_queryset(self):
        return Category.objects.filter(is_active=True)


class CategoryDetailView(RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = CategorySerializer

    def get_queryset(self):
        return Category.objects.filter(is_active=True)


class CategoryActivationView(APIView):
    """Staff-only activation switch for a category."""

    permission_classes = [IsStaffMember]

    def post(self, request, pk: int):
        require_role(request.user, UserRole.STAFF)
        serializer = CategoryActivationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        category = Category.objects.filter(pk=pk).first()
        if category is None:
            raise NotFound("Category not found.")

        before = {"is_active": category.is_active}
        category.is_active = serializer.validated_data["is_active"]
        category.save(update_fields=["is_active", "updated_at"])

        record_audit(
            actor=request.user,
            action="category.activate" if category.is_active else "category.deactivate",
            entity_type="Category",
            entity_id=str(category.pk),
            before_state=before,
            after_state={"is_active": category.is_active},
            request=request,
        )
        return Response(CategorySerializer(category).data, status=status.HTTP_200_OK)
