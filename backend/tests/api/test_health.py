"""``/healthz`` and ``/readyz`` (step 1.1)."""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from functools import partial

import httpx
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from pydantic import SecretStr

from rescuevision_api.core.db import create_engines, ping
from rescuevision_api.core.settings import Settings
from rescuevision_api.core.storage import create_s3_client, ping_bucket
from tests.fixtures.app import build_app, make_settings, ok_probe


async def _get(app: FastAPI, path: str) -> httpx.Response:
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        return await http.get(path)


async def test_healthz_is_ok_without_touching_dependencies(settings: Settings) -> None:
    # The real probes point at addresses that refuse connections; healthz must not care.
    response = await _get(build_app(settings), "/healthz")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


async def test_readyz_is_ready_when_every_dependency_answers(client: httpx.AsyncClient) -> None:
    response = await client.get("/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ready", "checks": {"database": "ok", "storage": "ok"}}


async def test_readyz_is_503_when_the_database_is_down(settings: Settings) -> None:
    engines = create_engines(settings)  # points at a port that refuses connections
    try:
        app = build_app(
            settings, {"database": partial(ping, engines.app, 0.5), "storage": ok_probe}
        )
        response = await _get(app, "/readyz")
    finally:
        await engines.dispose()
    assert response.status_code == 503
    assert response.headers["content-type"] == "application/problem+json"
    body = response.json()
    assert body["code"] == "not_ready"
    assert body["errors"] == [{"loc": ["database"], "type": "unavailable"}]
    assert body["correlation_id"] == response.headers["x-correlation-id"]
    assert "127.0.0.1" not in response.text


async def test_readyz_is_503_with_the_real_probes_when_everything_is_down(
    settings: Settings,
) -> None:
    response = await _get(build_app(settings), "/readyz")
    assert response.status_code == 503
    assert {e["loc"][0] for e in response.json()["errors"]} == {"database", "storage"}


@asynccontextmanager
async def _silent_server() -> AsyncIterator[int]:
    """A server that accepts connections and never answers: a hung dependency."""
    held: list[asyncio.StreamWriter] = []

    async def hold(_reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        held.append(writer)

    server = await asyncio.start_server(hold, "127.0.0.1", 0)
    try:
        yield server.sockets[0].getsockname()[1]
    finally:
        for writer in held:
            writer.close()
        server.close()
        await server.wait_closed()


async def test_readyz_answers_503_in_time_when_dependencies_hang() -> None:
    async with _silent_server() as db_port, _silent_server() as s3_port:
        settings = make_settings(
            database_url_app=SecretStr(
                f"postgresql+asyncpg://rv_api:a1@127.0.0.1:{db_port}/rescuevision"
            ),
            s3_endpoint_url=f"http://127.0.0.1:{s3_port}",
            readiness_timeout_s=0.3,
        )
        started = time.perf_counter()
        response = await _get(build_app(settings), "/readyz")
        elapsed = time.perf_counter() - started
    assert response.status_code == 503
    assert {e["loc"][0] for e in response.json()["errors"]} == {"database", "storage"}
    assert elapsed < 2


async def test_readyz_is_503_when_only_storage_is_down(settings: Settings) -> None:
    s3 = create_s3_client(settings)
    app = build_app(
        settings, {"database": ok_probe, "storage": partial(ping_bucket, s3, "rescuevision", 0.5)}
    )
    response = await _get(app, "/readyz")
    assert response.status_code == 503
    assert response.json()["errors"] == [{"loc": ["storage"], "type": "unavailable"}]


async def test_an_empty_probe_set_is_respected(settings: Settings) -> None:
    response = await _get(build_app(settings, {}), "/readyz")
    assert response.status_code == 200
    assert response.json() == {"status": "ready", "checks": {}}
