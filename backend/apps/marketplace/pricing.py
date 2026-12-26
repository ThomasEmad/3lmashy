"""The price we suggest when someone publishes a task (PRD 8).

The owner's formula, implemented as given:

    price = 15 + 6 * distance_km + weight_surcharge + size_surcharge

    weight: خفيف (up to 5 kg) 0, متوسط (5 to 12) 10, تقيل (12 to 20) 25
    size:   صغير 0, متوسط 5, كبير 15
    floor:  25 whatever the distance

    above 20 kg it is a custom request: the same formula plus 15 + 3 * distance

Distance is the driving distance from OSRM's public router when it answers, and
the straight-line distance when it does not; which one was used is returned with
the price so the interface never has to guess.
"""

from __future__ import annotations

import json
import urllib.error
import urllib.request

from core.statuses import CUSTOM_WEIGHT_OVER_KG, SizeClass, WeightClass, weight_class_for

BASE_PIASTERS = 1_500
PER_KM_PIASTERS = 600

WEIGHT_SURCHARGE = {
    WeightClass.SMALL: 0,
    WeightClass.MEDIUM: 1_000,
    WeightClass.HEAVY: 2_500,
}

SIZE_SURCHARGE = {
    SizeClass.SMALL: 0,
    SizeClass.MEDIUM: 500,
    SizeClass.LARGE: 1_500,
}

MIN_PIASTERS = 2_500

#: A custom request is the same trip plus this, and three pounds a kilometre.
CUSTOM_BASE_EXTRA = 1_500
CUSTOM_PER_KM = 300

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


def suggest_price(*, distance_km, weight_kg, size_class, distance_source: str = "routed") -> dict:
    """Return the suggested price and the parts it was built from."""
    if distance_km is None:
        return {"suggested_piasters": None, "reason": "needs_locations", "factors": []}
    if weight_kg is None:
        return {"suggested_piasters": None, "reason": "needs_weight", "factors": []}

    band = weight_class_for(weight_kg)
    size = size_class if size_class in SIZE_SURCHARGE else SizeClass.SMALL
    # A custom request is still weighed as تقيل; the custom part is added below.
    weight_extra = WEIGHT_SURCHARGE.get(band, WEIGHT_SURCHARGE[WeightClass.HEAVY])
    size_extra = SIZE_SURCHARGE[size]

    distance_part = BASE_PIASTERS + int(round(float(distance_km) * PER_KM_PIASTERS))
    total = distance_part + weight_extra + size_extra
    custom = band == WeightClass.CUSTOM
    if custom:
        total += CUSTOM_BASE_EXTRA + int(round(float(distance_km) * CUSTOM_PER_KM))
    suggested = max(MIN_PIASTERS, total)

    return {
        "suggested_piasters": suggested,
        "distance_km": round(float(distance_km), 1),
        "distance_source": distance_source,
        "weight_kg": float(weight_kg),
        "weight_class": band,
        "size_class": size,
        "custom_request": custom,
        "reason": "ok",
        "factors": [
            {"code": "distance", "detail": round(float(distance_km), 1), "amount_piasters": distance_part},
            {"code": "weight", "detail": band, "amount_piasters": weight_extra},
            {"code": "size", "detail": size, "amount_piasters": size_extra},
        ],
        "floor_applied": suggested == MIN_PIASTERS and total < MIN_PIASTERS,
    }
