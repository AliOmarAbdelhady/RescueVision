"""Narrow database calls for enrollment and one-use proof consumption."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def enabled(session: AsyncSession, user: UUID) -> bool:
    return bool(await session.scalar(text("SELECT platform.mfa_enabled(:id)"), {"id": user}))


async def setup(session: AsyncSession, identifier: UUID, seed: bytes | None) -> bytes | None:
    result: bytes | None = await session.scalar(
        text("SELECT platform.mfa_setup(:id,:seed)"), {"id": identifier, "seed": seed}
    )
    return result


async def enable(session: AsyncSession, identifier: UUID, step: int, codes: list[str]) -> bool:
    return bool(
        await session.scalar(
            text("SELECT platform.mfa_enable(:id,:step,:codes)"),
            {"id": identifier, "step": step, "codes": codes},
        )
    )


async def consume(
    session: AsyncSession, identifier: UUID, digest: str
) -> tuple[UUID, bytes] | None:
    row = (
        await session.execute(
            text("SELECT * FROM platform.mfa_open(:id,:digest)"),
            {"id": identifier, "digest": digest},
        )
    ).one_or_none()
    return (row.actor, row.seed) if row else None


async def advance(
    session: AsyncSession, identifier: UUID, digest: str, step: int | None, code: str | None
) -> bool:
    return bool(
        await session.scalar(
            text("SELECT platform.mfa_advance(:id,:digest,:step,:code)"),
            {"id": identifier, "digest": digest, "step": step, "code": code},
        )
    )
