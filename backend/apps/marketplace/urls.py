from django.urls import path

from apps.marketplace import views

app_name = "marketplace"

urlpatterns = [
    path("tasks/", views.TaskListCreateView.as_view(), name="task-list"),
    path("tasks/<int:pk>/", views.TaskDetailView.as_view(), name="task-detail"),
    path("tasks/<int:pk>/publish/", views.TaskPublishView.as_view(), name="task-publish"),
    path("tasks/<int:pk>/accept/", views.TaskAcceptView.as_view(), name="task-accept"),
    path("tasks/<int:pk>/transitions/", views.TaskTransitionView.as_view(), name="task-transition"),
]
