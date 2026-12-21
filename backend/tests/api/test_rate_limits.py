"""Rate limits through the app (step 2.6; B6, B13, OD-21, OWASP API4).

The probe routes run with the real limiter and a fixed clock, and with the
signed-in user stubbed through ``dependency_overrides``, so each bucket's
limit and reset can be shown without a database. The sign-in and reset tests
run the whole app against a real database, with the real limiter (the shared
``limiter`` fixture).
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import timedelta
from uuid import UUID, uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, FastAPI, Request
from fastapi.routing import APIRoute, iter_route_contexts
from pydantic import BaseModel
from rescuevision_api.core.auth import Principal, current_principal
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.errors import UnauthenticatedError
from rescuevision_api.core.ratelimit import (
    BUCKETS,
    FLOOR,
    HOUR,
    LIMITER_STATE_KEY,
    MINUTE,
    NET_FACTOR,
    ByAccount,
    ByIp,
    LimitedRoute,
    LimiterState,
    Rate,
    RateLimiter,
    bucket_of,
    limited,
)
from rescuevision_api.main import Replacements
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.email import FakeEmailSender
from tests.fixtures.factories import Factory

CADDY = "172.18.0.2"
STRANGER = "203.0.113.7"
USER_HEADER = "X-Test-User"

probe = APIRouter(prefix="/api/v1/_limits", route_class=LimitedRoute)
for _name in BUCKETS:

    def _endpoint() -> dict[str, bool]:
        return {"ok": True}

    probe.add_api_route(
        f"/{_name}", _endpoint, methods=["POST"], dependencies=limited(_name), name=f"probe_{_name}"
    )


class ProbeBody(BaseModel):
    note: str


@probe.post("/body", dependencies=limited("auth_login"))
async def _with_body(body: ProbeBody) -> dict[str, str]:
    return {"note": body.note}


class BodyWatch:
    """Wraps the app and records whether anything read the request body."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.read = False

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        async def watched() -> Message:
            message = await receive()
            if message["type"] == "http.request":
                self.read = True
            return message

        await self.app(scope, watched, send)


def _principal(request: Request) -> Principal:
    """Stands in for the session lookup: the user named by a test header."""
    raw = request.headers.get(USER_HEADER)
    if raw is None:
        raise UnauthenticatedError
    return Principal(
        user_id=UUID(raw),
        session_id=uuid4(),
        client_kind="MOBILE",
        agency_id=None,
        agency_name=None,
        role_code="FIELD_RESPONDER",
        full_name="Probe User",
        email="probe@example.test",
        phone=None,
        permissions=frozenset(),
    )


def _probe_app(clock: FixedClock, limiter: RateLimiter, **settings: object) -> FastAPI:
    app = build_app(
        make_settings(**settings),
        {"database": ok_probe, "storage": ok_probe},
        fakes=Replacements(clock=clock, limiter=limiter),
    )
    app.include_router(probe)
    app.dependency_overrides[current_principal] = _principal
    return app


@pytest.fixture
async def probe_app(clock: FixedClock, limiter: RateLimiter) -> AsyncIterator[ASGIApp]:
    async with LifespanManager(_probe_app(clock, limiter, trusted_proxies=(CADDY,))) as manager:
        yield manager.app


def _client(app: ASGIApp, peer: str = STRANGER) -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app, client=(peer, 50000)), base_url="https://test"
    )


async def _spend(
    client: httpx.AsyncClient,
    bucket: str,
    times: int,
    user: UUID | None = None,
    *,
    forwarded: str | None = None,
) -> list[int]:
    headers: dict[str, str] = {}
    if forwarded is not None:
        headers["X-Forwarded-For"] = forwarded
    if user is not None:
        headers[USER_HEADER] = str(user)
    return [
        (await client.post(f"/api/v1/_limits/{bucket}", headers=headers)).status_code
        for _ in range(times)
    ]


def _budget(bucket: str) -> int:
    rates = [r for r in (BUCKETS[bucket].per_ip, BUCKETS[bucket].per_account) if r is not None]
    return min(rate.count for rate in rates)


@pytest.mark.parametrize("bucket", sorted(BUCKETS))
async def test_each_bucket_allows_its_budget_then_429_then_resets(
    probe_app: ASGIApp, clock: FixedClock, bucket: str
) -> None:
    budget = _budget(bucket)
    user = uuid4()
    async with _client(probe_app) as client:
        assert await _spend(client, bucket, budget, user) == [200] * budget
        refused = await client.post(f"/api/v1/_limits/{bucket}", headers={USER_HEADER: str(user)})
        assert refused.status_code == 429
        assert refused.json()["code"] == "rate_limited"
        assert refused.headers["content-type"] == "application/problem+json"
        wait = int(refused.headers["Retry-After"])
        assert wait >= 1
        clock.advance(timedelta(seconds=wait - 1))
        assert await _spend(client, bucket, 1, user) == [429]
        clock.advance(timedelta(seconds=1))
        assert await _spend(client, bucket, 1, user) == [200]
        clock.advance(timedelta(hours=2))
        assert await _spend(client, bucket, budget, user) == [200] * budget


async def test_account_buckets_count_each_user_apart(probe_app: ASGIApp) -> None:
    first, second = uuid4(), uuid4()
    budget = _budget("write")
    async with _client(probe_app) as client:
        assert await _spend(client, "write", budget, first) == [200] * budget
        assert await _spend(client, "write", 1, first) == [429]
        assert await _spend(client, "write", 1, second) == [200]
        # One user's write budget does not touch their read budget.
        assert await _spend(client, "read", 1, first) == [200]


async def test_an_account_keeps_its_budget_when_it_changes_address(probe_app: ASGIApp) -> None:
    user = uuid4()
    budget = _budget("write")
    async with _client(probe_app, "198.51.100.1") as one, _client(probe_app) as two:
        assert await _spend(one, "write", budget, user) == [200] * budget
        assert await _spend(two, "write", 1, user) == [429]


async def test_ip_buckets_count_each_address_apart(probe_app: ASGIApp) -> None:
    async with _client(probe_app, "198.51.100.1") as one, _client(probe_app) as two:
        assert await _spend(one, "auth_login", 10) == [200] * 10
        assert await _spend(one, "auth_login", 1) == [429]
        assert await _spend(two, "auth_login", 1) == [200]


async def test_rotating_addresses_inside_one_64_shares_a_budget(probe_app: ASGIApp) -> None:
    # P2: every IPv6 client holds a /64; each address in it is not a new client.
    per_ip = BUCKETS["auth_login"].per_ip
    assert per_ip is not None
    allowed = per_ip.count * NET_FACTOR
    statuses: list[int] = []
    for n in range(allowed + 1):
        async with _client(probe_app, f"2001:db8:1:2::{n + 1:x}") as client:
            statuses += await _spend(client, "auth_login", 1)
    assert statuses == [200] * allowed + [429]
    async with _client(probe_app, "2001:db8:1:3::1") as neighbour:
        assert await _spend(neighbour, "auth_login", 1) == [200]


async def test_the_ip_check_runs_before_the_session_lookup(probe_app: ASGIApp) -> None:
    # A flood of requests with no valid session is refused by the address
    # limit, so it never reaches the database.
    async with _client(probe_app) as client:
        assert set(await _spend(client, "write", FLOOR.count)) == {401}
        assert await _spend(client, "write", 1) == [429]


async def test_an_exhausted_route_refuses_before_reading_the_body(
    clock: FixedClock, limiter: RateLimiter
) -> None:
    # P1: the address check runs before FastAPI reads and parses the body, so
    # a refused flood of large or malformed bodies costs no parsing.
    app = _probe_app(clock, limiter)
    budget = _budget("auth_login")
    async with LifespanManager(app) as manager:
        watch = BodyWatch(manager.app)
        async with _client(watch) as client:
            for _ in range(budget):
                ok = await client.post("/api/v1/_limits/body", json={"note": "x"})
                assert ok.status_code == 200
            assert watch.read
            watch.read = False
            refused = await client.post(
                "/api/v1/_limits/body",
                content=b"{not json",
                headers={"content-type": "application/json"},
            )
    assert refused.status_code == 429
    assert not watch.read


async def test_sos_is_accepted_while_the_floor_and_write_are_exhausted(probe_app: ASGIApp) -> None:
    user = uuid4()
    async with _client(probe_app) as client:
        assert set(await _spend(client, "write", FLOOR.count, user)) == {200, 429}
        assert await _spend(client, "write", 1, user) == [429]
        assert await _spend(client, "read", 1, uuid4()) == [429]  # the floor is shared
        assert await _spend(client, "sos", _budget("sos"), user) == [200] * _budget("sos")
        assert await _spend(client, "sos", 1, user) == [429]  # SOS still has its own limit


async def test_sos_has_its_own_address_limit(probe_app: ASGIApp) -> None:
    # P4: one address cannot flood the reserved bucket through many accounts.
    per_ip = BUCKETS["sos"].per_ip
    assert per_ip is not None
    per_account = _budget("sos")
    async with _client(probe_app) as client:
        for _ in range(per_ip.count // per_account):
            assert await _spend(client, "sos", per_account, uuid4()) == [200] * per_account
        assert await _spend(client, "sos", 1, uuid4()) == [429]
    async with _client(probe_app, "198.51.100.1") as other:
        assert await _spend(other, "sos", 1, uuid4()) == [200]


async def test_a_spoofed_forwarded_for_from_a_stranger_is_ignored(probe_app: ASGIApp) -> None:
    async with _client(probe_app) as client:
        statuses = [
            (
                await client.post(
                    "/api/v1/_limits/auth_login", headers={"X-Forwarded-For": f"10.9.0.{n}"}
                )
            ).status_code
            for n in range(11)
        ]
    assert statuses == [200] * 10 + [429]


@pytest.mark.parametrize(
    "variant",
    [
        "/api/v1/_limits/auth_login/",
        "/api/v1/_limits/AUTH_LOGIN",
        "/api/v1/_LIMITS/auth_login",
        "/API/V1/_limits/auth_login",
        "/api/v1/_limits/auth_login%2F",
        "/api/v1//_limits/auth_login",
    ],
)
async def test_another_spelling_of_a_limited_path_never_reaches_the_route(
    probe_app: ASGIApp, variant: str
) -> None:
    # A different spelling must not be a second budget: it either is refused
    # without running the route, or it counts against the same limit.
    async with _client(probe_app) as client:
        assert await _spend(client, "auth_login", 10) == [200] * 10
        for _ in range(3):
            response = await client.post(variant)
            assert response.status_code != 200, variant
        assert await _spend(client, "auth_login", 1) == [429]


async def test_the_trusted_proxy_forwarded_for_names_the_client(probe_app: ASGIApp) -> None:
    async with _client(probe_app, CADDY) as caddy:
        first = "198.51.100.1"
        assert await _spend(caddy, "auth_login", 10, forwarded=first) == [200] * 10
        assert await _spend(caddy, "auth_login", 1, forwarded=first) == [429]
        # Another client behind the same proxy has its own budget, and a client
        # cannot borrow one by writing its own hop in front of Caddy's.
        assert await _spend(caddy, "auth_login", 1, forwarded="198.51.100.2") == [200]
        spoofed = "198.51.100.2, 198.51.100.1"
        assert await _spend(caddy, "auth_login", 1, forwarded=spoofed) == [429]
        # An IPv4-mapped spelling of the same client is the same client (P10).
        mapped = "::ffff:198.51.100.1"
        assert await _spend(caddy, "auth_login", 1, forwarded=mapped) == [429]


async def test_without_trusted_proxies_the_proxy_is_one_client(
    clock: FixedClock, limiter: RateLimiter
) -> None:
    app = _probe_app(clock, limiter)
    async with LifespanManager(app) as manager, _client(manager.app, CADDY) as caddy:
        assert await _spend(caddy, "auth_login", 10, forwarded="198.51.100.1") == [200] * 10
        assert await _spend(caddy, "auth_login", 1, forwarded="198.51.100.2") == [429]


async def test_the_app_uses_the_limiter_it_is_given_even_when_empty(
    clock: FixedClock, limiter: RateLimiter
) -> None:
    # An empty limiter has len() 0; it must still be the one the app uses.
    assert len(limiter) == 0
    app = _probe_app(clock, limiter)
    async with LifespanManager(app):
        state: LimiterState = getattr(app.state, LIMITER_STATE_KEY)
        assert state.limiter is limiter


async def test_the_app_has_a_real_limiter_by_default() -> None:
    app = build_app(make_settings(), {"database": ok_probe, "storage": ok_probe})
    app.include_router(probe)
    async with LifespanManager(app) as manager, _client(manager.app) as client:
        state: LimiterState = getattr(app.state, LIMITER_STATE_KEY)
        assert type(state.limiter) is RateLimiter
        assert await _spend(client, "auth_login", 11) == [200] * 10 + [429]


# --- the pinned tables ---------------------------------------------------------------

# The bucket of every real API route, written out by hand: a route that moves
# to a looser bucket, or loses its bucket, fails here (P5).
ROUTE_BUCKETS = {
    "POST /api/v1/auth/mfa/verify": "auth_login",
    "POST /api/v1/me/mfa/enroll": "write",
    "POST /api/v1/me/mfa/confirm": "write",
    "POST /api/v1/auth/login": "auth_login",
    "POST /api/v1/auth/refresh": "auth_refresh",
    "POST /api/v1/auth/logout": "write",
    "POST /api/v1/auth/invitations/accept": "auth_token",
    "POST /api/v1/auth/password-reset/request": "reset_request",
    "POST /api/v1/auth/password-reset/confirm": "auth_token",
    "GET /api/v1/me": "read",
    "PATCH /api/v1/me": "write",
    "GET /api/v1/incidents/{incident_id}/events": "read",
    "GET /api/v1/view-presets/current": "read",
    "GET /api/v1/roles": "read",
    "GET /api/v1/agencies": "read",
    "GET /api/v1/agencies/{agency_id}": "read",
    "POST /api/v1/admin/agencies": "admin",
    "PATCH /api/v1/agencies/{agency_id}": "admin",
    "GET /api/v1/users": "read",
    "GET /api/v1/users/{user_id}": "read",
    "POST /api/v1/users": "admin",
    "PATCH /api/v1/users/{user_id}": "admin",
    "POST /api/v1/users/{user_id}/suspend": "admin",
    "POST /api/v1/users/{user_id}/reactivate": "admin",
    "POST /api/v1/users/{user_id}/invitation": "admin",
    "GET /api/v1/teams": "read",
    "POST /api/v1/teams": "admin",
    "PATCH /api/v1/teams/{team_id}": "admin",
    "GET /api/v1/teams/{team_id}/members": "read",
    "POST /api/v1/teams/{team_id}/members": "admin",
    "PATCH /api/v1/teams/{team_id}/members/{user_id}": "admin",
    "POST /api/v1/teams/{team_id}/members/{user_id}/remove": "admin",
    "GET /api/v1/vehicles": "read",
    "POST /api/v1/vehicles": "admin",
    "PATCH /api/v1/vehicles/{vehicle_id}": "admin",
    "GET /api/v1/incidents": "read",
    "POST /api/v1/incidents": "write",
    "GET /api/v1/incidents/{incident_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}": "write",
    "POST /api/v1/incidents/{incident_id}/status": "write",
    "POST /api/v1/incidents/{incident_id}/agencies": "write",
    "POST /api/v1/incidents/{incident_id}/invitations/respond": "write",
    "POST /api/v1/incidents/{incident_id}/agencies/{agency_id}/withdraw": "write",
    "GET /api/v1/incidents/{incident_id}/assignments": "read",
    "GET /api/v1/incidents/{incident_id}/assignment-candidates": "read",
    "POST /api/v1/incidents/{incident_id}/assignments": "write",
    "POST /api/v1/incidents/{incident_id}/assignments/{assignment_id}/revoke": "write",
    "GET /api/v1/me/invitations": "read",
    "POST /api/v1/me/invitations/{invitation_id}/response": "write",
    "GET /api/v1/incidents/{incident_id}/zones": "read",
    "POST /api/v1/incidents/{incident_id}/zones": "write",
    "PATCH /api/v1/incidents/{incident_id}/zones/{zone_id}": "write",
    "DELETE /api/v1/incidents/{incident_id}/zones/{zone_id}": "write",
    "GET /api/v1/incidents/{incident_id}/missions": "read",
    "GET /api/v1/me/missions": "read",
    "POST /api/v1/incidents/{incident_id}/missions": "write",
    "GET /api/v1/incidents/{incident_id}/missions/{mission_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}/missions/{mission_id}": "write",
    "POST /api/v1/incidents/{incident_id}/missions/{mission_id}/status": "write",
    "GET /api/v1/incidents/{incident_id}/missions/{mission_id}/history": "read",
    "POST /api/v1/incidents/{incident_id}/missions/{mission_id}/assignments": "write",
    (
        "POST /api/v1/incidents/{incident_id}/missions/{mission_id}"
        "/assignments/{assignment_id}/respond"
    ): "write",
    (
        "POST /api/v1/incidents/{incident_id}/missions/{mission_id}"
        "/assignments/{assignment_id}/release"
    ): "write",
    "POST /api/v1/incidents/{incident_id}/positions": "position",
    "GET /api/v1/incidents/{incident_id}/positions/latest": "read",
    "GET /api/v1/incidents/{incident_id}/positions/history": "read",
    "POST /api/v1/incidents/{incident_id}/sos": "sos",
    "GET /api/v1/incidents/{incident_id}/sos": "read",
    "POST /api/v1/incidents/{incident_id}/sos/{sos_id}/acknowledge": "sos",
    "POST /api/v1/incidents/{incident_id}/sos/{sos_id}/resolve": "sos",
    "POST /api/v1/me/devices": "write",
    "DELETE /api/v1/me/devices/{device_id}": "write",
    "GET /api/v1/me/notifications": "read",
    "POST /api/v1/me/notifications/read": "write",
    "POST /api/v1/media/upload-intents": "upload",
    "GET /api/v1/media/upload-intents/{intent_id}": "read",
    "POST /api/v1/media/upload-intents/{intent_id}/complete": "upload",
    "POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents": "upload",
    "GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}"
    "/upload-intents/{intent_id}": "read",
    "POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}"
    "/upload-intents/{intent_id}/complete": "upload",
    "POST /api/v1/incidents/{incident_id}/import-upload-intents": "upload",
    "GET /api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}": "read",
    "POST /api/v1/incidents/{incident_id}/import-upload-intents/{intent_id}/complete": "upload",
    "GET /api/v1/incidents/{incident_id}/ingest-batches": "read",
    "POST /api/v1/incidents/{incident_id}/ingest-batches": "write",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}": "write",
    "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files": "upload",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files": "read",
    "PATCH /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}": "write",
    (
        "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/download"
    ): "read",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/parts": "read",
    (
        "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/sign"
    ): "upload",
    (
        "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/files/{file_id}/complete"
    ): "upload",
    "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/preflight": "write",
    "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/analyze": "write",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps": "read",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/artifacts": "read",
    (
        "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/steps/{step_id}/retry"
    ): "write",
    "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/resume": "write",
    "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/cancel": "write",
    "GET /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}/proposals": "read",
    (
        "POST /api/v1/incidents/{incident_id}/ingest-batches/{batch_id}"
        "/proposals/{proposal_id}/review"
    ): "write",
    "GET /api/v1/incidents/{incident_id}/roads": "read",
    "GET /api/v1/incidents/{incident_id}/roads/{segment_id}": "read",
    "GET /api/v1/incidents/{incident_id}/roads/{segment_id}/observations": "read",
    "POST /api/v1/incidents/{incident_id}/roads/{segment_id}/observations": "write",
    "POST /api/v1/incidents/{incident_id}/roads/import": "write",
    "POST /api/v1/integrations/utility/power-states": "utility_feed",
    "GET /api/v1/incidents/{incident_id}/hazards": "read",
    "POST /api/v1/incidents/{incident_id}/hazards": "write",
    "GET /api/v1/incidents/{incident_id}/hazards/{hazard_id}": "read",
    "POST /api/v1/incidents/{incident_id}/hazards/{hazard_id}/status": "write",
    "GET /api/v1/incidents/{incident_id}/infrastructure-assets": "read",
    "POST /api/v1/incidents/{incident_id}/infrastructure-assets": "write",
    "PATCH /api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}": "write",
    "POST /api/v1/incidents/{incident_id}/infrastructure-assets/{asset_id}/power-state": "write",
    "GET /api/v1/alerts/active": "read",
    "GET /api/v1/incidents/{incident_id}/alerts": "read",
    "GET /api/v1/incidents/{incident_id}/alerts/{alert_id}": "read",
    "POST /api/v1/incidents/{incident_id}/alerts/{alert_id}/acknowledge": "write",
    "POST /api/v1/incidents/{incident_id}/alerts/{alert_id}/resolve": "write",
    "POST /api/v1/incidents/{incident_id}/routes/plan": "write",
    "POST /api/v1/incidents/{incident_id}/routes": "write",
    "GET /api/v1/incidents/{incident_id}/routes": "read",
    "GET /api/v1/incidents/{incident_id}/routes/{route_id}": "read",
    "GET /api/v1/me/missions/{mission_id}/route": "read",
    "GET /api/v1/hazard-rules": "read",
    "POST /api/v1/admin/hazard-rules": "admin",
    "PATCH /api/v1/admin/hazard-rules/{rule_id}": "admin",
    "GET /api/v1/incidents/{incident_id}/detections": "read",
    "GET /api/v1/incidents/{incident_id}/detections/{detection_id}": "read",
    "POST /api/v1/incidents/{incident_id}/detections/{detection_id}/review": "write",
    "GET /api/v1/incidents/{incident_id}/tracks": "read",
    "GET /api/v1/incidents/{incident_id}/tracks/{track_id}": "read",
    "POST /api/v1/citizen/auth/otp/request": "otp_send",
    "POST /api/v1/citizen/auth/otp/verify": "otp_verify",
    "POST /api/v1/citizen/auth/logout": "citizen_write",
    "GET /api/v1/citizen/me": "citizen_read",
    "PATCH /api/v1/citizen/me": "citizen_write",
    "POST /api/v1/citizen/requests": "citizen_write",
    "GET /api/v1/citizen/requests": "citizen_read",
    "GET /api/v1/citizen/requests/{request_id}": "citizen_read",
    "POST /api/v1/citizen/media/upload-intents": "citizen_upload",
    "GET /api/v1/citizen/media/upload-intents/{intent_id}": "citizen_read",
    "POST /api/v1/citizen/media/upload-intents/{intent_id}/complete": "citizen_upload",
    "GET /api/v1/incidents/{incident_id}/citizen-requests": "read",
    "GET /api/v1/incidents/{incident_id}/citizen-requests/{request_id}": "read",
    "POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/verify": "write",
    "POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/reject": "write",
    "POST /api/v1/incidents/{incident_id}/citizen-requests/{request_id}/duplicate": "write",
    "GET /api/v1/admin/citizen-requests/unmatched": "admin",
    "POST /api/v1/admin/citizen-requests/{request_id}/triage": "admin",
    "GET /api/v1/media/{media_id}/download-url": "read",
    "GET /api/v1/admin/citizens/{citizen_id}/requests": "admin",
    "POST /api/v1/admin/citizens/{citizen_id}/block": "admin",
    "POST /api/v1/admin/citizens/{citizen_id}/unblock": "admin",
    "POST /api/v1/incidents/{incident_id}/tracks/{track_id}/convert-to-case": "write",
    "GET /api/v1/incidents/{incident_id}/cases": "read",
    "GET /api/v1/me/cases": "read",
    "POST /api/v1/incidents/{incident_id}/cases": "write",
    "GET /api/v1/incidents/{incident_id}/cases/{case_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}/cases/{case_id}": "write",
    "POST /api/v1/incidents/{incident_id}/cases/{case_id}/verify": "write",
    "POST /api/v1/incidents/{incident_id}/cases/{case_id}/assign": "write",
    "POST /api/v1/incidents/{incident_id}/cases/{case_id}/triage": "write",
    "POST /api/v1/incidents/{incident_id}/cases/{case_id}/status": "write",
    "GET /api/v1/incidents/{incident_id}/cases/{case_id}/events": "read",
    "POST /api/v1/incidents/{incident_id}/cases/{case_id}/events": "write",
    "GET /api/v1/facilities": "read",
    "POST /api/v1/facilities": "admin",
    "PATCH /api/v1/facilities/{facility_id}": "admin",
    "GET /api/v1/incidents/{incident_id}/capture-sessions": "read",
    "POST /api/v1/incidents/{incident_id}/capture-sessions": "write",
    "GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}": "read",
    "GET /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/images": "read",
    "GET /api/v1/incidents/{incident_id}/images/{image_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}/images/{image_id}/location": "write",
    "DELETE /api/v1/incidents/{incident_id}/images/{image_id}": "write",
    "GET /api/v1/ai-models": "read",
    "POST /api/v1/admin/ai-models": "admin",
    "PATCH /api/v1/admin/ai-models/{model_id}": "admin",
    "POST /api/v1/admin/ai-models/{model_id}/activate": "admin",
    "GET /api/v1/incidents/{incident_id}/jobs": "read",
    "POST /api/v1/incidents/{incident_id}/jobs": "write",
    "GET /api/v1/incidents/{incident_id}/jobs/{job_id}": "read",
    "POST /api/v1/incidents/{incident_id}/jobs/{job_id}/retry": "write",
    "GET /api/v1/incidents/{incident_id}/buildings": "read",
    "POST /api/v1/incidents/{incident_id}/buildings": "write",
    "POST /api/v1/incidents/{incident_id}/buildings/import": "write",
    "GET /api/v1/incidents/{incident_id}/buildings/{building_id}": "read",
    "PATCH /api/v1/incidents/{incident_id}/buildings/{building_id}": "write",
    "GET /api/v1/incidents/{incident_id}/buildings/{building_id}/imagery": "read",
    "GET /api/v1/incidents/{incident_id}/buildings/{building_id}/assessments": "read",
    (
        "POST /api/v1/incidents/{incident_id}/buildings/{building_id}/"
        "assessments/{assessment_id}/review"
    ): "write",
    "POST /api/v1/incidents/{incident_id}/buildings/{building_id}/assessments/propose": "write",
    "GET /api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates": "read",
    "POST /api/v1/incidents/{incident_id}/buildings/{building_id}/cost-estimates": "write",
    "GET /api/v1/incidents/{incident_id}/damage-summary": "read",
    "GET /api/v1/cost-profiles": "read",
    "GET /api/v1/cost-profiles/{profile_id}": "read",
    "POST /api/v1/cost-profiles": "admin",
    "PATCH /api/v1/cost-profiles/{profile_id}": "admin",
    "GET /api/v1/incidents/{incident_id}/rasters": "read",
    "GET /api/v1/incidents/{incident_id}/layers": "read",
    "GET /api/v1/incidents/{incident_id}/map": "read",
    "GET /api/v1/incidents/{incident_id}/exports/geojson": "read",
    "POST /api/v1/incidents/{incident_id}/capture-sessions/{session_id}/rasters/register": "upload",
    "GET /api/v1/reports/shared": "read",
    "GET /api/v1/incidents/{incident_id}/reports": "read",
    "POST /api/v1/incidents/{incident_id}/reports": "write",
    "GET /api/v1/incidents/{incident_id}/reports/{report_id}": "read",
    "GET /api/v1/incidents/{incident_id}/reports/{report_id}/pdf": "read",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/export-pdf": "write",
    "PATCH /api/v1/incidents/{incident_id}/reports/{report_id}": "write",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/submit": "write",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/approve": "write",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/return": "write",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/publish": "write",
    "POST /api/v1/incidents/{incident_id}/reports/{report_id}/shares": "write",
    "POST /api/v1/incidents/{incident_id}/similar-incidents": "read",
    "GET /api/v1/admin/audit-log": "admin",
}

# The rates of OD-21 as (per address, per account, reserved), written out by hand (P5).
BUCKET_RATES: dict[str, tuple[Rate | None, Rate | None, bool]] = {
    "utility_feed": (Rate(60, 60.0), None, False),
    "otp_send": (Rate(10, 3600.0), None, False),
    "otp_verify": (Rate(60, 60.0), None, False),
    "citizen_read": (Rate(300, 60.0), None, False),
    "citizen_write": (Rate(60, 60.0), None, False),
    "citizen_upload": (Rate(60, 60.0), None, False),
    "auth_login": (Rate(10, 60.0), None, False),
    "auth_refresh": (Rate(60, 60.0), None, False),
    "auth_token": (Rate(10, 60.0), None, False),
    "reset_request": (Rate(5, 3600.0), None, False),
    "read": (None, Rate(300, 60.0), False),
    "write": (None, Rate(60, 60.0), False),
    "position": (None, Rate(30, 60.0), False),
    "sos": (Rate(120, 60.0), Rate(10, 60.0), True),
    "upload": (None, Rate(30, 60.0), False),
    "admin": (None, Rate(30, 60.0), False),
}


def test_the_buckets_have_exactly_the_rates_written_out() -> None:
    actual = {
        name: (bucket.per_ip, bucket.per_account, bucket.reserved)
        for name, bucket in BUCKETS.items()
    }
    assert actual == BUCKET_RATES
    assert Rate(600, 60.0) == FLOOR
    assert (MINUTE, HOUR) == (60.0, 3600.0)


def _api_routes(app: FastAPI) -> list[tuple[str, str, APIRoute]]:
    routes: list[tuple[str, str, APIRoute]] = []
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        path = context.path or ""
        if isinstance(route, APIRoute) and path.startswith("/api/"):
            routes += [(method, path, route) for method in sorted(context.methods or ())]
    return routes


def _route_table(app: FastAPI) -> dict[str, tuple[str | None, bool]]:
    """Each API operation: its bucket, and whether it is admitted before the body."""
    table: dict[str, tuple[str | None, bool]] = {}
    for method, path, route in _api_routes(app):
        bucket = bucket_of(dependency.call for dependency in route.dependant.dependencies)
        table[f"{method} {path}"] = (
            bucket.name if bucket is not None else None,
            isinstance(route, LimitedRoute),
        )
    return table


def test_every_api_route_has_exactly_its_written_bucket() -> None:
    table = _route_table(build_app(make_settings(environment="development")))
    assert table == {operation: (bucket, True) for operation, bucket in ROUTE_BUCKETS.items()}


def test_the_limit_checks_come_first_and_in_order() -> None:
    # The address check runs before every other dependency (the session lookup
    # included), and the account check right after it iff the bucket has one.
    app = build_app(make_settings(environment="development"))
    for method, path, route in _api_routes(app):
        calls = [dependency.call for dependency in route.dependant.dependencies]
        bucket = bucket_of(calls)
        assert bucket is not None, f"{method} {path}"
        assert calls[0] == ByIp(bucket), f"{method} {path}"
        accounts = [call for call in calls if isinstance(call, ByAccount)]
        if bucket.per_account is None:
            assert accounts == [], f"{method} {path}"
        else:
            assert calls[1] == ByAccount(bucket, bucket.per_account), f"{method} {path}"
            assert len(accounts) == 1, f"{method} {path}"


def test_the_route_guard_notices_a_bare_or_late_checked_route() -> None:
    app = build_app(make_settings())
    bare = APIRouter(prefix="/api/v1/_bare")
    bare.add_api_route("/x", lambda: None, methods=["GET"])
    bare.add_api_route("/y", lambda: None, methods=["GET"], dependencies=limited("read"))
    app.include_router(bare)
    table = _route_table(app)
    assert table["GET /api/v1/_bare/x"] == (None, False)
    assert table["GET /api/v1/_bare/y"] == ("read", False)


# --- the real sign-in and reset routes, against a database ---------------------------


async def test_sign_in_is_limited_per_address(
    db_client: httpx.AsyncClient, clock: FixedClock
) -> None:
    body = {"email": "nobody@example.test", "password": "not the password", "client_type": "MOBILE"}
    statuses = [
        (await db_client.post("/api/v1/auth/login", json=body)).status_code for _ in range(11)
    ]
    assert statuses == [401] * 10 + [429]
    clock.advance(timedelta(seconds=6))
    assert (await db_client.post("/api/v1/auth/login", json=body)).status_code == 401


async def test_invitation_accept_and_reset_confirm_share_one_token_budget(
    db_client: httpx.AsyncClient,
) -> None:
    # Both take a one-time token: guessing through one route spends the other.
    per_ip = BUCKETS["auth_token"].per_ip
    assert per_ip is not None
    half = per_ip.count // 2
    accept = [
        (await db_client.post("/api/v1/auth/invitations/accept", json={})).status_code
        for _ in range(half)
    ]
    confirm = [
        (await db_client.post("/api/v1/auth/password-reset/confirm", json={})).status_code
        for _ in range(per_ip.count - half)
    ]
    assert set(accept + confirm) == {422}
    assert (await db_client.post("/api/v1/auth/invitations/accept", json={})).status_code == 429
    refused = await db_client.post("/api/v1/auth/password-reset/confirm", json={})
    assert refused.status_code == 429


async def test_a_reset_request_sends_one_e_mail_per_address_per_cooldown(
    db_client: httpx.AsyncClient,
    factory: Factory,
    clock: FixedClock,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    agency = await factory.agency()
    await factory.user(agency_id=agency, email="staff@example.test")
    url = "/api/v1/auth/password-reset/request"
    for email in ("staff@example.test", "STAFF@example.test", "Staff@Example.Test"):
        response = await db_client.post(url, json={"email": email})
        assert response.status_code == 202
    await jobs.wait()
    assert len(mailbox.sent) == 1
    clock.advance(timedelta(seconds=120))
    assert (await db_client.post(url, json={"email": "staff@example.test"})).status_code == 202
    await jobs.wait()
    assert len(mailbox.sent) == 2


async def test_each_reset_recipient_has_its_own_cooldown(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    agency = await factory.agency()
    await factory.user(agency_id=agency, email="one@example.test")
    await factory.user(agency_id=agency, email="two@example.test")
    url = "/api/v1/auth/password-reset/request"
    for email in ("one@example.test", "two@example.test", "one@example.test"):
        assert (await db_client.post(url, json={"email": email})).status_code == 202
    await jobs.wait()
    assert sorted(message.to for message in mailbox.sent) == [
        "one@example.test",
        "two@example.test",
    ]


async def test_the_reset_cooldown_ends_at_exactly_two_minutes(
    db_client: httpx.AsyncClient,
    factory: Factory,
    clock: FixedClock,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    agency = await factory.agency()
    await factory.user(agency_id=agency, email="staff@example.test")
    url = "/api/v1/auth/password-reset/request"
    body = {"email": "staff@example.test"}
    assert (await db_client.post(url, json=body)).status_code == 202
    clock.advance(timedelta(seconds=119))
    assert (await db_client.post(url, json=body)).status_code == 202
    await jobs.wait()
    assert len(mailbox.sent) == 1
    clock.advance(timedelta(seconds=1))
    assert (await db_client.post(url, json=body)).status_code == 202
    await jobs.wait()
    assert len(mailbox.sent) == 2


async def test_a_dropped_reset_job_does_not_spend_the_cooldown(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    agency = await factory.agency()
    await factory.user(agency_id=agency, email="staff@example.test")
    url = "/api/v1/auth/password-reset/request"
    body = {"email": "staff@example.test"}
    with monkeypatch.context() as full:
        # The runner is at capacity and refuses the job, as under load.
        full.setattr(jobs, "spawn", lambda _name, _job: False)
        assert (await db_client.post(url, json=body)).status_code == 202
    assert mailbox.sent == []
    assert (await db_client.post(url, json=body)).status_code == 202
    await jobs.wait()
    assert len(mailbox.sent) == 1


async def test_reset_requests_are_limited_per_address_whatever_the_e_mail(
    db_client: httpx.AsyncClient, jobs: BackgroundRunner
) -> None:
    url = "/api/v1/auth/password-reset/request"
    statuses = [
        (await db_client.post(url, json={"email": f"user{n}@example.test"})).status_code
        for n in range(6)
    ]
    await jobs.wait()
    assert statuses == [202] * 5 + [429]
