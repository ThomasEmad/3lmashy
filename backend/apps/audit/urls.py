from django.urls import path

from apps.audit import views
from apps.catalog.views import CategoryActivationView

app_name = "admin"

urlpatterns = [
    path("dashboard/", views.DashboardView.as_view(), name="dashboard"),
    path("users/", views.AdminUserListView.as_view(), name="user-list"),
    path("tasks/", views.AdminTaskListView.as_view(), name="task-list"),
    path("tasks/<int:pk>/", views.AdminTaskDetailView.as_view(), name="task-detail"),
    path("tasks/<int:pk>/intervene/", views.InterventionView.as_view(), name="task-intervene"),
    path(
        "categories/<int:pk>/activation/",
        CategoryActivationView.as_view(),
        name="category-activation",
    ),
    path("disputes/", views.AdminDisputeListView.as_view(), name="dispute-list"),
    path("audit-log/", views.AuditLogListView.as_view(), name="audit-log"),
    path("users/unlock/", views.StaffUnlockAccountView.as_view(), name="user-unlock"),
]
