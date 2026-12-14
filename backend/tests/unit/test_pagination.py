"""Signed cursors and page queries (step 2.4, B3)."""

from __future__ import annotations

import base64
import json
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, cast
from uuid import UUID

import pytest
from pydantic import SecretStr, ValidationError
from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.pagination import (
    MAX_CURSOR_LENGTH,
    CursorCodec,
    Keyset,
    PageQuery,
    Position,
    SortValue,
    page_of,
)
from sqlalchemy import Column, MetaData, Table, Text, Uuid, column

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


ALICE = UUID(int=11)
BOB = UUID(int=12)
INCIDENT_A = UUID(int=21)
INCIDENT_B = UUID(int=22)


def test_a_cursor_from_another_list_filter_caller_or_resource_is_refused() -> None:
    codec = CursorCodec(KEY)
    first = _Filtered(status="OPEN")
    cursor = codec.encode(
        first.scope("missions", actor=ALICE, path={"incident_id": INCIDENT_A}), Position(1, ID)
    )
    assert codec.decode(
        cursor,
        _Filtered(status="OPEN", limit=5).scope(
            "missions", actor=ALICE, path={"incident_id": INCIDENT_A}
        ),
    )
    for scope in (
        _Filtered(status="OPEN").scope("cases", actor=ALICE, path={"incident_id": INCIDENT_A}),
        _Filtered(status="CLOSED").scope("missions", actor=ALICE, path={"incident_id": INCIDENT_A}),
        _Filtered(status="OPEN", sort="-created_at").scope(
            "missions", actor=ALICE, path={"incident_id": INCIDENT_A}
        ),
        # F-03: another incident, another caller.
        _Filtered(status="OPEN").scope("missions", actor=ALICE, path={"incident_id": INCIDENT_B}),
        _Filtered(status="OPEN").scope("missions", actor=BOB, path={"incident_id": INCIDENT_A}),
    ):
        with pytest.raises(InvalidInputError):
            codec.decode(cursor, scope)


def _signed(codec: CursorCodec, payload: bytes) -> str:
    signature = base64.urlsafe_b64encode(codec._sign(payload)).rstrip(b"=").decode()
    return base64.urlsafe_b64encode(payload).rstrip(b"=").decode() + "." + signature


def _payload(codec: CursorCodec, **changes: object) -> bytes:
    """A complete, valid payload for scope "op", with ``changes`` applied."""
    data: dict[str, object] = {
        "v": 1,
        "s": codec._scope_digest("op"),
        "k": ["i", "1"],
        "i": str(ID),
    }
    data.update(changes)
    return json.dumps(data, separators=(",", ":")).encode()


def test_the_complete_valid_payload_is_accepted() -> None:
    codec = CursorCodec(KEY)
    assert codec.decode(_signed(codec, _payload(codec)), "op") == Position(1, ID)


@pytest.mark.parametrize(
    "changes",
    [
        {"v": 2},
        {"v": True},  # F-11: True == 1 in Python
        {"v": "1"},
        {"k": ["zz", "1"]},
        {"k": ["t", "2026-12-14T09:00:00"]},  # naive time
        {"k": ["f", "nan"]},
        {"k": ["f", "inf"]},
        {"k": ["n", "NaN"]},
        {"k": ["n", "not a number"]},  # decimal.InvalidOperation, once a 500
        {"i": "not-a-uuid"},
        # O10 (retest): wrong JSON types are refused, never converted.
        {"i": 1},
        {"i": None},
        {"k": ["i", True]},
        {"k": ["s", None]},
        {"k": ["i", 1]},
        {"k": ["i", "1", "extra"]},
        {"k": ["i"]},
        {"k": "i1"},
        {"k": {"i": "1"}},
        {"s": None},
        {"s": 1},
        # Integer row ids (the audit log): tagged, plain decimal digits only.
        {"i": ["i", 1]},
        {"i": ["u", "1"]},
        {"i": ["i", "+1"]},
        {"i": ["i", " 1"]},
        {"i": ["i", "1_0"]},
        {"i": ["i", "1" * 20]},
        {"i": ["i", "1", "x"]},
        {"i": ["i"]},
        {"i": []},
    ],
)
def test_a_signed_cursor_with_a_wrong_field_is_refused(changes: dict[str, object]) -> None:
    codec = CursorCodec(KEY)
    with pytest.raises(InvalidInputError) as caught:
        codec.decode(_signed(codec, _payload(codec, **changes)), "op")
    assert caught.value.problem_code == "invalid_cursor"


def test_the_scope_digest_is_128_bits() -> None:
    codec = CursorCodec(KEY)
    payload = json.loads(
        base64.urlsafe_b64decode(codec.encode("op", Position(1, ID)).split(".")[0] + "==")
    )
    assert len(payload["s"]) == 32


def test_only_the_canonical_spelling_of_a_cursor_is_accepted() -> None:
    codec = CursorCodec(KEY)
    cursor = codec.encode("op", Position(1, ID))
    head, signature = cursor.split(".")
    # The last base64 character of a 32-byte signature carries 2 unused bits.
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    twin = signature[:-1] + alphabet[alphabet.index(signature[-1]) ^ 1]
    for bad in (f"{head}.{twin}", f"{head}!.{signature}", cursor + "\n", "a" * 3000 + ".b"):
        with pytest.raises(InvalidInputError):
            codec.decode(bad, "op")


def test_a_short_signing_key_is_refused() -> None:
    with pytest.raises(ValueError, match="at least 32 bytes"):
        CursorCodec(SecretStr("short"))


def test_non_finite_sort_values_are_refused_when_encoding() -> None:
    codec = CursorCodec(KEY)
    for value in (float("nan"), float("inf"), Decimal("NaN")):
        with pytest.raises(TypeError):
            codec.encode("op", Position(value, ID))


def test_long_non_ascii_sort_values_fit_in_a_cursor() -> None:
    # F-01: a 120-character Arabic name or 200 four-byte characters.
    codec = CursorCodec(KEY)
    for value in ("\u0647" * 120, "\U0001d400" * 200):
        cursor = codec.encode("op", Position(value, ID))
        assert PageQuery(cursor=cursor).cursor == cursor
        assert codec.decode(cursor, "op").sort_value == value


def test_a_sort_value_too_long_for_a_cursor_is_a_programming_error() -> None:
    with pytest.raises(ValueError, match="over"):
        CursorCodec(KEY).encode("op", Position("x" * 2000, ID))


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
    assert _Filtered(limit=3, cursor="a.b").scope("x", actor=ALICE) == _Filtered().scope(
        "x", actor=ALICE
    )
    assert _Filtered(status="A").scope("x", actor=ALICE) != _Filtered().scope("x", actor=ALICE)


def test_a_keyset_needs_not_null_table_columns() -> None:
    metadata = MetaData()
    things = Table(
        "things",
        metadata,
        Column("id", Uuid(), primary_key=True, nullable=False),
        Column("name", Text(), nullable=False),
        Column("phone", Text(), nullable=True),
    )
    assert Keyset(things.c.name, things.c.id)
    with pytest.raises(TypeError, match="NOT NULL"):
        Keyset(things.c.phone, things.c.id)
    with pytest.raises(TypeError, match="NOT NULL"):
        # A bare column clause has no NOT NULL declaration to trust.
        Keyset(cast("Column[Any]", column("loose")), things.c.id)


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


def test_a_signed_payload_that_is_not_an_object_is_refused() -> None:
    codec = CursorCodec(KEY)
    for payload in (b"[1, 2]", b'"text"', b"1", b"null"):
        with pytest.raises(InvalidInputError):
            codec.decode(_signed(codec, payload), "op")


def test_the_decoder_refuses_an_oversized_cursor_even_when_signed() -> None:
    # The length cap is the decoder's own, not only the query model's.
    codec = CursorCodec(KEY)
    cursor = _signed(codec, _payload(codec, k=["s", "x" * 1700]))
    assert len(cursor) > MAX_CURSOR_LENGTH
    with pytest.raises(InvalidInputError):
        codec.decode(cursor, "op")


@pytest.mark.parametrize("row_id", [0, 1, 9_223_372_036_854_775_807, -5])
def test_an_integer_row_id_round_trips_and_stays_an_integer(row_id: int) -> None:
    codec = CursorCodec(KEY)
    decoded = codec.decode(codec.encode("op", Position(row_id, row_id)), "op")
    assert decoded == Position(row_id, row_id)
    assert type(decoded.last_id) is int


def test_a_uuid_row_id_keeps_the_version_1_spelling() -> None:
    codec = CursorCodec(KEY)
    payload = json.loads(
        base64.urlsafe_b64decode(codec.encode("op", Position(1, ID)).split(".")[0] + "==")
    )
    assert payload["i"] == str(ID)


@pytest.mark.parametrize("row_id", [True, 1.0, "1"])
def test_an_unsupported_row_id_cannot_be_encoded(row_id: object) -> None:
    with pytest.raises(TypeError):
        CursorCodec(KEY).encode("op", Position(1, cast("int", row_id)))
