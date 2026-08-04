import os
from hmac import compare_digest

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse


API_TOKEN_HEADER = "X-Jarvis-Token"
ALLOWED_ORIGINS = [
    "null",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def _request_is_authorized(request: Request) -> bool:
    expected = os.environ.get("JARVIS_API_TOKEN", "")
    if not expected:
        return True
    supplied = request.headers.get(API_TOKEN_HEADER, "")
    return compare_digest(expected, supplied)


class ApiTokenMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        if request.method == "OPTIONS" or request.url.path == "/health":
            return await call_next(request)
        if not _request_is_authorized(request):
            return JSONResponse(status_code=401, content={"detail": "Unauthorized"})
        return await call_next(request)
