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
bind every row to that actor, so one user's keys never meet another's. The
claim, the effect and the answer run in a savepoint: an error rolls the key
back with the effect even if the caller catches it, so a failed request can be
retried. Keys live 7 days: an expired key is 409 ``idempotency_key_expired``
(use a new key), and the retention task deletes it (step 10.4).

The stored answer is kept for 7 days, so it must hold no secret: a body with a
token, password, one-time code, signature or URL field is refused (a
programming error). Commands that hand out short-lived URLs (upload intents)
store the intent and mint the URL after ``run_once``. Only a 2xx answer with a
body is stored; the client finds everything it needs in that body (the new
id), so no other response header is replayed.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from http import HTTPStatus
from typing import Annotated, Any, Final

from fastapi import Header, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core.errors import ConflictError, InvalidInputError, UnauthenticatedError
from rescuevision_api.core.uow import IDENTITY_KEY, Identity

HEADER: Final = "Idempotency-Key"
REPLAYED_HEADER: Final = "Idempotent-Replayed"
# Printable ASCII without spaces, as the table's CHECK constraint.
_KEY: Final = re.compile(r"[\x21-\x7e]{1,128}")
# The stored answer is capped by the table at 64 KiB; commands answer far less.
MAX_STORED_BODY: Final = 65536
RETRY_AFTER_S: Final = 1

_ACTOR_KIND: Final = {"user": "USER", "citizen": "CITIZEN"}

_LOCK = text("SELECT pg_try_advisory_xact_lock(:lock)")
# RLS refused the actor (suspended or blocked since the request began).
_REFUSED = "42501"
# Field names an answer kept for 7 days must not have.
_SECRET_WORDS: Final = frozenset(
    {
        "password",
        "passwd",
        "passphrase",
        "secret",
        "token",
        "authorization",
        "cookie",
        "apikey",
        "pepper",
        "otp",
        "signature",
        "credential",
        "credentials",
    }
)
_WORD_BOUNDARY: Final = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|[_.\-\s]+")
_CLAIM = text(
    "INSERT INTO platform.idempotency_keys (actor_kind, actor_id, operation, key, request_hash)"
    " VALUES (:actor_kind, :actor_id, :operation, :key, :request_hash)"
    " ON CONFLICT (actor_kind, actor_id, operation, key) DO NOTHING RETURNING id"
)
_STORED = text(
    "SELECT request_hash, status, response_status, response_body, expires_at <= now() AS expired"
    " FROM platform.idempotency_keys WHERE actor_kind = :actor_kind AND actor_id = :actor_id"
    " AND operation = :operation AND key = :key"
)
_COMPLETE = text(
    "UPDATE platform.idempotency_keys SET status = 'COMPLETED',"
    " response_status = :status, response_body = CAST(:body AS jsonb)"
    " WHERE id = :id RETURNING id"
)


def idempotency_key(
    request: Request,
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
    if len(request.headers.getlist(HEADER)) != 1 or _KEY.fullmatch(key) is None:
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


def _normalised(value: object) -> object:
    """One spelling per value: NFC text and no negative zero."""
    if isinstance(value, str):
        return unicodedata.normalize("NFC", value)
    if isinstance(value, float):
        return value + 0.0
    if isinstance(value, list):
        return [_normalised(item) for item in value]
    if isinstance(value, dict):
        return {_normalised(k): _normalised(v) for k, v in value.items()}
    return value


def _canonical(value: object) -> bytes:
    return json.dumps(
        _normalised(value),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False,
    ).encode()


def _stored_size(value: object) -> int:
    """Bytes of the answer as PostgreSQL measures ``response_body::text``."""
    return len(json.dumps(value, separators=(", ", ": "), ensure_ascii=False).encode())


def _secret_fields(value: object, path: str = "") -> list[str]:
    found: list[str] = []
    if isinstance(value, dict):
        for key, item in value.items():
            name = str(key)
            words = {w.lower() for w in _WORD_BOUNDARY.split(name) if w}
            if words & _SECRET_WORDS or name.lower().endswith(("url", "urls")):
                found.append(f"{path}{name}")
            found += _secret_fields(item, f"{path}{name}.")
    elif isinstance(value, list):
        for item in value:
            found += _secret_fields(item, path)
    return found


def claim(
    operation: str,
    key: str,
    *,
    path: Mapping[str, object] | None = None,
    body: BaseModel | None = None,
) -> Claim:
    """Bind ``key`` to this operation, its path parameters and its parsed body.

    The parsed body (not the raw bytes) is hashed, so the same command sent
    with other spacing or key order is still the same request. Only the
    fields the client sent count, so leaving a field out and sending it as
    null (which a partial update treats differently) are different requests.
    """
    request = {
        "path": {name: str(value) for name, value in (path or {}).items()},
        "body": None if body is None else body.model_dump(mode="json", exclude_unset=True),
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


def lock_id(actor_kind: str, actor_id: object, operation: str, key: str) -> int:
    """A signed 64-bit advisory lock id for one (actor, operation, key).

    The parts are joined as JSON, so no two different tuples share an input,
    and hashed with SHA-256 under its own label: hitting another key's lock
    would take a second preimage of 64 bits.
    """
    parts = _canonical(["rescuevision.idempotency", actor_kind, str(actor_id), operation, key])
    return int.from_bytes(hashlib.sha256(parts).digest()[:8], "big", signed=True)


def _check_answer(operation: str, status: int, body: object) -> None:
    if not HTTPStatus.OK <= status < HTTPStatus.MULTIPLE_CHOICES or status == HTTPStatus.NO_CONTENT:
        msg = f"{operation}: only a 2xx answer with a body is stored, not {status}"
        raise ValueError(msg)
    secrets = _secret_fields(body)
    if secrets:
        msg = f"{operation}: an answer kept for 7 days must not hold {secrets}"
        raise ValueError(msg)
    if _stored_size(body) > MAX_STORED_BODY:
        msg = f"{operation} answers more than {MAX_STORED_BODY} bytes: return less"
        raise ValueError(msg)


async def run_once(session: AsyncSession, request: Claim, effect: Effect) -> Answer:
    """Run ``effect`` once for this key, in the caller's unit of work."""
    actor = await _actor(session)
    where = {**actor, "operation": request.operation, "key": request.key}
    lock = lock_id(str(actor["actor_kind"]), actor["actor_id"], request.operation, request.key)
    if not (await session.execute(_LOCK, {"lock": lock})).scalar_one():
        raise _in_progress()
    async with session.begin_nested():
        try:
            row_id = (
                await session.execute(_CLAIM, {**where, "request_hash": request.request_hash})
            ).scalar_one_or_none()
        except DBAPIError as err:
            if getattr(err.orig, "sqlstate", None) == _REFUSED:
                raise UnauthenticatedError from None
            raise
        if row_id is None:
            return await _stored(session, where, request)
        status, model = await effect()
        body = model.model_dump(mode="json")
        _check_answer(request.operation, status, body)
        await session.execute(
            _COMPLETE, {"status": status, "body": _canonical(body).decode(), "id": row_id}
        )
    return Answer(status, body)


async def _stored(session: AsyncSession, where: dict[str, object], request: Claim) -> Answer:
    stored = (await session.execute(_STORED, where)).one_or_none()
    if stored is None or stored.expired:
        # Past its 7 days (perhaps deleted by the retention task a moment ago).
        raise ConflictError("idempotency_key_expired")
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
