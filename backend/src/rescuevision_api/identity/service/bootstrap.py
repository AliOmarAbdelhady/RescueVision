"""First platform administrator invitation, outside the API process (OD-42)."""

from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool

from rescuevision_api.core import tokens
from rescuevision_api.core.settings import ConsoleOrigin, Dsn, Key
from rescuevision_api.identity.repository import bootstrap, write_security_audit


class OwnerSettings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RV_", hide_input_in_errors=True)
    admin_database_url: Dsn
    session_token_pepper: Key
    console_origin: ConsoleOrigin


class InvitationRefusedError(Exception):
    """The account is ineligible for owner bootstrap."""


async def invite_admin(settings: OwnerSettings, email: str, name: str) -> str:
    engine = create_async_engine(
        settings.admin_database_url.get_secret_value(),
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"command_timeout": 15, "timeout": 10},
    )
    secret = tokens.new_secret()
    digest = tokens.TokenHasher(settings.session_token_pepper).hash(secret)
    try:
        async with AsyncSession(engine) as session, session.begin():
            user_id = await bootstrap.invite(session, email, name)
            if user_id is None:
                raise InvitationRefusedError
            token_id = await bootstrap.replace_token(session, user_id, digest)
            await write_security_audit(session, "INVITATION_SENT", user_id, None)
    finally:
        await engine.dispose()
    return f"{settings.console_origin}/accept-invitation#token={tokens.compose(token_id, secret)}"
