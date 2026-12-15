"""Idempotency keys against the real table and its RLS policies (step 2.5).

The HTTP tests cover the staff channel; these cover the citizen channel, the
refusal without an identity, and what the table itself enforces.
"""

from __future__ import annotations

from uuid import UUID, uuid4

import pytest
from rescuevision_api.core import idempotency
from rescuevision_api.core.db import Engines
from rescuevision_api.core.errors import ConflictError, UnauthenticatedError
from rescuevision_api.core.idempotency import StorableAnswer, claim, run_once
from rescuevision_api.core.uow import Database
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.factories import Factory


class Done(StorableAnswer):
    run: int


class Counter:
    def __init__(self) -> None:
        self.runs = 0

    async def __call__(self) -> tuple[int, StorableAnswer]:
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


# --- step 2.5 review: F-09, F-15, D05, D06 ---------------------------------------------


async def _analyst(factory: Factory) -> UUID:
    return await factory.user(agency_id=await factory.agency(), role="ANALYST")


async def test_an_expired_key_is_refused_not_replayed(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    user = await _analyst(factory)
    async with db.as_user(user) as session:
        await run_once(session, claim("x.create", "old"), Counter())
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "UPDATE platform.idempotency_keys"
                " SET created_at = now() - interval '8 days', expires_at = now() - interval '1 day'"
            )
        )
    effect = Counter()
    with pytest.raises(ConflictError) as refused:
        async with db.as_user(user) as session:
            await run_once(session, claim("x.create", "old"), effect)
    assert refused.value.problem_code == "idempotency_key_expired"
    assert effect.runs == 0


async def test_a_key_deleted_between_claim_and_read_is_expired(
    engines: Engines, factory: Factory
) -> None:
    # The retention task may delete an expired key at any moment.
    db = Database(engines)
    user = await _analyst(factory)
    where = {"actor_kind": "USER", "actor_id": user, "operation": "x", "key": "gone"}
    with pytest.raises(ConflictError) as refused:
        async with db.as_user(user) as session:
            await idempotency._stored(session, where, claim("x", "gone"))
    assert refused.value.problem_code == "idempotency_key_expired"


async def test_a_stored_key_still_in_progress_is_refused(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    # D06: cannot happen through run_once (the answer commits with the key),
    # but a row left IN_PROGRESS must never be replayed as an answer.
    db = Database(engines)
    user = await _analyst(factory)
    request = claim("x.create", "stuck")
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO platform.idempotency_keys"
                " (actor_kind, actor_id, operation, key, request_hash)"
                " VALUES ('USER', :u, 'x.create', 'stuck', :h)"
            ),
            {"u": user, "h": request.request_hash},
        )
    with pytest.raises(ConflictError) as refused:
        async with db.as_user(user) as session:
            await run_once(session, request, Counter())
    assert refused.value.problem_code == "idempotency_request_in_progress"


async def test_a_failure_the_caller_catches_still_leaves_no_key(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    # F-15: the savepoint rolls the key back even when the unit commits.
    db = Database(engines)
    user = await _analyst(factory)

    async def failing() -> tuple[int, StorableAnswer]:
        raise ConflictError("conflict")

    async with db.as_user(user) as session:
        with pytest.raises(ConflictError):
            await run_once(session, claim("x.create", "caught"), failing)
    async with owner.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM platform.idempotency_keys")) == 0
    async with db.as_user(user) as session:
        answer = await run_once(session, claim("x.create", "caught"), Counter())
    assert not answer.replayed


async def test_an_answer_too_large_fails_before_the_database(
    engines: Engines, factory: Factory
) -> None:
    # D05: a clear ValueError from run_once, not the table's CHECK constraint.
    db = Database(engines)
    user = await _analyst(factory)

    class Big(StorableAnswer):
        items: list[int]

    async def big() -> tuple[int, StorableAnswer]:
        return 201, Big(items=[1] * 25_000)

    with pytest.raises(ValueError, match="more than"):
        async with db.as_user(user) as session:
            await run_once(session, claim("x.create", "big"), big)


async def test_a_user_suspended_during_the_request_gets_401(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    # F-15: RLS refuses the key (42501); that is a 401, not a 500.
    db = Database(engines)
    user = await _analyst(factory)
    async with db.as_user(user) as session:
        async with owner.begin() as conn:
            await conn.execute(
                text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user}
            )
        with pytest.raises(UnauthenticatedError):
            await run_once(session, claim("x.create", "late"), Counter())


# --- step 2.5 retest: O1, O3, O7 --------------------------------------------------------

_BLOCK = text(
    "UPDATE citizens SET is_blocked = true, blocked_at = now(), blocked_reason = 'test'"
    " WHERE id = :a"
)
_SECOND_KEY = text(
    "INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash)"
    " VALUES (:kind, :actor, 'side.effect', 'written', decode(repeat('00', 32), 'hex'))"
)


@pytest.mark.parametrize("kind", ["USER", "CITIZEN"])
async def test_an_actor_revoked_while_the_effect_runs_keeps_neither_key_nor_effect(
    engines: Engines, factory: Factory, owner: AsyncEngine, kind: str
) -> None:
    # O1: the answer's UPDATE no longer sees the key; that once committed the
    # effect with a key left IN_PROGRESS and answered 201.
    db = Database(engines)
    if kind == "USER":
        actor = await _analyst(factory)
        unit = db.as_user(actor)
        revoke = text("UPDATE users SET status = 'SUSPENDED' WHERE id = :a")
    else:
        actor = await factory.citizen()
        unit = db.as_citizen(actor)
        revoke = _BLOCK

    async with unit as session:

        async def effect() -> tuple[int, StorableAnswer]:
            # A business write in the caller's transaction, then the actor
            # loses its rights in another, committed one.
            await session.execute(_SECOND_KEY, {"kind": kind, "actor": actor})
            async with owner.begin() as conn:
                await conn.execute(revoke, {"a": actor})
            return 201, Done(run=1)

        with pytest.raises(UnauthenticatedError):
            await run_once(session, claim("x.create", "late"), effect)
        # The caller catches the error and its unit commits: nothing may remain.
    async with owner.connect() as conn:
        assert await conn.scalar(text("SELECT count(*) FROM platform.idempotency_keys")) == 0


async def test_a_key_hidden_because_the_actor_was_suspended_is_401_not_expired(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    user = await _analyst(factory)
    async with db.as_user(user) as session:
        await run_once(session, claim("x.create", "kept"), Counter())
    where = {"actor_kind": "USER", "actor_id": user, "operation": "x.create", "key": "kept"}
    async with db.as_user(user) as session:
        async with owner.begin() as conn:
            await conn.execute(
                text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user}
            )
        with pytest.raises(UnauthenticatedError):
            await idempotency._stored(session, where, claim("x.create", "kept"))


async def test_a_key_hidden_because_the_citizen_was_blocked_is_401(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    db = Database(engines)
    citizen = await factory.citizen()
    async with db.as_citizen(citizen) as session:
        await run_once(session, claim("x.create", "kept"), Counter())
    where = {"actor_kind": "CITIZEN", "actor_id": citizen, "operation": "x.create", "key": "kept"}
    async with db.as_citizen(citizen) as session:
        async with owner.begin() as conn:
            await conn.execute(
                _BLOCK,
                {"a": citizen},
            )
        with pytest.raises(UnauthenticatedError):
            await idempotency._stored(session, where, claim("x.create", "kept"))


class Labelled(StorableAnswer):
    name: str
    labels: dict[str, int]


async def test_the_first_answer_and_every_replay_are_the_same_json(
    engines: Engines, factory: Factory
) -> None:
    # O3: storage once normalised the answer, so a replay merged two keys and
    # returned other text than the first caller got.
    db = Database(engines)
    user = await _analyst(factory)
    sent = Labelled(name="Cafe\u0301", labels={"\u00e9": 1, "e\u0301": 2})

    async def effect() -> tuple[int, StorableAnswer]:
        return 201, sent

    answers = []
    for _ in range(2):
        async with db.as_user(user) as session:
            answers.append(await run_once(session, claim("x.create", "same"), effect))
    assert answers[0].body == answers[1].body == sent.model_dump(mode="json")


async def test_an_answer_that_grows_in_the_database_is_a_clear_error(
    engines: Engines, factory: Factory, owner: AsyncEngine
) -> None:
    # O7: 1e100 prints as 101 digits in jsonb; the table's limit is the
    # authority, and its refusal is a ValueError that leaves no key behind.
    db = Database(engines)
    user = await _analyst(factory)

    class Floats(StorableAnswer):
        values: list[float]

    async def effect() -> tuple[int, StorableAnswer]:
        return 201, Floats(values=[1e100] * 700)

    async with db.as_user(user) as session:
        with pytest.raises(ValueError, match="as jsonb"):
            await run_once(session, claim("x.create", "huge"), effect)
        # The savepoint kept the unit usable.
        answer = await run_once(session, claim("x.create", "small"), Counter())
    assert not answer.replayed
    async with owner.connect() as conn:
        keys = (await conn.execute(text("SELECT key FROM platform.idempotency_keys"))).scalars()
        assert list(keys) == ["small"]
