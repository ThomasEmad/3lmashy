"""Request correlation and structured request logging."""

from __future__ import annotations

import logging
import time
import uuid

logger = logging.getLogger("3lmashy.requests")


class RequestIDMiddleware:
    header_name = "HTTP_X_REQUEST_ID"

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        request.request_id = request.META.get(self.header_name) or uuid.uuid4().hex
        response = self.get_response(request)
        response["X-Request-ID"] = request.request_id
        return response


class StructuredRequestLogMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        started = time.monotonic()
        response = self.get_response(request)
        duration_ms = round((time.monotonic() - started) * 1000, 2)
        user = getattr(request, "user", None)
        logger.info(
            "request",
            extra={
                "event": "http_request",
                "method": request.method,
                "path": request.path,
                "status": response.status_code,
                "duration_ms": duration_ms,
                "request_id": getattr(request, "request_id", None),
                "user_id": getattr(user, "id", None)
                if getattr(user, "is_authenticated", False)
                else None,
            },
        )
        return response


class ApiSlashMiddleware:
    """Accept ``/api/...`` paths with or without a trailing slash.

    The Next.js rewrite proxy forwards ``/api/v1/auth/login/`` as
    ``/api/v1/auth/login`` (it drops the trailing slash). With APPEND_SLASH on,
    Django answered with a 308 back to the slashed path and the browser looped.
    Normalising the path here keeps both callers working and avoids redirects.
    """

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        path = request.path_info
        if path.startswith("/api/") and not path.endswith("/"):
            request.path_info = f"{path}/"
        return self.get_response(request)
