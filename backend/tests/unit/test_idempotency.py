"""The request fingerprint and the answer of an idempotent command (step 2.5)."""

from __future__ import annotations

import json
from uuid import UUID

import pytest
from pydantic import BaseModel
from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.idempotency import REPLAYED_HEADER, Answer, claim, idempotency_key

CASE_A = UUID("01900000-0000-7000-8000-000000000001")
CASE_B = UUID("01900000-0000-7000-8000-000000000002")


class Body(BaseModel):
    name: str
    tags: list[str] = []


def test_the_same_request_gives_the_same_fingerprint() -> None:
    first = claim("op", "k", path={"id": CASE_A}, body=Body(name="a", tags=["x"]))
    again = claim("op", "k", path={"id": CASE_A}, body=Body(tags=["x"], name="a"))
    assert first == again
    assert len(first.request_hash) == 32


@pytest.mark.parametrize(
    "other",
    [
        claim("op", "k", path={"id": CASE_B}, body=Body(name="a", tags=["x"])),
        claim("op", "k", path={"id": CASE_A}, body=Body(name="b", tags=["x"])),
        claim("op", "k", path={"id": CASE_A}, body=Body(name="a", tags=["x", "y"])),
        claim("op", "k", path={"id": CASE_A}),
        claim("op", "k", body=Body(name="a", tags=["x"])),
    ],
)
def test_any_difference_in_path_or_body_changes_the_fingerprint(other: object) -> None:
    base = claim("op", "k", path={"id": CASE_A}, body=Body(name="a", tags=["x"]))
    assert base != other


def test_the_claim_does_not_show_the_key() -> None:
    assert "secret-key" not in repr(claim("op", "secret-key"))


def test_a_replayed_answer_says_so() -> None:
    fresh = Answer(201, {"id": 1}).response()
    replayed = Answer(201, {"id": 1}, replayed=True).response()
    assert REPLAYED_HEADER not in fresh.headers
    assert replayed.headers[REPLAYED_HEADER] == "true"
    assert replayed.status_code == 201
    assert json.loads(bytes(replayed.body)) == {"id": 1}


@pytest.mark.parametrize("key", ["a", "k" * 128, "01J9Z8-retry_1.v2~!"])
def test_valid_keys_pass(key: str) -> None:
    assert idempotency_key(key) == key


@pytest.mark.parametrize(
    ("key", "code"),
    [
        (None, "idempotency_key_required"),
        ("", "idempotency_key_invalid"),
        ("k" * 129, "idempotency_key_invalid"),
        ("tab\tkey", "idempotency_key_invalid"),
        ("new\nline", "idempotency_key_invalid"),
        ("ключ", "idempotency_key_invalid"),
    ],
)
def test_missing_or_malformed_keys_are_refused(key: str | None, code: str) -> None:
    with pytest.raises(InvalidInputError) as refused:
        idempotency_key(key)
    assert refused.value.problem_code == code
