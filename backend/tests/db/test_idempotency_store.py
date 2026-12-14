"""Idempotency keys against the real table and its RLS policies (step 2.5).

The HTTP tests cover the staff channel; these cover the citizen channel, the
refusal without an identity, and what the table itself enforces.
"""

from __future__ import annotations

from uuid import UUID, uuid4

import pytest
from pydantic import BaseModel
from rescuevision_api.core.db import Engines
from rescuevision_api.core.errors import ConflictError
from rescuevision_api.core.idempotency import claim, run_once
from rescuevision_api.core.uow import Database
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory


class Done(BaseModel):
    run: int


class Counter:
    def __init__(self) -> None:
        self.runs = 0

    async def __call__(self) -> tuple[int, BaseModel]:
        self.runs += 1
        return 201, Done(run=self.runs)


async def test_a_citizen_key_is_stored_for_the_citizen_and_replayed(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    citizen = await factory.citizen()
    effect = Counter()
    request = claim("citizen.request.create", "c-1", body=Done(run=0))
    answers = []
    for _ in range(2):
        async with db.as_citizen(citizen) as session:
            answers.append(await run_once(session, request, effect))
    assert effect.runs == 1
    assert [a.replayed for a in answers] == [False, True]
    assert answers[1].body == answers[0].body == {"run": 1}
    async with owner.connect() as conn:
        row = (
            await conn.execute(
                text("SELECT actor_kind, actor_id, status FROM platform.idempotency_keys")
            )
        ).one()
    assert (row.actor_kind, row.actor_id, row.status) == ("CITIZEN", citizen, "COMPLETED")


async def test_a_unit_without_an_identity_cannot_hold_a_key(engines: Engines) -> None:
    db = Database(engines)
    async with db.as_worker() as session:
        with pytest.raises(TypeError, match="signed-in actor"):
            await run_once(session, claim("x", "k"), Counter())


async def test_another_operation_with_the_same_key_is_a_separate_command(
    engines: Engines, factory: Factory
) -> None:
    db = Database(engines)
    user = await factory.user(agency_id=await factory.agency(), role="ANALYST")
    effect = Counter()
    for operation in ("a.create", "b.create"):
        async with db.as_user(user) as session:
            answer = await run_once(session, claim(operation, "same"), effect)
        assert not answer.replayed
    assert effect.runs == 2


async def test_another_path_with_the_same_key_is_refused(
    engines: Engines, factory: Factory
) -> None:
    # The path is part of the request: the key cannot replay case A's answer for case B.
    db = Database(engines)
    user = await factory.user(agency_id=await factory.agency(), role="ANALYST")
    async with db.as_user(user) as session:
        await run_once(session, claim("case.update", "k", path={"case_id": uuid4()}), Counter())
    with pytest.raises(ConflictError) as refused:
        async with db.as_user(user) as session:
            await run_once(session, claim("case.update", "k", path={"case_id": uuid4()}), Counter())
    assert refused.value.problem_code == "idempotency_key_reused"


async def test_the_table_refuses_a_key_for_someone_else(engines: Engines, factory: Factory) -> None:
    # RLS, not only the Python code, binds a key to the signed-in actor.
    db = Database(engines)
    agency = await factory.agency()
    me = await factory.user(agency_id=agency, role="ANALYST")
    other: UUID = await factory.user(agency_id=agency, role="ANALYST")
    with pytest.raises(DBAPIError, match="row-level security"):
        async with db.as_user(me) as session:
            await session.execute(
                text(
                    "INSERT INTO platform.idempotency_keys"
                    " (actor_kind, actor_id, operation, key, request_hash)"
                    " VALUES ('USER', :other, 'x', 'k', decode(repeat('00', 32), 'hex'))"
                ),
                {"other": other},
            )


async def test_a_completed_answer_cannot_be_rewritten(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    user = await factory.user(agency_id=await factory.agency(), role="ANALYST")
    async with db.as_user(user) as session:
        await run_once(session, claim("x.create", "k"), Counter())
    async with db.as_user(user) as session:
        changed = await session.execute(
            text(
                "UPDATE platform.idempotency_keys SET response_status = 200,"
                " response_body = '{}'::jsonb, status = 'COMPLETED' RETURNING id"
            )
        )
        assert changed.first() is None
    async with owner.connect() as conn:
        assert (
            await conn.scalar(text("SELECT response_status FROM platform.idempotency_keys")) == 201
        )
