"""Single-use SMS proofs and isolated citizen bearer sessions."""

import asyncio
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Protocol
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.citizens import repository as repo
from rescuevision_api.citizens import schemas as m
from rescuevision_api.core import tokens
from rescuevision_api.core.errors import (
    ForbiddenError,
    RateLimitedError,
    UnauthenticatedError,
    UnavailableError,
)
from rescuevision_api.core.uow import Database


class SmsSender(Protocol):
    async def send_code(self, phone: str, code: str, language: m.Language) -> None: ...


@dataclass(frozen=True, slots=True)
class Actor:
    citizen: UUID
    session: UUID


@dataclass(frozen=True, slots=True)
class Citizens:
    db: Database
    proofs: tokens.TokenHasher
    credentials: tokens.TokenHasher
    sms: SmsSender | None

    def _proof(self, identifier: UUID, phone: str, code: str) -> bytes:
        return bytes.fromhex(self.proofs.hash(f"{identifier}.{phone}.{code}"))

    async def send(self, body: m.Send, address: str) -> m.Challenge:
        if self.sms is None:
            raise UnavailableError("otp_unavailable")
        identifier = uuid4()
        code = f"{secrets.randbelow(1_000_000):06d}"
        proof = self._proof(identifier, body.phone, code)
        async with self.db.citizen_login() as session:
            if not await repo.issue(session, body, identifier, address, proof):
                raise RateLimitedError(900)
        try:
            async with asyncio.timeout(5):
                await self.sms.send_code(body.phone, code, body.preferred_language)
        except (TimeoutError, OSError):
            raise UnavailableError("otp_unavailable") from None
        return m.Challenge(challenge_id=identifier)

    async def verify(self, body: m.Verify) -> m.Session:
        proof = self._proof(body.challenge_id, body.phone, body.code)
        secret = tokens.new_secret()
        async with self.db.citizen_login() as session:
            result = await repo.verify(session, body, proof, self.credentials.hash(secret))
        # Failures are raised after commit so the attempt counter cannot roll back.
        if result.outcome == "registration_required":
            raise ForbiddenError("citizen_registration_owner_required")
        if result.outcome == "blocked":
            raise ForbiddenError("citizen_blocked")
        if result.outcome != "ok" or not result.session_id or not result.valid_until:
            raise UnauthenticatedError("invalid_token")
        return m.Session(
            access_token=tokens.compose(result.session_id, secret), expires_at=result.valid_until
        )

    async def authenticate(self, header: str | None) -> Actor:
        scheme, _, value = (header or "").partition(" ")
        presented = tokens.parse(value)
        if scheme.lower() != "bearer" or not presented:
            raise UnauthenticatedError
        async with self.db.citizen_login() as session:
            identifier = await repo.resolve(
                session, presented.row_id, self.credentials.hash(presented.secret)
            )
        if not identifier:
            raise UnauthenticatedError
        return Actor(identifier, presented.row_id)

    @asynccontextmanager
    async def unit(self, actor: Actor) -> AsyncIterator[tuple[AsyncSession, m.Profile]]:
        async with self.db.as_citizen(actor.citizen) as session:
            profile = await repo.profile(session, actor.session)
            if not profile:
                raise UnauthenticatedError
            yield session, profile

    async def profile(self, actor: Actor) -> m.Profile:
        async with self.unit(actor) as (_, profile):
            return profile

    async def update(self, actor: Actor, body: m.Preference) -> m.Profile:
        async with self.unit(actor) as (session, _):
            return await repo.set_language(session, body.preferred_language)

    async def logout(self, actor: Actor) -> m.LoggedOut:
        async with self.unit(actor) as (session, _):
            await repo.logout(session, actor.session)
        return m.LoggedOut()
