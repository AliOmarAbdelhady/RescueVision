"""Request shapes, persisted incident state and private fixture values (B2, B13, X3)."""

import io
import json
import re

import httpx
import pytest
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.citizens import AUTH, PHONE, Messages, challenge, channel
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.incidents import CREATE
from tests.fixtures.staff import STAFF_CREDENTIAL, signed_in


def _invalid(response: httpx.Response, source: str, field: str) -> None:
    assert response.status_code == 422
    assert response.headers["content-type"] == "application/problem+json"
    problem = response.json()
    assert problem["status"] == 422
    assert problem["code"] == "invalid_input"
    assert [source, field] in [entry["loc"] for entry in problem["errors"]]


async def test_track_sort_and_filters_report_the_invalid_parameter(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    agency = await factory.agency()
    incident = await factory.incident(lead_agency_id=agency)
    analyst = await signed_in(db_client, factory, agency_id=agency, role="ANALYST")
    path = f"/api/v1/incidents/{incident}/tracks"
    valid = {"sort": "last_seen", "outdated_only": "false"}
    page = await db_client.get(path, params=valid, headers=analyst.headers)
    assert page.status_code == 200
    for key, value in (("sort", "first_seen"), ("outdated_only", "sometimes")):
        reply = await db_client.get(path, params={**valid, key: value}, headers=analyst.headers)
        _invalid(reply, "query", key)


async def test_incident_output_id_is_not_part_of_create_or_edit(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    agency = await factory.agency()
    commander = await signed_in(db_client, factory, agency_id=agency, role="COMMANDER")
    root = "/api/v1/incidents"
    created = await db_client.post(root, json=CREATE, headers=commander.headers)
    assert created.status_code == 201
    identifier = created.json()["id"]
    duplicate = await db_client.post(
        root, json={**CREATE, "id": identifier}, headers=commander.headers
    )
    _invalid(duplicate, "body", "id")
    edit = await db_client.patch(
        f"{root}/{identifier}",
        json={"id": identifier, "name": "Revised"},
        headers=commander.headers,
    )
    _invalid(edit, "body", "id")
    async with owner.connect() as connection:
        rows = await connection.execute(text("SELECT id, name FROM incidents"))
        assert [(str(row.id), row.name) for row in rows] == [(identifier, CREATE["name"])]


def _private_values_absent(log_stream: io.StringIO, response: httpx.Response, *values: str) -> None:
    logs = log_stream.getvalue()
    requests = [json.loads(line) for line in logs.splitlines()]
    assert any(
        line["event"] == "request"
        and line["correlation_id"] == response.headers["x-correlation-id"]
        for line in requests
    )
    for value in values:
        # A six-digit code can coincide with part of a timestamp or request UUID.
        pattern = re.escape(value)
        if value.isdecimal():
            pattern = rf"(?<![.\w]){pattern}(?!\w)"
        if re.search(pattern, logs) or re.search(pattern, response.text):
            pytest.fail("A synthetic private value appeared in the logs or problem body")


async def test_citizen_request_and_verification_keep_phone_and_code_private(
    database: IsolatedDatabase, fakes: Replacements, log_stream: io.StringIO
) -> None:
    sms = Messages()
    async with channel(database, fakes, sms) as client:
        proof = await challenge(client, sms, PHONE)
        # The fresh database has no registered citizen for this synthetic number (OD-09).
        response = await client.post(AUTH + "/otp/verify", json=proof)
        assert response.status_code == 403
        assert response.json()["code"] == "citizen_registration_owner_required"
        _private_values_absent(log_stream, response, PHONE, proof["code"])


@pytest.mark.parametrize("action", ["login", "password-reset/request"])
async def test_invalid_staff_email_stays_out_of_problems_and_logs(
    client: httpx.AsyncClient, log_stream: io.StringIO, action: str
) -> None:
    body = {"email": "synthetic-incomplete-address@"}
    private = [body["email"]]
    if action == "login":
        body.update(client_type="MOBILE", password=STAFF_CREDENTIAL)
        private.append(STAFF_CREDENTIAL)
    response = await client.post("/api/v1/auth/" + action, json=body)
    _invalid(response, "body", "email")
    _private_values_absent(log_stream, response, *private)
