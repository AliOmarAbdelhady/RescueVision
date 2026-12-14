"""Rate limits through the app (step 2.6; B6, B13, OD-21, OWASP API4).

The probe routes run with the real limiter and a fixed clock, and with the
signed-in user stubbed through ``dependency_overrides``, so each bucket's
limit and reset can be shown without a database. The sign-in and reset tests
run the whole app against a real database.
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
from rescuevision_api.core.auth import Principal, current_principal
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.errors import UnauthenticatedError
from rescuevision_api.core.ratelimit import (
    BUCKETS,
    FLOOR,
    LIMITER_STATE_KEY,
    LimiterState,
    RateLimiter,
    bucket_of,
    limited,
)
from rescuevision_api.main import Replacements
from starlette.types import ASGIApp

from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.email import FakeEmailSender, RecordingSleep
from tests.fixtures.factories import Factory

CADDY = "172.18.0.2"
STRANGER = "203.0.113.7"
USER_HEADER = "X-Test-User"

probe = APIRouter(prefix="/api/v1/_limits")
for _name in BUCKETS:

    def _endpoint() -> dict[str, bool]:
        return {"ok": True}

    probe.add_api_route(
        f"/{_name}", _endpoint, methods=["POST"], dependencies=limited(_name), name=f"probe_{_name}"
    )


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
def limiter(clock: FixedClock) -> RateLimiter:
    return RateLimiter(clock)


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
        refused = await client.post(
            f"/api/v1/_limits/{bucket}", headers={USER_HEADER: str(user)}
        )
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


async def test_ip_buckets_count_each_address_apart(probe_app: ASGIApp) -> None:
    async with _client(probe_app, "198.51.100.1") as one, _client(probe_app) as two:
        assert await _spend(one, "auth_login", 10) == [200] * 10
        assert await _spend(one, "auth_login", 1) == [429]
        assert await _spend(two, "auth_login", 1) == [200]


async def test_the_ip_check_runs_before_the_session_lookup(probe_app: ASGIApp) -> None:
    # A flood of requests with no valid session is refused by the address
    # limit, so it never reaches the database.
    async with _client(probe_app) as client:
        assert set(await _spend(client, "write", FLOOR.count)) == {401}
        assert await _spend(client, "write", 1) == [429]


async def test_sos_is_accepted_while_the_floor_and_write_are_exhausted(probe_app: ASGIApp) -> None:
    user = uuid4()
    async with _client(probe_app) as client:
        assert set(await _spend(client, "write", FLOOR.count, user)) == {200, 429}
        assert await _spend(client, "write", 1, user) == [429]
        assert await _spend(client, "read", 1, uuid4()) == [429]  # the floor is shared
        assert await _spend(client, "sos", _budget("sos"), user) == [200] * _budget("sos")
        assert await _spend(client, "sos", 1, user) == [429]  # SOS still has its own limit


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


async def test_without_trusted_proxies_the_proxy_is_one_client(
    clock: FixedClock, limiter: RateLimiter
) -> None:
    app = _probe_app(clock, limiter)
    async with LifespanManager(app) as manager, _client(manager.app, CADDY) as caddy:
        assert await _spend(caddy, "auth_login", 10, forwarded="198.51.100.1") == [
            200
        ] * 10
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


def _unbucketed(app: FastAPI) -> list[str]:
    """Every API operation whose route names no rate-limit bucket."""
    missing: list[str] = []
    for context in iter_route_contexts(app.routes):
        route = context.original_route
        path = context.path or ""
        if not isinstance(route, APIRoute) or not path.startswith("/api/"):
            continue
        if bucket_of(dependency.call for dependency in route.dependant.dependencies) is None:
            missing.extend(f"{method} {path}" for method in sorted(context.methods or ()))
    return missing


def test_every_api_route_declares_a_bucket() -> None:
    assert _unbucketed(build_app(make_settings(environment="development"))) == []


def test_the_route_guard_notices_a_route_without_a_bucket() -> None:
    app = build_app(make_settings())
    bare = APIRouter(prefix="/api/v1/_bare")
    bare.add_api_route("/x", lambda: None, methods=["GET"])
    app.include_router(bare)
    app.include_router(probe)
    assert _unbucketed(app) == ["GET /api/v1/_bare/x"]


# --- the real sign-in and reset routes, against a database ---


@pytest.fixture
def fakes(
    clock: FixedClock, mailbox: FakeEmailSender, sleeps: RecordingSleep, jobs: BackgroundRunner
) -> Replacements:
    """The shared fakes, but with the real limiter."""
    return Replacements(
        clock=clock, email=mailbox, sleep=sleeps, background=jobs, limiter=RateLimiter(clock)
    )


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
