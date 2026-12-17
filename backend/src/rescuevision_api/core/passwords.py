"""Staff passwords: Argon2id hashing off the event loop, and the password policy.

Parameters follow OWASP's minimum for Argon2id (19 MiB, 2 iterations,
parallelism 1; 07, "Passwords"). Hashing runs in a worker thread, and at most
``max_concurrent`` hashes run at once, so a burst of sign-ins can neither block
the event loop nor exhaust memory (B13). At most ``max_waiting`` requests queue
for a slot, each for at most ``wait_timeout_s``; beyond that the request is
refused at once with 503 and ``Retry-After`` instead of piling up. An unknown
e-mail, or a stored value that is not an Argon2id hash, is checked against a
dummy hash, so it costs the same time as a wrong password (NFR-SC-01).
"""

from __future__ import annotations

import asyncio
import contextlib
import secrets
from collections.abc import AsyncIterator
from functools import cache
from importlib import resources
from typing import Final

from pwdlib import PasswordHash
from pwdlib.exceptions import PwdlibError
from pwdlib.hashers.argon2 import Argon2Hasher

from rescuevision_api.core.errors import UnavailableError
from rescuevision_api.core.logging import get_logger

MIN_LENGTH: Final = 12
MAX_LENGTH: Final = 128
MIN_DISTINCT_CHARACTERS: Final = 4
MEMORY_COST_KIB: Final = 19_456
TIME_COST: Final = 2
PARALLELISM: Final = 1
_ARGON2ID_PREFIX: Final = "$argon2id$"

log = get_logger(__name__)


@cache
def _common_passwords() -> frozenset[str]:
    text = resources.files("rescuevision_api.core").joinpath("common_passwords.txt").read_text()
    return frozenset(
        line.strip().lower()
        for line in text.splitlines()
        if line.strip() and not line.startswith("#")
    )


def policy_problem(password: str) -> str | None:
    """Why ``password`` may not be used, as a problem code, or ``None`` if it may."""
    if len(password) < MIN_LENGTH:
        return "password_too_short"
    if len(password) > MAX_LENGTH:
        return "password_too_long"
    # Padding a listed password with spaces does not make it less common.
    common = password.strip().lower() in _common_passwords()
    if len(set(password)) < MIN_DISTINCT_CHARACTERS or common:
        return "password_too_common"
    return None


BUSY_RETRY_AFTER_S: Final = 2


class PasswordHasher:
    def __init__(
        self, *, max_concurrent: int = 4, max_waiting: int = 64, wait_timeout_s: float = 5.0
    ) -> None:
        self._hash = PasswordHash(
            (
                Argon2Hasher(
                    time_cost=TIME_COST, memory_cost=MEMORY_COST_KIB, parallelism=PARALLELISM
                ),
            )
        )
        self._slots = asyncio.Semaphore(max_concurrent)
        self._max_waiting = max_waiting
        self._wait_timeout_s = wait_timeout_s
        self._waiting = 0
        self._dummy = self._hash.hash(secrets.token_urlsafe(32))

    @contextlib.asynccontextmanager
    async def _slot(self) -> AsyncIterator[None]:
        """One hashing slot, or 503 when the queue is full or the wait too long."""
        if self._slots.locked() and self._waiting >= self._max_waiting:
            raise _busy()
        self._waiting += 1
        try:
            async with asyncio.timeout(self._wait_timeout_s):
                await self._slots.acquire()
        except TimeoutError:
            raise _busy() from None
        finally:
            self._waiting -= 1
        try:
            yield
        finally:
            self._slots.release()

    async def hash(self, password: str) -> str:
        async with self._slot():
            return await asyncio.to_thread(self._hash.hash, password)

    async def verify(self, password: str, stored: str | None) -> tuple[bool, str | None]:
        """Whether ``password`` matches ``stored``, and a new hash when the stored
        one uses older parameters. ``stored=None`` (unknown user) and unusable
        stored values fail, after the same work as a real check."""
        usable = stored is not None and stored.startswith(_ARGON2ID_PREFIX)
        target = stored if usable and stored is not None else self._dummy
        async with self._slot():
            try:
                ok, updated = await asyncio.to_thread(
                    self._hash.verify_and_update, password, target
                )
            except PwdlibError:
                # A damaged stored hash: fail the same way, after the same work.
                log.warning("stored_password_hash_unreadable")
                await asyncio.to_thread(self._hash.verify, password, self._dummy)
                return False, None
        if not usable:
            return False, None
        return ok, updated


def _busy() -> UnavailableError:
    log.warning("password_hashing_saturated")
    return UnavailableError("busy", headers={"Retry-After": str(BUSY_RETRY_AFTER_S)})
