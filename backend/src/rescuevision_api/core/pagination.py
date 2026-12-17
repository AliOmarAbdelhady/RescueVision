"""Keyset pagination with signed, opaque cursors (B3, B9, D4).

A list endpoint takes ``?cursor=&limit=`` (``PageQuery``; default 25, at most
100) plus its own allowlisted filters and sort, all in one query model with
``extra="forbid"``, so an unknown query parameter is a 422.

Pages are cut on ``(sort column, id)``: the id (a UUIDv7) breaks ties, so rows
with equal sort values keep one stable order and none is skipped or repeated.
The query fetches ``limit + 1`` rows to learn whether a next page exists; the
last page has no cursor.

A cursor is ``base64url(payload) "." base64url(HMAC-SHA256(key, payload))``.
The payload holds the format version, a digest of the *scope* (the caller, the
operation, its path parameters, its sort and its filters), and the last row's
sort value and id. A cursor that was altered, signed with another key, made
for another caller, endpoint or resource, or carried over to a changed sort or
filter is refused with 422 ``invalid_cursor``.

The cursor is signed, not encrypted: it reveals the sort value and id of a row
the caller has already seen. So a list never offers a sort on personal data
(names of people, phone numbers, exact locations); sorts are on times, codes,
states and other non-personal columns.

The sort column must be NOT NULL (``Keyset`` refuses a nullable column): row
comparison with NULL would silently drop rows.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import hmac
import json
import math
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Any, Final, cast
from uuid import UUID

from fastapi import Request
from pydantic import BaseModel, Field, SecretStr
from sqlalchemy import Column, Select, bindparam, tuple_

from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.inputs import StrictInput

DEFAULT_LIMIT: Final = 25
MAX_LIMIT: Final = 100
# The longest sort text (ShortText: 200 characters, up to 4 UTF-8 bytes each)
# fits with room to spare; encode() refuses anything longer.
MAX_CURSOR_LENGTH: Final = 2048
_CURSOR_PATTERN: Final = r"^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$"
MIN_KEY_BYTES: Final = 32
CURSOR_VERSION: Final = 1
INVALID_CURSOR: Final = "invalid_cursor"
CURSORS_STATE_KEY: Final = "cursors"

SortValue = str | int | float | Decimal | datetime | date | UUID
RowId = UUID | int


class PageQuery(StrictInput):
    """``?cursor=&limit=``; list endpoints extend it with their filters and sort."""

    cursor: Annotated[
        str | None,
        Field(max_length=MAX_CURSOR_LENGTH, pattern=_CURSOR_PATTERN),
    ] = None
    limit: Annotated[int, Field(ge=1, le=MAX_LIMIT)] = DEFAULT_LIMIT

    def scope(
        self, operation: str, *, actor: UUID, path: Mapping[str, object] | None = None
    ) -> str:
        """Who lists what: the caller, the operation, its path parameters and this
        query's filters and sort, not its position or page size."""
        criteria = self.model_dump(mode="json", exclude={"cursor", "limit"})
        return json.dumps(
            {
                "actor": str(actor),
                "operation": operation,
                "path": {name: str(value) for name, value in (path or {}).items()},
                "criteria": criteria,
            },
            sort_keys=True,
            separators=(",", ":"),
            ensure_ascii=False,
        )


class Page[T](BaseModel):
    items: list[T]
    next_cursor: str | None = Field(
        description="Pass as ?cursor= for the next page; null on the last."
    )


@dataclass(frozen=True, slots=True)
class Position:
    """Where the previous page ended."""

    sort_value: SortValue
    # A UUIDv7 for most tables; a bigint identity for the audit log.
    last_id: RowId


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    """Strict base64url: only the alphabet, and only the one canonical spelling."""
    data = base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    if _b64(data) != text:
        msg = "not canonical base64url"
        raise ValueError(msg)
    return data


def _finite(value: float | Decimal) -> bool:
    return value.is_finite() if isinstance(value, Decimal) else math.isfinite(value)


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
    if isinstance(value, float | Decimal) and not _finite(value):
        msg = "a keyset sort value must be finite"
        raise TypeError(msg)
    for kind, tag, to_text in _TAGS:
        if isinstance(value, kind):
            return [tag, to_text(value)]
    msg = f"unsupported keyset sort value: {type(value).__name__}"
    raise TypeError(msg)


def _aware(text: str) -> datetime:
    value = datetime.fromisoformat(text)
    if value.tzinfo is None:
        msg = "naive timestamp"
        raise ValueError(msg)
    return value


def _finite_number[N: (float, Decimal)](kind: Callable[[str], N]) -> Callable[[str], N]:
    def parse(text: str) -> N:
        value = kind(text)
        if not _finite(value):
            msg = "not finite"
            raise ValueError(msg)
        return value

    return parse


_TAGGED_PAIR: Final = 2
_UNTAG: Final[Mapping[str, Callable[[str], SortValue]]] = {
    "t": _aware,
    "d": date.fromisoformat,
    "u": UUID,
    "i": int,
    "n": _finite_number(Decimal),
    "f": _finite_number(float),
    "s": str,
}


def _row_id_text(row_id: RowId) -> str | list[str]:
    """A UUID as its text (the format since version 1); an integer id tagged,
    so the two can never be read as each other."""
    if isinstance(row_id, UUID):
        return str(row_id)
    if isinstance(row_id, bool) or not isinstance(row_id, int):
        msg = f"unsupported keyset row id: {type(row_id).__name__}"
        raise TypeError(msg)
    return ["i", str(row_id)]


def _is_row_id_text(value: object) -> bool:
    if type(value) is str:
        return True
    return (
        type(value) is list
        and len(value) == _TAGGED_PAIR
        and value[0] == "i"
        and type(value[1]) is str
    )


def _row_id(value: str | list[str]) -> RowId:
    if isinstance(value, str):
        return UUID(value)
    digits = value[1]
    # Plain decimal digits only: int() would also take "+1", " 1" and "1_0".
    if re.fullmatch(r"-?[0-9]{1,19}", digits) is None:
        msg = "not an integer row id"
        raise ValueError(msg)
    return int(digits)


class CursorCodec:
    def __init__(self, key: SecretStr) -> None:
        self._key = key.get_secret_value().encode()
        if len(self._key) < MIN_KEY_BYTES:
            msg = f"the cursor signing key needs at least {MIN_KEY_BYTES} bytes"
            raise ValueError(msg)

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
                "i": _row_id_text(position.last_id),
            },
            separators=(",", ":"),
            ensure_ascii=False,
        ).encode()
        cursor = f"{_b64(payload)}.{_b64(self._sign(payload))}"
        if len(cursor) > MAX_CURSOR_LENGTH:
            # A sort value this long is a design error: sort on a shorter column.
            msg = f"a cursor of {len(cursor)} characters is over {MAX_CURSOR_LENGTH}"
            raise ValueError(msg)
        return cursor

    def decode(self, cursor: str, scope: str) -> Position:
        """The position in ``cursor``, or 422 ``invalid_cursor``."""
        if len(cursor) > MAX_CURSOR_LENGTH or re.fullmatch(_CURSOR_PATTERN, cursor) is None:
            raise InvalidInputError(INVALID_CURSOR)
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
            # Exact shapes before any conversion: a string id and a pair of
            # strings, never a number or null quietly turned into text.
            if (
                type(data) is not dict
                or type(data["v"]) is not int
                or data["v"] != CURSOR_VERSION
                or type(data["s"]) is not str
                or not hmac.compare_digest(data["s"], self._scope_digest(scope))
                or not _is_row_id_text(data["i"])
                or type(data["k"]) is not list
                or len(data["k"]) != _TAGGED_PAIR
                or not all(type(part) is str for part in data["k"])
            ):
                raise InvalidInputError(INVALID_CURSOR)
            tag, raw = data["k"]
            return Position(_UNTAG[tag](raw), _row_id(data["i"]))
        except (KeyError, TypeError, ValueError, ArithmeticError):
            # Signed by us, so this only happens after a format change.
            raise InvalidInputError(INVALID_CURSOR) from None


@dataclass(frozen=True, slots=True)
class Keyset:
    """The ordering of one list: a NOT NULL sort column and the id that breaks ties.

    Both must be table columns declared ``nullable=False``; a nullable sort
    column would silently lose its NULL rows on the next page.
    """

    sort: Column[Any]
    id: Column[Any]
    descending: bool = False

    def __post_init__(self) -> None:
        for column in (self.sort, self.id):
            if not isinstance(column, Column) or column.nullable:
                msg = f"keyset column {column} must be a NOT NULL table column"
                raise TypeError(msg)

    def apply(self, statement: Select[Any], after: Position | None, limit: int) -> Select[Any]:
        """``statement`` ordered, started after ``after``, limited to ``limit + 1`` rows."""
        if after is not None:
            key = tuple_(self.sort, self.id)
            # Bound with the columns' own types, so an enum compares as the enum.
            mark = tuple_(
                bindparam(None, after.sort_value, type_=self.sort.type),
                bindparam(None, after.last_id, type_=self.id.type),
            )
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
