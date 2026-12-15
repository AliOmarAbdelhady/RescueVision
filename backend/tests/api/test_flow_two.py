"""T5. Flood warning, rerouting and reopening through Caddy, with no AI service."""

import asyncio
import socket
import sys
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from uuid import UUID, uuid4

import httpx
import pytest
import uvicorn
from rescuevision_api.jobs import delivery, worker
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine
from testcontainers.core.container import DockerContainer

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase, point_ryuk_at_the_vm_socket
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

IMAGE = (
    "caddy:2.10.2-alpine@sha256:4c6e91c6ed0e2fa03efd5b44747b625fec79bc9cd06ac5235a779726618e530d"
)
POINT = {"type": "Point", "coordinates": [31.235, 30.045]}


class Push:
    def __init__(self) -> None:
        self.sent: list[delivery.Notice] = []

    async def send(self, notice: delivery.Notice) -> None:
        self.sent.append(notice)


@asynccontextmanager
async def _proxy(port: int, cpu: int) -> AsyncIterator[httpx.AsyncClient]:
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
    proxy.with_command(f"caddy reverse-proxy --from {listen} --to {host}:{port}")
    await asyncio.to_thread(proxy.start)
    try:
        if sys.platform != "linux":
            edge = int(proxy.get_exposed_port(8080))
        async with httpx.AsyncClient(base_url=f"http://127.0.0.1:{edge}", timeout=30) as client:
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
        await asyncio.to_thread(proxy.stop)


@pytest.fixture
async def edge_client(
    database: IsolatedDatabase, fakes: Replacements, request: pytest.FixtureRequest
) -> AsyncIterator[httpx.AsyncClient]:
    app = build_app(database.settings(), {"database": ok_probe, "storage": ok_probe}, fakes=fakes)
    server = uvicorn.Server(uvicorn.Config(app, log_config=None, access_log=False))
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        serving = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            async with asyncio.timeout(30):
                for _ in range(600):
                    if server.started or serving.done():
                        break
                    await asyncio.sleep(0.05)
            assert server.started
            await asyncio.wait_for(app.state.event_listener.connected.wait(), 10)
            async with _proxy(listener.getsockname()[1], int(request.param)) as client:
                yield client
        finally:
            server.should_exit = True
            await asyncio.wait_for(serving, 30)


async def _graph(owner: AsyncEngine, incident: UUID, responder: UUID) -> None:
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO user_devices(user_id,platform,push_token) VALUES (:user,'IOS','fake-flow')
        """),
            {"user": responder},
        )
        await conn.execute(
            text("""
           WITH nodes AS (
             INSERT INTO road_nodes(incident_id,geom)
             SELECT :id,ST_SetSRID(ST_Point(x,y),4326)
             FROM (VALUES(31.233,30.045),(31.237,30.045),(31.235,30.048)) p(x,y)
             RETURNING id,geom
           )
           INSERT INTO road_segments(incident_id,source,target,geom,length_m,
                                     base_travel_s,cost,reverse_cost)
           SELECT :id,a.id,b.id,ST_MakeLine(a.geom,b.geom),
                  ST_Length(ST_MakeLine(a.geom,b.geom)::geography),30,30,30
           FROM nodes a JOIN nodes b ON a.id<b.id
        """),
            {"id": incident},
        )


async def _push(database: IsolatedDatabase) -> None:
    sender = Push()
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        assert await delivery.push_one(conn, sender)
    assert [(notice.destination, notice.template) for notice in sender.sent] == [
        ("fake-flow", "HAZARD_ALERT")
    ]


@pytest.mark.parametrize("edge_client", [1000000000, 250000000], indirect=True)
async def test_flow_two(
    edge_client: httpx.AsyncClient, database: IsolatedDatabase, factory: Factory, owner: AsyncEngine
) -> None:
    client = edge_client
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    commander = await signed_in(client, factory, agency_id=agency, role="COMMANDER")
    analyst = await signed_in(client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")
    mission = await factory.mission(
        incident_id=incident, agency_id=agency, user_id=responder.user_id
    )
    await _graph(owner, incident, responder.user_id)
    root = f"/api/v1/incidents/{incident}"
    route = {
        "origin": {"lon": 31.233, "lat": 30.045},
        "destination": {"lon": 31.237, "lat": 30.045},
        "mission_id": str(mission),
        "vehicle_id": str(await factory.vehicle(agency_id=agency)),
    }
    client.headers.update(commander.headers)
    plan = await client.post(root + "/routes/plan", json=route)
    assert plan.status_code == 200, plan.text
    primary = plan.json()["options"][0]["segment_ids"]
    assert len(primary) == 1
    saved = await client.post(root + "/routes", json={**route, "rank": 1, "segment_ids": primary})
    assert saved.status_code == 201, saved.text
    asset = await client.post(
        root + "/infrastructure-assets",
        json={"asset_type": "POWER_LINE", "geom": POINT, "power_state": "ENERGIZED"},
    )
    assert asset.status_code == 201, asset.text
    async with client.stream(
        "GET", root + "/events", headers={"Accept": "text/event-stream"}
    ) as stream:
        assert stream.status_code == 200
        lines = stream.aiter_lines()
        assert await asyncio.wait_for(anext(lines), 10) == ": open"
        # OD-01 permits the analyst to evaluate the report under existing RLS.
        result = await client.post(
            root + "/hazards",
            json={
                "hazard_type": "FLOOD_WATER",
                "geom": POINT,
                "location_error_m": 3,
                "severity": 5,
            },
            headers={**analyst.headers, "Idempotency-Key": str(uuid4())},
        )
        assert result.status_code == 201, result.text
        needed = {"alert.raised", "roads.closed", "route.invalidated"}
        async with asyncio.timeout(30):
            async for line in lines:
                needed.discard(line.removeprefix("event: "))
                if not needed:
                    break
        assert not needed
    await _push(database)
    mine = f"/api/v1/me/missions/{mission}/route"
    invalid = await client.get(mine, headers=responder.headers)
    assert invalid.json()["status"] == "INVALIDATED"
    alert = invalid.json()["invalidated_by_alert_id"]
    plan = await client.post(root + "/routes/plan", json=route)
    detour = plan.json()["options"][0]["segment_ids"]
    assert len(detour) == 2
    updated = await client.post(root + "/routes", json={**route, "rank": 1, "segment_ids": detour})
    assert updated.status_code == 201, updated.text
    assert (await client.get(mine, headers=responder.headers)).json()["segment_ids"] == detour
    resolved = await client.post(
        root + f"/alerts/{alert}/resolve", json={"resolution_note": "Water drained"}
    )
    assert resolved.json()["reopened"] == 1
    again = await client.post(root + "/routes/plan", json=route)
    assert again.json()["options"][0]["segment_ids"] == primary
