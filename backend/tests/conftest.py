"""Shared fixtures. Addresses that refuse connections stand in for a database and
object storage that are down, so no test needs the network (T3)."""

from __future__ import annotations

import io
from collections.abc import AsyncIterator, Iterator

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from rescuevision_api.core.logging import configure_logging
from rescuevision_api.core.settings import Settings

from tests.fixtures.app import build_app, make_settings, ok_probe


@pytest.fixture(autouse=True)
def log_stream() -> Iterator[io.StringIO]:
    """Every test logs into its own buffer; tests that check logs read it."""
    stream = io.StringIO()
    configure_logging("DEBUG", stream=stream)
    yield stream
    configure_logging("INFO", stream=io.StringIO())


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
