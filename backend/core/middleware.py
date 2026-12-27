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


class RequestBodyLimitMiddleware:
    """Refuse a body too big for this API, before it is read.

    A person pasting a long shopping list into a description saw a gateway error
    instead of a sentence: the body reached the worker and the request died there.
    The serializer caps each field, but a 50KB body never needs to be parsed to
    know it is not one of ours, so it is refused at the door with a message the
    page can show.
    """

    #: Larger than any honest request here (the biggest is a task with its
    #: category data), far smaller than the bodies that were killing the worker.
    MAX_BODY_BYTES = 64 * 1024
    MESSAGE = "الطلب أكبر من اللازم. قصّر النص وجرّب تاني."

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        try:
            length = int(request.META.get("CONTENT_LENGTH") or 0)
        except (TypeError, ValueError):
            length = 0
        if length > self.MAX_BODY_BYTES:
            from django.http import JsonResponse

            return JsonResponse(
                {"error": {"code": "request_too_large", "message": self.MESSAGE}},
                status=413,
            )
        return self.get_response(request)
