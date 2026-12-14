"""Idempotency keys for retryable commands (B5, M2, OD-16).

A phone that lost its connection resends the same command with the same
``Idempotency-Key``. The first request runs its effect and stores its answer in
``platform.idempotency_keys`` inside the same transaction, so the key and the
effect commit or roll back together. Later requests with that key get the
stored answer back; nothing runs twice.

Inside the caller's unit of work, ``run_once``:

1. takes a transaction-level advisory lock on (actor, operation, key) without
   waiting. If another transaction holds it, that request is still running:
   409 ``idempotency_request_in_progress`` with ``Retry-After``. No database
   connection waits on another request.
2. inserts the key (``ON CONFLICT DO NOTHING``). If a committed row already
   exists, the request must be the same (operation, path, body): the stored
   answer is replayed, or a different request is 409 ``idempotency_key_reused``.
3. runs the effect and writes its answer to the row, which commits with it.

The actor comes from the unit's own RLS identity, and the table's policies
bind every row to that actor, so one user's keys never meet another's. Errors
roll back the whole unit, key included, so a failed request can be retried.
Keys live 7 days; the retention task deletes them (step 10.4).
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from typing import Annotated, Any, Final

from fastapi import Header
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import ConflictError, InvalidInputError
from rescuevision_api.core.uow import IDENTITY_KEY, Identity

HEADER: Final = "Idempotency-Key"
REPLAYED_HEADER: Final = "Idempotent-Replayed"
# Printable ASCII without spaces, as the table's CHECK constraint.
_KEY: Final = re.compile(r"[\x21-\x7e]{1,128}")
# The stored answer is capped by the table at 64 KiB; commands answer far less.
MAX_STORED_BODY: Final = 65536
RETRY_AFTER_S: Final = 1

_ACTOR_KIND: Final = {"user": "USER", "citizen": "CITIZEN"}

_LOCK = text("SELECT pg_try_advisory_xact_lock(hashtextextended(:lock, 0))")
_CLAIM = text(
    "INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash)"
    " VALUES (:actor_kind, :actor_id, :operation, :key, :request_hash)"
    " ON CONFLICT (actor_kind, actor_id, operation, key) DO NOTHING RETURNING id"
)
_STORED = text(
    "SELECT request_hash, status, response_status, response_body"
    " FROM platform.idempotency_keys WHERE actor_kind = :actor_kind AND actor_id = :actor_id"
    " AND operation = :operation AND key = :key"
)
_COMPLETE = text(
    "UPDATE platform.idempotency_keys SET status = 'COMPLETED',"
    " response_status = :status, response_body = CAST(:body AS jsonb)"
    " WHERE id = :id RETURNING id"
)


def idempotency_key(
    key: Annotated[
        str | None,
        Header(
            alias=HEADER,
            description="1 to 128 printable ASCII characters, new for each command.",
        ),
    ] = None,
) -> str:
    """The route dependency: a command that may be retried must carry a key."""
    if key is None:
        raise InvalidInputError("idempotency_key_required")
    if _KEY.fullmatch(key) is None:
        raise InvalidInputError("idempotency_key_invalid")
    return key


@dataclass(frozen=True, slots=True)
class Claim:
    """One command, as the key binds it: the operation and a hash of the request."""

    operation: str
    key: str
    request_hash: bytes

    def __repr__(self) -> str:
        return f"Claim(operation={self.operation!r})"


def _canonical(value: object) -> bytes:
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()


def claim(
    operation: str,
    key: str,
    *,
    path: Mapping[str, object] | None = None,
    body: BaseModel | None = None,
) -> Claim:
    """Bind ``key`` to this operation, its path parameters and its parsed body.

    The parsed body (not the raw bytes) is hashed, so the same command sent
    with other spacing or key order is still the same request.
    """
    request = {
        "path": {name: str(value) for name, value in (path or {}).items()},
        "body": None if body is None else body.model_dump(mode="json"),
    }
    return Claim(operation, key, hashlib.sha256(_canonical(request)).digest())


@dataclass(frozen=True, slots=True)
class Answer:
    """What the command answered: now, or the first time if this is a replay."""

    status: int
    body: Any
    replayed: bool = False

    def response(self) -> JSONResponse:
        headers = {REPLAYED_HEADER: "true"} if self.replayed else None
        return JSONResponse(self.body, status_code=self.status, headers=headers)


Effect = Callable[[], Awaitable[tuple[int, BaseModel]]]


async def _actor(session: AsyncSession) -> dict[str, object]:
    conn = await session.connection()
    identity = conn.info.get(IDENTITY_KEY)
    if not isinstance(identity, Identity):
        msg = (
            "idempotency keys belong to a signed-in actor: open the unit with as_user or as_citizen"
        )
        raise TypeError(msg)
    return {"actor_kind": _ACTOR_KIND[identity.kind], "actor_id": identity.subject}


async def run_once(session: AsyncSession, request: Claim, effect: Effect) -> Answer:
    """Run ``effect`` once for this key, in the caller's unit of work."""
    actor = await _actor(session)
    where = {**actor, "operation": request.operation, "key": request.key}
    lock = (
        f"idempotency:{actor['actor_kind']}:{actor['actor_id']}:{request.operation}:{request.key}"
    )
    if not (await session.execute(_LOCK, {"lock": lock})).scalar_one():
        raise _in_progress()
    row_id = (
        await session.execute(_CLAIM, {**where, "request_hash": request.request_hash})
    ).scalar_one_or_none()
    if row_id is None:
        return await _stored(session, where, request)
    status, model = await effect()
    body = model.model_dump(mode="json")
    encoded = _canonical(body).decode()
    if len(encoded.encode()) > MAX_STORED_BODY:
        msg = f"{request.operation} answers more than {MAX_STORED_BODY} bytes: return less"
        raise ValueError(msg)
    await session.execute(_COMPLETE, {"status": status, "body": encoded, "id": row_id})
    return Answer(status, body)


async def _stored(session: AsyncSession, where: dict[str, object], request: Claim) -> Answer:
    stored = (await session.execute(_STORED, where)).one()
    if bytes(stored.request_hash) != request.request_hash:
        raise ConflictError("idempotency_key_reused")
    if stored.status != "COMPLETED":
        # The answer commits with the key, so this is not expected; refuse safely.
        raise _in_progress()
    return Answer(int(stored.response_status), stored.response_body, replayed=True)


def _in_progress() -> ConflictError:
    return ConflictError(
        "idempotency_request_in_progress", headers={"Retry-After": str(RETRY_AFTER_S)}
    )
