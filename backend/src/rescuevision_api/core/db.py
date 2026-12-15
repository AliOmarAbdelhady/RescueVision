"""Database engines, one per login role (B8).

None of the logins owns tables or has BYPASSRLS. The unit of work that sets the
RLS identity, and the identity guard, come in step 2.1
(docs/backend-plan/02-structure-and-core.md).
"""

from __future__ import annotations

import asyncio
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from rescuevision_api.core.settings import Settings


class DatabaseUnavailableError(RuntimeError):
    """The database did not answer in time. Carries no connection details."""


@dataclass(frozen=True, slots=True)
class Engines:
    app: AsyncEngine
    citizen: AsyncEngine
    worker: AsyncEngine

    async def dispose(self) -> None:
        await asyncio.gather(self.app.dispose(), self.citizen.dispose(), self.worker.dispose())


def _engine(url: str, connect_timeout_s: float) -> AsyncEngine:
    return create_async_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_timeout=connect_timeout_s,
        connect_args={"timeout": connect_timeout_s},
        hide_parameters=True,
    )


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
    except (SQLAlchemyError, OSError, TimeoutError) as err:
        raise DatabaseUnavailableError from err
