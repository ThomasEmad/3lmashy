from django.urls import path

from apps.trips import views

app_name = "trips"

urlpatterns = [
    path("trips/", views.TripListCreateView.as_view(), name="trip-list"),
    path("trips/<int:pk>/matches/", views.TripMatchesView.as_view(), name="trip-matches"),
    path("trips/<int:pk>/cancel/", views.TripCancelView.as_view(), name="trip-cancel"),
]
