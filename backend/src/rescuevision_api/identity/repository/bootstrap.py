"""Owner-only queries for OD-42. No application role needs these grants."""

from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.identity.repository.admin import INVITED_HASH

# Serialize concurrent invitations on the unique citext address. PostgreSQL
# rechecks the condition under the row lock, including after an acceptance.
_INVITE = text("""
    INSERT INTO public.users (email, full_name, role_code, status, password_hash)
    VALUES (:email, :name, 'PLATFORM_ADMIN', 'INVITED', :placeholder)
    ON CONFLICT (email) DO UPDATE
        SET status = 'INVITED', password_hash = EXCLUDED.password_hash
        WHERE users.role_code = 'PLATFORM_ADMIN' AND users.deleted_at IS NULL
          AND NOT platform.is_password_hash(users.password_hash)
    RETURNING id
""")
_REVOKE = text("""
    DELETE FROM platform.user_action_tokens
    WHERE user_id = :id AND purpose = 'INVITE' AND consumed_at IS NULL
""")
_ISSUE = text("""
    INSERT INTO platform.user_action_tokens (user_id, purpose, token_hash, expires_at)
    VALUES (:id, 'INVITE', :digest, now() + interval '72 hours')
    RETURNING id
""")


async def invite(session: AsyncSession, email: str, name: str) -> UUID | None:
    params = {"email": email, "name": name, "placeholder": INVITED_HASH}
    return cast("UUID | None", await session.scalar(_INVITE, params))


async def replace_token(session: AsyncSession, user_id: UUID, digest: str) -> UUID:
    await session.execute(_REVOKE, {"id": user_id})
    result = await session.execute(_ISSUE, {"id": user_id, "digest": digest})
    return cast("UUID", result.scalar_one())
