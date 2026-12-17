"""Model evidence is versioned. Changing the weights invalidates old scores."""

import httpx

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

ROOT = "/api/v1/admin/ai-models"
BASE = {"name": "Test", "architecture": "Test", "task": "PERSON_DETECTION"}
WEIGHTS = {"weights_uri": "models/test.onnx", "weights_sha256": "a" * 64}
SCORES = {"metrics": {"recall": 0.8}}


async def test_activation_rollback_and_evidence_invalidation(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    actor = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    db_client.headers.update(actor.headers)
    paths = []
    for version in ("one", "two"):
        data = {**BASE, "version": version}
        created = await db_client.post(ROOT, json=data)
        assert created.status_code == 201, created.text
        assert not created.json()["is_active"]
        assert (await db_client.post(ROOT, json=data)).status_code == 409
        path = ROOT + "/" + created.json()["id"]
        paths.append(path)
        assert (await db_client.post(path + "/activate")).status_code == 409
        assert (await db_client.patch(path, json=WEIGHTS)).status_code == 200
        assert (await db_client.post(path + "/activate")).status_code == 409
        assert (await db_client.patch(path, json=SCORES)).status_code == 200
        activated = await db_client.post(path + "/activate")
        assert activated.status_code == 200, activated.text
        assert activated.json()["is_active"]
        assert (await db_client.patch(path, json=SCORES)).status_code == 409
    assert (await db_client.post(paths[0] + "/activate")).status_code == 200
    listing = await db_client.get("/api/v1/ai-models?task=PERSON_DETECTION&is_active=true")
    assert [row["version"] for row in listing.json()["items"]] == ["one"]
    assert "weights_uri" not in listing.text
    changed = await db_client.patch(paths[1], json={**WEIGHTS, "weights_sha256": "b" * 64})
    assert changed.json()["metrics"] is None
    assert (await db_client.post(paths[1] + "/activate")).status_code == 409
    invalid_edits: list[dict[str, object]] = [
        {"metrics": {}},
        {"weights_uri": "models/unpaired.onnx"},
        {**WEIGHTS, "weights_uri": "models/../other.onnx"},
    ]
    for invalid in invalid_edits:
        assert (await db_client.patch(paths[1], json=invalid)).status_code == 422


async def test_changed_metrics_refuse_reviewed_activation(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    actor = await signed_in(db_client, factory, agency_id=None, role="PLATFORM_ADMIN")
    db_client.headers.update(actor.headers)
    created = await db_client.post(ROOT, json={**BASE, **WEIGHTS, **SCORES, "version": "one"})
    assert created.status_code == 201, created.text
    path = ROOT + "/" + created.json()["id"]
    changed = await db_client.patch(path, json={"metrics": {"recall": 0.7}})
    assert changed.status_code == 200, changed.text
    assert created.json()["revision"] != changed.json()["revision"]
    stale = await db_client.post(
        path + "/activate", headers={"X-Model-Revision": created.json()["revision"]}
    )
    assert stale.status_code == 409 and stale.json()["code"] == "conflict"
    listing = await db_client.get("/api/v1/ai-models?is_active=true")
    assert listing.json()["items"] == []
    approved = await db_client.post(
        path + "/activate", headers={"X-Model-Revision": changed.json()["revision"]}
    )
    assert approved.status_code == 200 and approved.json()["is_active"]
