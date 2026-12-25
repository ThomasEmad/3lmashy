from django.urls import path

from apps.accounts import views

app_name = "accounts"

urlpatterns = [
    path("register/", views.RegisterView.as_view(), name="register"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path("me/", views.MeView.as_view(), name="me"),
    path("otp/send/", views.OTPRequestView.as_view(), name="otp-send"),
    path("otp/verify/", views.OTPVerifyView.as_view(), name="otp-verify"),
]
