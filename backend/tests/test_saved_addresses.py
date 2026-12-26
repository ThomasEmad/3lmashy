"""Saved places: the two or three addresses a person actually reuses."""

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from apps.accounts.models import SavedAddress

pytestmark = pytest.mark.django_db

BODY = {"label": "البيت", "address": "٤ شارع سليمان جوهر، الدقي", "lat": "30.038895", "lng": "31.212556"}


def test_a_person_saves_a_place_and_sees_it_again(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    created = client.post("/api/v1/auth/me/addresses/", BODY, format="json")
    assert created.status_code == 201
    rows = client.get("/api/v1/auth/me/addresses/").json()
    assert [row["label"] for row in rows] == ["البيت"]
    assert rows[0]["address"] == BODY["address"]


def test_two_people_can_use_the_same_label(seeded, customer, executor):
    for user in (customer, executor):
        client = APIClient()
        client.force_authenticate(user)
        assert client.post("/api/v1/auth/me/addresses/", BODY, format="json").status_code == 201


def test_the_same_label_twice_is_refused_with_a_reason(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    client.post("/api/v1/auth/me/addresses/", BODY, format="json")
    again = client.post("/api/v1/auth/me/addresses/", BODY, format="json")
    assert again.status_code == 422
    assert again.json()["error"]["code"] == "saved_address_duplicate_label"


def test_a_blank_label_is_refused(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    response = client.post("/api/v1/auth/me/addresses/", {**BODY, "label": "  "}, format="json")
    assert response.status_code == 400


def test_deleting_only_touches_your_own(seeded, customer, executor):
    owner = APIClient()
    owner.force_authenticate(customer)
    row_id = owner.post("/api/v1/auth/me/addresses/", BODY, format="json").json()["id"]

    other = APIClient()
    other.force_authenticate(executor)
    assert other.delete(f"/api/v1/auth/me/addresses/{row_id}/").status_code == 404
    assert SavedAddress.objects.filter(pk=row_id).exists()

    assert owner.delete(f"/api/v1/auth/me/addresses/{row_id}/").status_code == 204
    assert not SavedAddress.objects.filter(pk=row_id).exists()


def test_the_list_has_a_ceiling(seeded, customer):
    client = APIClient()
    client.force_authenticate(customer)
    for index in range(10):
        body = {**BODY, "label": f"مكان {index}"}
        assert client.post("/api/v1/auth/me/addresses/", body, format="json").status_code == 201
    eleventh = client.post("/api/v1/auth/me/addresses/", {**BODY, "label": "مكان 11"}, format="json")
    assert eleventh.status_code == 422
    assert eleventh.json()["error"]["code"] == "saved_address_limit"
