"""Real role checks, OD-01, OD-12, OD-37 and the hazard transaction."""

from dataclasses import dataclass
from time import monotonic
from uuid import UUID, uuid4

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory
from tests.fixtures.staff import SignedIn, signed_in

POINT = {"type": "Point", "coordinates": [31.235, 30.045]}
REPORT = {"hazard_type": "FLOOD_WATER", "severity": 4, "location_error_m": 3, "geom": POINT}
ASSET = {"asset_type": "POWER_LINE", "geom": POINT}


@dataclass(frozen=True)
class Incident:
    id: UUID
    analyst: SignedIn
    responder: SignedIn
    commander: SignedIn

    @property
    def root(self) -> str:
        return f"/api/v1/incidents/{self.id}"


@pytest.fixture
async def scene(db_client: httpx.AsyncClient, factory: Factory) -> Incident:
    agency = await factory.agency()
    return Incident(
        await factory.incident(lead_agency_id=agency),
        await signed_in(db_client, factory, agency_id=agency, role="ANALYST"),
        await signed_in(db_client, factory, agency_id=agency, role="FIELD_RESPONDER"),
        await signed_in(db_client, factory, agency_id=agency, role="COMMANDER"),
    )


def _key(actor: SignedIn) -> dict[str, str]:
    return {**actor.headers, "Idempotency-Key": str(uuid4())}


async def test_od01_od12_responder_hazard_and_photo_attachment(
    db_client: httpx.AsyncClient, scene: Incident, owner: AsyncEngine, factory: Factory
) -> None:
    admin = await signed_in(
        db_client,
        factory,
        agency_id=await factory.agency(),
        role="AGENCY_ADMIN",
    )
    denied = await db_client.post(scene.root + "/hazards", json=REPORT, headers=_key(admin))
    assert denied.status_code == 403, denied.text
    assert denied.json()["code"] == "permission_denied"
    missing_media = await db_client.post(
        scene.root + "/hazards",
        json={**REPORT, "media_id": str(uuid4())},
        headers=_key(scene.analyst),
    )
    assert missing_media.status_code == 404, missing_media.text
    assert missing_media.json()["code"] == "upload_not_found"
    pole = await db_client.post(
        scene.root + "/infrastructure-assets", json=ASSET, headers=scene.commander.headers
    )
    assert pole.status_code == 201, pole.text
    async with owner.begin() as conn:
        own_media = await conn.scalar(
            text("""
            WITH f AS (SELECT uuidv7() AS id)
            INSERT INTO media_files(id,storage_key,mime_type,sha256,uploaded_by_user)
            SELECT id,'incidents/'||CAST(:incident AS text)||'/media/'||id::text,
                   'image/jpeg',repeat('c',64),:actor FROM f RETURNING id
        """),
            {"incident": str(scene.id), "actor": scene.responder.user_id},
        )
        await conn.execute(
            text("""
            INSERT INTO platform.upload_intents(
                id,owner_user_id,incident_id,purpose,quarantine_key,declared_size,
                declared_mime,status,result_id
            ) VALUES (
                uuidv7(),:actor,:incident,'HAZARD_PHOTO',
                'quarantine/'||CAST(CAST(:media AS uuid) AS text),
                100,'image/jpeg','ACCEPTED',CAST(:media AS uuid)
            )
        """),
            {"actor": scene.responder.user_id, "incident": scene.id, "media": own_media},
        )
    foreign_media = await db_client.post(
        scene.root + "/hazards",
        json={**REPORT, "media_id": str(own_media)},
        headers=_key(scene.analyst),
    )
    assert foreign_media.status_code == 404, foreign_media.text
    assert foreign_media.json()["code"] == "upload_not_found"
    reported = await db_client.post(
        scene.root + "/hazards",
        json={**REPORT, "media_id": str(own_media)},
        headers=_key(scene.responder),
    )
    assert reported.status_code == 201, reported.text
    detail = await db_client.get(
        f"{scene.root}/hazards/{reported.json()['hazard_id']}", headers=scene.responder.headers
    )
    assert detail.status_code == 200, detail.text
    assert detail.json()["media_ids"] == [str(own_media)]
    assert len(detail.json()["alert_ids"]) == 1
    for headers in ({}, {"RV-Signature": "bad"}, scene.analyst.headers):
        utility = await db_client.post(
            "/api/v1/integrations/utility/power-states", headers=headers, json={"updates": []}
        )
        assert utility.status_code == 401, utility.text
        assert utility.json()["code"] == "utility_signature_invalid"


async def test_unknown_power_fires_once_with_the_report(
    db_client: httpx.AsyncClient, scene: Incident, owner: AsyncEngine
) -> None:
    assets = scene.root + "/infrastructure-assets"
    hazards = scene.root + "/hazards"
    pole = await db_client.post(assets, json=ASSET, headers=scene.commander.headers)
    assert pole.status_code == 201, pole.text
    assert pole.json()["power_state"] == "UNKNOWN"
    headers = _key(scene.analyst)
    start = monotonic()
    result = await db_client.post(hazards, json=REPORT, headers=headers)
    assert result.status_code == 201, result.text
    assert monotonic() - start < 60
    replay = await db_client.post(hazards, json=REPORT, headers=headers)
    assert replay.json() == result.json()
    detail = await db_client.get(
        hazards + "/" + result.json()["hazard_id"], headers=scene.responder.headers
    )
    assert detail.status_code == 200, detail.text
    assert len(detail.json()["alert_ids"]) == 1
    async with owner.connect() as conn:
        events = await conn.scalars(
            text("""
            SELECT type FROM platform.incident_events WHERE incident_id=:id ORDER BY seq
        """),
            {"id": scene.id},
        )
        assert events.all() == ["asset.updated", "hazard.reported", "alert.raised"]
    for path in (assets, hazards):
        viewport = await db_client.get(
            path + "?bbox=31.230,30.040,31.240,30.050", headers=scene.analyst.headers
        )
        assert viewport.status_code == 200, viewport.text
        assert len(viewport.json()["items"]) == 1


async def test_historical_and_outside_area_are_refused(
    db_client: httpx.AsyncClient, scene: Incident, factory: Factory
) -> None:
    past = await factory.incident(lead_agency_id=await factory.agency(), historical=True)
    for resource, body in (("hazards", REPORT), ("infrastructure-assets", ASSET)):
        historical = await db_client.post(
            f"/api/v1/incidents/{past}/{resource}", json=body, headers=_key(scene.analyst)
        )
        assert historical.status_code == 403, historical.text
        outside = await db_client.post(
            scene.root + "/" + resource,
            json={**body, "geom": {"type": "Point", "coordinates": [0, 0]}},
            headers=_key(scene.analyst),
        )
        assert outside.status_code == 422, outside.text


@pytest.mark.parametrize("false_alarm", [True, False])
async def test_alert_detail_and_terminal_transitions(
    db_client: httpx.AsyncClient, scene: Incident, owner: AsyncEngine, *, false_alarm: bool
) -> None:
    async with owner.begin() as conn:
        alert = await conn.scalar(
            text("""
           INSERT INTO compound_alerts(incident_id,rule_id,title,danger_zone,severity)
           SELECT :id,id,'Risk',ST_Multi(ST_MakeEnvelope(31.231,30.041,31.235,30.045,4326)),5
           FROM hazard_rules WHERE code='ELECTRIFIED_WATER' RETURNING id
        """),
            {"id": scene.id},
        )
    path = f"{scene.root}/alerts/{alert}"
    db_client.headers.update(scene.commander.headers)
    summary = await db_client.get("/api/v1/alerts/active")
    assert summary.status_code == 200, summary.text
    item = summary.json()["items"][0]
    assert item["incident_id"] == str(scene.id)
    assert item["incident_name"]
    assert item["id"] == str(alert)
    assert item["title"] == "Risk"
    first = await db_client.post(path + "/acknowledge")
    assert first.status_code == 200, first.text
    assert (await db_client.get("/api/v1/alerts/active")).json()["items"] == []
    assert first.json()["status"] == "ACKNOWLEDGED"
    assert (await db_client.post(path + "/acknowledge")).status_code == 409
    body = {"resolution_note": "Field inspection", "false_alarm": false_alarm}
    resolved = await db_client.post(path + "/resolve", json=body)
    assert resolved.status_code == 200, resolved.text
    assert resolved.json()["status"] == ("FALSE_ALARM" if false_alarm else "RESOLVED")
    assert resolved.json()["reopened"] == 0
    assert (await db_client.post(path + "/resolve", json=body)).status_code == 409
    detail = await db_client.get(path)
    assert detail.status_code == 200, detail.text
    assert detail.json()["status"] == ("FALSE_ALARM" if false_alarm else "RESOLVED")
    assert detail.json()["resolution_note"] == "Field inspection"
    active = await db_client.get(scene.root + "/alerts?status=ACTIVE")
    assert active.json()["items"] == []
    async with owner.connect() as conn:
        events = await conn.scalars(
            text("""
          SELECT type FROM platform.incident_events WHERE incident_id=:id ORDER BY seq
        """),
            {"id": scene.id},
        )
        assert events.all() == ["alert.acknowledged", "alert.resolved"]


async def test_active_alerts_page_only_participating_live_incidents(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    actor = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    visible = [await factory.incident(lead_agency_id=agency) for _ in range(2)]
    other = await factory.incident(lead_agency_id=await factory.agency())
    historical = await factory.incident(lead_agency_id=agency, historical=True)
    async with owner.begin() as conn:
        await conn.execute(
            text("""
                INSERT INTO compound_alerts(incident_id,rule_id,title,danger_zone,severity)
                SELECT :id,id,'Risk',ST_Multi(ST_MakeEnvelope(31.231,30.041,31.235,30.045,4326)),5
                FROM hazard_rules WHERE code='ELECTRIFIED_WATER'
            """),
            [{"id": key} for key in [*visible, other, historical]],
        )
    path = "/api/v1/alerts/active"
    first = await db_client.get(path, headers=actor.headers, params={"limit": 1})
    cursor = first.json()["next_cursor"]
    assert cursor
    second = await db_client.get(path, headers=actor.headers, params={"limit": 1, "cursor": cursor})
    assert second.json()["next_cursor"] is None
    assert {UUID(page.json()["items"][0]["incident_id"]) for page in (first, second)} == set(
        visible
    )
