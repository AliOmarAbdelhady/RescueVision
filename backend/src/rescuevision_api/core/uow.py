"""Units of work and the RLS identity (B1, B8; docs/BACKEND.md, "How one request flows").

A unit of work is one ``AsyncSession`` in one transaction whose first statement
sets the Row-Level Security identity (``app.set_session_user`` or
``app.set_session_citizen``, both transaction-local). It commits on a normal
exit and rolls back on any exception.

The identity guard is the API side of OD-08: on the staff and citizen engines,
a statement on a connection whose identity is not set is refused before it
reaches the database, unless it is one of a short list of exact pre-identity
calls for that engine (sign-in runs before anyone is known). Once set, the
identity cannot be switched and session settings cannot be changed, so nothing
can outlive the transaction on a pooled connection. The mark is removed on
commit, on rollback, when the connection goes back to the pool and when it is
invalidated. Pre-identity calls must be written as ``text("SELECT * FROM
schema.fn(:a, :b)")``: the guard recognises only that shape.
"""

from __future__ import annotations

import re
import uuid
import weakref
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


# Staff calls allowed before an identity is set: the sign-in functions, which
# find the user. Each must be the whole statement (one call whose arguments are
# only bind parameters), so a statement that merely mentions a name is refused.
# The identity setters are not here: only ``Database._unit`` may call one, once.
STAFF_PRE_IDENTITY_FUNCTIONS: Final = frozenset(
    {
        "app.get_login",
        "platform.login_state",
        "platform.mfa_enabled",
        "platform.mfa_open",
        "platform.mfa_advance",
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
        # A utility operator signs its requests and has no user (OD-37).
        "platform.apply_utility_power_states",
    }
)
# Ordinary citizen transactions cannot call a function before setting identity.
# The dedicated OTP transaction additionally permits exactly these three calls.
_CITIZEN_LOGIN: Final = frozenset(
    {
        "platform.issue_citizen_otp",
        "platform.verify_citizen_otp",
        "platform.resolve_citizen_session",
    }
)
CITIZEN_PRE_IDENTITY_FUNCTIONS: Final[frozenset[str]] = frozenset()

_SETTER_OF: Final[dict[Kind, str]] = {
    "user": "app.set_session_user",
    "citizen": "app.set_session_citizen",
}
# Set by ``Database._unit`` around its one setter call, then removed.
SETTING_KEY: Final = "rv_setting_identity"
# A bind parameter, bare or cast (``$1::uuid`` as the asyncpg dialect renders
# it, or ``CAST($1 AS citext)`` as written in a query). Nothing else.
_TYPE = r"[a-z_][a-z0-9_]*(?:\s+(?:with|without)\s+time\s+zone)?(?:\[\])?"
_PARAM = rf"(?:\$\d+(?:::{_TYPE})?|CAST\(\s*\$\d+\s+AS\s+{_TYPE}\s*\))"
_CALL: Final = re.compile(
    rf"""\A\s*SELECT\s+(?:\*\s+FROM\s+)?
        (?P<name>[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*)
        \s*\(\s*(?:{_PARAM}(?:\s*,\s*{_PARAM})*)?\s*\)
        (?:\s+AS\s+[a-z_][a-z0-9_]*)?\s*\Z""",
    re.IGNORECASE | re.VERBOSE | re.ASCII,
)
_SET_USER: Final = text("SELECT app.set_session_user(:subject)")
_SET_CITIZEN: Final = text("SELECT app.set_session_citizen(:subject)")
# The readiness probe.
_PROBE: Final = re.compile(r"\A\s*SELECT\s+1\s*\Z", re.IGNORECASE | re.ASCII)

# Once the identity is set, a unit runs data statements only, and none that can
# change the identity or other session state behind SQLAlchemy's back:
#
# - it must start with a data keyword (or a savepoint command, for
#   ``begin_nested``), so DDL, cursors, GRANT, SET, PREPARE, DO, COPY,
#   transaction control and every other command are refused as a class;
# - it may not call a function that writes settings, runs SQL from a string
#   (the XML query helpers), or takes a lock that outlives the transaction;
# - it may not create a table with ``SELECT ... INTO``;
# - it may not contain comments or Unicode-escaped names that could hide any
#   of these.
#
# This is a guard against mistakes in our own SQL (every value is a bound
# parameter, so a request cannot write SQL); RLS stays the database wall.
_HIDING: Final = re.compile(r"""--|/\*|\bu&["']""", re.IGNORECASE | re.ASCII)
_DATA_STATEMENT: Final = re.compile(
    r"\A[\s(]*(?:select|insert|update|delete|with|values|show|savepoint|release|rollback\s+to)\b",
    re.IGNORECASE | re.ASCII,
)
_SESSION_STATE: Final = re.compile(
    # Calls (a name followed by "(") that write settings, run SQL handed to them
    # as text (and so could call the setters themselves), or outlive the
    # transaction. Routing calls pgRouting only inside a database function
    # whose edge query is fixed (step 5.5), never with SQL text from here.
    r"""\b(?:set_session_user|set_session_citizen|set_config
        |query_to_xml\w*|cursor_to_xml\w*|ts_stat|ts_rewrite|_?pgr_\w+
        |pg_advisory_lock\w*|pg_try_advisory_lock\w*|pg_advisory_unlock\w*
        |lo_\w+|loread|lowrite|dblink\w*)\s*\(""",
    re.IGNORECASE | re.VERBOSE | re.ASCII,
)
# ``SELECT ... INTO`` creates a table (``INTO pg_temp.x`` needs no TEMP
# keyword), so the only INTO a unit may contain is INSERT INTO.
_INSERT_INTO: Final = re.compile(r"\binsert\s+into\b", re.IGNORECASE | re.ASCII)
_INTO: Final = re.compile(r"\binto\b", re.IGNORECASE | re.ASCII)


def _called_function(statement: str) -> str | None:
    match = _CALL.match(statement)
    return match.group("name").lower() if match else None


def _changes_session_state(statement: str) -> bool:
    # A double quote cannot split a name in PostgreSQL, so dropping quotes
    # lets ``"app"."set_session_user"`` match like the bare spelling.
    unquoted = statement.replace('"', "")
    return bool(
        _HIDING.search(statement)
        or not _DATA_STATEMENT.match(unquoted)
        or _SESSION_STATE.search(unquoted)
        or _INTO.search(_INSERT_INTO.sub("", unquoted))
    )


def _make_guard(allowed: frozenset[str]) -> Any:
    def _guard(
        conn: Connection,
        _cursor: Any,
        statement: str,
        _parameters: Any,
        _context: Any,
        executemany: bool,
    ) -> None:
        identity = conn.info.get(IDENTITY_KEY)
        if isinstance(identity, Identity):
            # The identity is fixed for the whole transaction: never switched.
            if _changes_session_state(statement):
                msg = "refusing a statement that could change the RLS identity or session state"
                raise IdentityNotSetError(msg)
            return
        if not executemany and not _HIDING.search(statement):
            function = _called_function(statement)
            setting = conn.info.get(SETTING_KEY)
            if setting is not None and function == _SETTER_OF.get(setting):
                return
            if setting == "citizen_login" and function in _CITIZEN_LOGIN and not allowed:
                return
            if function in allowed or _PROBE.match(statement):
                return
        msg = "refusing a statement with no RLS identity set (OD-08)"
        raise IdentityNotSetError(msg)

    return _guard


def _forget_identity(conn: Connection, *_args: Any) -> None:
    # An invalidated or closed connection has no info to clean, and touching it
    # would raise over the real error (cancellation, a dropped connection);
    # the pool's invalidate listener below clears the record instead.
    if conn.invalidated or conn.closed:
        return
    conn.info.pop(IDENTITY_KEY, None)
    conn.info.pop(SETTING_KEY, None)


def _forget_identity_on_record(_dbapi_connection: Any, record: Any, *_args: Any) -> None:
    record.info.pop(IDENTITY_KEY, None)
    record.info.pop(SETTING_KEY, None)


_GUARDED: Final[weakref.WeakSet[Any]] = weakref.WeakSet()


def install_identity_guard(engine: AsyncEngine, allowed: frozenset[str]) -> None:
    """Refuse statements without an identity on ``engine`` (only ``allowed``
    pre-identity calls pass); forget the identity at the end of every
    transaction, on check-in and when a connection is invalidated. Installing
    twice on one engine is a no-op."""
    sync = engine.sync_engine
    if sync in _GUARDED:
        return
    _GUARDED.add(sync)
    event.listen(sync, "before_cursor_execute", _make_guard(allowed))
    event.listen(sync, "commit", _forget_identity)
    event.listen(sync, "rollback", _forget_identity)
    for pool_event in ("checkin", "invalidate", "soft_invalidate"):
        event.listen(sync.pool, pool_event, _forget_identity_on_record)


class Database:
    """The three engines with their session factories and units of work."""

    def __init__(self, engines: Engines) -> None:
        self.engines = engines
        install_identity_guard(engines.app, STAFF_PRE_IDENTITY_FUNCTIONS)
        install_identity_guard(engines.citizen, CITIZEN_PRE_IDENTITY_FUNCTIONS)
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
    async def citizen_login(self) -> AsyncIterator[AsyncSession]:
        """Only the citizen login functions, never general data statements."""
        async with self._citizen() as session, session.begin():
            conn = await session.connection()
            conn.info[SETTING_KEY] = "citizen_login"
            try:
                yield session
            finally:
                if not conn.invalidated and not conn.closed:
                    conn.info.pop(SETTING_KEY, None)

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
            # Allow exactly this one setter call, then mark the identity.
            conn.info[SETTING_KEY] = kind
            try:
                await conn.execute(setter, {"subject": subject})
            finally:
                # As in ``_forget_identity``: an invalidated connection must not
                # be touched, or its error would hide the real one.
                if not conn.invalidated and not conn.closed:
                    conn.info.pop(SETTING_KEY, None)
            conn.info[IDENTITY_KEY] = Identity(kind, subject)
            yield session
