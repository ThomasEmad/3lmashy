"""The price we suggest when someone publishes a task (PRD 8).

The owner's formula, implemented as given:

    price = (15 + 5 * distance_km) * weight_factor * size_factor

    weight: خفيف (up to 5 kg) 1.0, متوسط (5 to 12) 1.25, تقيل (12 to 20) 1.5
    size:   صغير 1.0, متوسط 1.25, كبير 1.5
    floor:  25 whatever the distance
    above 20 kg it is a custom request at the تقيل factor, with no extra
    multiplier

The owner's two worked examples are tests: 2 km خفيف صغير is 25, and 10 km تقيل
كبير is 146. Rounded to the nearest pound.

Distance is the driving distance from OSRM's public router when it answers, and
the straight-line distance when it does not; which one was used is returned with
the price so the interface never has to guess.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request
from decimal import ROUND_HALF_UP, Decimal

from core.statuses import CUSTOM_WEIGHT_OVER_KG, SizeClass, WeightClass, weight_class_for

BASE_PIASTERS = 1_500
PER_KM_PIASTERS = 500

WEIGHT_FACTORS = {
    WeightClass.SMALL: 1.00,
    WeightClass.MEDIUM: 1.25,
    WeightClass.HEAVY: 1.50,
}

SIZE_FACTORS = {
    SizeClass.SMALL: 1.00,
    SizeClass.MEDIUM: 1.25,
    SizeClass.LARGE: 1.50,
}

MIN_PIASTERS = 2_500

#: Above 20 kg it is a custom request at the تقيل factor; no extra multiplier.
CUSTOM_FACTOR = 1.00

#: Beyond this the trip is not a city errand and the formula stops applying.
LONG_DISTANCE_KM = 50

#: A governorate boundary only means "intercity" past this distance. Greater
#: Cairo crosses one constantly, and a Dokki to Maadi errand is still a city
#: errand, so the boundary alone is not enough. The real routed Dokki to Maadi
#: trip measures 16 km, so the gate sits above it.
CROSS_GOVERNORATE_KM = 20

#: The governorates, as the geocoder writes them. Two pins whose addresses name
#: different governorates are an intercity trip: priced by agreement, not here.
GOVERNORATES = (
    "القاهرة", "الجيزة", "الإسكندرية", "القليوبية", "الشرقية", "الدقهلية", "البحيرة",
    "المنوفية", "الغربية", "كفر الشيخ", "دمياط", "بورسعيد", "الإسماعيلية", "السويس",
    "شمال سيناء", "جنوب سيناء", "الفيوم", "بني سويف", "المنيا", "أسيوط", "سوهاج",
    "قنا", "الأقصر", "أسوان", "البحر الأحمر", "الوادي الجديد", "مطروح",
)


def governorate_of(address: str | None) -> str | None:
    """The governorate named in a geocoded address, if one is named."""
    if not address:
        return None
    for name in GOVERNORATES:
        if name in address:
            return name
    return None


OSRM_URL = "https://router.project-osrm.org/route/v1/driving/{lon1},{lat1};{lon2},{lat2}?overview=false"
OSRM_TIMEOUT_SECONDS = 2.5


def straight_line_km(pickup, destination) -> float | None:
    if not pickup or not destination:
        return None
    from apps.trips.services import distance_km

    if None in (*pickup, *destination):
        return None
    km = distance_km(pickup[0], pickup[1], destination[0], destination[1])
    if km != km or km == float("inf"):
        return None
    return km


def routed_distance_km(pickup, destination) -> tuple[float | None, str]:
    """Driving distance from OSRM, falling back to the straight line.

    Returns the kilometres and which of the two it is, so the caller can say
    which one the price was built on.
    """
    straight = straight_line_km(pickup, destination)
    if straight is None:
        return None, "none"
    try:
        url = OSRM_URL.format(
            lon1=pickup[1], lat1=pickup[0], lon2=destination[1], lat2=destination[0]
        )
        request = urllib.request.Request(url, headers={"User-Agent": "3lmashy/0.1"})
        with urllib.request.urlopen(request, timeout=OSRM_TIMEOUT_SECONDS) as response:
            data = json.loads(response.read().decode("utf-8"))
        metres = data["routes"][0]["distance"]
        return round(metres / 1000.0, 2), "routed"
    except (urllib.error.URLError, TimeoutError, KeyError, IndexError, ValueError, OSError):
        return round(straight, 2), "straight"


def suggest_price(
    *,
    distance_km,
    weight_kg,
    size_class,
    distance_source: str = "routed",
    pickup_address: str | None = None,
    destination_address: str | None = None,
) -> dict:
    """Return the suggested price and the parts it was built from.

    Long or intercity trips get no number at all: those are priced by agreement
    between the two people, and a formula would only get in the way.
    """
    if distance_km is None:
        return {"suggested_piasters": None, "reason": "needs_locations", "factors": []}
    origin_gov = governorate_of(pickup_address)
    dest_gov = governorate_of(destination_address)
    if distance_km is not None and float(distance_km) > LONG_DISTANCE_KM:
        return {
            "suggested_piasters": None,
            "reason": "by_agreement",
            "distance_km": round(float(distance_km), 1),
            "distance_source": distance_source,
            "why": "long_distance",
            "factors": [],
        }
    if (
        origin_gov
        and dest_gov
        and origin_gov != dest_gov
        and float(distance_km) > CROSS_GOVERNORATE_KM
    ):
        return {
            "suggested_piasters": None,
            "reason": "by_agreement",
            "distance_km": round(float(distance_km), 1),
            "distance_source": distance_source,
            "why": "different_governorates",
            "factors": [],
        }
    if weight_kg is None:
        return {"suggested_piasters": None, "reason": "needs_weight", "factors": []}

    band = weight_class_for(weight_kg)
    size = size_class if size_class in SIZE_FACTORS else SizeClass.SMALL
    # A custom request is weighed as تقيل before its own multiplier applies.
    weight_factor = WEIGHT_FACTORS.get(band, WEIGHT_FACTORS[WeightClass.HEAVY])
    size_factor = SIZE_FACTORS[size]

    base_egp = 15 + 5 * float(distance_km)
    weighted = base_egp * weight_factor * size_factor
    custom = band == WeightClass.CUSTOM
    if custom:
        weighted *= CUSTOM_FACTOR

    # Money rounds half up: 62.5 is 63 pounds, not 62. The exact product is
    # reported next to the rounded price so the card can show its own
    # arithmetic instead of a headline that does not multiply out.
    exact_piasters = int((Decimal(str(weighted)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    egp = int(Decimal(str(weighted)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    suggested = max(MIN_PIASTERS, egp * 100)

    return {
        "suggested_piasters": suggested,
        "exact_piasters": exact_piasters,
        "distance_km": round(float(distance_km), 1),
        "distance_source": distance_source,
        "weight_kg": float(weight_kg),
        "weight_class": band,
        "size_class": size,
        "custom_request": custom,
        "reason": "ok",
        "factors": [
            {"code": "base", "detail": 15, "amount_piasters": 1_500},
            {"code": "distance", "detail": round(float(distance_km), 1), "amount_piasters": int(round(5 * float(distance_km) * 100))},
            {"code": "weight", "detail": band, "multiplier": weight_factor},
            {"code": "size", "detail": size, "multiplier": size_factor},
            {"code": "custom", "detail": 20, "multiplier": CUSTOM_FACTOR if custom else 1.0},
        ],
        "floor_applied": suggested == MIN_PIASTERS and egp * 100 < MIN_PIASTERS,
    }
