"""Crash only child processes created by a test, with credentials carried over a pipe."""

import asyncio
import multiprocessing
import socket
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from multiprocessing.connection import Connection
from uuid import UUID

import httpx
import uvicorn
from rescuevision_api.jobs import worker

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase


def _serve(database: IsolatedDatabase, channel: Connection) -> None:
    with channel, socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        channel.send(listener.getsockname()[1])
        app = build_app(database.settings(), {"database": ok_probe, "storage": ok_probe})
        server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
        server.run(sockets=[listener])


def _claim(dsn: str, identifier: UUID, channel: Connection) -> None:
    async def hold() -> None:
        async with worker.worker_pool(dsn) as pool:
            async with pool.connection() as conn:
                job = await worker.claim(conn, identifier)
            channel.send(job)
            await asyncio.Event().wait()

    with channel:
        asyncio.run(hold())


async def _receive(channel: Connection) -> object:
    if not await asyncio.to_thread(channel.poll, 45):
        msg = "child did not report readiness"
        raise TimeoutError(msg)
    return channel.recv()


@asynccontextmanager
async def server(database: IsolatedDatabase) -> AsyncIterator[httpx.AsyncClient]:
    ctx = multiprocessing.get_context("spawn")
    receive, send = ctx.Pipe(duplex=False)
    child = ctx.Process(target=_serve, args=(database, send))
    child.start()
    send.close()
    try:
        with receive:
            port = await _receive(receive)
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", timeout=30) as client:
            async with asyncio.timeout(45):
                while True:
                    try:
                        if (await client.get("/healthz")).status_code == 200:
                            break
                    except httpx.TransportError:
                        if not child.is_alive():
                            raise
                    await asyncio.sleep(0.1)
            yield client
    finally:
        if child.is_alive():
            child.kill()
        await asyncio.to_thread(child.join, 10)
        assert not child.is_alive()
        child.close()


async def crash_worker(database: IsolatedDatabase, identifier: UUID) -> worker.Job:
    ctx = multiprocessing.get_context("spawn")
    receive, send = ctx.Pipe(duplex=False)
    child = ctx.Process(target=_claim, args=(database.login_url("rv_worker"), identifier, send))
    child.start()
    send.close()
    try:
        with receive:
            job = await _receive(receive)
        assert isinstance(job, worker.Job)
        return job
    finally:
        if child.is_alive():
            child.kill()
        await asyncio.to_thread(child.join, 10)
        assert not child.is_alive()
        child.close()
