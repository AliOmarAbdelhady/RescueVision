"""The request fingerprint and the answer of an idempotent command (step 2.5)."""

from __future__ import annotations

import json
from uuid import UUID

import pytest
from pydantic import BaseModel
from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.idempotency import (
    MAX_STORED_BODY,
    REPLAYED_HEADER,
    Answer,
    _check_answer,
    claim,
    idempotency_key,
    lock_id,
)
from starlette.requests import Request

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


def _request(*keys: str) -> Request:
    headers = [(b"idempotency-key", key.encode()) for key in keys]
    return Request({"type": "http", "method": "POST", "path": "/", "headers": headers})


@pytest.mark.parametrize("key", ["a", "k" * 128, "01J9Z8-retry_1.v2~!"])
def test_valid_keys_pass(key: str) -> None:
    assert idempotency_key(_request(key), key) == key


def test_two_keys_in_one_request_are_refused() -> None:
    with pytest.raises(InvalidInputError) as refused:
        idempotency_key(_request("key-one", "key-two"), "key-one")
    assert refused.value.problem_code == "idempotency_key_invalid"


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
        idempotency_key(_request() if key is None else _request(key), key)
    assert refused.value.problem_code == code


class Patch(BaseModel):
    status: str
    note: str | None = None
    weight: float = 1.0


def test_leaving_a_field_out_and_sending_null_are_different_requests() -> None:
    # F-08: a partial update treats them differently, so must the key.
    omitted = Patch.model_validate({"status": "OPEN"})
    cleared = Patch.model_validate({"status": "OPEN", "note": None})
    assert claim("op", "k", body=omitted) != claim("op", "k", body=cleared)


def test_one_value_has_one_fingerprint() -> None:
    # F-15: NFC and NFD text, 0.0 and -0.0.
    a = Patch.model_validate({"status": "Caf\u00e9", "weight": 0.0})
    b = Patch.model_validate({"status": "Cafe\u0301", "weight": -0.0})
    assert claim("op", "k", body=a) == claim("op", "k", body=b)


def test_lock_ids_do_not_collide_across_the_separator() -> None:
    # F-14: ("a", "b:c") and ("a:b", "c") once shared a lock.
    assert lock_id("USER", CASE_A, "a", "b:c") != lock_id("USER", CASE_A, "a:b", "c")
    assert lock_id("USER", CASE_A, "op", "k") != lock_id("USER", CASE_B, "op", "k")
    assert lock_id("USER", CASE_A, "op", "k") != lock_id("CITIZEN", CASE_A, "op", "k")
    assert -(2**63) <= lock_id("USER", CASE_A, "op", "k") < 2**63


@pytest.mark.parametrize("status", [199, 204, 300, 409, 500])
def test_only_a_2xx_answer_with_a_body_is_stored(status: int) -> None:
    with pytest.raises(ValueError, match="only a 2xx"):
        _check_answer("op", status, {"id": 1})


@pytest.mark.parametrize(
    "body",
    [
        {"access_token": "x"},
        {"upload_url": "https://s3/..."},
        {"intent": {"presignedUrl": "https://s3/..."}},
        {"items": [{"password": "x"}]},
        {"otp": "123456"},
        {"signature": "abc"},
    ],
)
def test_an_answer_with_a_secret_is_never_stored(body: object) -> None:
    # F-10: kept 7 days in plain JSON.
    with pytest.raises(ValueError, match="must not hold"):
        _check_answer("op", 201, body)


def test_ordinary_answers_are_stored() -> None:
    _check_answer("op", 201, {"id": 1, "name": "Cairo", "status": "OPEN", "items": [{"n": 1}]})


def test_the_size_limit_is_measured_as_postgres_measures_it() -> None:
    # F-13: jsonb::text adds a space after each comma; 25,000 ones are
    # 50,011 bytes compact but 75,010 bytes in PostgreSQL.
    body = [1] * 25_000
    assert len(json.dumps(body, separators=(",", ":"))) < MAX_STORED_BODY
    with pytest.raises(ValueError, match="more than"):
        _check_answer("op", 201, body)
