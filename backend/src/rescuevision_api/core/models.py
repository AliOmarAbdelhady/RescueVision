"""The declarative base for every table mapping (B9: no N+1 queries).

Every relationship must be declared ``lazy="raise"``, so touching one that was
not loaded explicitly (``selectinload``, ``joinedload`` or one query) raises
instead of quietly running a query per row. A mapping that breaks this rule is
refused when the mappers are configured, which every test run does.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import event
from sqlalchemy.orm import DeclarativeBase, Mapper


class LazyRelationshipError(TypeError):
    """A relationship would load lazily (B9)."""


def _refuse_lazy_relationships(mapper: Mapper[Any], class_: type[Any]) -> None:
    for relationship in mapper.relationships:
        if relationship.lazy != "raise":
            msg = (
                f"{class_.__name__}.{relationship.key} uses lazy={relationship.lazy!r}; "
                "declare lazy='raise' and load it explicitly (B9)"
            )
            raise LazyRelationshipError(msg)


def refuse_lazy_relationships(base: type[DeclarativeBase]) -> None:
    """Refuse, at mapper configuration, any relationship of ``base``'s mappings
    that is not ``lazy="raise"``."""
    event.listen(base, "mapper_configured", _refuse_lazy_relationships, propagate=True)


class Base(DeclarativeBase):
    """Base class of every table mapping."""


refuse_lazy_relationships(Base)
