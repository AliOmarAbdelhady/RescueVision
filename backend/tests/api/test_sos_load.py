"""B13. Measure a real loopback request while the job outbox is backlogged."""

import asyncio
import socket
from time import perf_counter
from uuid import uuid4

import httpx
import uvicorn
from rescuevision_api.core.ratelimit import BUCKETS, FLOOR, RateLimiter, address_hits
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_sos_accepted_within_one_second_under_load(
    database: IsolatedDatabase,
    fakes: Replacements,
    factory: Factory,
    owner: AsyncEngine,
    limiter: RateLimiter,
) -> None:
    app = build_app(database.settings(), {"database": ok_probe, "storage": ok_probe}, fakes=fakes)
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    path = f"/api/v1/incidents/{incident}"
    async with owner.begin() as conn:
        await conn.execute(
            text("""
            INSERT INTO platform.outbox(kind,payload)
            SELECT 'JOB',jsonb_build_object('job_id',uuidv7()) FROM generate_series(1,10000)
        """)
        )
    server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        serving = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            for _ in range(1000):
                if server.started or serving.done():
                    break
                await asyncio.sleep(0.02)
            assert server.started
            async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}") as client:
                actor = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")
                # Login has already consumed one request from this loopback address.
                for _ in range(FLOOR.count - 1):
                    limiter.require(address_hits(BUCKETS["read"], "127.0.0.1", None))
                assert (await client.get(path, headers=actor.headers)).status_code == 429
                headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
                start = perf_counter()
                response = await client.post(
                    path + "/sos",
                    headers=headers,
                    json={"location": {"lat": 30, "lon": 31}, "location_error_m": 4},
                )
                elapsed = perf_counter() - start
                assert response.status_code == 201, response.text
                assert elapsed < 1
                async with owner.connect() as conn:
                    assert await conn.scalar(
                        text("""
                        SELECT EXISTS(SELECT 1 FROM sos_alerts WHERE id=:id AND status='TRIGGERED')
                    """),
                        {"id": response.json()["sos_id"]},
                    )
        finally:
            server.should_exit = True
            await asyncio.wait_for(serving, 15)
