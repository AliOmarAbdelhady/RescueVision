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
retried. An actor suspended or blocked while the effect runs no longer sees
its own key, so writing the answer fails: that is 401, and the effect is rolled
back with the key.

The request is fingerprinted exactly as validated (the bounded text types are
already NFC), so a retry means the same thing as the first request; two
spellings of one request are two requests, and the second is
``idempotency_key_reused``. The answer is serialised once, stored, and read
back: the first caller and every replay get the same JSON.

Keys live 7 days. An expired key that still exists is 409
``idempotency_key_expired`` (use a new key). Once the retention task has
deleted it (step 10.4), the same key is new again and runs the command again:
deduplication covers 7 days, not forever. A client must not resend a command
queued for longer (step 7.1 enforces this on the mobile queue).

The stored answer is kept for 7 days, so it must hold no secret. It must be a
``StorableAnswer``, whose field names (aliases and nested models included) are
checked once: a name that holds a token, password, one-time code, API key,
signature or URL is a programming error. Keys of free-form maps are checked
again on every answer. Commands that hand out short-lived URLs (upload
intents) store the intent and mint the URL after ``run_once``. Only a 2xx
answer with a body is stored (not 204 or 205, not JSON null); the client finds
everything it needs in that body (the new id), so no other response header is
replayed.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass
from functools import cache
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
# Field names an answer kept for 7 days must not have: these words, these
# pairs of words, and URL words, anywhere in the name ...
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
_SECRET_PAIRS: Final = frozenset(
    {
        ("api", "key"),
        ("access", "key"),
        ("private", "key"),
        ("secret", "key"),
        ("session", "key"),
        ("one", "time"),
        ("auth", "code"),
        ("verification", "code"),
        ("reset", "code"),
        ("recovery", "code"),
    }
)
_URL_WORDS: Final = frozenset({"url", "urls", "uri", "uris", "href", "link", "links"})
# ... unless the next word says it is only a fact about the secret.
_METADATA_WORDS: Final = frozenset(
    {"status", "count", "changed", "expires", "expiry", "expired", "at", "type", "kind"}
)
_CAMEL: Final = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")
_NOT_ALNUM: Final = re.compile(r"[^A-Za-z0-9]+")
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
    " WHERE id = :id RETURNING response_body"
)
# Whether the unit's actor may still act: an active user, an unblocked citizen.
_ACTOR_LIVE: Final = {
    "USER": text("SELECT (SELECT app.current_user_id()) IS NOT NULL"),
    "CITIZEN": text(
        "SELECT EXISTS (SELECT 1 FROM citizens c"
        " WHERE c.id = (SELECT app.current_citizen_id()) AND NOT c.is_blocked)"
    ),
}
# A CHECK constraint refused the answer (idempotency_keys_response: too big).
_CHECK_VIOLATION = "23514"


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


def _canonical(value: object) -> bytes:
    """One byte string per JSON value: sorted keys, no spaces, no NaN."""
    return json.dumps(
        value, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False
    ).encode()


def _words(name: str) -> list[str]:
    """``accessTokenExpiresAt``, ``OTPCode``, ``upload_url_v2`` -> lower-case words."""
    return [w.lower() for w in _NOT_ALNUM.split(_CAMEL.sub(" ", name)) if w]


def is_secret_name(name: str) -> bool:
    """Whether a field called ``name`` would hold a secret or a URL."""
    words = _words(name)
    for i, word in enumerate(words):
        end = i
        if (word, words[i + 1] if i + 1 < len(words) else "") in _SECRET_PAIRS:
            end = i + 1
        elif word not in _SECRET_WORDS and word not in _URL_WORDS:
            continue
        following = words[end + 1] if end + 1 < len(words) else ""
        if following not in _METADATA_WORDS:
            return True
    return False


def _secret_fields(value: object, path: str = "") -> list[str]:
    found: list[str] = []
    if isinstance(value, dict):
        for key, item in value.items():
            name = str(key)
            if is_secret_name(name):
                found.append(f"{path}{name}")
            found += _secret_fields(item, f"{path}{name}.")
    elif isinstance(value, list):
        for item in value:
            found += _secret_fields(item, path)
    return found


def _schema_names(schema: object) -> set[str]:
    """Every property name in a JSON schema, nested definitions included."""
    names: set[str] = set()
    if isinstance(schema, dict):
        properties = schema.get("properties")
        if isinstance(properties, dict):
            names |= {str(name) for name in properties}
        for item in schema.values():
            names |= _schema_names(item)
    elif isinstance(schema, list):
        for item in schema:
            names |= _schema_names(item)
    return names


@cache
def _check_answer_model(model: type[BaseModel]) -> None:
    secrets = sorted(
        name
        for name in _schema_names(model.model_json_schema(mode="serialization"))
        if is_secret_name(name)
    )
    if secrets:
        msg = f"{model.__name__} is kept for 7 days and must not have the fields {secrets}"
        raise TypeError(msg)


class StorableAnswer(BaseModel):
    """The answer of a command that ``run_once`` stores for 7 days.

    Its field names (by alias, nested models included) are checked when the
    class is defined, or on first use if it refers to a model defined later.
    """

    @classmethod
    def __pydantic_init_subclass__(cls, **kwargs: Any) -> None:
        super().__pydantic_init_subclass__(**kwargs)
        if cls.__pydantic_complete__:
            _check_answer_model(cls)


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


Effect = Callable[[], Awaitable[tuple[int, StorableAnswer]]]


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


_NO_BODY: Final = frozenset({HTTPStatus.NO_CONTENT, HTTPStatus.RESET_CONTENT})


def _check_answer(operation: str, status: int, model: BaseModel, body: object) -> str:
    """The answer as stored, or a ValueError (a programming error, never the client's)."""
    if not HTTPStatus.OK <= status < HTTPStatus.MULTIPLE_CHOICES or status in _NO_BODY:
        msg = f"{operation}: only a 2xx answer with a body is stored, not {status}"
        raise ValueError(msg)
    if not isinstance(model, StorableAnswer):
        msg = f"{operation}: the answer must be a StorableAnswer, not {type(model).__name__}"
        raise TypeError(msg)
    _check_answer_model(type(model))
    if body is None:
        msg = f"{operation}: the answer must not be JSON null"
        raise ValueError(msg)
    secrets = _secret_fields(body)
    if secrets:
        msg = f"{operation}: an answer kept for 7 days must not hold {secrets}"
        raise ValueError(msg)
    stored = json.dumps(body, separators=(",", ":"), ensure_ascii=False, allow_nan=False)
    # A first guard, spaced as PostgreSQL prints jsonb; the table's constraint
    # measures the real jsonb text (numbers may print longer) and has the last word.
    spaced = json.dumps(body, separators=(", ", ": "), ensure_ascii=False, allow_nan=False)
    if len(spaced.encode()) > MAX_STORED_BODY:
        msg = f"{operation} answers more than {MAX_STORED_BODY} bytes: return less"
        raise ValueError(msg)
    return stored


def _sqlstate(err: DBAPIError) -> str | None:
    state = getattr(err.orig, "sqlstate", None)
    return state if isinstance(state, str) else None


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
            if _sqlstate(err) == _REFUSED:
                raise UnauthenticatedError from None
            raise
        if row_id is None:
            return await _stored(session, where, request)
        status, model = await effect()
        stored = _check_answer(request.operation, status, model, model.model_dump(mode="json"))
        try:
            body = (
                await session.execute(_COMPLETE, {"status": status, "body": stored, "id": row_id})
            ).one_or_none()
        except DBAPIError as err:
            if _sqlstate(err) == _CHECK_VIOLATION:
                msg = f"{request.operation} answers more than {MAX_STORED_BODY} bytes as jsonb"
                raise ValueError(msg) from err
            if _sqlstate(err) == _REFUSED:
                raise UnauthenticatedError from None
            raise
        if body is None:
            # The policies no longer let this actor see its own key: it was
            # suspended or blocked while the effect ran. Leaving the block by
            # an exception rolls the effect back with the key.
            raise UnauthenticatedError
    return Answer(status, body.response_body)


async def _stored(session: AsyncSession, where: dict[str, object], request: Claim) -> Answer:
    stored = (await session.execute(_STORED, where)).one_or_none()
    if stored is None:
        # Hidden: the actor lost its rights since the claim, or the retention
        # task deleted the key a moment ago (past its 7 days).
        live = (await session.execute(_ACTOR_LIVE[str(where["actor_kind"])])).scalar_one()
        if live is not True:
            raise UnauthenticatedError
        raise ConflictError("idempotency_key_expired")
    if stored.expired:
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
