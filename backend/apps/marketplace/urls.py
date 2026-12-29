from django.urls import path

from apps.marketplace import views

app_name = "marketplace"

urlpatterns = [
    path("pricing/suggestion/", views.PriceSuggestionView.as_view(), name="price-suggestion"),
    path("tasks/", views.TaskListCreateView.as_view(), name="task-list"),
    path("tasks/<int:pk>/", views.TaskDetailView.as_view(), name="task-detail"),
    path("tasks/<int:pk>/edit/", views.TaskUpdateView.as_view(), name="task-edit"),
    path("tasks/<int:pk>/publish/", views.TaskPublishView.as_view(), name="task-publish"),
    path("tasks/<int:pk>/accept/", views.TaskAcceptView.as_view(), name="task-accept"),
    path("tasks/<int:pk>/release/", views.TaskReleaseView.as_view(), name="task-release"),
    path("tasks/open-count/", views.OpenTaskCountView.as_view(), name="task-open-count"),
    path("tasks/<int:pk>/transitions/", views.TaskTransitionView.as_view(), name="task-transition"),
    path("tasks/<int:pk>/offers/", views.TaskOfferListCreateView.as_view(), name="task-offers"),
    path("offers/<int:pk>/withdraw/", views.OfferWithdrawView.as_view(), name="offer-withdraw"),
    path("offers/<int:pk>/select/", views.OfferSelectView.as_view(), name="offer-select"),
    path("tasks/<int:pk>/codes/<str:kind>/", views.TaskCodeView.as_view(), name="task-code"),
    path("tasks/<int:pk>/evidence/", views.TaskEvidenceView.as_view(), name="task-evidence"),
    path(
        "tasks/<int:pk>/evidence/<int:evidence_id>/",
        views.TaskEvidenceDetailView.as_view(),
        name="task-evidence-detail",
    ),
    path("me/active-tasks/", views.MyActiveTasksView.as_view(), name="my-active-tasks"),
    path("me/earnings/", views.MyEarningsView.as_view(), name="my-earnings"),
    path("me/wallet/", views.MyWalletView.as_view(), name="my-wallet"),
    path("me/withdrawals/", views.MyWithdrawalsView.as_view(), name="my-withdrawals"),
    path(
        "withdrawals/<int:pk>/decision/",
        views.WithdrawalDecisionView.as_view(),
        name="withdrawal-decision",
    ),
    path("me/offers/", views.MyOffersView.as_view(), name="my-offers"),
    path("tasks/<int:pk>/messages/", views.TaskMessageListCreateView.as_view(), name="task-messages"),
    path("tasks/<int:pk>/no-answer/", views.TaskNoAnswerView.as_view(), name="task-no-answer"),
    path("tasks/<int:pk>/escrow/", views.TaskEscrowView.as_view(), name="task-escrow"),
    path("tasks/<int:pk>/disputes/", views.TaskDisputeListCreateView.as_view(), name="task-disputes"),
    path("disputes/<int:pk>/resolve/", views.DisputeResolveView.as_view(), name="dispute-resolve"),
    path("tasks/<int:pk>/ratings/", views.TaskRatingListCreateView.as_view(), name="task-ratings"),
    path("tasks/<int:pk>/location/", views.TaskLocationView.as_view(), name="task-location"),
]
