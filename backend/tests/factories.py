"""Model factories for tests."""

from __future__ import annotations

import factory
from factory.django import DjangoModelFactory

from apps.accounts.models import User
from apps.catalog.models import Category
from apps.marketplace.models import Task
from core.statuses import StaffRole, UserRole, VerificationStatus

DEFAULT_PASSWORD = "TestPass!2026"


class UserFactory(DjangoModelFactory):
    class Meta:
        model = User
        skip_postgeneration_save = True

    phone = factory.Sequence(lambda n: f"+2010{n:08d}")
    name = factory.Sequence(lambda n: f"User {n}")
    role = UserRole.CUSTOMER
    verification_status = VerificationStatus.VERIFIED

    @factory.post_generation
    def password(obj, create, extracted, **kwargs):
        obj.set_password(extracted or DEFAULT_PASSWORD)
        obj.save(update_fields=["password"])


class ExecutorFactory(UserFactory):
    role = UserRole.EXECUTOR


class StaffFactory(UserFactory):
    role = UserRole.STAFF
    staff_role = StaffRole.SUPER_ADMIN

    @factory.post_generation
    def totp_device(self, create, extracted, **kwargs):
        """Staff carry a confirmed authenticator: the server refuses staff tools without one."""
        if not create:
            return
        from django.utils import timezone

        from apps.accounts import totp
        from apps.accounts.models import TOTPDevice

        device = TOTPDevice(user=self, confirmed_at=timezone.now())
        device.set_secret(totp.generate_secret())
        device.save()


class CategoryFactory(DjangoModelFactory):
    class Meta:
        model = Category

    slug = factory.Sequence(lambda n: f"category-{n}")
    name_ar = factory.Sequence(lambda n: f"تصنيف {n}")
    name_en = factory.Sequence(lambda n: f"Category {n}")
    required_fields = factory.LazyFunction(
        lambda: [
            {
                "key": "item_description",
                "label_ar": "وصف الطلب",
                "label_en": "Item description",
                "type": "text",
                "required": True,
                "max_length": 300,
            }
        ]
    )


class TaskFactory(DjangoModelFactory):
    class Meta:
        model = Task

    customer = factory.SubFactory(UserFactory)
    category = factory.SubFactory(CategoryFactory)
    title = factory.Sequence(lambda n: f"Task {n}")
    pickup_address = "١٢ شارع الجيش، القاهرة"
    destination_address = "٥ شارع الهرم، الجيزة"
    budget_piasters = 5000
    approved_purchase_amount_piasters = 0
    commission_piasters = 0
    service_fee_piasters = 0
    order_value_piasters = 5000
    status = "CREATED"
