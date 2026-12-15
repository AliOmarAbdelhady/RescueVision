"""The pre-identity OTP calls and operations under the citizen's own identity."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.citizens import schemas as m


@dataclass(frozen=True, slots=True)
class Verification:
    outcome: str
    session_id: UUID | None
    valid_until: datetime | None


async def issue(
    session: AsyncSession, body: m.Send, identifier: UUID, address: str, proof: bytes
) -> bool:
    return (
        await session.scalar(
            text("""
        SELECT platform.issue_citizen_otp(:id,:phone,CAST(:ip AS inet),:proof)
    """),
            {"id": identifier, "phone": body.phone, "ip": address, "proof": proof},
        )
        is True
    )


async def verify(
    session: AsyncSession, body: m.Verify, proof: bytes, token_hash: str
) -> Verification:
    row = (
        await session.execute(
            text("""
        SELECT * FROM platform.verify_citizen_otp(:id,:phone,:proof,:token)
    """),
            {"id": body.challenge_id, "phone": body.phone, "proof": proof, "token": token_hash},
        )
    ).one()
    return Verification(row.outcome, row.session_id, row.valid_until)


async def resolve(session: AsyncSession, identifier: UUID, token_hash: str) -> UUID | None:
    citizen: UUID | None = await session.scalar(
        text("""
        SELECT platform.resolve_citizen_session(:id,:token)
    """),
        {"id": identifier, "token": token_hash},
    )
    return citizen


async def profile(session: AsyncSession, identifier: UUID) -> m.Profile | None:
    row = (
        (
            await session.execute(
                text("""
        SELECT c.preferred_language,c.phone_verified_at
        FROM citizens c JOIN platform.citizen_sessions s ON s.citizen_id=c.id
        WHERE s.id=:id AND s.revoked_at IS NULL AND s.expires_at>now()
          AND NOT c.is_blocked AND c.id=app.current_citizen_id()
    """),
                {"id": identifier},
            )
        )
        .mappings()
        .one_or_none()
    )
    return m.Profile.model_validate(row) if row else None


async def set_language(session: AsyncSession, language: m.Language) -> m.Profile:
    row = (
        (
            await session.execute(
                text("""
        UPDATE citizens SET preferred_language=:language
        WHERE id=app.current_citizen_id() AND NOT is_blocked
        RETURNING preferred_language,phone_verified_at
    """),
                {"language": language},
            )
        )
        .mappings()
        .one()
    )
    return m.Profile.model_validate(row)


async def logout(session: AsyncSession, identifier: UUID) -> None:
    await session.execute(
        text("""
        UPDATE platform.citizen_sessions SET revoked_at=now() WHERE id=:id
    """),
        {"id": identifier},
    )
