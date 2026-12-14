"""B9: every relationship must be lazy="raise"; anything else is refused when
the mappers are configured."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from typing import Literal

import pytest
from rescuevision_api.core.models import (
    BASE_CHECK,
    Base,
    LazyRelationshipError,
    refuse_lazy_relationships,
)
from sqlalchemy import ForeignKey, event
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, registry, relationship

Lazy = Literal["select", "joined", "selectin", "subquery", "dynamic", "raise_on_sql", "raise"]


def _isolated(lazy: Lazy) -> registry:
    """Two mappings in their own registry, so a refused one never reaches the
    application's mappers."""

    class Isolated(DeclarativeBase):
        pass

    refuse_lazy_relationships(Isolated)

    class Parent(Isolated):
        __tablename__ = "parent"
        id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
        children: Mapped[list[Child]] = relationship(lazy=lazy)

    class Child(Isolated):
        __tablename__ = "child"
        id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
        parent_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("parent.id"))

    return Isolated.registry


@pytest.fixture
def registries() -> Iterator[list[registry]]:
    made: list[registry] = []
    yield made
    for each in made:
        each.dispose()


@pytest.mark.parametrize(
    "lazy", ["select", "joined", "selectin", "subquery", "dynamic", "raise_on_sql"]
)
def test_a_relationship_that_would_load_lazily_is_refused(
    registries: list[registry], lazy: Lazy
) -> None:
    models = _isolated(lazy)
    registries.append(models)
    with pytest.raises(LazyRelationshipError, match="children"):
        models.configure()


def test_a_raise_relationship_is_accepted(registries: list[registry]) -> None:
    models = _isolated("raise")
    registries.append(models)
    models.configure()


def test_the_application_base_refuses_lazy_relationships() -> None:
    """The guard is installed on the base every table mapping uses."""
    assert event.contains(Base, "after_configured", BASE_CHECK)
    Base.registry.configure()
    assert all(
        relationship.lazy == "raise"
        for mapper in Base.registry.mappers
        for relationship in mapper.relationships
    )


def test_a_lazy_backref_added_after_its_target_was_configured_is_refused(
    registries: list[registry],
) -> None:
    """The child is declared first; the parent's backref adds ``Child.parent``
    (lazy="select" by default) after the child's mapper is configured."""

    class Isolated(DeclarativeBase):
        pass

    refuse_lazy_relationships(Isolated)
    registries.append(Isolated.registry)

    class Child(Isolated):
        __tablename__ = "child"
        id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
        parent_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("parent.id"))

    class Parent(Isolated):
        __tablename__ = "parent"
        id: Mapped[uuid.UUID] = mapped_column(primary_key=True)
        children: Mapped[list[Child]] = relationship(lazy="raise", backref="parent")

    with pytest.raises(LazyRelationshipError, match="parent"):
        Isolated.registry.configure()
