"""Refusals raised by database functions, as problems.

A command that decides in the database raises SQLSTATE ``RV<status>`` with a
catalogued problem code as its message. ``refusals()`` turns that into the
matching ``AppError``; any other database error passes unchanged.
"""

from collections.abc import Iterator
from contextlib import contextmanager
from types import MappingProxyType
from typing import Final

from sqlalchemy.exc import DBAPIError

from rescuevision_api.core.errors import (
    AppError,
    ConflictError,
    ForbiddenError,
    InvalidInputError,
    NotFoundError,
    UnauthenticatedError,
)

_CLASSES: Final = MappingProxyType(
    {
        "RV401": UnauthenticatedError,
        "RV403": ForbiddenError,
        "RV404": NotFoundError,
        "RV409": ConflictError,
        "RV422": InvalidInputError,
    }
)
# Every code a database function may raise. A test compares this with the migrations.
DATABASE_CODES: Final = frozenset(
    {
        "assignee_access_missing",
        "assignment_changed",
        "assignment_closed",
        "assignment_exists",
        "assignment_expiry_past",
        "assignment_not_found",
        "asset_not_found",
        "citizen_block_unchanged",
        "citizen_missing",
        "citizen_request_decided",
        "citizen_request_missing",
        "hazard_not_found",
        "incident_closed",
        "incident_lead_cannot_withdraw",
        "incident_lead_required",
        "incident_not_found",
        "incident_read_only",
        "invitation_not_found",
        "invitation_not_open",
        "road_hazard_closed",
        "road_not_found",
        "staff_not_assignable",
        "support_not_participating",
        "utility_asset_not_owned",
        "utility_signature_invalid",
    }
)


def refusal(err: DBAPIError) -> AppError | None:
    kind = _CLASSES.get(str(getattr(err.orig, "sqlstate", "")))
    code = str(getattr(getattr(err.orig, "__cause__", None), "message", ""))
    return kind(code) if kind is not None and code in DATABASE_CODES else None


@contextmanager
def refusals() -> Iterator[None]:
    try:
        yield
    except DBAPIError as err:
        known = refusal(err)
        if known is None:
            raise
        raise known from None
