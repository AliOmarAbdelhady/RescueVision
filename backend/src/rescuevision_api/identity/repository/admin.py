"""Queries for agency and user administration and the audit log (step 3.1); never commits.

Every query runs as the signed-in user, so RLS decides what each one sees and
may change; the service checks the same rules first only to answer with the
right status. Suspension and reactivation go through the MIG-20 functions,
which change the status, the sessions, the tokens and the lockout at once.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final, cast
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Enum,
    FetchedValue,
    MetaData,
    Select,
    Table,
    Text,
    Uuid,
    exists,
    func,
    insert,
    select,
    text,
    update,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.types import UserDefinedType

from rescuevision_api.core.pagination import Keyset, Position

# A password hash nobody can match: invited users have no password until they
# accept (app.get_login hands it to the verifier, which refuses anything that
# is not Argon2id after the same work as a real check).
INVITED_HASH: Final = "!invited"

_UNIQUE: Final = "23505"
_FOREIGN_KEY: Final = "23503"
_CHECK: Final = "23514"
_NOT_ALLOWED: Final = "42501"
_WRONG_STATE: Final = "55000"
_INVALID_ARGUMENT: Final = "22023"


class _Geometry(UserDefinedType[Any]):
    """PostGIS geometry, only ever written from GeoJSON and read back as GeoJSON."""

    cache_ok = True

    def get_col_spec(self, **_kw: Any) -> str:
        return "geometry"


_meta = MetaData()
AGENCY_TYPES: Final = ("GOVERNMENT", "POLICE", "EMS", "FIRE")
USER_STATUSES: Final = ("INVITED", "ACTIVE", "SUSPENDED")

agencies = Table(
    "agencies",
    _meta,
    Column("id", Uuid, primary_key=True, nullable=False, server_default=FetchedValue()),
    Column("name", Text, nullable=False),
    Column("agency_type", Enum(*AGENCY_TYPES, name="agency_type"), nullable=False),
    Column("parent_agency_id", Uuid),
    Column("jurisdiction", _Geometry()),
    Column("phone", Text),
    Column("is_active", Boolean, nullable=False),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

users = Table(
    "users",
    _meta,
    Column("id", Uuid, primary_key=True, nullable=False, server_default=FetchedValue()),
    Column("agency_id", Uuid),
    Column("role_code", Text, nullable=False),
    Column("full_name", Text, nullable=False),
    Column("email", Text, nullable=False),
    Column("phone", Text),
    Column("password_hash", Text, nullable=False),
    Column("job_title", Text),
    Column("badge_number", Text),
    Column("status", Enum(*USER_STATUSES, name="user_status"), nullable=False),
    Column("last_login_at", DateTime(timezone=True)),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("deleted_at", DateTime(timezone=True)),
)

# Only what the users list filters on; repository/teams.py owns the table.
_team_members = Table(
    "team_members",
    _meta,
    Column("id", Uuid, primary_key=True, nullable=False),
    Column("user_id", Uuid, nullable=False),
    Column("left_at", DateTime(timezone=True)),
)

audit_log = Table(
    "audit_log",
    _meta,
    Column("id", BigInteger, primary_key=True, nullable=False),
    Column("actor_user_id", Uuid),
    Column("action", Text, nullable=False),
    Column("entity_table", Text, nullable=False),
    Column("entity_id", Text),
    Column("before", JSONB),
    Column("after", JSONB),
    Column("created_at", DateTime(timezone=True), nullable=False),
)

AGENCY_SORTS: Final = {
    "name": Keyset(agencies.c.name, agencies.c.id),
    "-created_at": Keyset(agencies.c.created_at, agencies.c.id, descending=True),
}
USER_SORTS: Final = {
    "-created_at": Keyset(users.c.created_at, users.c.id, descending=True),
    "created_at": Keyset(users.c.created_at, users.c.id),
}
# Newest first by the identity column: it follows insertion order and has an
# index (the primary key leads with it) on every monthly partition.
AUDIT_ORDER: Final = Keyset(audit_log.c.id, audit_log.c.id, descending=True)


# --- Errors the database raised, named for the service --------------------------


class RefusedError(Exception):
    """A refusal the service answers; ``constraint`` names the constraint, if any."""

    def __init__(self, constraint: str | None) -> None:
        super().__init__(constraint)
        self.constraint = constraint


class NotAllowedError(RefusedError):
    """A policy, a column guard or a MIG-20 function refused the caller (42501)."""


class DuplicateError(RefusedError):
    """A unique constraint: the agency name or the e-mail is taken."""


class MissingReferenceError(RefusedError):
    """A foreign key: the parent agency, the agency or the role does not exist."""


class CheckFailedError(RefusedError):
    """A CHECK constraint, or the agency-loop trigger, refused the row (23514)."""


class WrongStateError(RefusedError):
    """A MIG-20 function refused the user's current state, or the caller themself (55000)."""


class UnknownUserError(RefusedError):
    """A MIG-20 function found no such user (22023)."""


_NAMED: Final[dict[str, type[RefusedError]]] = {
    _NOT_ALLOWED: NotAllowedError,
    _UNIQUE: DuplicateError,
    _FOREIGN_KEY: MissingReferenceError,
    _CHECK: CheckFailedError,
    _WRONG_STATE: WrongStateError,
    _INVALID_ARGUMENT: UnknownUserError,
}


def _translate(err: DBAPIError) -> RefusedError | None:
    """The named error for a refusal the service answers, or None to re-raise."""
    state = getattr(err.orig, "sqlstate", None)
    kind = _NAMED.get(state) if isinstance(state, str) else None
    if kind is None:
        return None
    # asyncpg keeps the constraint on the driver error the adapter wraps.
    constraint = getattr(err.orig.__cause__, "constraint_name", None) if err.orig else None
    return kind(constraint if isinstance(constraint, str) else None)


async def _run(session: AsyncSession, statement: Any, params: dict[str, Any] | None = None) -> Any:
    """Execute, turning the refusals the service answers into named errors."""
    try:
        return await session.execute(statement, params or {})
    except DBAPIError as err:
        named = _translate(err)
        if named is None:
            raise
        raise named from err


# --- Roles ---------------------------------------------------------------------------

_ROLES = text(
    "SELECT r.code, r.name, r.scope::text AS scope,"
    " coalesce(array_agg(rp.permission_code ORDER BY rp.permission_code)"
    "   FILTER (WHERE rp.permission_code IS NOT NULL), '{}') AS permissions"
    " FROM roles AS r LEFT JOIN role_permissions AS rp ON rp.role_code = r.code"
    " GROUP BY r.code, r.name, r.scope ORDER BY r.code LIMIT 100"
)
_PERMISSIONS = text("SELECT code, description FROM permissions ORDER BY code LIMIT 500")
_ROLE_SCOPE = text("SELECT scope::text FROM roles WHERE code = :code")


@dataclass(frozen=True, slots=True)
class RoleRow:
    code: str
    name: str
    scope: str
    permissions: list[str]


@dataclass(frozen=True, slots=True)
class PermissionRow:
    code: str
    description: str


async def roles(session: AsyncSession) -> tuple[list[RoleRow], list[PermissionRow]]:
    found = [
        RoleRow(r.code, r.name, r.scope, list(r.permissions))
        for r in (await session.execute(_ROLES)).all()
    ]
    permissions = [
        PermissionRow(p.code, p.description) for p in (await session.execute(_PERMISSIONS)).all()
    ]
    return found, permissions


async def role_scope(session: AsyncSession, code: str) -> str | None:
    """``PLATFORM`` or ``AGENCY``, or None for an unknown role."""
    return cast("str | None", await session.scalar(_ROLE_SCOPE, {"code": code}))


# --- Agencies ------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class AgencyRow:
    id: UUID
    name: str
    agency_type: str
    parent_agency_id: UUID | None
    phone: str | None
    is_active: bool
    created_at: datetime
    # GeoJSON text; only read for one agency, never for a list.
    jurisdiction: str | None = None


_AGENCY_COLUMNS: Final = (
    agencies.c.id,
    agencies.c.name,
    agencies.c.agency_type,
    agencies.c.parent_agency_id,
    agencies.c.phone,
    agencies.c.is_active,
    agencies.c.created_at,
)
_JURISDICTION: Final = func.ST_AsGeoJSON(agencies.c.jurisdiction).label("jurisdiction")


def _agency(row: Any) -> AgencyRow:
    return AgencyRow(
        id=row.id,
        name=row.name,
        agency_type=str(row.agency_type),
        parent_agency_id=row.parent_agency_id,
        phone=row.phone,
        is_active=bool(row.is_active),
        created_at=row.created_at,
        jurisdiction=getattr(row, "jurisdiction", None),
    )


@dataclass(frozen=True, slots=True)
class AgencyFilter:
    agency_type: str | None
    is_active: bool | None


async def list_agencies(
    session: AsyncSession, keyset: Keyset, after: Position | None, limit: int, where: AgencyFilter
) -> list[AgencyRow]:
    statement: Select[Any] = select(*_AGENCY_COLUMNS)
    if where.agency_type is not None:
        statement = statement.where(agencies.c.agency_type == where.agency_type)
    if where.is_active is not None:
        statement = statement.where(agencies.c.is_active == where.is_active)
    rows = (await session.execute(keyset.apply(statement, after, limit))).all()
    return [_agency(row) for row in rows]


async def get_agency(session: AsyncSession, agency_id: UUID) -> AgencyRow | None:
    row = (
        await session.execute(
            select(*_AGENCY_COLUMNS, _JURISDICTION).where(agencies.c.id == agency_id)
        )
    ).one_or_none()
    return _agency(row) if row is not None else None


_VALID_GEOMETRY = text("SELECT ST_IsValid(ST_SetSRID(ST_GeomFromGeoJSON(CAST(:g AS text)), 4326))")


async def geometry_is_valid(session: AsyncSession, geojson: str) -> bool:
    """Whether PostGIS accepts the shape as a valid area (no self-crossing rings)."""
    return bool(await session.scalar(_VALID_GEOMETRY, {"g": geojson}))


def _geometry(geojson: str | None) -> Any:
    if geojson is None:
        return None
    return func.ST_SetSRID(func.ST_GeomFromGeoJSON(geojson), 4326)


def _agency_values(values: dict[str, Any]) -> dict[str, Any]:
    if "jurisdiction" in values:
        values = {**values, "jurisdiction": _geometry(values["jurisdiction"])}
    return values


async def create_agency(session: AsyncSession, values: dict[str, Any]) -> UUID:
    result = await _run(
        session, insert(agencies).values(**_agency_values(values)).returning(agencies.c.id)
    )
    return cast("UUID", result.scalar_one())


async def update_agency(session: AsyncSession, agency_id: UUID, values: dict[str, Any]) -> bool:
    """False when RLS hides the row from this update (not the caller's to change)."""
    statement = (
        update(agencies)
        .where(agencies.c.id == agency_id)
        .values(**_agency_values(values))
        .returning(agencies.c.id)
    )
    result = await _run(session, statement)
    return result.scalar_one_or_none() is not None


# --- Users ---------------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class UserRow:
    id: UUID
    agency_id: UUID | None
    role_code: str
    full_name: str
    email: str
    phone: str | None
    job_title: str | None
    badge_number: str | None
    status: str
    last_login_at: datetime | None
    created_at: datetime


# Never password_hash: the app role cannot read it, and no answer carries it.
_USER_COLUMNS: Final = (
    users.c.id,
    users.c.agency_id,
    users.c.role_code,
    users.c.full_name,
    users.c.email,
    users.c.phone,
    users.c.job_title,
    users.c.badge_number,
    users.c.status,
    users.c.last_login_at,
    users.c.created_at,
)


def _user(row: Any) -> UserRow:
    return UserRow(
        id=row.id,
        agency_id=row.agency_id,
        role_code=row.role_code,
        full_name=row.full_name,
        email=str(row.email),
        phone=row.phone,
        job_title=row.job_title,
        badge_number=row.badge_number,
        status=str(row.status),
        last_login_at=row.last_login_at,
        created_at=row.created_at,
    )


@dataclass(frozen=True, slots=True)
class UserFilter:
    agency_id: UUID | None
    role_code: str | None
    status: str | None
    on_team: bool | None = None


async def list_users(
    session: AsyncSession, keyset: Keyset, after: Position | None, limit: int, where: UserFilter
) -> list[UserRow]:
    statement: Select[Any] = select(*_USER_COLUMNS).where(users.c.deleted_at.is_(None))
    if where.agency_id is not None:
        statement = statement.where(users.c.agency_id == where.agency_id)
    if where.role_code is not None:
        statement = statement.where(users.c.role_code == where.role_code)
    if where.status is not None:
        statement = statement.where(users.c.status == where.status)
    if where.on_team is not None:
        # Memberships the caller may see (RLS ``team_members_read``).
        active = exists().where(
            _team_members.c.user_id == users.c.id, _team_members.c.left_at.is_(None)
        )
        statement = statement.where(active if where.on_team else ~active)
    rows = (await session.execute(keyset.apply(statement, after, limit))).all()
    return [_user(row) for row in rows]


async def get_user(session: AsyncSession, user_id: UUID) -> UserRow | None:
    row = (
        await session.execute(
            select(*_USER_COLUMNS).where(users.c.id == user_id, users.c.deleted_at.is_(None))
        )
    ).one_or_none()
    return _user(row) if row is not None else None


async def insert_user(session: AsyncSession, values: dict[str, Any]) -> UUID:
    """A new INVITED user with no usable password."""
    statement = (
        insert(users)
        .values(**values, password_hash=INVITED_HASH, status="INVITED")
        .returning(users.c.id)
    )
    result = await _run(session, statement)
    return cast("UUID", result.scalar_one())


async def update_user(session: AsyncSession, user_id: UUID, values: dict[str, Any]) -> bool:
    """False when RLS hides the row from this update."""
    statement = (
        update(users)
        .where(users.c.id == user_id, users.c.deleted_at.is_(None))
        .values(**values)
        .returning(users.c.id)
    )
    result = await _run(session, statement)
    return result.scalar_one_or_none() is not None


_SUSPEND = text("SELECT platform.suspend_user(:user_id)")
_REACTIVATE = text("SELECT CAST(platform.reactivate_user(:user_id) AS text)")


async def suspend(session: AsyncSession, user_id: UUID) -> int:
    """Suspends and ends every session and token; returns the sessions ended."""
    result = await _run(session, _SUSPEND, {"user_id": user_id})
    return int(result.scalar_one())


async def reactivate(session: AsyncSession, user_id: UUID) -> str:
    """``ACTIVE``, or ``INVITED`` for a user who never set a password."""
    result = await _run(session, _REACTIVATE, {"user_id": user_id})
    return str(result.scalar_one())


# --- Audit log -----------------------------------------------------------------------


@dataclass(frozen=True, slots=True)
class AuditFilter:
    entity_table: str | None
    entity_id: str | None
    actor_user_id: UUID | None
    action: str | None
    since: datetime | None
    until: datetime | None


@dataclass(frozen=True, slots=True)
class AuditRow:
    id: int
    created_at: datetime
    actor_user_id: UUID | None
    action: str
    entity_table: str
    entity_id: str | None
    before: dict[str, Any] | None
    after: dict[str, Any] | None


async def list_audit(
    session: AsyncSession, after: Position | None, limit: int, where: AuditFilter
) -> list[AuditRow]:
    statement: Select[Any] = select(
        audit_log.c.id,
        audit_log.c.created_at,
        audit_log.c.actor_user_id,
        audit_log.c.action,
        audit_log.c.entity_table,
        audit_log.c.entity_id,
        audit_log.c.before,
        audit_log.c.after,
    )
    if where.entity_table is not None:
        statement = statement.where(audit_log.c.entity_table == where.entity_table)
    if where.entity_id is not None:
        statement = statement.where(audit_log.c.entity_id == where.entity_id)
    if where.actor_user_id is not None:
        statement = statement.where(audit_log.c.actor_user_id == where.actor_user_id)
    if where.action is not None:
        statement = statement.where(audit_log.c.action == where.action)
    if where.since is not None:
        statement = statement.where(audit_log.c.created_at >= where.since)
    if where.until is not None:
        statement = statement.where(audit_log.c.created_at < where.until)
    rows = (await session.execute(AUDIT_ORDER.apply(statement, after, limit))).all()
    return [
        AuditRow(
            id=int(row.id),
            created_at=row.created_at,
            actor_user_id=row.actor_user_id,
            action=row.action,
            entity_table=row.entity_table,
            entity_id=row.entity_id,
            before=row.before,
            after=row.after,
        )
        for row in rows
    ]


async def current_preset(session: AsyncSession) -> dict[str, Any] | None:
    """Resolve the role and agency in the same statement as the layout."""
    row = (
        (
            await session.execute(
                text("""
        SELECT p.version, p.layout
        FROM users u LEFT JOIN agencies a ON a.id=u.agency_id
        JOIN platform.view_presets p ON p.role_code=u.role_code
          AND p.agency_type IS NOT DISTINCT FROM a.agency_type
        WHERE u.id=app.current_user_id()
    """)
            )
        )
        .mappings()
        .one_or_none()
    )
    return dict(row) if row is not None else None
