"""Idempotency keys through HTTP and a real database (step 2.5, B5, M2).

A test-only command creates an incident, a real effect under RLS, so the tests
count rows rather than calls.
"""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, field
from functools import partial
from typing import Annotated
from uuid import UUID, uuid4

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, Depends, FastAPI, Request
from fastapi.responses import JSONResponse
from pydantic import Field
from rescuevision_api.core.auth import Principal, auth_services, require
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.core.errors import ConflictError
from rescuevision_api.core.idempotency import StorableAnswer, claim, idempotency_key, run_once
from rescuevision_api.core.inputs import Name, StrictInput
from rescuevision_api.main import Replacements
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

PATH = "/api/v1/_probe/incidents"


class IncidentIn(StrictInput):
    name: Name
    severity: int = Field(ge=1, le=5)


class IncidentOut(StorableAnswer):
    id: UUID
    name: str
    padding: str = ""


@dataclass
class Controls:
    """What the next effect does: wait for a release, fail after writing, or answer too much."""

    hold: asyncio.Event | None = None
    entered: asyncio.Event = field(default_factory=asyncio.Event)
    fail: bool = False
    oversize: bool = False


OTHER_PATH = "/api/v1/_probe/incidents-other"


def probe(controls: Controls) -> APIRouter:
    router = APIRouter(prefix="/api/v1/_probe")
    for path, operation in (
        (PATH, "probe.incident.create"),
        (OTHER_PATH, "probe.incident.create.other"),
    ):
        router.add_api_route(
            path.removeprefix("/api/v1/_probe"),
            _create(controls, operation),
            methods=["POST"],
            status_code=201,
        )
    return router


def _create(controls: Controls, operation: str) -> Callable[..., Awaitable[JSONResponse]]:
    async def create(
        body: IncidentIn,
        request: Request,
        key: Annotated[str, Depends(idempotency_key)],
        user: Annotated[Principal, Depends(require("incident.create"))],
    ) -> JSONResponse:
        async def effect() -> tuple[int, StorableAnswer]:
            new_id = (
                await session.execute(
                    text(
                        "INSERT INTO incidents (code, name, disaster_type, severity,"
                        " lead_agency_id, area) VALUES (:code, :name, 'FLOOD', :severity, :lead,"
                        " ST_Multi(ST_MakeEnvelope(31.230, 30.040, 31.240, 30.050, 4326)))"
                        " RETURNING id"
                    ),
                    {
                        "code": f"IDEM-{uuid4().hex[:12]}",
                        "name": body.name,
                        "severity": body.severity,
                        "lead": user.agency_id,
                    },
                )
            ).scalar_one()
            controls.entered.set()
            if controls.hold is not None:
                await controls.hold.wait()
            if controls.fail:
                raise ConflictError("conflict")
            padding = "x" * 70_000 if controls.oversize else ""
            return 201, IncidentOut(id=new_id, name=body.name, padding=padding)

        async with auth_services(request).db.as_user(user.user_id) as session:
            answer = await run_once(session, claim(operation, key, body=body), effect)
        return answer.response()

    return create


@pytest.fixture
def controls() -> Controls:
    return Controls()


def _app(database: IsolatedDatabase, engines: Engines, fakes: Replacements, controls: Controls) -> FastAPI:
    built = build_app(
        database.settings(),
        {"database": partial(ping_all, (engines.app, engines.citizen), 10), "storage": ok_probe},
        fakes=fakes,
    )
    built.include_router(probe(controls))
    return built


@pytest.fixture
async def api(
    database: IsolatedDatabase, engines: Engines, fakes: Replacements, controls: Controls
) -> AsyncIterator[httpx.AsyncClient]:
    async with (
        LifespanManager(_app(database, engines, fakes, controls)) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        yield http


async def _commander(api: httpx.AsyncClient, factory: Factory) -> dict[str, str]:
    agency = await factory.agency(agency_type="FIRE")
    return (await signed_in(api, factory, agency_id=agency, role="COMMANDER")).headers


async def _incidents(owner: AsyncEngine, name: str) -> int:
    async with owner.connect() as conn:
        found = await conn.execute(text("SELECT count(*) FROM incidents WHERE name = :n"), {"n": name})
        return int(found.scalar_one())


async def _keys(owner: AsyncEngine) -> int:
    async with owner.connect() as conn:
        return int((await conn.execute(text("SELECT count(*) FROM platform.idempotency_keys"))).scalar_one())


def _with_key(headers: dict[str, str], key: str) -> dict[str, str]:
    return {**headers, "Idempotency-Key": key}


NAME = "Flooded district"
BODY: dict[str, str | int] = {"name": NAME, "severity": 3}


async def test_a_retry_replays_the_first_answer_and_runs_nothing_again(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    headers = _with_key(await _commander(api, factory), "retry-1")
    first = await api.post(PATH, json=BODY, headers=headers)
    assert first.status_code == 201, first.text
    assert "Idempotent-Replayed" not in first.headers
    # The same command with other spacing and key order is the same request.
    again = await api.post(
        PATH,
        content=b'{ "severity": 3,  "name": "Flooded district" }',
        headers={**headers, "Content-Type": "application/json"},
    )
    assert again.status_code == 201
    assert again.json() == first.json()
    assert again.headers["Idempotent-Replayed"] == "true"
    assert await _incidents(owner, NAME) == 1


async def test_the_same_key_with_another_body_is_409(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    headers = _with_key(await _commander(api, factory), "reuse-1")
    assert (await api.post(PATH, json=BODY, headers=headers)).status_code == 201
    other = await api.post(PATH, json={**BODY, "severity": 4}, headers=headers)
    assert other.status_code == 409
    assert other.json()["code"] == "idempotency_key_reused"
    assert await _incidents(owner, NAME) == 1


@pytest.mark.parametrize(
    ("key", "code"),
    [
        (None, "idempotency_key_required"),
        ("", "idempotency_key_invalid"),
        ("has space", "idempotency_key_invalid"),
        ("k" * 129, "idempotency_key_invalid"),
        ("café", "idempotency_key_invalid"),
    ],
)
async def test_a_missing_or_malformed_key_is_422_and_runs_nothing(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, key: str | None, code: str
) -> None:
    # Raw bytes, so a non-ASCII key reaches the server as a client would send it.
    raw = [(name.encode(), value.encode()) for name, value in (await _commander(api, factory)).items()]
    if key is not None:
        raw.append((b"Idempotency-Key", key.encode()))
    response = await api.post(PATH, json=BODY, headers=raw)
    assert response.status_code == 422
    assert response.json()["code"] == code
    assert await _incidents(owner, NAME) == 0


async def test_the_longest_key_is_accepted(
    api: httpx.AsyncClient, factory: Factory
) -> None:
    headers = _with_key(await _commander(api, factory), "k" * 128)
    assert (await api.post(PATH, json=BODY, headers=headers)).status_code == 201


async def test_a_request_still_running_makes_the_duplicate_wait_its_turn(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, controls: Controls
) -> None:
    headers = _with_key(await _commander(api, factory), "slow-1")
    controls.hold = asyncio.Event()
    first = asyncio.create_task(api.post(PATH, json=BODY, headers=headers))
    await asyncio.wait_for(controls.entered.wait(), 30)
    duplicate = await api.post(PATH, json=BODY, headers=headers)
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "idempotency_request_in_progress"
    assert duplicate.headers["Retry-After"] == "1"
    controls.hold.set()
    assert (await first).status_code == 201
    retried = await api.post(PATH, json=BODY, headers=headers)
    assert retried.headers["Idempotent-Replayed"] == "true"
    assert retried.json() == (await first).json()
    assert await _incidents(owner, NAME) == 1


async def test_concurrent_duplicates_create_one_effect(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    headers = _with_key(await _commander(api, factory), "burst-1")
    answers = await asyncio.gather(*(api.post(PATH, json=BODY, headers=headers) for _ in range(8)))
    statuses = sorted(a.status_code for a in answers)
    assert statuses.count(201) >= 1
    assert set(statuses) <= {201, 409}
    created = [a for a in answers if a.status_code == 201]
    assert len({a.json()["id"] for a in created}) == 1
    assert sum("Idempotent-Replayed" not in a.headers for a in created) == 1
    assert await _incidents(owner, NAME) == 1


async def test_a_failed_request_leaves_no_key_so_the_retry_runs(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, controls: Controls
) -> None:
    headers = _with_key(await _commander(api, factory), "fails-1")
    controls.fail = True
    failed = await api.post(PATH, json=BODY, headers=headers)
    assert failed.status_code == 409
    assert failed.json()["code"] == "conflict"
    assert await _keys(owner) == 0
    assert await _incidents(owner, NAME) == 0
    controls.fail = False
    retried = await api.post(PATH, json=BODY, headers=headers)
    assert retried.status_code == 201
    assert "Idempotent-Replayed" not in retried.headers
    assert await _incidents(owner, NAME) == 1


async def test_an_answer_too_large_to_store_fails_and_stores_nothing(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, controls: Controls
) -> None:
    headers = _with_key(await _commander(api, factory), "big-1")
    controls.oversize = True
    response = await api.post(PATH, json=BODY, headers=headers)
    assert response.status_code == 500
    assert await _keys(owner) == 0
    assert await _incidents(owner, NAME) == 0


async def test_a_replay_survives_a_restart(
    database: IsolatedDatabase,
    engines: Engines,
    fakes: Replacements,
    factory: Factory,
    owner: AsyncEngine,
    controls: Controls,
) -> None:
    answers = []
    headers: dict[str, str] = {}
    for _ in range(2):
        async with (
            LifespanManager(_app(database, engines, fakes, controls)) as manager,
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
            ) as http,
        ):
            headers = headers or _with_key(await _commander(http, factory), "restart-1")
            answers.append(await http.post(PATH, json=BODY, headers=headers))
    assert [a.status_code for a in answers] == [201, 201]
    assert answers[1].json() == answers[0].json()
    assert answers[1].headers["Idempotent-Replayed"] == "true"
    assert await _incidents(owner, NAME) == 1


async def test_two_users_with_the_same_key_do_not_collide(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    alice = _with_key(await _commander(api, factory), "shared-key")
    bob = _with_key(await _commander(api, factory), "shared-key")
    first = await api.post(PATH, json=BODY, headers=alice)
    second = await api.post(PATH, json=BODY, headers=bob)
    assert first.status_code == second.status_code == 201
    assert "Idempotent-Replayed" not in second.headers
    assert first.json()["id"] != second.json()["id"]
    assert await _incidents(owner, NAME) == 2
    # And neither can see the other's key.
    async with owner.connect() as conn:
        actors = await conn.execute(
            text("SELECT count(DISTINCT actor_id) FROM platform.idempotency_keys WHERE key = 'shared-key'")
        )
        assert actors.scalar_one() == 2



@pytest.mark.parametrize("second", ["another user", "another operation"])
async def test_a_held_key_does_not_block_another_user_or_operation(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, controls: Controls, second: str
) -> None:
    # D07, D11: the lock is per actor and per operation, tested while the first runs.
    first_headers = _with_key(await _commander(api, factory), "shared-1")
    if second == "another user":
        second_headers, second_path = _with_key(await _commander(api, factory), "shared-1"), PATH
    else:
        second_headers, second_path = first_headers, OTHER_PATH
    gate = asyncio.Event()
    controls.hold = gate
    first = asyncio.create_task(api.post(PATH, json=BODY, headers=first_headers))
    await asyncio.wait_for(controls.entered.wait(), 30)
    controls.hold = None  # the first request keeps waiting on the gate
    other = await api.post(second_path, json=BODY, headers=second_headers)
    assert other.status_code == 201, other.text
    assert "Idempotent-Replayed" not in other.headers
    gate.set()
    assert (await first).status_code == 201
    assert await _incidents(owner, NAME) == 2
