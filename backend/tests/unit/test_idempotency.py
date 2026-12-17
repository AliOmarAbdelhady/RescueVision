"""The request fingerprint and the answer of an idempotent command (step 2.5)."""

from __future__ import annotations

import json
from uuid import UUID

import pytest
from pydantic import BaseModel, ConfigDict, Field, RootModel
from rescuevision_api.core.errors import InvalidInputError
from rescuevision_api.core.idempotency import (
    MAX_STORED_BODY,
    REPLAYED_HEADER,
    Answer,
    StorableAnswer,
    _check_answer,
    claim,
    idempotency_key,
    is_secret_name,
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


def test_two_spellings_of_a_request_are_two_requests() -> None:
    # O3 (retest): merging NFC and NFD spellings, or 0.0 and -0.0, let a retry
    # mean something else than the first request; the bounded text types
    # already store NFC, so only unchecked fields can differ.
    a = Patch.model_validate({"status": "Caf\u00e9", "weight": 0.0})
    b = Patch.model_validate({"status": "Cafe\u0301", "weight": 0.0})
    c = Patch.model_validate({"status": "Caf\u00e9", "weight": -0.0})
    assert claim("op", "k", body=a) != claim("op", "k", body=b)
    assert claim("op", "k", body=a) != claim("op", "k", body=c)


class Labels(BaseModel):
    labels: dict[str, int]


def test_map_keys_that_normalise_alike_stay_apart() -> None:
    both = Labels(labels={"\u0623": 1, "\u0627\u0654": 2})
    one = Labels(labels={"\u0623": 2})
    assert claim("op", "k", body=both) != claim("op", "k", body=one)


def test_lock_ids_do_not_collide_across_the_separator() -> None:
    # F-14: ("a", "b:c") and ("a:b", "c") once shared a lock.
    assert lock_id("USER", CASE_A, "a", "b:c") != lock_id("USER", CASE_A, "a:b", "c")
    assert lock_id("USER", CASE_A, "op", "k") != lock_id("USER", CASE_B, "op", "k")
    assert lock_id("USER", CASE_A, "op", "k") != lock_id("CITIZEN", CASE_A, "op", "k")
    assert -(2**63) <= lock_id("USER", CASE_A, "op", "k") < 2**63


class Created(StorableAnswer):
    id: int
    name: str = "Cairo"


@pytest.mark.parametrize("status", [199, 204, 205, 300, 409, 500])
def test_only_a_2xx_answer_with_a_body_is_stored(status: int) -> None:
    with pytest.raises(ValueError, match="only a 2xx"):
        _check_answer("op", status, Created(id=1), {"id": 1})


def test_a_null_answer_is_not_stored() -> None:
    class Nothing(StorableAnswer, RootModel[None]):
        pass

    with pytest.raises(ValueError, match="JSON null"):
        _check_answer("op", 201, Nothing(None), None)


def test_only_a_storable_answer_is_stored() -> None:
    class Plain(BaseModel):
        id: int

    with pytest.raises(TypeError, match="StorableAnswer"):
        _check_answer("op", 201, Plain(id=1), {"id": 1})


@pytest.mark.parametrize(
    "name",
    [
        "access_token",
        "accessToken",
        "upload_url",
        "upload_url_v2",
        "presignedUrl",
        "uploadURL",
        "reset_link",
        "password",
        "otp",
        "OTPCode",
        "one_time_code",
        "oneTimeCode",
        "api_key",
        "apiKey",
        "APIKey",
        "apikey",
        "signature",
        "client_secret",
        "token",
    ],
)
def test_names_that_would_hold_a_secret_or_a_url(name: str) -> None:
    assert is_secret_name(name)


@pytest.mark.parametrize(
    "name",
    [
        "id",
        "name",
        "status",
        "authorization_status",
        "signature_count",
        "password_changed",
        "password_changed_at",
        "accessTokenExpiresAt",
        "token_type",
        "curl",
        "footprint",
        "hotspot",
        "object_key",
        "linked_case_id",
        "otp_expires_at",
    ],
)
def test_names_that_only_describe_a_secret_or_hold_none(name: str) -> None:
    assert not is_secret_name(name)


def test_a_storable_answer_with_a_secret_field_cannot_be_defined() -> None:
    with pytest.raises(TypeError, match="upload_url"):

        class Intent(StorableAnswer):
            id: int
            upload_url: str


def test_aliases_and_nested_models_are_checked_too() -> None:
    class Inner(BaseModel):
        model_config = ConfigDict(populate_by_name=True)
        value: str = Field(serialization_alias="apiKey")

    with pytest.raises(TypeError, match="apiKey"):

        class Outer(StorableAnswer):
            inner: Inner


@pytest.mark.parametrize(
    "body",
    [
        {"labels": {"access_token": "x"}},
        {"labels": {"nested": {"presignedUrl": "x"}}},
        {"labels": {"items": [{"OTPCode": "1"}]}},
    ],
)
def test_free_form_map_keys_are_checked_on_every_answer(body: object) -> None:
    class Mapped(StorableAnswer):
        labels: dict[str, object]

    with pytest.raises(ValueError, match="must not hold"):
        _check_answer("op", 201, Mapped.model_validate(body), body)


def test_ordinary_answers_are_stored() -> None:
    stored = _check_answer("op", 201, Created(id=1), {"id": 1, "name": "Cairo"})
    assert json.loads(stored) == {"id": 1, "name": "Cairo"}


def test_the_size_guard_counts_spaces_as_postgres_prints_them() -> None:
    # F-13: jsonb::text adds a space after each comma; 25,000 ones are
    # 50,011 bytes compact but 75,010 bytes in PostgreSQL.
    body = [1] * 25_000
    assert len(json.dumps(body, separators=(",", ":"))) < MAX_STORED_BODY
    with pytest.raises(ValueError, match="more than"):
        _check_answer("op", 201, Created(id=1), body)
