from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import SavedAddress, User
from core.statuses import OTPPurpose, UserRole


class UserSerializer(serializers.ModelSerializer):
    is_phone_verified = serializers.BooleanField(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "phone",
            "email",
            "name",
            "role",
            "staff_role",
            "verification_status",
            "is_phone_verified",
            "risk_score",
            "created_at",
        ]
        read_only_fields = fields


class RegisterSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    email = serializers.EmailField(required=False, allow_blank=True, default="")
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    name = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(
        choices=[UserRole.CUSTOMER, UserRole.EXECUTOR], default=UserRole.CUSTOMER, required=False
    )


class PasswordResetStartSerializer(serializers.Serializer):
    email = serializers.EmailField()


class PasswordResetConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    code = serializers.CharField(max_length=12)
    password = serializers.CharField(max_length=128, write_only=True)


class StaffUnlockSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)


class LoginSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class _ChannelSerializer(serializers.Serializer):
    """A code goes to one place: a phone number or an email address."""

    phone = serializers.CharField(max_length=20, required=False, allow_blank=True, default="")
    email = serializers.EmailField(required=False, allow_blank=True, default="")

    def validate(self, attrs):
        if bool(attrs.get("phone")) == bool(attrs.get("email")):
            raise serializers.ValidationError(
                "Give either a phone number or an email address.",
                code="channel_required",
            )
        return attrs


class OTPRequestSerializer(_ChannelSerializer):
    purpose = serializers.ChoiceField(choices=OTPPurpose.choices, default=OTPPurpose.REGISTRATION)


class OTPVerifySerializer(_ChannelSerializer):
    purpose = serializers.ChoiceField(choices=OTPPurpose.choices, default=OTPPurpose.REGISTRATION)
    code = serializers.RegexField(r"^\d{4,8}$", error_messages={"invalid": "Enter the numeric code."})


class TotpCodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class TotpVerifySerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=400)
    code = serializers.CharField(max_length=20)


class PhoneAddSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)


class PhoneAddConfirmSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    code = serializers.CharField(max_length=8)


class SavedAddressSerializer(serializers.ModelSerializer):
    """One saved place: a short name and a pin."""

    class Meta:
        model = SavedAddress
        fields = ["id", "label", "address", "lat", "lng", "created_at"]
        read_only_fields = ["id", "created_at"]

    def validate_label(self, value: str) -> str:
        text = (value or "").strip()
        if not text:
            raise serializers.ValidationError("اكتب اسم قصير للمكان، زي البيت أو الشغل.")
        if len(text) > 40:
            raise serializers.ValidationError("الاسم طويل. خلّيه 40 حرف على الأكثر.")
        return text

    def validate_address(self, value: str) -> str:
        text = (value or "").strip()
        if not text:
            raise serializers.ValidationError("العنوان فاضي.")
        return text


class PasswordChangeSerializer(serializers.Serializer):
    """The old password proves the person, the new one replaces it."""

    current_password = serializers.CharField(write_only=True, max_length=128)
    new_password = serializers.CharField(write_only=True, min_length=8, max_length=128)
