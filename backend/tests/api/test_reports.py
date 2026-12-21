"""Frozen statistics, human review boundaries and private PDF rendering."""

import asyncio
from uuid import UUID, uuid4

import httpx
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import pdf, worker
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures import buildings
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_snapshot_and_export(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    database: IsolatedDatabase,
    store: Quarantine,
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    actor = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    building = uuid4()
    await buildings.building(owner, incident, building, actor.user_id)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
          INSERT INTO buildings(incident_id,footprint,source)
          VALUES (:id,ST_MakeEnvelope(31.232,30.043,31.2321,30.0431,4326),'MANUAL')
        """),
            {"id": incident},
        )
    root = f"/api/v1/incidents/{incident}/reports"
    db_client.headers.update(actor.headers)
    body = {"report_type": "FULL_INCIDENT", "title": "تقرير الحالة", "locale": "ar"}
    created = await db_client.post(root, json=body)
    assert created.status_code == 201, created.text
    report = created.json()
    assert report["status"] == "DRAFT"
    assert report["stats_snapshot"]["grades"] == {"UNCLASSIFIED": 1, "MAJOR": 1}
    assert report["stats_snapshot"]["coverage_gaps"] == 1
    assert report["stats_snapshot"]["confirmed"] == 1
    assert report["stats_snapshot"]["pending"] == 0
    grid = report["stats_snapshot"]["coverage_map"]
    assert grid["step"] >= 0.01
    assert 1 <= len(grid["cells"]) <= 64
    assert sum(cell["total"] for cell in grid["cells"]) == 2
    assert sum(cell["reviewed"] for cell in grid["cells"]) == 1
    await buildings.pending(owner, building, uuid4(), actor.user_id)
    path = root + "/" + report["id"]
    assert (await db_client.get(path)).json() == report
    assert (await db_client.get(path + "/pdf")).status_code == 404
    url = path + "/export-pdf"
    commander_key = {**commander.headers, "Idempotency-Key": str(uuid4())}
    queued = await db_client.post(url, json={"locale": "ar"}, headers=commander_key)
    assert queued.status_code == 202, queued.text
    assert (await db_client.post(url, json={"locale": "ar"}, headers=commander_key)).json() == (
        queued.json()
    )
    async with (
        worker.worker_pool(database.login_url("rv_worker")) as pool,
        pool.connection() as conn,
    ):
        job = await worker.claim(conn, UUID(queued.json()["job_id"]))
        assert job
        await pdf.export(conn, store, job)
        await pdf.export(conn, store, job)
        assert await worker.finish(conn, job)
    download = await db_client.get(path + "/pdf")
    assert download.status_code == 200
    assert download.json()["expires_in"] == 60
    obj = await asyncio.to_thread(
        store.client.get_object,
        Bucket=store.bucket,
        Key=f"incidents/{incident}/reports/{report['id']}/{job.id}.pdf",
    )
    try:
        assert (await asyncio.to_thread(obj["Body"].read, 5)) == b"%PDF-"
    finally:
        obj["Body"].close()


async def test_od06_export_pdf_denies_without_report_generate(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    responder = await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER")
    root = f"/api/v1/incidents/{incident}/reports"
    created = await db_client.post(
        root,
        headers=analyst.headers,
        json={"report_type": "FULL_INCIDENT", "title": "Overview", "locale": "en"},
    )
    assert created.status_code == 201, created.text
    refused = await db_client.post(
        f"{root}/{created.json()['id']}/export-pdf",
        json={},
        headers={**responder.headers, "Idempotency-Key": str(uuid4())},
    )
    assert refused.status_code == 403, refused.text
    assert refused.json()["code"] == "permission_denied"
