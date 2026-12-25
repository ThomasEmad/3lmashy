"""Seed the four stage-1 categories and one staff account.

Idempotent: re-running updates the category definitions and never resets an
existing staff password.
"""

from __future__ import annotations

import os
import secrets
import string

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User
from apps.accounts.phones import PhoneError, normalize_phone
from apps.catalog.models import Category
from core.statuses import StaffRole, UserRole, VerificationStatus

CATEGORIES = [
    {
        "slug": "delivery",
        "name_ar": "توصيل طلب",
        "name_en": "Delivery",
        "description_ar": "توصيل طلب أو حاجة من مكان لمكان تاني داخل نفس المدينة.",
        "description_en": "Deliver an item from one place to another within the same city.",
        "required_fields": [
            {
                "key": "item_description",
                "label_ar": "وصف الطلب",
                "label_en": "Item description",
                "type": "text",
                "required": True,
                "max_length": 300,
            },
            {
                "key": "is_fragile",
                "label_ar": "قابل للكسر؟",
                "label_en": "Fragile?",
                "type": "boolean",
                "required": False,
            },
        ],
        "requires_qualification": False,
        "requires_evidence": True,
        "sort_order": 10,
    },
    {
        "slug": "purchase-and-deliver",
        "name_ar": "شراء وتوصيل",
        "name_en": "Purchase and deliver",
        "description_ar": "حدد اللي عايز تشتريه والمحل، والمنفذ هيشتريه ويوصلهولك.",
        "description_en": "Name the item and the shop; the executor buys it and delivers it.",
        "required_fields": [
            {
                "key": "item_description",
                "label_ar": "المشتريات المطلوبة",
                "label_en": "Items to buy",
                "type": "text",
                "required": True,
                "max_length": 500,
            },
            {
                "key": "store_name",
                "label_ar": "اسم المحل",
                "label_en": "Shop name",
                "type": "text",
                "required": True,
                "max_length": 200,
            },
        ],
        "requires_qualification": False,
        "requires_evidence": True,
        "sort_order": 20,
    },
    {
        "slug": "errand",
        "name_ar": "مشوار",
        "name_en": "Errand",
        "description_ar": "مشوار بسيط محتاج حد يخلصه بدالك.",
        "description_en": "A simple errand you need someone to run for you.",
        "required_fields": [
            {
                "key": "errand_description",
                "label_ar": "تفاصيل المشوار",
                "label_en": "Errand details",
                "type": "long_text",
                "required": True,
                "max_length": 1000,
            }
        ],
        "requires_qualification": False,
        "requires_evidence": False,
        "sort_order": 30,
    },
    {
        "slug": "custom",
        "name_ar": "طلب مخصص",
        "name_en": "Custom task",
        "description_ar": "أي طلب مش داخل في التصنيفات التانية، اكتبه بالتفصيل.",
        "description_en": "Anything that does not fit another category; describe it in detail.",
        "required_fields": [
            {
                "key": "task_details",
                "label_ar": "تفاصيل الطلب",
                "label_en": "Task details",
                "type": "long_text",
                "required": True,
                "max_length": 2000,
            }
        ],
        "requires_qualification": False,
        "requires_evidence": False,
        "sort_order": 40,
    },
]


def _generate_password(length: int = 16) -> str:
    alphabet = string.ascii_letters + string.digits + "!@#$%^&*"
    return "".join(secrets.choice(alphabet) for _ in range(length))


class Command(BaseCommand):
    help = "Seed stage-1 categories and a staff account."

    def add_arguments(self, parser):
        parser.add_argument(
            "--staff-phone",
            default=os.environ.get("SEED_STAFF_PHONE", "+201000000001"),
            help="Staff phone number (default: SEED_STAFF_PHONE or +201000000001).",
        )
        parser.add_argument(
            "--staff-password",
            default=os.environ.get("SEED_STAFF_PASSWORD"),
            help="Staff password. If omitted, a random one is generated and printed once.",
        )
        parser.add_argument(
            "--staff-name",
            default=os.environ.get("SEED_STAFF_NAME", "3LMashy Operations"),
            help="Staff display name.",
        )

    @transaction.atomic
    def handle(self, *args, **options):
        try:
            staff_phone = normalize_phone(options["staff_phone"])
        except PhoneError as exc:
            raise CommandError(str(exc)) from exc

        for spec in CATEGORIES:
            category, created = Category.objects.update_or_create(
                slug=spec["slug"],
                defaults={
                    "name_ar": spec["name_ar"],
                    "name_en": spec["name_en"],
                    "description_ar": spec["description_ar"],
                    "description_en": spec["description_en"],
                    "required_fields": spec["required_fields"],
                    "requires_qualification": spec["requires_qualification"],
                    "requires_evidence": spec["requires_evidence"],
                    "sort_order": spec["sort_order"],
                    "is_active": True,
                },
            )
            self.stdout.write(
                f"category {category.slug}: {'created' if created else 'updated'}"
            )

        staff = User.objects.filter(phone=staff_phone).first()
        password = options["staff_password"]
        generated = False
        if staff is None:
            if not password:
                password = _generate_password()
                generated = True
            staff = User.objects.create_user(
                phone=staff_phone,
                password=password,
                name=options["staff_name"],
                role=UserRole.STAFF,
                staff_role=StaffRole.SUPER_ADMIN,
                verification_status=VerificationStatus.VERIFIED,
                is_staff=True,
            )
            self.stdout.write(f"staff account created: {staff.phone}")
            if generated:
                self.stdout.write(
                    self.style.WARNING(
                        f"Generated staff password (shown once): {password}"
                    )
                )
        else:
            self.stdout.write(f"staff account already exists: {staff.phone} (password unchanged)")

        self.stdout.write(self.style.SUCCESS("stage 1 seed complete"))
