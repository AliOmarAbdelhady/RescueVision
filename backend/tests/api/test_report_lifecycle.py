"""OD-03, OD-27 and OD-36. Draft changes, approval and sharing."""

import httpx

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


async def test_analyst_edits_commentary_and_submits_own_draft(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await factory.agency()
    incident = await factory.incident(lead_agency_id=home)
    analyst = await signed_in(db_client, factory, agency_id=home, role="ANALYST")
    root = f"/api/v1/incidents/{incident}/reports"
    created = await db_client.post(
        root, headers=analyst.headers, json={"report_type": "SITUATION_REPORT", "title": "Initial"}
    )
    assert created.status_code == 201, created.text
    path = root + "/" + created.json()["id"]
    title_denied = await db_client.patch(path, headers=analyst.headers, json={"title": "Revised"})
    assert title_denied.status_code == 403, title_denied.text
    assert title_denied.json()["code"] == "report_title_restricted"
    draft_edit = await db_client.patch(
        path, headers=analyst.headers, json={"commentary": "Initial analyst notes."}
    )
    assert draft_edit.status_code == 200, draft_edit.text
    assert draft_edit.json()["commentary"] == "Initial analyst notes."
    submitted = await db_client.post(path + "/submit", headers=analyst.headers)
    assert submitted.status_code == 200, submitted.text
    assert submitted.json()["status"] == "PENDING_APPROVAL"
    assert (
        await db_client.post(path + "/approve", headers=analyst.headers, json={})
    ).status_code == 403


async def test_only_authoring_commanders_publish_and_share(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await factory.agency()
    partner = await factory.agency()
    recipient = await factory.agency()
    incident = await factory.incident(lead_agency_id=home)
    await factory.join(incident, partner)
    analyst = await signed_in(db_client, factory, agency_id=home, role="ANALYST")
    commander = await signed_in(db_client, factory, agency_id=home, role="COMMANDER")
    guest = await signed_in(db_client, factory, agency_id=partner, role="COMMANDER")
    reader = await signed_in(db_client, factory, agency_id=recipient, role="ANALYST")
    root = f"/api/v1/incidents/{incident}/reports"
    created = await db_client.post(
        root, headers=analyst.headers, json={"report_type": "SITUATION_REPORT", "title": "Initial"}
    )
    assert created.status_code == 201, created.text
    path = root + "/" + created.json()["id"]
    assert (await db_client.post(path + "/submit", headers=analyst.headers)).status_code == 200
    db_client.headers.update(commander.headers)
    targets = {"agency_ids": [str(recipient)]}
    assert (await db_client.post(path + "/shares", json=targets)).status_code == 409
    assert (await db_client.post(path + "/return", json={})).status_code == 422
    returned = await db_client.post(path + "/return", json={"review_note": "Clarify the cause"})
    assert returned.status_code == 200, returned.text
    assert returned.json()["status"] == "DRAFT"
    edit = await db_client.patch(path, json={"commentary": "Awaiting inspection."})
    assert edit.json()["stats_snapshot"] == created.json()["stats_snapshot"]
    assert (await db_client.post(path + "/submit")).status_code == 200
    assert (
        await db_client.post(path + "/approve", headers=guest.headers, json={})
    ).status_code == 404
    approved = await db_client.post(path + "/approve", json={})
    assert approved.status_code == 200, approved.text
    assert approved.json()["approved_at"]
    assert (await db_client.post(path + "/publish", headers=guest.headers)).status_code == 403
    assert (await db_client.get(path, headers=reader.headers)).status_code == 404
    assert (await db_client.post(path + "/publish")).status_code == 200
    inbox = "/api/v1/reports/shared"
    assert (await db_client.get(inbox, headers=reader.headers)).json()["items"] == []
    shared = await db_client.post(path + "/shares", json=targets)
    assert shared.status_code == 201, shared.text
    assert shared.json()["shares"] == [str(recipient)]
    assert (await db_client.get(inbox, headers=guest.headers)).json()["items"] == []
    received = await db_client.get(inbox, headers=reader.headers)
    assert received.status_code == 200, received.text
    (item,) = received.json()["items"]
    assert item["incident_id"] == str(incident)
    assert item["id"] == created.json()["id"]
    assert item["status"] == "PUBLISHED"
    assert "commentary" not in item
    assert (await db_client.get(path, headers=reader.headers)).status_code == 200
    assert (await db_client.patch(path, json={"title": "Changed"})).status_code == 409


async def test_stale_report_revision_cannot_overwrite_or_submit(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    home = await factory.agency()
    incident = await factory.incident(lead_agency_id=home)
    actor = await signed_in(db_client, factory, agency_id=home, role="COMMANDER")
    db_client.headers.update(actor.headers)
    root = f"/api/v1/incidents/{incident}/reports"
    created = await db_client.post(
        root, json={"report_type": "SITUATION_REPORT", "title": "Initial"}
    )
    report = created.json()
    path = root + "/" + report["id"]
    old = {"X-Report-Revision": report["revision"]}
    edited = await db_client.patch(path, headers=old, json={"title": "New title"})
    assert edited.status_code == 200, edited.text
    assert edited.json()["revision"] != report["revision"]
    for stale in (
        await db_client.patch(path, headers=old, json={"title": "Lost update"}),
        await db_client.post(path + "/submit", headers=old),
    ):
        assert stale.status_code == 409
        assert stale.json()["code"] == "conflict"
    assert (await db_client.get(path)).json() == edited.json()
    fresh = {"X-Report-Revision": edited.json()["revision"]}
    assert (await db_client.post(path + "/submit", headers=fresh)).status_code == 200
