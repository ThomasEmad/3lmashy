"""Root URL configuration for the 3LMashy API."""

from django.urls import include, path

from core.health import liveness, readiness

urlpatterns = [
    path("healthz", liveness, name="health-liveness"),
    path("readyz", readiness, name="health-readiness"),
    path("api/v1/auth/", include("apps.accounts.urls")),
    path("api/v1/", include("apps.catalog.urls")),
    path("api/v1/", include("apps.marketplace.urls")),
    path("api/v1/notifications/", include("apps.notifications.urls")),
    path("api/v1/", include("apps.trips.urls")),
    path("api/v1/admin/", include("apps.audit.urls")),
]
