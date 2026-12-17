"""Opaque tokens and the password policy (step 2.2, NFR-SC-01)."""

from __future__ import annotations

import hashlib
import hmac
from uuid import UUID, uuid4

import pytest
from pydantic import SecretStr
from rescuevision_api.core import tokens
from rescuevision_api.core.passwords import PasswordHasher, policy_problem


def test_a_token_is_its_row_id_and_a_256_bit_secret() -> None:
    row = uuid4()
    secret = tokens.new_secret()
    parsed = tokens.parse(tokens.compose(row, secret))
    assert parsed == tokens.PresentedToken(row, secret)
    assert len(secret) == 43
    assert tokens.new_secret() != secret


@pytest.mark.parametrize(
    "raw",
    [
        None,
        "",
        "not-a-token",
        f"{uuid4()}.short",
        f"{uuid4()}." + "a" * 44,
        f"{uuid4()}." + "a" * 42 + "!",
        f"{str(uuid4()).upper()}." + "a" * 43,
        f"{uuid4()}:" + "a" * 43,
        f" {uuid4()}." + "a" * 42,
        "x" * tokens.MAX_TOKEN_LENGTH,
    ],
)
def test_anything_else_is_not_a_token(raw: str | None) -> None:
    assert tokens.parse(raw) is None


def test_the_stored_hash_is_peppered_and_hides_the_pepper() -> None:
    hasher = tokens.TokenHasher(SecretStr("pepper-" * 6))
    expected = hmac.new(b"pepper-" * 6, b"secret", hashlib.sha256).hexdigest()
    assert hasher.hash("secret") == expected
    assert hasher.hash("secret") != hashlib.sha256(b"secret").hexdigest()
    assert "pepper-" not in repr(hasher)


@pytest.mark.parametrize(
    ("password", "problem"),
    [
        ("short", "password_too_short"),
        ("x" * 129, "password_too_long"),
        ("aaaaaaaaaaaaaaaa", "password_too_common"),
        ("abababababababab", "password_too_common"),
        ("password1234", "password_too_common"),
        ("PASSWORD1234", "password_too_common"),
        ("correct horse battery staple", None),
        ("x" * 124 + "abcd", None),
    ],
)
def test_the_password_policy(password: str, problem: str | None) -> None:
    assert policy_problem(password) == problem


async def test_a_hash_verifies_only_its_own_password() -> None:
    hasher = PasswordHasher(max_concurrent=1)
    stored = await hasher.hash("correct horse battery staple")
    assert stored.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert await hasher.verify("correct horse battery staple", stored) == (True, None)
    assert await hasher.verify("wrong horse battery staple", stored) == (False, None)
    assert await hasher.verify("correct horse battery staple", None) == (False, None)
    assert await hasher.verify("correct horse battery staple", "bcrypt-or-garbage") == (False, None)
    assert await hasher.verify("x", "$argon2id$v=19$damaged") == (False, None)


def test_uuid_ids_are_lower_case_in_tokens() -> None:
    row = UUID("01234567-89ab-4def-8123-456789abcdef")
    assert tokens.compose(row, "s").startswith("01234567-89ab-4def-8123-456789abcdef.")
