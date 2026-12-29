"""Trips API: register a journey, see what sits on it."""

from __future__ import annotations

from rest_framework import status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.trips.models import Trip
from apps.trips.serializers import TripCreateSerializer, TripSerializer
from apps.marketplace.services import location_visibility
from apps.trips.services import cancel_trip, create_trip, matches_for_trip
from core.exceptions import NotFound, RoleNotAllowed


class TripListCreateView(APIView):
    """An executor's own trips."""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        rows = Trip.objects.filter(executor=request.user).order_by("-departure_at")
        return Response(TripSerializer(rows, many=True).data)

    def post(self, request):
        serializer = TripCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        trip = create_trip(
            executor=request.user,
            origin_address=data["origin_address"],
            destination_address=data["destination_address"],
            departure_at=data["departure_at"],
            origin_lat=data.get("origin_lat"),
            origin_lng=data.get("origin_lng"),
            destination_lat=data.get("destination_lat"),
            destination_lng=data.get("destination_lng"),
            capacity_kg=data.get("capacity_kg"),
            transport_mode=data.get("transport_mode", ""),
            notes=data.get("notes", ""),
        )
        return Response(TripSerializer(trip).data, status=status.HTTP_201_CREATED)


class TripMatchesView(APIView):
    """Open tasks that sit on this trip's route."""

    permission_classes = [IsAuthenticated]

    def get(self, request, pk: int):
        trip = Trip.objects.filter(pk=pk).first()
        if trip is None:
            raise NotFound("Trip not found.")
        if trip.executor_id != request.user.pk:
            raise RoleNotAllowed("That is not your trip.")
        rows = matches_for_trip(trip)
        return Response(
            {
                "trip": TripSerializer(trip).data,
                #: The same rule as the task page, from the same function: this
                #: list used to read the raw columns, so the masked address on
                #: the detail came back unmasked here - one endpoint deep.
                "matches": [
                    {
                        "task_id": row["task"].pk,
                        "title": row["task"].title,
                        "pickup_address": location_visibility(
                            request.user, row["task"]
                        )["pickup_address"],
                        "destination_address": location_visibility(
                            request.user, row["task"]
                        )["destination_address"],
                        "order_value_piasters": row["task"].order_value_piasters,
                        "pickup_distance_km": row["pickup_distance_km"],
                        "dropoff_distance_km": row["dropoff_distance_km"],
                        "score": row["score"],
                    }
                    for row in rows
                ],
            }
        )


class TripCancelView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, pk: int):
        trip = cancel_trip(trip_id=pk, executor=request.user)
        return Response(TripSerializer(trip).data)
