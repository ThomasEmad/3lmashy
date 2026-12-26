"""Trip payloads."""

from __future__ import annotations

from rest_framework import serializers

from apps.trips.models import Trip


class TripSerializer(serializers.ModelSerializer):
    status_label = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = Trip
        fields = [
            "id",
            "executor",
            "origin_address",
            "origin_lat",
            "origin_lng",
            "destination_address",
            "destination_lat",
            "destination_lng",
            "departure_at",
            "arrival_at",
            "capacity_kg",
            "transport_mode",
            "status",
            "status_label",
            "notes",
            "created_at",
        ]


class TripCreateSerializer(serializers.Serializer):
    origin_address = serializers.CharField(max_length=300)
    destination_address = serializers.CharField(max_length=300)
    departure_at = serializers.DateTimeField()
    origin_lat = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    origin_lng = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    destination_lat = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    destination_lng = serializers.DecimalField(max_digits=9, decimal_places=6, required=False, allow_null=True)
    capacity_kg = serializers.DecimalField(
        max_digits=8, decimal_places=2, required=False, allow_null=True
    )
    transport_mode = serializers.CharField(required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
