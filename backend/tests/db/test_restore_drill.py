"""O4. Restart an isolated PostGIS, restore a snapshot and replay as staff."""

import asyncio
from dataclasses import replace
from uuid import uuid4

from sqlalchemy.ext.asyncio import create_async_engine

from tests.fixtures.crash import server
from tests.fixtures.database import (
    TEMPLATE_DB,
    IsolatedDatabase,
    RunningServer,
    new_database_name,
    start_server,
)
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


def _backup_and_restore(
    running: RunningServer, source: IsolatedDatabase, target: IsolatedDatabase
) -> None:
    backup = running.run(["mktemp"], "reserve private snapshot").strip()
    running.run(["pg_dump", "--format=custom", "--file", backup, source.name], "snapshot")
    running.container.get_wrapped_container().restart(timeout=15)
    running.run(
        ["bash", "-ec", "for i in {1..60}; do pg_isready -q && exit 0; sleep 1; done; exit 1"],
        "wait for PostGIS",
    )
    running.run(["createdb", target.name], "fresh recovery database")
    running.run(["pg_restore", "--exit-on-error", "--dbname", target.name, backup], "restore")
    running.run(["rm", backup], "remove local snapshot")


async def _restore(running: RunningServer) -> None:
    source = IsolatedDatabase(running.server, new_database_name())
    target = IsolatedDatabase(running.server, new_database_name())
    await asyncio.to_thread(
        running.run, ["createdb", "-T", TEMPLATE_DB, source.name], "drill source"
    )
    engine = create_async_engine(source.owner_url)
    try:
        factory = Factory.for_engine(engine)
        agency = await factory.agency()
        incident = await factory.incident(lead_agency_id=agency)
        root = f"/api/v1/incidents/{incident}"
        async with server(source) as client:
            actor = await signed_in(client, factory, agency_id=agency, role="FIELD_RESPONDER")
            outsider = await signed_in(
                client, factory, agency_id=await factory.agency(), role="FIELD_RESPONDER"
            )
            command = {"location": {"lon": 31.235, "lat": 30.045}, "location_error_m": 5}
            headers = {**actor.headers, "Idempotency-Key": str(uuid4())}
            sent = await client.post(root + "/sos", json=command, headers=headers)
            assert sent.status_code == 201, sent.text
    finally:
        await engine.dispose()
    await asyncio.to_thread(_backup_and_restore, running, source, target)
    # Docker may assign a new host port on restart. Resolve it after PostGIS is ready.
    await asyncio.to_thread(running.container.get_wrapped_container().reload)
    port = int(await asyncio.to_thread(running.container.get_exposed_port, 5432))
    restored = replace(target, server=replace(target.server, port=port))
    async with server(restored) as client:
        replay = await client.post(root + "/sos", json=command, headers=headers)
        assert replay.status_code == 201, replay.text
        assert replay.json() == sent.json()
        events = await client.get(root + "/events?since=0", headers=actor.headers)
        assert [e["type"] for e in events.json()["events"]] == ["sos.raised"]
        assert (await client.get(root + "/sos", headers=outsider.headers)).status_code == 404


async def test_private_restore_drill() -> None:
    running = await asyncio.to_thread(start_server)
    try:
        await _restore(running)
    finally:
        await asyncio.to_thread(running.container.stop)
