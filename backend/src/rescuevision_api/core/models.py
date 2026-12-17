"""The declarative base for every table mapping (B9: no N+1 queries).

Every relationship must be declared ``lazy="raise"``, so touching one that was
not loaded explicitly (``selectinload``, ``joinedload`` or one query) raises
instead of quietly running a query per row. A mapping that breaks this rule is
refused when the mappers are configured, which every test run does.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any, Final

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


def refuse_lazy_relationships(base: type[DeclarativeBase]) -> Callable[..., None]:
    """Refuse, once ``base``'s mappers are configured, any relationship that is
    not ``lazy="raise"``. Checked after configuration as a whole, not mapper by
    mapper, because a ``backref`` adds a relationship to its target after that
    target was configured."""
    registry = base.registry

    def _check_all(*_args: object) -> None:
        for mapper in registry.mappers:
            _refuse_lazy_relationships(mapper, mapper.class_)

    event.listen(base, "after_configured", _check_all, propagate=True)
    return _check_all


class Base(DeclarativeBase):
    """Base class of every table mapping."""


BASE_CHECK: Final = refuse_lazy_relationships(Base)
