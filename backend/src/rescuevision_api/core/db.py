"""Database engines, one per login role (B8).

No login may be a superuser, have BYPASSRLS, or own (or be able to act as the
owner of) an application table: RLS would not apply to it. Every new connection
is checked and refused if it is, so a wrong secret fails loudly instead of
silently turning Row-Level Security off. The unit of work that sets the RLS
identity, and the identity guard, are in ``core/uow.py``.
"""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any

import asyncpg
from sqlalchemy import event, make_url, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from rescuevision_api.core.settings import Settings


class DatabaseUnavailableError(RuntimeError):
    """The database did not answer in time. Carries no connection details."""


class PrivilegedLoginError(RuntimeError):
    """The login bypasses Row-Level Security; the application must never use it (B8)."""


# True when the login could bypass RLS. Both the login (session_user) and the
# role it starts as (current_user, which ALTER ROLE ... SET role can change) are
# checked, through every role either is a member of: a superuser or BYPASSRLS
# role anywhere in the chain, or the owner of any table in any non-system
# schema (an owner is not subject to its own table's policies).
_BYPASSES_RLS = r"""
SELECT EXISTS (
         SELECT 1 FROM pg_roles r
         WHERE (r.rolsuper OR r.rolbypassrls)
           AND (pg_has_role(session_user, r.oid, 'MEMBER')
                OR pg_has_role(current_user, r.oid, 'MEMBER')))
    OR EXISTS (
         SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE c.relkind IN ('r', 'p')
           AND n.nspname <> 'information_schema' AND n.nspname NOT LIKE 'pg\_%'
           AND (pg_has_role(session_user, c.relowner, 'MEMBER')
                OR pg_has_role(current_user, c.relowner, 'MEMBER')))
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


def _engine(
    url: str, connect_timeout_s: float, statement_timeout_ms: int, idle_in_transaction_ms: int
) -> AsyncEngine:
    engine = create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_timeout=connect_timeout_s,
        connect_args={
            "timeout": connect_timeout_s,
            "server_settings": {
                "statement_timeout": str(statement_timeout_ms),
                "idle_in_transaction_session_timeout": str(idle_in_transaction_ms),
                "application_name": "rescuevision-api",
            },
        },
        hide_parameters=True,
    )
    event.listen(engine.sync_engine, "connect", _refuse_privileged_login)
    return engine


def create_engines(settings: Settings) -> Engines:
    """Engines connect lazily, so creating them never blocks startup on the database."""
    timeout = settings.readiness_timeout_s
    idle = settings.db_idle_in_transaction_timeout_ms
    api = settings.db_statement_timeout_ms
    return Engines(
        app=_engine(settings.database_url_app.get_secret_value(), timeout, api, idle),
        citizen=_engine(settings.database_url_citizen.get_secret_value(), timeout, api, idle),
        worker=_engine(
            settings.database_url_worker.get_secret_value(),
            timeout,
            settings.db_worker_statement_timeout_ms,
            idle,
        ),
    )


async def ping(engine: AsyncEngine, timeout_s: float) -> None:
    """Run ``SELECT 1`` or raise ``DatabaseUnavailableError``."""
    try:
        async with asyncio.timeout(timeout_s), engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
    except (SQLAlchemyError, OSError, TimeoutError, PrivilegedLoginError) as err:
        raise DatabaseUnavailableError from err


async def ping_all(engines: Sequence[AsyncEngine], timeout_s: float) -> None:
    """Ping every engine at once; raise ``DatabaseUnavailableError`` if any fails
    (the original error, not an ``ExceptionGroup`` the readiness probe would miss)."""
    results = await asyncio.gather(*(ping(e, timeout_s) for e in engines), return_exceptions=True)
    for result in results:
        if isinstance(result, BaseException):
            raise result


async def open_listener(url: str, timeout_s: float) -> asyncpg.Connection:
    """A plain asyncpg connection for ``LISTEN`` only (step 2.7), outside the
    pools and the identity guard. It runs nothing but the privileged-login check
    and ``LISTEN``, and is refused like a pooled one if the login bypasses RLS."""
    dsn = make_url(url).set(drivername="postgresql").render_as_string(hide_password=False)
    conn = await asyncpg.connect(
        dsn, timeout=timeout_s, server_settings={"application_name": "rescuevision-api-listen"}
    )
    try:
        bypasses = await conn.fetchval(_BYPASSES_RLS)
    except BaseException:
        await conn.close()
        raise
    if bypasses is not False:
        await conn.close()
        msg = "refusing a database login that bypasses Row-Level Security"
        raise PrivilegedLoginError(msg)
    return conn
