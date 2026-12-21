"""Run the real ASGI application behind a pinned Caddy container."""

import asyncio
import socket
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
import pytest
import uvicorn
from rescuevision_api.core.settings import Settings
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.main import Replacements
from testcontainers.core.container import DockerContainer

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase, point_ryuk_at_the_vm_socket

CONFIG = Path(__file__).resolve().parents[3] / "deploy" / "Caddyfile"
IMAGE = (
    "caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0"
)


@asynccontextmanager
async def _proxy(port: int, cpu: int, settings: Settings) -> AsyncIterator[httpx.AsyncClient]:
    point_ryuk_at_the_vm_socket()
    proxy = DockerContainer(IMAGE).with_kwargs(platform="linux/amd64", nano_cpus=cpu)
    if sys.platform == "linux":
        with socket.socket() as address:
            address.bind(("127.0.0.1", 0))
            edge = address.getsockname()[1]
        proxy.with_kwargs(network_mode="host")
        listen = f"http://127.0.0.1:{edge}"
        host = "127.0.0.1"
    else:
        proxy.with_exposed_ports(8080)
        listen = "http://:8080"
        host = "host.docker.internal"
    proxy.with_volume_mapping(str(CONFIG), "/etc/caddy/Caddyfile", mode="ro")
    proxy.with_env("RV_EDGE_ADDRESS", listen)
    proxy.with_env("RV_TLS_MODE", "plain")
    proxy.with_env("RV_API_UPSTREAM", f"{host}:{port}")
    storage = httpx.URL(settings.s3_endpoint_url)
    proxy.with_env("RV_STORAGE_UPSTREAM", f"{host}:{storage.port}")
    proxy.with_env("RV_S3_BUCKET", settings.s3_bucket)
    proxy.with_command("caddy run --config /etc/caddy/Caddyfile")
    await asyncio.to_thread(proxy.start)
    try:
        if sys.platform != "linux":
            edge = int(proxy.get_exposed_port(8080))
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{edge}", timeout=30) as client:
            yield client
            stdout, stderr = await asyncio.to_thread(proxy.get_logs)
            assert b"private-edge-sentinel" not in stdout + stderr
    finally:
        await asyncio.to_thread(proxy.stop)


@pytest.fixture
async def edge_client(
    database: IsolatedDatabase, fakes: Replacements, request: pytest.FixtureRequest
) -> AsyncIterator[httpx.AsyncClient]:
    async with _serve(database.settings(), fakes, int(request.param)) as client:
        yield client


@pytest.fixture
async def imagery_client(
    database: IsolatedDatabase, fakes: Replacements, store: Quarantine
) -> AsyncIterator[httpx.AsyncClient]:
    settings = database.settings(
        s3_endpoint_url=store.client.meta.endpoint_url, readiness_timeout_s=5.0
    )
    async with _serve(settings, fakes, 1_000_000_000) as client:
        yield client


@asynccontextmanager
async def _serve(
    settings: Settings, fakes: Replacements, cpu: int
) -> AsyncIterator[httpx.AsyncClient]:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        async with _proxy(listener.getsockname()[1], cpu, settings) as client:
            settings = settings.model_copy(
                update={"console_origin": str(client.base_url).rstrip("/")}
            )
            app = build_app(settings, {"database": ok_probe, "storage": ok_probe}, fakes=fakes)
            server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
            serving = asyncio.create_task(server.serve(sockets=[listener]))
            try:
                async with asyncio.timeout(30):
                    for _ in range(600):
                        if server.started or serving.done():
                            break
                        await asyncio.sleep(0.05)
                assert server.started
                await asyncio.wait_for(app.state.event_listener.connected.wait(), 10)
                async with asyncio.timeout(30):
                    while True:
                        try:
                            if (await client.get("/healthz")).status_code == 200:
                                break
                        except httpx.TransportError:
                            await asyncio.sleep(0.1)
                            continue
                        await asyncio.sleep(0.2)
                yield client
            finally:
                server.should_exit = True
                await asyncio.wait_for(serving, 30)
