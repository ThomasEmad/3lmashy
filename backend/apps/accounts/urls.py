from django.urls import path

from apps.accounts import views

app_name = "accounts"

urlpatterns = [
    path("csrf/", views.CsrfTokenView.as_view(), name="csrf"),
    path("register/", views.RegisterView.as_view(), name="register"),
    path("login/", views.LoginView.as_view(), name="login"),
    path("logout/", views.LogoutView.as_view(), name="logout"),
    path(
        "password/change/",
        views.PasswordChangeView.as_view(),
        name="password-change",
    ),
    path("password/reset/start/", views.PasswordResetStartView.as_view(), name="password-reset-start"),
    path(
        "password/reset/confirm/",
        views.PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),
    path("me/", views.MeView.as_view(), name="me"),
    path("otp/send/", views.OTPRequestView.as_view(), name="otp-send"),
    path("otp/verify/", views.OTPVerifyView.as_view(), name="otp-verify"),
    path("otp/dev-code/", views.DevOTPCodeView.as_view(), name="otp-dev-code"),
    path("totp/status/", views.TotpStatusView.as_view(), name="totp-status"),
    path("totp/enroll/", views.TotpEnrollView.as_view(), name="totp-enroll"),
    path("totp/confirm/", views.TotpConfirmView.as_view(), name="totp-confirm"),
    path("totp/disable/", views.TotpDisableView.as_view(), name="totp-disable"),
    path("totp/verify/", views.TotpVerifyLoginView.as_view(), name="totp-verify"),
    path("phone/", views.PhoneAddView.as_view(), name="phone-add"),
    path("phone/confirm/", views.PhoneAddConfirmView.as_view(), name="phone-add-confirm"),
    path("me/addresses/", views.SavedAddressListCreateView.as_view(), name="saved-addresses"),
    path("me/addresses/<int:pk>/", views.SavedAddressDetailView.as_view(), name="saved-address-detail"),
    path("google/start/", views.GoogleStartView.as_view(), name="google-start"),
    path("google/callback/", views.GoogleCallbackView.as_view(), name="google-callback"),
]
