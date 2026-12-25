"""Validation of category field specifications and task category data."""

from __future__ import annotations

from typing import Any

from core.exceptions import ValidationFailed

FIELD_TYPES = {"text", "long_text", "integer", "number", "boolean", "choice"}
MAX_TEXT_LENGTH = 2000


def validate_field_spec(spec: Any) -> dict:
    """Validate one entry of ``Category.required_fields``."""
    if not isinstance(spec, dict):
        raise ValidationFailed("Each required field must be an object.")
    key = spec.get("key")
    if not isinstance(key, str) or not key.isidentifier():
        raise ValidationFailed("Each required field needs a valid 'key'.")
    field_type = spec.get("type", "text")
    if field_type not in FIELD_TYPES:
        raise ValidationFailed(f"Field {key!r} has an unsupported type {field_type!r}.")
    if field_type == "choice":
        options = spec.get("options")
        if not isinstance(options, list) or not options:
            raise ValidationFailed(f"Choice field {key!r} needs a non-empty 'options' list.")
    return {
        "key": key,
        "label_ar": str(spec.get("label_ar") or key),
        "label_en": str(spec.get("label_en") or key),
        "type": field_type,
        "required": bool(spec.get("required", True)),
        "max_length": int(spec.get("max_length") or MAX_TEXT_LENGTH),
        "options": spec.get("options") or [],
    }


def validate_category_data(specs: list[dict], data: Any) -> dict:
    """Validate a task's category-specific payload against *specs*."""
    if data is None:
        data = {}
    if not isinstance(data, dict):
        raise ValidationFailed(
            "Category data must be an object.", details={"field": "category_data"}
        )

    allowed = {spec.get("key") for spec in specs if isinstance(spec, dict)}
    unknown = sorted(set(data) - allowed)
    if unknown:
        raise ValidationFailed(
            "Unknown fields for this category.",
            details={"field": "category_data", "unknown_fields": unknown},
        )

    cleaned: dict[str, Any] = {}
    for raw_spec in specs:
        spec = validate_field_spec(raw_spec)
        key = spec["key"]
        value = data.get(key)
        is_empty = value is None or (isinstance(value, str) and not value.strip())
        if is_empty:
            if spec["required"]:
                raise ValidationFailed(
                    f"'{key}' is required for this category.",
                    details={"field": "category_data", "missing_field": key},
                )
            continue

        field_type = spec["type"]
        if field_type in {"text", "long_text"}:
            if not isinstance(value, str):
                raise ValidationFailed(
                    f"'{key}' must be text.", details={"field": "category_data", "field_key": key}
                )
            text = value.strip()
            if len(text) > spec["max_length"]:
                raise ValidationFailed(
                    f"'{key}' must be at most {spec['max_length']} characters.",
                    details={"field": "category_data", "field_key": key},
                )
            cleaned[key] = text
        elif field_type == "integer":
            if isinstance(value, bool) or not isinstance(value, int):
                raise ValidationFailed(
                    f"'{key}' must be a whole number.",
                    details={"field": "category_data", "field_key": key},
                )
            cleaned[key] = value
        elif field_type == "number":
            if isinstance(value, bool) or not isinstance(value, (int, float)):
                raise ValidationFailed(
                    f"'{key}' must be a number.",
                    details={"field": "category_data", "field_key": key},
                )
            cleaned[key] = value
        elif field_type == "boolean":
            if not isinstance(value, bool):
                raise ValidationFailed(
                    f"'{key}' must be true or false.",
                    details={"field": "category_data", "field_key": key},
                )
            cleaned[key] = value
        elif field_type == "choice":
            if value not in spec["options"]:
                raise ValidationFailed(
                    f"'{key}' must be one of {spec['options']}.",
                    details={"field": "category_data", "field_key": key},
                )
            cleaned[key] = value

    return cleaned
