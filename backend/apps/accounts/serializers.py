from __future__ import annotations

from rest_framework import serializers

from apps.accounts.models import User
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
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    name = serializers.CharField(max_length=150)
    role = serializers.ChoiceField(
        choices=[UserRole.CUSTOMER, UserRole.EXECUTOR], default=UserRole.CUSTOMER, required=False
    )


class LoginSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    password = serializers.CharField(write_only=True, trim_whitespace=False)


class OTPRequestSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    purpose = serializers.ChoiceField(choices=OTPPurpose.choices, default=OTPPurpose.REGISTRATION)


class OTPVerifySerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=20)
    purpose = serializers.ChoiceField(choices=OTPPurpose.choices, default=OTPPurpose.REGISTRATION)
    code = serializers.RegexField(r"^\d{4,8}$", error_messages={"invalid": "Enter the numeric code."})


class TotpCodeSerializer(serializers.Serializer):
    code = serializers.CharField(max_length=20)


class TotpVerifySerializer(serializers.Serializer):
    challenge = serializers.CharField(max_length=400)
    code = serializers.CharField(max_length=20)
