"""DRF exception handler producing one stable error envelope."""

from __future__ import annotations

import logging

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404
from rest_framework import status
from rest_framework.exceptions import APIException, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from core.exceptions import DomainError

logger = logging.getLogger("3lmashy.errors")


def _envelope(code: str, message: str, details=None) -> dict:
    payload = {"code": code, "message": message}
    if details is not None:
        payload["details"] = details
    return {"error": payload}


def _first_message(detail) -> str:
    if isinstance(detail, dict):
        for key, value in detail.items():
            text = _first_message(value)
            if text:
                return f"{key}: {text}" if key != "detail" else text
        return ""
    if isinstance(detail, (list, tuple)):
        for item in detail:
            text = _first_message(item)
            if text:
                return text
        return ""
    return str(detail)


def exception_handler(exc, context):
    """Translate domain and DRF exceptions into ``{"error": {...}}``."""
    if isinstance(exc, DomainError):
        return Response(
            _envelope(exc.code, exc.message, exc.details or None),
            status=exc.status_code,
        )

    if isinstance(exc, Http404):
        return Response(_envelope("not_found", "The requested resource does not exist."), status=404)

    if isinstance(exc, (DjangoPermissionDenied, PermissionDenied)):
        return Response(
            _envelope("permission_denied", "You do not have permission to perform this action."),
            status=403,
        )

    response = drf_exception_handler(exc, context)
    if response is None:
        logger.exception("Unhandled server error", exc_info=exc)
        return Response(
            _envelope("server_error", "An unexpected error occurred."),
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    detail = response.data
    if isinstance(exc, APIException):
        code = getattr(exc, "default_code", "error")
        message = _first_message(detail) or str(exc.detail)
        if isinstance(detail, dict) and set(detail.keys()) == {"detail"}:
            details = None
        else:
            details = detail
        if response.status_code == 400 and code in {"invalid", "error"}:
            code = "validation_error"
        return Response(_envelope(code, message, details), status=response.status_code)

    return response
