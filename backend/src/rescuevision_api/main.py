"""The API process: ``create_app(settings)`` and the ``rescuevision-api`` entry point. No logic."""

from __future__ import annotations

import sys
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from dataclasses import dataclass, replace
from functools import partial

import uvicorn
from fastapi import Depends, FastAPI

from rescuevision_api.buildings.router import router as building_router
from rescuevision_api.cases.router import router as cases_router
from rescuevision_api.citizens.router import router as citizen_router
from rescuevision_api.citizens.router import staff as intake_router
from rescuevision_api.citizens.service import Citizens, SmsSender
from rescuevision_api.core import health
from rescuevision_api.core.auth import AUTH_STATE_KEY, AuthServices
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import Clock, SystemClock
from rescuevision_api.core.db import create_engines, open_listener, ping_all
from rescuevision_api.core.email import EmailSender, LogOnlyEmailSender
from rescuevision_api.core.errors import install_error_handlers
from rescuevision_api.core.logging import configure_logging, get_logger
from rescuevision_api.core.middleware import BodySizeLimitMiddleware, RequestContextMiddleware
from rescuevision_api.core.pagination import CURSORS_STATE_KEY, CursorCodec
from rescuevision_api.core.passwords import PasswordHasher
from rescuevision_api.core.problem_docs import ProblemDocumentedAPI
from rescuevision_api.core.query_keys import refuse_unknown_query_keys
from rescuevision_api.core.ratelimit import (
    LIMITER_STATE_KEY,
    LimiterState,
    RateLimiter,
    parse_networks,
)
from rescuevision_api.core.settings import Settings, SettingsError, load_settings
from rescuevision_api.core.storage import Quarantine, create_s3_client, ping_bucket
from rescuevision_api.core.tokens import TokenHasher
from rescuevision_api.core.uow import Database
from rescuevision_api.events.hub import EventHub, EventListener
from rescuevision_api.events.router import router as events_router
from rescuevision_api.events.stream import (
    EVENTS_STATE_KEY,
    LiveServices,
    StreamConfig,
    StreamSlots,
)
from rescuevision_api.hazards.router import router as hazard_router
from rescuevision_api.identity.router import router as identity_router
from rescuevision_api.identity.router.admin import router as admin_router
from rescuevision_api.identity.router.devices import router as devices_router
from rescuevision_api.identity.router.teams import router as team_router
from rescuevision_api.imagery.router import router as upload_router
from rescuevision_api.imagery.router.ingest import router as ingest_router
from rescuevision_api.incidents.router import router as incident_router
from rescuevision_api.incidents.router.field import router as field_router
from rescuevision_api.incidents.router.inbox import router as inbox_router
from rescuevision_api.incidents.router.missions import router as mission_router
from rescuevision_api.incidents.router.roster import router as roster_router
from rescuevision_api.reports.router import router as report_router
from rescuevision_api.roads.router import router as roads_router
from rescuevision_api.routing.router import router as routing_router

API_PREFIX = "/api/v1"
API_TITLE = "RescueVision API"
API_VERSION = "0.1.0"

log = get_logger(__name__)


@dataclass(frozen=True, slots=True)
class Replacements:
    """Collaborators a test puts in place of the real ones; None keeps the real one."""

    clock: Clock | None = None
    email: EmailSender | None = None
    sleep: Callable[[float], Awaitable[None]] | None = None
    background: BackgroundRunner | None = None
    limiter: RateLimiter | None = None
    sms: SmsSender | None = None


def create_app(
    settings: Settings,
    *,
    probes: Mapping[str, health.Probe] | None = None,
    replacements: Replacements | None = None,
) -> FastAPI:
    """Build the app. ``probes`` and ``replacements`` are for tests only."""
    fakes = replacements or Replacements()
    clock, email, sleep, background = fakes.clock, fakes.email, fakes.sleep, fakes.background
    limiter = fakes.limiter

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engines = create_engines(settings)
        s3 = create_s3_client(settings)
        signer = create_s3_client(settings, signing=True)
        app.state.quarantine = Quarantine(s3, settings.s3_bucket, signer=signer)
        timeout = settings.readiness_timeout_s
        app.state.utility_feed_keys = settings.utility_feed_keys
        app.state.vision_enabled = settings.vision_enabled
        app.state.embeddings_enabled = settings.embeddings_enabled
        app.state.engines = engines
        app.state.db = Database(engines)
        setattr(app.state, CURSORS_STATE_KEY, CursorCodec(settings.cursor_signing_key))
        services = AuthServices(
            db=app.state.db,
            tokens=TokenHasher(settings.session_token_pepper),
            passwords=PasswordHasher(max_concurrent=settings.password_hash_concurrency),
            email=email or LogOnlyEmailSender(),
            console_origin=settings.console_origin,
            dev_fixed_mfa_code=settings.dev_fixed_mfa_code,
        )
        if sleep is not None:
            services = replace(services, sleep=sleep)
        if background is not None:
            services = replace(services, background=background)
        setattr(app.state, AUTH_STATE_KEY, services)
        app.state.citizens = Citizens(
            services.db,
            TokenHasher(settings.otp_pepper),
            services.tokens,
            fakes.sms,
            app.state.quarantine,
        )
        app.state.clock = clock or SystemClock()
        setattr(
            app.state,
            LIMITER_STATE_KEY,
            LimiterState(
                limiter if limiter is not None else RateLimiter(app.state.clock.monotonic_ns),
                parse_networks(settings.trusted_proxies),
            ),
        )
        setattr(
            app.state,
            health.PROBES_STATE_KEY,
            probes
            if probes is not None
            else {
                # The API uses the staff and the citizen login; the worker's
                # login is checked by the worker process itself.
                "database": partial(ping_all, (engines.app, engines.citizen), timeout),
                "storage": partial(ping_bucket, s3, settings.s3_bucket, timeout),
            },
        )
        hub = EventHub()
        setattr(
            app.state,
            EVENTS_STATE_KEY,
            LiveServices(
                db=app.state.db,
                hub=hub,
                slots=StreamSlots(
                    per_user=settings.sse_max_streams_per_user, total=settings.sse_max_streams
                ),
                config=StreamConfig(
                    heartbeat_s=settings.sse_heartbeat_s,
                    send_timeout_s=settings.sse_send_timeout_s,
                    min_read_interval_s=settings.sse_min_read_interval_s,
                ),
            ),
        )
        listener = EventListener(
            hub,
            partial(open_listener, settings.database_url_app.get_secret_value(), timeout),
        )
        app.state.event_listener = listener
        listener.start()
        if settings.dev_fixed_mfa_code is not None:
            log.warning("development_fixed_mfa_code_enabled_local_use_only")
        log.info("startup", environment=settings.environment)
        try:
            yield
        finally:
            # Open streams end at once; clients resume with Last-Event-ID.
            hub.close()
            await listener.stop()
            await services.background.close()
            await engines.dispose()
            signer.close()
            s3.close()
            log.info("shutdown")

    app = build_routes(production=settings.environment == "production", lifespan=lifespan)
    # Added last = runs first: the request context wraps everything, including 413s.
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_request_body_bytes)
    app.add_middleware(RequestContextMiddleware)
    return app


def build_routes(
    *,
    production: bool = False,
    lifespan: Callable[[FastAPI], AbstractAsyncContextManager[None]] | None = None,
) -> FastAPI:
    """The app's metadata, error handlers and routes, without settings or
    middleware. ``create_app`` and the OpenAPI export (rule C1) both start
    here, so the committed contract is the served one."""
    app = ProblemDocumentedAPI(
        dependencies=[Depends(refuse_unknown_query_keys)],
        title=API_TITLE,
        version=API_VERSION,
        openapi_url=None if production else f"{API_PREFIX}/openapi.json",
        docs_url=None if production else f"{API_PREFIX}/docs",
        redoc_url=None,
        swagger_ui_oauth2_redirect_url=None,
        lifespan=lifespan,
    )
    install_error_handlers(app)
    app.include_router(health.router)
    app.include_router(identity_router, prefix=API_PREFIX)
    app.include_router(devices_router, prefix=API_PREFIX)
    app.include_router(inbox_router, prefix=API_PREFIX)
    app.include_router(admin_router, prefix=API_PREFIX)
    app.include_router(upload_router, prefix=API_PREFIX)
    app.include_router(ingest_router, prefix=API_PREFIX)
    app.include_router(team_router, prefix=API_PREFIX)
    app.include_router(incident_router, prefix=API_PREFIX)
    app.include_router(mission_router, prefix=API_PREFIX)
    app.include_router(roster_router, prefix=API_PREFIX)
    app.include_router(hazard_router, prefix=API_PREFIX)
    app.include_router(routing_router, prefix=API_PREFIX)
    app.include_router(intake_router, prefix=API_PREFIX)
    app.include_router(citizen_router, prefix=API_PREFIX)
    app.include_router(report_router, prefix=API_PREFIX)
    app.include_router(building_router, prefix=API_PREFIX)
    app.include_router(cases_router, prefix=API_PREFIX)
    app.include_router(roads_router, prefix=API_PREFIX)
    app.include_router(field_router, prefix=API_PREFIX)
    app.include_router(events_router, prefix=API_PREFIX)
    return app


def run() -> None:
    """Start one API process (OD-21). Refuses to start without valid settings (X4)."""
    try:
        settings = load_settings()
    except SettingsError as err:
        configure_logging()
        log.critical("startup_refused", reason=str(err))
        sys.exit(2)
    configure_logging(settings.log_level)
    uvicorn.run(
        create_app(settings),
        host=settings.bind_host,
        port=settings.bind_port,
        log_config=None,
        access_log=False,
        proxy_headers=False,
        server_header=False,
        # Open streams would otherwise hold a stop forever (step 2.7).
        timeout_graceful_shutdown=int(settings.shutdown_grace_s),
    )
