"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.middleware.trustedhost import TrustedHostMiddleware

from .api.router import create_api_router
from .config import Settings, load_settings
from .database import migrate, audit_actor
from .services.whiteoutstats import WhiteoutStatsScheduler
from .services.calendar import renew_schedules
from .services.whiteout_state_delivery import HOST as STATE_DELIVERY_HOST, run_delivery
from .services.discord_auth import CALLBACK_PATH, DiscordAccess, SESSION_PREFIX
from .services.sessions import COOKIE_NAME

logger = logging.getLogger("vzn.api")


class HideDiscordCallback(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        # Uvicorn access records include the request query, which contains OAuth codes.
        args = record.args
        return not (isinstance(args, tuple) and len(args) == 5
                    and str(args[2]).split("?", 1)[0] == CALLBACK_PATH)


def create_app(settings_override: Settings | None = None) -> FastAPI:
    settings = settings_override or load_settings()

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        migrate(settings.database_path)
        scheduler = WhiteoutStatsScheduler(settings.database_path, settings)
        await scheduler.start()
        stop = asyncio.Event()
        async def renew_calendar():
            while not stop.is_set():
                try:
                    await asyncio.to_thread(renew_schedules,settings.database_path)
                except Exception:
                    logger.exception("Calendar renewal failed")
                try:
                    await asyncio.wait_for(stop.wait(),timeout=3600)
                except TimeoutError:
                    pass
        renewal = asyncio.create_task(renew_calendar(),name="calendar-renewal")
        delivery = (asyncio.create_task(run_delivery(settings.database_path,stop),name="whiteout-state-delivery")
                    if settings.is_production and STATE_DELIVERY_HOST in settings.allowed_hosts else None)
        try:
            yield
        finally:
            stop.set()
            await renewal
            if delivery is not None:
                await delivery
            await scheduler.stop()

    app = FastAPI(
        title=settings.app_name,
        docs_url=None if settings.is_production else "/api/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/api/openapi.json",
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.discord_access = DiscordAccess(settings)
    access_logger = logging.getLogger("uvicorn.access")
    if not any(isinstance(item, HideDiscordCallback) for item in access_logger.filters):
        access_logger.addFilter(HideDiscordCallback())
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(settings.allowed_hosts))
    app.include_router(create_api_router(settings))

    @app.middleware("http")
    async def security_headers(request: Request, call_next):
        token=audit_actor.set("admin")
        try:
            raw = request.cookies.get(COOKIE_NAME, "")
            if request.url.path.startswith("/api/v1/") and raw.startswith(SESSION_PREFIX):
                await app.state.discord_access.revalidate(raw)
            response = await call_next(request)
        finally:
            audit_actor.reset(token)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, _error: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "error": {
                    "code": "validation_error",
                    "message": "The request contains invalid data.",
                }
            },
        )

    @app.exception_handler(HTTPException)
    async def http_error(_request: Request, error: HTTPException) -> JSONResponse:
        return JSONResponse(
            status_code=error.status_code,
            headers=error.headers,
            content={"error": {"code": f"http_{error.status_code}", "message": str(error.detail)}},
        )

    @app.exception_handler(Exception)
    async def unhandled_error(request: Request, error: Exception) -> JSONResponse:
        logger.error(
            "Unhandled request error",
            extra={"path": request.url.path},
            exc_info=(type(error), error, error.__traceback__),
        )
        return JSONResponse(
            status_code=500,
            content={"error": {"code": "internal_error", "message": "An internal error occurred."}},
        )

    return app
