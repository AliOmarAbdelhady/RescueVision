"""Units of work and the RLS identity (B1, B8; docs/backend-plan/02, "Database
session and RLS identity").

A unit of work is one ``AsyncSession`` in one transaction whose first statement
sets the Row-Level Security identity (``app.set_session_user`` or
``app.set_session_citizen``, both transaction-local). It commits on a normal
exit and rolls back on any exception.

The identity guard is the API side of OD-08: on the staff and citizen engines,
a statement on a connection whose identity is not set is refused before it
reaches the database, unless it is one of a short list of exact pre-identity
calls (sign-in runs before anyone is known). The mark is removed on commit,
on rollback and when the connection goes back to the pool, so it can never
outlive its transaction.
"""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any, Final, Literal

from sqlalchemy import TextClause, event, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from rescuevision_api.core.db import Engines

IDENTITY_KEY: Final = "rv_identity"

Kind = Literal["user", "citizen"]


class IdentityNotSetError(RuntimeError):
    """A statement was about to run on the staff or citizen login with no RLS identity."""


@dataclass(frozen=True, slots=True)
class Identity:
    kind: Kind
    subject: uuid.UUID


# Calls allowed before an identity is set: the identity setters themselves and
# the sign-in functions, which find the user. Each must be the whole statement
# (one call whose arguments are only bind parameters), so a statement that
# merely mentions one of these names is still refused.
PRE_IDENTITY_FUNCTIONS: Final = frozenset(
    {
        "app.set_session_user",
        "app.set_session_citizen",
        "app.get_login",
        "platform.login_state",
        "platform.record_login_result",
        "platform.create_session",
        "platform.resolve_session",
        "platform.rotate_session",
        "platform.accept_invitation",
        "platform.reset_password",
        "platform.write_security_audit",
        # A password reset or MFA challenge is requested before sign-in; the
        # function itself refuses an invitation without a manager's identity.
        "platform.issue_action_token",
    }
)
_SETTERS: Final = frozenset({"app.set_session_user", "app.set_session_citizen"})
# A bind parameter, bare or cast (``$1::uuid`` as the asyncpg dialect renders
# it, or ``CAST($1 AS citext)`` as written in a query). Nothing else.
_TYPE = r"[a-z_][a-z0-9_]*(?:\s+(?:with|without)\s+time\s+zone)?(?:\[\])?"
_PARAM = rf"(?:\$\d+(?:::{_TYPE})?|CAST\(\s*\$\d+\s+AS\s+{_TYPE}\s*\))"
_CALL: Final = re.compile(
    rf"""\A\s*SELECT\s+(?:\*\s+FROM\s+)?
        (?P<name>[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)
        \s*\(\s*(?:{_PARAM}(?:\s*,\s*{_PARAM})*)?\s*\)
        (?:\s+AS\s+[a-z_][a-z0-9_]*)?\s*\Z""",
    re.IGNORECASE | re.VERBOSE,
)
_SET_USER: Final = text("SELECT app.set_session_user(:subject)")
_SET_CITIZEN: Final = text("SELECT app.set_session_citizen(:subject)")
# The readiness probe.
_PROBE: Final = re.compile(r"\A\s*SELECT\s+1\s*\Z", re.IGNORECASE)


def _called_function(statement: str) -> str | None:
    match = _CALL.match(statement)
    return match.group("name").lower() if match else None


def _guard(
    conn: Connection,
    _cursor: Any,
    statement: str,
    _parameters: Any,
    _context: Any,
    _executemany: bool,
) -> None:
    identity = conn.info.get(IDENTITY_KEY)
    function = _called_function(statement)
    if isinstance(identity, Identity):
        # The identity is fixed for the whole transaction: it is never switched.
        if function in _SETTERS:
            msg = "the RLS identity is already set for this transaction"
            raise IdentityNotSetError(msg)
        return
    if function in PRE_IDENTITY_FUNCTIONS or _PROBE.match(statement):
        return
    msg = "refusing a statement with no RLS identity set (OD-08)"
    raise IdentityNotSetError(msg)


def _forget_identity(conn: Connection, *_args: Any) -> None:
    conn.info.pop(IDENTITY_KEY, None)


def _forget_identity_on_checkin(_dbapi_connection: Any, record: Any) -> None:
    record.info.pop(IDENTITY_KEY, None)


def install_identity_guard(engine: AsyncEngine) -> None:
    """Refuse statements without an identity on ``engine``; forget the identity
    at the end of every transaction and on check-in."""
    sync = engine.sync_engine
    event.listen(sync, "before_cursor_execute", _guard)
    event.listen(sync, "commit", _forget_identity)
    event.listen(sync, "rollback", _forget_identity)
    event.listen(sync.pool, "checkin", _forget_identity_on_checkin)


class Database:
    """The three engines with their session factories and units of work."""

    def __init__(self, engines: Engines) -> None:
        self.engines = engines
        install_identity_guard(engines.app)
        install_identity_guard(engines.citizen)
        self._staff = async_sessionmaker(engines.app, expire_on_commit=False, autoflush=False)
        self._citizen = async_sessionmaker(engines.citizen, expire_on_commit=False, autoflush=False)
        self._worker = async_sessionmaker(engines.worker, expire_on_commit=False, autoflush=False)

    @asynccontextmanager
    async def as_user(self, user_id: uuid.UUID) -> AsyncIterator[AsyncSession]:
        """A staff unit of work: RLS sees what ``user_id`` may see, nothing more."""
        async with self._unit(self._staff, _SET_USER, user_id, "user") as session:
            yield session

    @asynccontextmanager
    async def as_citizen(self, citizen_id: uuid.UUID) -> AsyncIterator[AsyncSession]:
        """A citizen-channel unit of work."""
        async with self._unit(self._citizen, _SET_CITIZEN, citizen_id, "citizen") as session:
            yield session

    @asynccontextmanager
    async def pre_identity(self) -> AsyncIterator[AsyncSession]:
        """A staff-login transaction for sign-in, before the user is known. The
        guard lets only the pre-identity calls through."""
        async with self._staff() as session, session.begin():
            yield session

    @asynccontextmanager
    async def as_worker(self) -> AsyncIterator[AsyncSession]:
        """A worker unit of work. The worker login has its own narrow policies."""
        async with self._worker() as session, session.begin():
            yield session

    @staticmethod
    @asynccontextmanager
    async def _unit(
        factory: async_sessionmaker[AsyncSession],
        setter: TextClause,
        subject: uuid.UUID,
        kind: Kind,
    ) -> AsyncIterator[AsyncSession]:
        if not isinstance(subject, uuid.UUID):
            msg = "the RLS identity must be a UUID"
            raise TypeError(msg)
        async with factory() as session, session.begin():
            conn = await session.connection()
            await conn.execute(setter, {"subject": subject})
            conn.info[IDENTITY_KEY] = Identity(kind, subject)
            yield session
