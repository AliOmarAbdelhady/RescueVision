"""Opaque tokens: sessions, refresh tokens and e-mailed action tokens (NFR-SC-01).

A token is ``<row id>.<secret>``: the row ID finds the row, the secret proves
possession. The secret is 32 random bytes; only ``HMAC-SHA256(pepper, secret)``
is stored, so a copy of the database cannot be replayed without the pepper,
which lives in a secret file (X4). The hash comparison happens in SQL, which is
safe because the hashed value has 256 bits of entropy (07, "Tokens").
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from dataclasses import dataclass
from typing import Final
from uuid import UUID

from pydantic import SecretStr

SECRET_BYTES: Final = 32
# token_urlsafe(32) is 43 characters of the URL-safe base64 alphabet.
_TOKEN = re.compile(
    r"^(?P<id>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"
    r"\.(?P<secret>[A-Za-z0-9_-]{43})$"
)
MAX_TOKEN_LENGTH: Final = 36 + 1 + 43


@dataclass(frozen=True, slots=True)
class PresentedToken:
    """A token as a client sent it, split into its row ID and its secret."""

    row_id: UUID
    secret: str


def new_secret() -> str:
    return secrets.token_urlsafe(SECRET_BYTES)


def compose(row_id: UUID, secret: str) -> str:
    return f"{row_id}.{secret}"


def parse(token: str | None) -> PresentedToken | None:
    """The token's parts, or ``None`` for anything that is not exactly a token."""
    if token is None or len(token) != MAX_TOKEN_LENGTH:
        return None
    match = _TOKEN.fullmatch(token)
    if match is None:
        return None
    return PresentedToken(UUID(match["id"]), match["secret"])


class TokenHasher:
    """Hashes token secrets with the server pepper. Never logs or keeps a secret."""

    __slots__ = ("_key",)

    def __init__(self, pepper: SecretStr) -> None:
        self._key = pepper.get_secret_value().encode()

    def hash(self, secret: str) -> str:
        return hmac.new(self._key, secret.encode(), hashlib.sha256).hexdigest()

    def __repr__(self) -> str:
        return "TokenHasher(<pepper hidden>)"
