"""The code's permission names are exactly the database's (step 2.3 review N1)."""

from __future__ import annotations

from typing import cast

import pytest
from rescuevision_api.core.auth import KNOWN_PERMISSIONS, Permission, require
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


async def test_the_permission_type_lists_every_permission_in_the_database(
    owner: AsyncEngine,
) -> None:
    async with owner.connect() as conn:
        seeded = set((await conn.execute(text("SELECT code FROM permissions"))).scalars())
    assert seeded == KNOWN_PERMISSIONS


def test_a_misspelt_permission_fails_when_the_route_is_declared() -> None:
    with pytest.raises(ValueError, match="unknown permission"):
        require(cast("Permission", "alert.resovle"))


def test_a_known_permission_gives_a_dependency_that_names_it() -> None:
    assert require("alert.resolve").permission == "alert.resolve"
