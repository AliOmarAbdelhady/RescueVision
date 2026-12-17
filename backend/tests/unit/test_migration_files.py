"""Every migration file follows the rules dbmate and D1 need (roadmap step 1.3).

These read the files only; tests/db/test_migrations.py runs them."""

from __future__ import annotations

import re
from pathlib import Path

import pytest

from tests.fixtures.database import DATABASE_DIR

MIGRATIONS = sorted((DATABASE_DIR / "migrations").glob("*.sql"))
_NAME = re.compile(r"^(\d{14})_[a-z0-9_]+\.sql$")


def _up_section(path: Path) -> str:
    return path.read_text().split("\n-- migrate:down", 1)[0]


def _first_line(path: Path) -> str:
    return next(line for line in path.read_text().splitlines() if line.strip())


def test_there_are_migrations() -> None:
    assert MIGRATIONS, "database/migrations/ has no migrations"


@pytest.mark.parametrize("path", MIGRATIONS, ids=lambda p: p.name)
def test_name_is_a_timestamp_and_snake_case(path: Path) -> None:
    assert _NAME.fullmatch(path.name), path.name


def test_versions_are_unique() -> None:
    versions = [path.name[:14] for path in MIGRATIONS]
    assert len(versions) == len(set(versions))


@pytest.mark.parametrize("path", MIGRATIONS, ids=lambda p: p.name)
def test_starts_with_the_up_marker(path: Path) -> None:
    assert _first_line(path) in {"-- migrate:up", "-- migrate:up transaction:false"}


@pytest.mark.parametrize("path", MIGRATIONS, ids=lambda p: p.name)
def test_has_exactly_one_down_marker(path: Path) -> None:
    """dbmate refuses a migration without a down block."""
    markers = re.findall(r"(?m)^-- migrate:down\s*$", path.read_text())
    assert len(markers) == 1


@pytest.mark.parametrize("path", MIGRATIONS, ids=lambda p: p.name)
def test_down_block_does_nothing(path: Path) -> None:
    """Forward-only (D1): the down block holds comments only."""
    down = path.read_text().split("\n-- migrate:down", 1)[1]
    statements = [
        line for line in down.splitlines()[1:] if line.strip() and not line.startswith("--")
    ]
    assert statements == []


def _statements(sql: str) -> list[str]:
    code = "\n".join(line for line in sql.splitlines() if not line.lstrip().startswith("--"))
    return [part for part in code.split(";") if part.strip()]


TRANSACTIONAL = [p for p in MIGRATIONS if _first_line(p) == "-- migrate:up"]
NON_TRANSACTIONAL = [p for p in MIGRATIONS if p not in TRANSACTIONAL]


@pytest.mark.parametrize("path", TRANSACTIONAL, ids=lambda p: p.name)
def test_sets_lock_and_statement_timeouts(path: Path) -> None:
    """A migration never waits forever on a lock held by the live system (D1)."""
    up = _up_section(path)
    for name in ("lock_timeout", "statement_timeout"):
        assert re.search(rf"(?m)^SET LOCAL {name} = '\d+(ms|s|min)';", up), f"{path.name}: {name}"


def test_a_migration_without_a_transaction_holds_one_statement() -> None:
    """dbmate sends it as one query; two statements would run in an implicit
    transaction and CREATE INDEX CONCURRENTLY would fail on the server."""
    too_many = [p.name for p in NON_TRANSACTIONAL if len(_statements(_up_section(p))) != 1]
    assert too_many == []


@pytest.mark.parametrize("path", MIGRATIONS, ids=lambda p: p.name)
def test_uses_no_psql_meta_commands(path: Path) -> None:
    """dbmate sends plain SQL; a psql backslash command would work only in build.sh."""
    assert not re.search(r"(?m)^\s*\\", path.read_text())
