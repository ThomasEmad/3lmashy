"""Delivery instructions: what to do at the door."""

from __future__ import annotations

import pytest

from apps.marketplace.services import create_task, publish_task, update_task
from core.exceptions import ValidationFailed
from tests.factories import TaskFactory

pytestmark = pytest.mark.django_db


def _create(customer, seeded, notes: str):
    return create_task(
        customer=customer,
        category_id=seeded["delivery"].pk,
        title="شنطة من الدقي",
        pickup_address="الدقي",
        destination_address="المهندسين",
        budget_egp="50.00",
        weight_kg=3,
        category_data={"item_description": "شنطة", "is_fragile": False},
        delivery_notes=notes,
    )


def test_the_customer_can_leave_instructions_for_the_door(seeded, customer):
    task = _create(customer, seeded, "الدور الرابع، جرس ٣، لو مفيش رد سيبها مع البواب")
    task.refresh_from_db()
    assert task.delivery_notes.startswith("الدور الرابع")


def test_instructions_are_optional(seeded, customer):
    task = _create(customer, seeded, "")
    assert task.delivery_notes == ""


def test_a_phone_number_in_the_instructions_is_refused(seeded, customer):
    with pytest.raises(ValidationFailed) as excinfo:
        _create(customer, seeded, "كلمني على 01012345678 لما توصل")
    assert excinfo.value.code == "contact_details_blocked"


def test_instructions_are_capped(seeded, customer):
    with pytest.raises(ValidationFailed) as excinfo:
        _create(customer, seeded, "ا" * 501)
    assert excinfo.value.details["field"] == "delivery_notes"


def test_the_customer_can_change_them_before_anyone_is_chosen(seeded, customer):
    task = publish_task(task_id=TaskFactory(customer=customer).pk, customer=customer)
    update_task(
        task_id=task.pk,
        customer=customer,
        changes={"delivery_notes": "سيبها مع البواب"},
    )
    task.refresh_from_db()
    assert task.delivery_notes == "سيبها مع البواب"
