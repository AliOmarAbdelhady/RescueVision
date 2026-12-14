"""Signed cursors and page queries (step 2.4, B3)."""

from __future__ import annotations

import base64
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from uuid import UUID

import pytest
from pydantic import SecretStr, ValidationError
from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.pagination import (
    MAX_CURSOR_LENGTH,
    CursorCodec,
    PageQuery,
    Position,
    SortValue,
    page_of,
)

KEY = SecretStr("c" * 16 + "k" * 16)
ID = UUID("01936f5e-0000-7000-8000-000000000001")


class _Filtered(PageQuery):
    status: str | None = None
    sort: str = "created_at"


@pytest.mark.parametrize(
    "value",
    [
        "Cairo",
        "",
        42,
        -7,
        2.5,
        Decimal("12.30"),
        datetime(2026, 12, 14, 9, 0, 0, 123456, tzinfo=UTC),
        date(2026, 12, 14),
        ID,
    ],
)
def test_a_cursor_round_trips_every_sort_value_type(value: SortValue) -> None:
    codec = CursorCodec(KEY)
    cursor = codec.encode("op", Position(value, ID))
    assert len(cursor) <= MAX_CURSOR_LENGTH
    decoded = codec.decode(cursor, "op")
    assert decoded == Position(value, ID)
    assert type(decoded.sort_value) is type(value)


def _forge(cursor: str, **changes: object) -> str:
    """Change the payload and keep the old signature."""
    payload, signature = cursor.split(".")
    data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
    data.update(changes)
    raw = json.dumps(data, separators=(",", ":")).encode()
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode() + "." + signature


@pytest.mark.parametrize(
    "bad",
    [
        "",
        "no-dot",
        "a.b",
        "!!!.???",
        "eyJ2IjoxfQ.",
        ".c2ln",
    ],
)
def test_garbage_is_an_invalid_cursor(bad: str) -> None:
    with pytest.raises(InvalidInputError) as caught:
        CursorCodec(KEY).decode(bad, "op")
    assert caught.value.problem_code == "invalid_cursor"


def test_a_changed_position_breaks_the_signature() -> None:
    codec = CursorCodec(KEY)
    cursor = codec.encode("op", Position(10, ID))
    with pytest.raises(InvalidInputError):
        codec.decode(_forge(cursor, k=["i", "11"]), "op")


def test_a_cursor_signed_with_another_key_is_refused() -> None:
    other = CursorCodec(SecretStr("x" * 32)).encode("op", Position(10, ID))
    with pytest.raises(InvalidInputError):
        CursorCodec(KEY).decode(other, "op")


def test_a_cursor_from_another_list_or_filter_is_refused() -> None:
    codec = CursorCodec(KEY)
    first = _Filtered(status="OPEN")
    cursor = codec.encode(first.scope("incidents"), Position(1, ID))
    assert codec.decode(cursor, _Filtered(status="OPEN", limit=5).scope("incidents"))
    for scope in (
        _Filtered(status="OPEN").scope("missions"),
        _Filtered(status="CLOSED").scope("incidents"),
        _Filtered(status="OPEN", sort="-created_at").scope("incidents"),
    ):
        with pytest.raises(InvalidInputError):
            codec.decode(cursor, scope)


def test_a_signed_cursor_of_an_unknown_format_is_refused() -> None:
    codec = CursorCodec(KEY)
    for payload in (b'{"v":2}', b"[1,2]", b'{"v":1,"s":"x","k":["zz","1"],"i":"x"}', b"nope"):
        signature = base64.urlsafe_b64encode(codec._sign(payload)).rstrip(b"=").decode()
        cursor = base64.urlsafe_b64encode(payload).rstrip(b"=").decode() + "." + signature
        with pytest.raises(InvalidInputError):
            codec.decode(cursor, "op")


def test_naive_timestamps_and_booleans_are_not_keyset_values() -> None:
    codec = CursorCodec(KEY)
    with pytest.raises(TypeError):
        codec.encode("op", Position(datetime(2026, 1, 1, tzinfo=UTC).replace(tzinfo=None), ID))
    with pytest.raises(TypeError):
        codec.encode("op", Position(True, ID))


def test_the_codec_never_shows_its_key() -> None:
    assert "c" * 16 not in repr(CursorCodec(KEY))


@pytest.mark.parametrize(
    "query",
    [
        {"limit": 0},
        {"limit": 101},
        {"cursor": "a" * (MAX_CURSOR_LENGTH + 1)},
        {"cursor": "has space.x"},
        {"cursor": "no-dot"},
        {"unknown": "1"},
    ],
)
def test_page_queries_are_bounded(query: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        PageQuery.model_validate(query)


def test_the_default_page_is_25() -> None:
    assert PageQuery().limit == 25


def test_the_scope_ignores_the_position_but_not_the_criteria() -> None:
    assert _Filtered(limit=3, cursor="a.b").scope("x") == _Filtered().scope("x")
    assert _Filtered(status="A").scope("x") != _Filtered().scope("x")


def test_a_page_has_a_cursor_only_when_more_rows_exist() -> None:
    codec = CursorCodec(KEY)
    rows = [(n, UUID(int=n)) for n in range(1, 5)]
    query = PageQuery(limit=3)
    full = page_of(rows, query=query, scope="op", codec=codec, position_of=lambda r: Position(*r))
    assert [r[0] for r in full.items] == [1, 2, 3]
    assert full.next_cursor is not None
    assert codec.decode(full.next_cursor, "op") == Position(3, UUID(int=3))
    last = page_of(
        rows[:3], query=query, scope="op", codec=codec, position_of=lambda r: Position(*r)
    )
    assert last.next_cursor is None
    no_rows: list[tuple[int, UUID]] = []
    empty = page_of(
        no_rows, query=query, scope="op", codec=codec, position_of=lambda r: Position(*r)
    )
    assert empty.items == []
    assert empty.next_cursor is None
