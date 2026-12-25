"""Demo data for local development and screenshots.

Not production data: it creates named demo accounts with a known password and a
handful of tasks in different states so the interface can be reviewed with real
API responses.
"""

from __future__ import annotations

from decimal import Decimal

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import User
from apps.audit.services import intervene_on_task
from apps.catalog.models import Category
from apps.marketplace.models import Task
from apps.marketplace.services import accept_task, create_task, publish_task
from apps.marketplace.state_service import apply_transition
from core.statuses import StaffRole, UserRole, VerificationStatus

PASSWORD = "DemoPass!2026"


class Command(BaseCommand):
    help = "Create demo accounts and tasks for local review."

    def add_arguments(self, parser):
        parser.add_argument("--password", default=PASSWORD)

    @transaction.atomic
    def handle(self, *args, **options):
        password = options["password"]
        staff = User.objects.filter(role=UserRole.STAFF).first()
        if staff is None:
            self.stderr.write("Run seed_stage1 first: no staff account exists.")
            return

        def person(phone: str, name: str, role: str) -> User:
            user = User.objects.filter(phone=phone).first()
            if user is None:
                user = User.objects.create_user(
                    phone=phone,
                    password=password,
                    name=name,
                    role=role,
                    verification_status=VerificationStatus.VERIFIED,
                )
                user.phone_verified_at = user.created_at
                user.save(update_fields=["phone_verified_at"])
            return user

        customer = person("+201000000002", "منة الله أحمد", UserRole.CUSTOMER)
        second_customer = person("+201000000004", "كريم مصطفى", UserRole.CUSTOMER)
        executor = person("+201000000003", "أحمد سيد", UserRole.EXECUTOR)

        demo_phones = ["+201000000002", "+201000000004"]
        if Task.objects.filter(customer__phone__in=demo_phones).exists():
            self.stdout.write("demo tasks already exist; accounts ensured")
            return

        delivery = Category.objects.get(slug="delivery")
        purchase = Category.objects.get(slug="purchase-and-deliver")
        errand = Category.objects.get(slug="errand")

        def make(category, owner, **kwargs):
            return create_task(customer=owner, category_id=category.id, **kwargs)

        published_one = make(
            delivery,
            customer,
            title="شنطة سفر من وسط البلد للهرم",
            description="شنطة سفر صغيرة، مش تقيلة، محتاجة حد يوصّلها قبل المغرب.",
            category_data={"item_description": "شنطة سفر صغيرة", "is_fragile": False},
            pickup_address="١٢ شارع الجيش، وسط البلد، القاهرة",
            pickup_lat=Decimal("30.053100"),
            pickup_lng=Decimal("31.246900"),
            destination_lat=Decimal("30.005900"),
            destination_lng=Decimal("31.208900"),
            destination_address="٥ شارع الهرم، الجيزة",
            budget_egp=Decimal("80.00"),
        )
        publish_task(task_id=published_one.pk, customer=customer)

        published_two = make(
            purchase,
            second_customer,
            title="فطار من محل الحلواني",
            description="عايز فطار لعيلتي: فول وطعمية وعيش، من فرع الحلواني اللي في مصر الجديدة.",
            category_data={"item_description": "فول وطعمية وعيش فينو", "store_name": "الحلواني"},
            pickup_address="الحلواني، مصر الجديدة، القاهرة",
            pickup_lat=Decimal("30.091000"),
            pickup_lng=Decimal("31.323000"),
            destination_lat=Decimal("30.062600"),
            destination_lng=Decimal("31.330000"),
            destination_address="١٠ شارع النصر، مدينة نصر، القاهرة",
            budget_egp=Decimal("60.00"),
            approved_purchase_amount_egp=Decimal("150.00"),
        )
        publish_task(task_id=published_two.pk, customer=second_customer)

        published_three = make(
            errand,
            customer,
            title="استلام أوراق من مكتبة مدبولي",
            category_data={"errand_description": "استلام ظرف أوراق مدفوع بالفعل وتسليمه ليا."},
            pickup_address="مكتبة مدبولي، شارع طلعت حرب، القاهرة",
            pickup_lat=Decimal("30.048900"),
            pickup_lng=Decimal("31.240900"),
            destination_lat=Decimal("30.038000"),
            destination_lng=Decimal("31.211000"),
            destination_address="٧ شارع التحرير، الدقي، الجيزة",
            budget_egp=Decimal("45.00"),
        )
        publish_task(task_id=published_three.pk, customer=customer)

        accepted = make(
            delivery,
            customer,
            title="توصيل مفتاح شقة لأخويا",
            description="مفتاح شقة محتاج حد يوصّله لأخويا في المهندسين.",
            category_data={"item_description": "مفتاح شقة", "is_fragile": False},
            pickup_address="٣ شارع جامعة الدول، المهندسين، الجيزة",
            pickup_lat=Decimal("30.056100"),
            pickup_lng=Decimal("31.199500"),
            destination_lat=Decimal("30.059900"),
            destination_lng=Decimal("31.201900"),
            destination_address="٩ شارع شهاب، المهندسين، الجيزة",
            budget_egp=Decimal("50.00"),
        )
        publish_task(task_id=accepted.pk, customer=customer)
        accept_task(task_id=accepted.pk, executor=executor)

        in_transit = make(
            purchase,
            second_customer,
            title="شراء دوا من صيدلية العزبي",
            description="روشتة بسيطة، الصيدلية في نفس الشارع.",
            category_data={"item_description": "دوا روشتة", "store_name": "صيدلية العزبي"},
            pickup_address="صيدلية العزبي، شارع فيصل، الجيزة",
            pickup_lat=Decimal("30.011900"),
            pickup_lng=Decimal("31.181000"),
            destination_lat=Decimal("29.997700"),
            destination_lng=Decimal("31.170900"),
            destination_address="٢ شارع العشرين، فيصل، الجيزة",
            budget_egp=Decimal("70.00"),
            approved_purchase_amount_egp=Decimal("120.00"),
        )
        publish_task(task_id=in_transit.pk, customer=second_customer)
        accept_task(task_id=in_transit.pk, executor=executor)
        for status in ("GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT"):
            apply_transition(task_id=in_transit.pk, to_status=status, actor=executor)

        asyut_one = make(
            delivery,
            customer,
            title="شنطة من محطة أسيوط لجامعة أسيوط",
            description="شنطة كتب، حد رايح ناحية الجامعة الصبح.",
            category_data={"item_description": "شنطة كتب", "is_fragile": False},
            pickup_address="محطة سكة حديد أسيوط",
            pickup_lat=Decimal("27.187900"),
            pickup_lng=Decimal("31.172300"),
            destination_address="جامعة أسيوط، الوليدية",
            destination_lat=Decimal("27.186800"),
            destination_lng=Decimal("31.174900"),
            budget_egp=Decimal("35.00"),
        )
        publish_task(task_id=asyut_one.pk, customer=customer)

        asyut_two = make(
            errand,
            second_customer,
            title="دوا من صيدلية في القيسارية",
            category_data={"errand_description": "استلام دوا مدفوع من صيدلية القيسارية."},
            pickup_address="شارع القيسارية، أسيوط",
            pickup_lat=Decimal("27.181100"),
            pickup_lng=Decimal("31.183900"),
            destination_address="شارع الجمهورية، أسيوط",
            destination_lat=Decimal("27.183700"),
            destination_lng=Decimal("31.179800"),
            budget_egp=Decimal("25.00"),
        )
        publish_task(task_id=asyut_two.pk, customer=second_customer)

        delivered = make(
            delivery,
            customer,
            title="توصيل لابتوب لمكتب الشركة",
            category_data={"item_description": "لابتوب في شنطة", "is_fragile": True},
            pickup_address="برج النيل، كورنيش المعادي، القاهرة",
            pickup_lat=Decimal("29.960300"),
            pickup_lng=Decimal("31.229900"),
            destination_lat=Decimal("29.971100"),
            destination_lng=Decimal("30.945900"),
            destination_address="مول العرب، ٦ أكتوبر، الجيزة",
            budget_egp=Decimal("120.00"),
        )
        publish_task(task_id=delivered.pk, customer=customer)
        accept_task(task_id=delivered.pk, executor=executor)
        for status in ("GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT", "DELIVERED"):
            apply_transition(task_id=delivered.pk, to_status=status, actor=executor)

        completed = make(
            errand,
            second_customer,
            title="استلام شهادة من الجامعة",
            category_data={"errand_description": "استلام شهادة تخرج من شؤون الطلاب."},
            pickup_address="شؤون الطلاب، جامعة القاهرة، الجيزة",
            pickup_lat=Decimal("30.026300"),
            pickup_lng=Decimal("31.206200"),
            destination_lat=Decimal("30.038100"),
            destination_lng=Decimal("31.200600"),
            destination_address="١٥ شارع الثورة، الدقي، الجيزة",
            budget_egp=Decimal("90.00"),
        )
        publish_task(task_id=completed.pk, customer=second_customer)
        accept_task(task_id=completed.pk, executor=executor)
        for status in ("GOING_TO_PICKUP", "PICKED_UP", "IN_TRANSIT", "DELIVERED"):
            apply_transition(task_id=completed.pk, to_status=status, actor=executor)
        # The customer confirms receipt; the executor cannot complete a task.
        apply_transition(task_id=completed.pk, to_status="COMPLETED", actor=second_customer)

        flagged = make(
            delivery,
            customer,
            title="توصيل شنطة من غير بيانات واضحة",
            description="العميل رفض يوضح محتوى الشنطة.",
            category_data={"item_description": "شنطة مقفولة", "is_fragile": False},
            pickup_address="محطة مترو العتبة، القاهرة",
            pickup_lat=Decimal("30.045800"),
            pickup_lng=Decimal("31.245100"),
            destination_lat=Decimal("30.054300"),
            destination_lng=Decimal("31.246900"),
            destination_address="شارع الجيش، القاهرة",
            budget_egp=Decimal("100.00"),
        )
        publish_task(task_id=flagged.pk, customer=customer)
        accept_task(task_id=flagged.pk, executor=executor)
        intervene_on_task(
            staff=staff,
            task_id=flagged.pk,
            reason="العميل رفض الإفصاح عن محتوى الشنطة، والطلب محتاج مراجعة قبل التنفيذ.",
        )

        self.stdout.write(
            self.style.SUCCESS(
                f"demo data ready: {Task.objects.count()} tasks, "
                f"customer {customer.phone}, executor {executor.phone}, password {password}"
            )
        )
