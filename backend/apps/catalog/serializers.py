from __future__ import annotations

from rest_framework import serializers

from apps.catalog.models import Category
from core.money import format_egp


class CategorySerializer(serializers.ModelSerializer):
    deposit_min_egp = serializers.SerializerMethodField()
    deposit_max_egp = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            "id",
            "slug",
            "name_ar",
            "name_en",
            "description_ar",
            "description_en",
            "required_fields",
            "requires_qualification",
            "requires_evidence",
            "deposit_min_piasters",
            "deposit_max_piasters",
            "deposit_min_egp",
            "deposit_max_egp",
            "sort_order",
            "is_active",
        ]

    def get_deposit_min_egp(self, obj: Category) -> str:
        return format_egp(obj.deposit_min_piasters)

    def get_deposit_max_egp(self, obj: Category) -> str:
        return format_egp(obj.deposit_max_piasters)


class CategoryActivationSerializer(serializers.Serializer):
    is_active = serializers.BooleanField()
