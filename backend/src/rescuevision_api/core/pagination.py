"""Keyset pagination with signed, opaque cursors (B3, B9, D4).

A list endpoint takes ``?cursor=&limit=`` (``PageQuery``; default 25, at most
100) plus its own allowlisted filters and sort, all in one query model with
``extra="forbid"``, so an unknown query parameter is a 422.

Pages are cut on ``(sort column, id)``: the id (a UUIDv7) breaks ties, so rows
with equal sort values keep one stable order and none is skipped or repeated.
The query fetches ``limit + 1`` rows to learn whether a next page exists; the
last page has no cursor.

A cursor is ``base64url(payload) "." base64url(HMAC-SHA256(key, payload))``.
The payload holds the format version, a digest of the *scope* (the operation,
its sort and its filters), and the last row's sort value and id. A cursor that
was altered, signed with another key, made for another endpoint, or carried
over to a changed sort or filter is refused with 422 ``invalid_cursor``. The
cursor is not encrypted: it reveals only the sort value and id of a row the
caller has already seen.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Final, cast
from uuid import UUID

from fastapi import Request
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import Select, tuple_
from sqlalchemy.sql.elements import ColumnElement

from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.inputs import StrictInput

DEFAULT_LIMIT: Final = 25
MAX_LIMIT: Final = 100
MAX_CURSOR_LENGTH: Final = 512
CURSOR_VERSION: Final = 1
INVALID_CURSOR: Final = "invalid_cursor"
CURSORS_STATE_KEY: Final = "cursors"

SortValue = str | int | float | Decimal | datetime | date | UUID


class PageQuery(StrictInput):
    """``?cursor=&limit=``; list endpoints extend it with their filters and sort."""

    cursor: Annotated[
        str | None,
        Field(max_length=MAX_CURSOR_LENGTH, pattern=r"^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$"),
    ] = None
    limit: Annotated[int, Field(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT

    def scope(self, operation: str) -> str:
        """The operation with this query's filters and sort, not its position."""
        criteria = self.model_dump(mode="json", exclude={"cursor", "limit"})
        return operation + "?" + json.dumps(criteria, sort_keys=True, separators=(",", ":"))


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = Field(
        description="Pass as ?cursor= for the next page; null on the last."
    )


@dataclass(frozen=True, slots=True)
class Position:
    """Where the previous page ended."""

    sort_value: SortValue
    last_id: UUID


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


# Checked in order: datetime before date (a datetime is a date), bool refused
# first (a bool is an int; a bool column is not a useful keyset).
_TAGS: Final[tuple[tuple[type, str, Callable[[Any], str]], ...]] = (
    (datetime, "t", lambda v: v.isoformat()),
    (date, "d", lambda v: v.isoformat()),
    (UUID, "u", str),
    (int, "i", str),
    (Decimal, "n", str),
    (float, "f", repr),
    (str, "s", str),
)


def _tagged(value: SortValue) -> list[str]:
    if isinstance(value, bool):
        msg = "a boolean cannot be a keyset sort value"
        raise TypeError(msg)
    if isinstance(value, datetime) and value.tzinfo is None:
        msg = "keyset timestamps must be timezone-aware"
        raise TypeError(msg)
    for kind, tag, to_text in _TAGS:
        if isinstance(value, kind):
            return [tag, to_text(value)]
    msg = f"unsupported keyset sort value: {type(value).__name__}"
    raise TypeError(msg)


_UNTAG: Final[Mapping[str, Callable[[str], SortValue]]] = {
    "t": datetime.fromisoformat,
    "d": date.fromisoformat,
    "u": UUID,
    "i": int,
    "n": Decimal,
    "f": float,
    "s": str,
}


class CursorCodec:
    def __init__(self, key: SecretStr) -> None:
        self._key = key.get_secret_value().encode()

    def __repr__(self) -> str:
        return "CursorCodec(key=***)"

    def _sign(self, payload: bytes) -> bytes:
        return hmac.new(self._key, payload, hashlib.sha256).digest()

    @staticmethod
    def _scope_digest(scope: str) -> str:
        return hashlib.sha256(scope.encode()).hexdigest()[:32]

    def encode(self, scope: str, position: Position) -> str:
        payload = json.dumps(
            {
                "v": CURSOR_VERSION,
                "s": self._scope_digest(scope),
                "k": _tagged(position.sort_value),
                "i": str(position.last_id),
            },
            separators=(",", ":"),
        ).encode()
        return f"{_b64(payload)}.{_b64(self._sign(payload))}"

    def decode(self, cursor: str, scope: str) -> Position:
        """The position in ``cursor``, or 422 ``invalid_cursor``."""
        try:
            encoded, signature = cursor.split(".", 1)
            payload = _unb64(encoded)
            valid = hmac.compare_digest(_unb64(signature), self._sign(payload))
        except (ValueError, binascii.Error):
            raise InvalidInputError(INVALID_CURSOR) from None
        if not valid:
            raise InvalidInputError(INVALID_CURSOR)
        try:
            data = json.loads(payload)
            if data["v"] != CURSOR_VERSION or not hmac.compare_digest(
                str(data["s"]), self._scope_digest(scope)
            ):
                raise InvalidInputError(INVALID_CURSOR)
            tag, raw = data["k"]
            return Position(_UNTAG[tag](raw), UUID(data["i"]))
        except (KeyError, TypeError, ValueError):
            # Signed by us, so this only happens after a format change.
            raise InvalidInputError(INVALID_CURSOR) from None


@dataclass(frozen=True, slots=True)
class Keyset:
    """The ordering of one list: a NOT NULL sort column and the id that breaks ties."""

    sort: ColumnElement[Any]
    id: ColumnElement[Any]
    descending: bool = False

    def apply(self, statement: Select[Any], after: Position | None, limit: int) -> Select[Any]:
        """``statement`` ordered, started after ``after``, limited to ``limit + 1`` rows."""
        if after is not None:
            key = tuple_(self.sort, self.id)
            mark = tuple_(after.sort_value, after.last_id)
            statement = statement.where(key < mark if self.descending else key > mark)
        if self.descending:
            statement = statement.order_by(self.sort.desc(), self.id.desc())
        else:
            statement = statement.order_by(self.sort.asc(), self.id.asc())
        return statement.limit(limit + 1)


def page_of[T](
    rows: Sequence[T],
    *,
    query: PageQuery,
    scope: str,
    codec: CursorCodec,
    position_of: Callable[[T], Position],
) -> Page[T]:
    """Cut the ``limit + 1`` fetched rows into a page and the next cursor."""
    items = list(rows[: query.limit])
    more = len(rows) > query.limit
    next_cursor = codec.encode(scope, position_of(items[-1])) if more and items else None
    return Page[T](items=items, next_cursor=next_cursor)


def position(query: PageQuery, scope: str, codec: CursorCodec) -> Position | None:
    return codec.decode(query.cursor, scope) if query.cursor is not None else None


def cursor_codec(request: Request) -> CursorCodec:
    """FastAPI dependency: the app's cursor codec (signed with ``RV_CURSOR_SIGNING_KEY``)."""
    return cast("CursorCodec", getattr(request.app.state, CURSORS_STATE_KEY))
