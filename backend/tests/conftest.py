"""Shared fixtures. Addresses that refuse connections stand in for a database and
object storage that are down, so no test needs the network (T3)."""

from __future__ import annotations

import io
import random
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime
from functools import partial

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.db import Engines, create_engines, ping_all
from rescuevision_api.core.errors import UNCATALOGUED_PROBLEM
from rescuevision_api.core.logging import configure_logging
from rescuevision_api.core.ratelimit import RateLimiter
from rescuevision_api.core.settings import Settings
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine
from sqlalchemy.pool import NullPool

from tests.fixtures.app import build_app, make_settings, ok_probe
from tests.fixtures.conformance import check_success
from tests.fixtures.contract_tools import ContractTools, tools_session
from tests.fixtures.database import (
    TEMPLATE_DB,
    IsolatedDatabase,
    PostgresServer,
    RunningServer,
    new_database_name,
    server_session,
)
from tests.fixtures.email import FakeEmailSender, RecordingSleep
from tests.fixtures.factories import Factory

# The fixed "now" for every test that takes the clock fixture (T3).
FIXED_NOW = datetime(2026, 12, 14, 9, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def log_stream(request: pytest.FixtureRequest) -> Iterator[io.StringIO]:
    """Every test logs into its own buffer; tests that check logs read it."""
    stream = io.StringIO()
    configure_logging("DEBUG", stream=stream)
    yield stream
    configure_logging("INFO", stream=io.StringIO())
    # A problem code or status missing from the catalogue fails the test that
    # sent it (core/errors.py logs it at the response boundary). A test marked
    # ``uncatalogued`` sends one on purpose, and must see it logged.
    logged = UNCATALOGUED_PROBLEM in stream.getvalue()
    expected = request.node.get_closest_marker("uncatalogued") is not None
    assert logged == expected, stream.getvalue()


@pytest.fixture
def settings() -> Settings:
    return make_settings()


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    return build_app(settings, {"database": ok_probe, "storage": ok_probe})


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        yield http


@pytest.fixture(autouse=True)
def _fixed_seed() -> None:
    """Any test that uses ``random`` gets the same sequence every run (T3)."""
    random.seed(20261214)


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(FIXED_NOW)


@pytest.fixture(scope="session")
def postgres_container() -> Iterator[RunningServer]:
    """One PostGIS container for the whole session (only for tests that ask for it)."""
    yield from server_session()


@pytest.fixture(scope="session")
def contract_tools() -> Iterator[ContractTools]:
    """One contract tools container for the session (only for tests that ask for it)."""
    yield from tools_session()


@pytest.fixture(scope="session")
def postgres_server(postgres_container: RunningServer) -> PostgresServer:
    return postgres_container.server


@pytest.fixture
async def database(postgres_server: PostgresServer) -> AsyncIterator[IsolatedDatabase]:
    """A fresh copy of the template database for this test only."""
    db = IsolatedDatabase(server=postgres_server, name=new_database_name())
    admin = create_async_engine(
        postgres_server.admin_url("postgres"), isolation_level="AUTOCOMMIT", poolclass=NullPool
    )
    try:
        async with admin.connect() as conn:
            await conn.execute(
                text(f'CREATE DATABASE "{db.name}" TEMPLATE {TEMPLATE_DB} STRATEGY FILE_COPY')
            )
        try:
            yield db
        finally:
            # Also when the test is cancelled or interrupted.
            async with admin.connect() as conn:
                await conn.execute(text(f'DROP DATABASE IF EXISTS "{db.name}" WITH (FORCE)'))
    finally:
        await admin.dispose()


@pytest.fixture
async def owner(database: IsolatedDatabase) -> AsyncIterator[AsyncEngine]:
    """The table owner. Only for arranging data; never for the code under test."""
    engine = create_async_engine(database.owner_url, poolclass=NullPool)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
def factory(owner: AsyncEngine) -> Factory:
    return Factory.for_engine(owner)


@pytest.fixture
def mailbox() -> FakeEmailSender:
    return FakeEmailSender()


@pytest.fixture
def sleeps() -> RecordingSleep:
    return RecordingSleep()


@pytest.fixture
def jobs() -> BackgroundRunner:
    """The app's after-response jobs; ``await jobs.wait()`` lets them finish."""
    return BackgroundRunner()


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    """The real rate limiter on the test clock. A module that repeats sign-ins
    on purpose overrides this fixture with ``UnlimitedLimiter``."""
    return RateLimiter(clock.monotonic_ns)


@pytest.fixture
def fakes(
    clock: FixedClock,
    mailbox: FakeEmailSender,
    sleeps: RecordingSleep,
    jobs: BackgroundRunner,
    limiter: RateLimiter,
) -> Replacements:
    """A fixed clock, a fake mailbox, a recorded sign-in delay, visible
    after-response jobs and the rate limiter, all reachable from the test
    through their fixtures."""
    return Replacements(clock=clock, email=mailbox, sleep=sleeps, background=jobs, limiter=limiter)


@pytest.fixture
async def db_client(
    database: IsolatedDatabase, engines: Engines, fakes: Replacements
) -> AsyncIterator[httpx.AsyncClient]:
    """The app against this test's database (real logins) with the ``fakes``.
    Object storage is not part of the harness, so its probe is a stub."""
    app = build_app(
        database.settings(),
        {
            "database": partial(ping_all, (engines.app, engines.citizen), 10),
            "storage": ok_probe,
        },
        fakes=fakes,
    )
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            event_hooks={"response": [check_success]},
            transport=httpx.ASGITransport(app=manager.app),
            base_url="https://test",
        ) as http,
    ):
        yield http


@pytest.fixture
async def engines(database: IsolatedDatabase) -> AsyncIterator[Engines]:
    """The application's three engines, logging in as the real roles."""
    built = create_engines(database.settings())
    try:
        yield built
    finally:
        await built.dispose()


pytest_plugins = ("tests.fixtures.edge", "tests.fixtures.storage")
