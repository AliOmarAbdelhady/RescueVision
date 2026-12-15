"""Lists through HTTP: bounded queries, keyset pages and signed cursors (step 2.4, B3, B9).

A test-only route lists agencies the way every real list endpoint will: one
query model (``PageQuery`` plus allowlisted filters and sort), ``Keyset`` on a
NOT NULL sort column with the id as tie-breaker, and ``page_of``.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from datetime import UTC, datetime
from functools import partial
from typing import Annotated, Any, Literal
from uuid import UUID

import httpx
import pytest
from asgi_lifespan import LifespanManager
from fastapi import APIRouter, Depends, FastAPI, Query, Request
from pydantic import BaseModel
from rescuevision_api.core.auth import Principal, auth_services, current_principal
from rescuevision_api.core.db import Engines, ping_all
from rescuevision_api.core.pagination import (
    CursorCodec,
    Keyset,
    Page,
    PageQuery,
    Position,
    cursor_codec,
    page_of,
    position,
)
from rescuevision_api.main import Replacements
from sqlalchemy import Column, DateTime, MetaData, Table, Text, Uuid, event, select, text
from sqlalchemy.dialects.postgresql import ENUM
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase
from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in

AGENCY_TYPE = ENUM("GOVERNMENT", "POLICE", "EMS", "FIRE", name="agency_type", create_type=False)
AGENCIES = Table(
    "agencies",
    MetaData(),
    Column("id", Uuid(), primary_key=True, nullable=False),
    Column("name", Text(), nullable=False),
    Column("agency_type", AGENCY_TYPE, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
)
SORTS = {
    "created_at": Keyset(AGENCIES.c.created_at, AGENCIES.c.id),
    "-created_at": Keyset(AGENCIES.c.created_at, AGENCIES.c.id, descending=True),
    "name": Keyset(AGENCIES.c.name, AGENCIES.c.id),
    "agency_type": Keyset(AGENCIES.c.agency_type, AGENCIES.c.id),
}


class AgencyQuery(PageQuery):
    agency_type: Literal["GOVERNMENT", "POLICE", "EMS", "FIRE"] | None = None
    sort: Literal["created_at", "-created_at", "name", "agency_type"] = "created_at"


class AgencyOut(BaseModel):
    id: UUID
    name: str
    agency_type: str
    created_at: datetime


probe = APIRouter(prefix="/api/v1/_probe")


async def _list(
    operation: str, query: AgencyQuery, request: Request, user: Principal, codec: CursorCodec
) -> Page[AgencyOut]:
    keyset = SORTS[query.sort]
    scope = query.scope(operation, actor=user.user_id)
    statement = select(
        AGENCIES.c.id, AGENCIES.c.name, AGENCIES.c.agency_type, AGENCIES.c.created_at
    )
    if query.agency_type is not None:
        statement = statement.where(AGENCIES.c.agency_type == query.agency_type)
    statement = keyset.apply(statement, position(query, scope, codec), query.limit)
    async with auth_services(request).db.as_user(user.user_id) as session:
        rows = [AgencyOut.model_validate(r._mapping) for r in await session.execute(statement)]
    sort_key = query.sort.lstrip("-")
    return page_of(
        rows,
        query=query,
        scope=scope,
        codec=codec,
        position_of=lambda a: Position(getattr(a, sort_key), a.id),
    )


@probe.get("/agencies", response_model=Page[AgencyOut])
async def list_agencies(
    query: Annotated[AgencyQuery, Query()],
    request: Request,
    user: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Page[AgencyOut]:
    return await _list("agencies.list", query, request, user, codec)


@probe.get("/agencies-again", response_model=Page[AgencyOut])
async def list_agencies_again(
    query: Annotated[AgencyQuery, Query()],
    request: Request,
    user: Annotated[Principal, Depends(current_principal)],
    codec: Annotated[CursorCodec, Depends(cursor_codec)],
) -> Page[AgencyOut]:
    return await _list("agencies.again", query, request, user, codec)


class _Statements:
    def __init__(self) -> None:
        self.count = 0

    def __call__(self, *_args: Any) -> None:
        self.count += 1


@pytest.fixture
async def app(database: IsolatedDatabase, engines: Engines, fakes: Replacements) -> FastAPI:
    built = build_app(
        database.settings(),
        {"database": partial(ping_all, (engines.app, engines.citizen), 10), "storage": ok_probe},
        fakes=fakes,
    )
    built.include_router(probe)
    return built


@pytest.fixture
async def api(app: FastAPI) -> AsyncIterator[httpx.AsyncClient]:
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as http,
    ):
        yield http


TIE = datetime(2026, 12, 1, 8, 0, tzinfo=UTC)


async def _agencies(owner: AsyncEngine, count: int, *, created_at: datetime = TIE) -> list[UUID]:
    """``count`` agencies that all share one ``created_at``: only the id orders them."""
    async with owner.begin() as conn:
        ids = [
            (
                await conn.execute(
                    text(
                        "INSERT INTO agencies (name, agency_type, created_at)"
                        " VALUES (:name, 'FIRE', :at) RETURNING id"
                    ),
                    {"name": f"Tied Agency {created_at:%m%d%H} {n:03d}", "at": created_at},
                )
            ).scalar_one()
            for n in range(count)
        ]
    return ids


async def _walk(api: httpx.AsyncClient, headers: dict[str, str], params: dict[str, str | int]) -> list[str]:
    seen: list[str] = []
    cursor: str | None = None
    for _ in range(100):
        page = await api.get(
            "/api/v1/_probe/agencies",
            params={**params, **({"cursor": cursor} if cursor else {})},
            headers=headers,
        )
        assert page.status_code == 200, page.text
        body = page.json()
        seen += [item["id"] for item in body["items"]]
        cursor = body["next_cursor"]
        if cursor is None:
            return seen
    pytest.fail("the pages never ended")


async def _viewer(api: httpx.AsyncClient, factory: Factory) -> dict[str, str]:
    agency = await factory.agency(agency_type="EMS")
    return (await signed_in(api, factory, agency_id=agency, role="ANALYST")).headers


@pytest.mark.parametrize("sort", ["created_at", "-created_at"])
async def test_equal_sort_values_keep_one_stable_order_across_pages(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, sort: str
) -> None:
    tied = await _agencies(owner, 23)
    headers = await _viewer(api, factory)
    seen = await _walk(api, headers, {"limit": 4, "sort": sort, "agency_type": "FIRE"})
    expected = sorted(str(i) for i in tied)
    assert seen == (expected if sort == "created_at" else expected[::-1])


async def test_the_last_page_has_no_cursor(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    await _agencies(owner, 4)
    headers = await _viewer(api, factory)
    exact = await api.get(
        "/api/v1/_probe/agencies", params={"limit": 4, "agency_type": "FIRE"}, headers=headers
    )
    assert len(exact.json()["items"]) == 4
    assert exact.json()["next_cursor"] is None


async def test_the_default_page_holds_25(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    await _agencies(owner, 30)
    headers = await _viewer(api, factory)
    page = await api.get("/api/v1/_probe/agencies", params={"agency_type": "FIRE"}, headers=headers)
    assert len(page.json()["items"]) == 25
    assert page.json()["next_cursor"] is not None


async def test_a_tampered_or_foreign_cursor_is_422(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    await _agencies(owner, 5)
    headers = await _viewer(api, factory)
    params: dict[str, str | int] = {"limit": 2, "agency_type": "FIRE"}
    cursor = (await api.get("/api/v1/_probe/agencies", params=params, headers=headers)).json()[
        "next_cursor"
    ]
    head, signature = cursor.split(".")
    tampered = head[:-2] + ("AA" if head[-2:] != "AA" else "BB") + "." + signature
    cases = [
        ("/api/v1/_probe/agencies", {**params, "cursor": tampered}),
        ("/api/v1/_probe/agencies-again", {**params, "cursor": cursor}),
        ("/api/v1/_probe/agencies", {**params, "agency_type": "EMS", "cursor": cursor}),
        ("/api/v1/_probe/agencies", {**params, "sort": "name", "cursor": cursor}),
    ]
    for path, query in cases:
        response = await api.get(path, params=query, headers=headers)
        assert response.status_code == 422, (path, query)
        assert response.json()["code"] == "invalid_cursor"
    # A different page size keeps the same list, so the cursor still works.
    resized = await api.get(
        "/api/v1/_probe/agencies", params={**params, "limit": 3, "cursor": cursor}, headers=headers
    )
    assert resized.status_code == 200


@pytest.mark.parametrize(
    "params",
    [
        {"unknown": "1"},
        {"limit": "0"},
        {"limit": "101"},
        {"sort": "password_hash"},
        {"agency_type": "PIRATES"},
        {"cursor": "x" * 600},
    ],
)
async def test_unknown_or_unbounded_query_parameters_are_422(
    api: httpx.AsyncClient, factory: Factory, params: dict[str, str]
) -> None:
    headers = await _viewer(api, factory)
    response = await api.get("/api/v1/_probe/agencies", params=params, headers=headers)
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_input"


async def test_one_row_and_a_full_page_take_the_same_number_of_queries(
    api: httpx.AsyncClient, app: FastAPI, factory: Factory, owner: AsyncEngine
) -> None:
    # B9: no N+1. Counted on the app's own staff engine.
    headers = await _viewer(api, factory)
    statements = _Statements()
    sync = app.state.engines.app.sync_engine
    event.listen(sync, "before_cursor_execute", statements)
    try:
        await _agencies(owner, 1)
        await api.get("/api/v1/_probe/agencies", params={"agency_type": "FIRE"}, headers=headers)
        one = statements.count
        await _agencies(owner, 30, created_at=datetime(2026, 12, 2, tzinfo=UTC))
        statements.count = 0
        await api.get("/api/v1/_probe/agencies", params={"agency_type": "FIRE"}, headers=headers)
        assert statements.count == one
    finally:
        event.remove(sync, "before_cursor_execute", statements)


async def _named(owner: AsyncEngine, names: list[str], agency_type: str = "FIRE") -> None:
    async with owner.begin() as conn:
        for name in names:
            await conn.execute(
                text("INSERT INTO agencies (name, agency_type) VALUES (:n, CAST(:t AS agency_type))"),
                {"n": name, "t": agency_type},
            )


async def test_long_arabic_names_page_through(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # F-01: 120-character Arabic names (the longest Name) as the sort value.
    names = [f"{n:03d}" + "\u0647\u064a\u0626\u0629" * 29 for n in range(7)]
    assert all(len(name) <= 120 for name in names)
    await _named(owner, names)
    headers = await _viewer(api, factory)
    seen = await _walk(api, headers, {"limit": 2, "sort": "name", "agency_type": "FIRE"})
    assert len(seen) == 7


async def test_an_enum_sort_pages_through(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # F-02: the cursor's value is compared as agency_type, not as varchar.
    for kind in ("GOVERNMENT", "POLICE", "EMS", "FIRE"):
        await _named(owner, [f"Enum {kind} {n}" for n in range(3)], kind)
    headers = await _viewer(api, factory)
    seen = await _walk(api, headers, {"limit": 4, "sort": "agency_type"})
    # Every agency once, the viewer's own included.
    async with owner.connect() as conn:
        total = await conn.scalar(text("SELECT count(*) FROM agencies"))
    assert len(seen) == len(set(seen)) == total


async def test_another_users_cursor_is_refused(
    api: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # F-03: a cursor is bound to the caller who received it.
    await _agencies(owner, 5)
    alice = await _viewer(api, factory)
    bob = await _viewer(api, factory)
    params: dict[str, str | int] = {"limit": 2, "agency_type": "FIRE"}
    cursor = (await api.get("/api/v1/_probe/agencies", params=params, headers=alice)).json()[
        "next_cursor"
    ]
    response = await api.get(
        "/api/v1/_probe/agencies", params={**params, "cursor": cursor}, headers=bob
    )
    assert response.status_code == 422
    assert response.json()["code"] == "invalid_cursor"
