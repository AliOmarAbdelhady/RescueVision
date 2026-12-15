"""Device tokens are unique across accounts. Never transfer an existing token."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.identity.device_models import DeviceInput


async def register(session: AsyncSession, body: DeviceInput) -> tuple[UUID, bool] | None:
    row = (
        await session.execute(
            text("""
        INSERT INTO user_devices(user_id,platform,push_token)
        VALUES (app.current_user_id(),CAST(:platform AS device_platform),:token)
        ON CONFLICT (push_token) DO NOTHING RETURNING id
    """),
            {"platform": body.platform, "token": body.push_token},
        )
    ).scalar_one_or_none()
    if row:
        return row, True
    existing = await session.scalar(
        text("""
        UPDATE user_devices SET last_seen_at=now(),platform=CAST(:platform AS device_platform)
        WHERE user_id=app.current_user_id() AND push_token=:token RETURNING id
    """),
        {"platform": body.platform, "token": body.push_token},
    )
    return (existing, False) if existing else None


async def remove(session: AsyncSession, device: UUID) -> bool:
    deleted = await session.scalar(
        text("""
        DELETE FROM user_devices WHERE id=:id AND user_id=app.current_user_id() RETURNING id
    """),
        {"id": device},
    )
    return deleted is not None
