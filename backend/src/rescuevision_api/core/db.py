"""Database engines, one per login role (B8).

No login may be a superuser, have BYPASSRLS, or own (or be able to act as the
owner of) an application table: RLS would not apply to it. Every new connection
is checked and refused if it is, so a wrong secret fails loudly instead of
silently turning Row-Level Security off. The unit of work that sets the RLS
identity, and the identity guard, come in step 2.1
(docs/backend-plan/02-structure-and-core.md).
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import Any

from sqlalchemy import event, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from rescuevision_api.core.settings import Settings


class DatabaseUnavailableError(RuntimeError):
    """The database did not answer in time. Carries no connection details."""


class PrivilegedLoginError(RuntimeError):
    """The login bypasses Row-Level Security; the application must never use it (B8)."""


# True when the current login would bypass RLS: superuser, BYPASSRLS, or a member of
# a role that owns an application table (an owner is not subject to its own policies).
_BYPASSES_RLS = """
SELECT r.rolsuper OR r.rolbypassrls OR EXISTS (
         SELECT 1 FROM pg_class c
         WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p')
           AND pg_has_role(current_user, c.relowner, 'MEMBER'))
FROM pg_roles r WHERE r.rolname = current_user
"""


def _refuse_privileged_login(dbapi_connection: Any, _connection_record: Any) -> None:
    cursor = dbapi_connection.cursor()
    try:
        cursor.execute(_BYPASSES_RLS)
        row = cursor.fetchone()
    finally:
        cursor.close()
    if row is None or row[0]:
        msg = "refusing a database login that bypasses Row-Level Security"
        raise PrivilegedLoginError(msg)


@dataclass(frozen=True, slots=True)
class Engines:
    app: AsyncEngine
    citizen: AsyncEngine
    worker: AsyncEngine

    async def dispose(self) -> None:
        await asyncio.gather(self.app.dispose(), self.citizen.dispose(), self.worker.dispose())


def _engine(url: str, connect_timeout_s: float) -> AsyncEngine:
    engine = create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_timeout=connect_timeout_s,
        connect_args={"timeout": connect_timeout_s},
        hide_parameters=True,
    )
    event.listen(engine.sync_engine, "connect", _refuse_privileged_login)
    return engine


def create_engines(settings: Settings) -> Engines:
    """Engines connect lazily, so creating them never blocks startup on the database."""
    timeout = settings.readiness_timeout_s
    return Engines(
        app=_engine(settings.database_url_app.get_secret_value(), timeout),
        citizen=_engine(settings.database_url_citizen.get_secret_value(), timeout),
        worker=_engine(settings.database_url_worker.get_secret_value(), timeout),
    )


async def ping(engine: AsyncEngine, timeout_s: float) -> None:
    """Run ``SELECT 1`` or raise ``DatabaseUnavailableError``."""
    try:
        async with asyncio.timeout(timeout_s), engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except (SQLAlchemyError, OSError, TimeoutError, PrivilegedLoginError) as err:
        raise DatabaseUnavailableError from err
