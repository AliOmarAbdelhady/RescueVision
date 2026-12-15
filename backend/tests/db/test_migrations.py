"""Migration tooling (roadmap step 1.3; rules D1, D7).

The migrations run three ways and must agree: ``build.sh`` (throwaway databases
and the test template), ``dbmate up`` on a database that has only the baseline
schema (``database/schema/``), and ``dbmate up`` on a database at any earlier
migration (the last release). Squawk lints every migration written since the
gate existed.
"""

from __future__ import annotations

import platform
import re
import uuid
from collections.abc import Iterator
from pathlib import Path
from typing import Final

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

from tests.fixtures.database import (
    DATABASE_DIR,
    TEMPLATE_DB,
    IsolatedDatabase,
    RunningServer,
)

MIGRATIONS: Final = sorted((DATABASE_DIR / "migrations").glob("*.sql"))
VERSIONS: Final = [path.name[:14] for path in MIGRATIONS]
BASELINE_DB: Final = "rv_baseline"
# Migrations up to this version were reviewed and applied before the Squawk gate
# existed (step 1.3). They are never edited (D1), so they are not linted again.
SQUAWK_SINCE: Final = "20261130000000"
# pg_dump 18 brackets each dump with a random \\restrict key; it differs every run.
_DUMP_NOISE = re.compile(r"^\\(un)?restrict .*$", re.MULTILINE)


def _sql(server: RunningServer, database: str, sql: str) -> str:
    return server.run(
        ["psql", "-v", "ON_ERROR_STOP=1", "-X", "-q", "-At", "-d", database, "-c", sql],
        f"psql on {database}",
    ).strip()


def _dbmate(
    server: RunningServer, database: str, *args: str, migrations: str = "/database/migrations"
) -> tuple[int, str]:
    env = {
        "DATABASE_URL": (
            f"postgres://postgres:{server.server.admin_password}@127.0.0.1:5432/"
            f"{database}?sslmode=disable"
        ),
        "DBMATE_MIGRATIONS_DIR": migrations,
        "DBMATE_MIGRATIONS_TABLE": "dbmate.schema_migrations",
        "DBMATE_NO_DUMP_SCHEMA": "true",
    }
    # The pinned amd64 dbmate runs under emulation on Apple Silicon. Keep
    # its Go scheduler on one CPU. Every exit status still reaches the test.
    if platform.system() == "Darwin" and platform.machine() == "arm64":
        env["GOMAXPROCS"] = "1"
    return server.try_run(["dbmate", *args], env)


def _schema_dump(server: RunningServer, database: str) -> str:
    dump = server.run(["pg_dump", "--schema-only", "-d", database], f"pg_dump {database}")
    return _DUMP_NOISE.sub("", dump)


@pytest.fixture(scope="session")
def baseline(postgres_container: RunningServer) -> str:
    """A template with the frozen baseline schema only: no migrations, no seeds."""
    _sql(postgres_container, "postgres", f"CREATE DATABASE {BASELINE_DB}")
    postgres_container.run(
        [
            "bash",
            "-c",
            "set -e; for f in /database/schema/*.sql; do "
            f'psql -v ON_ERROR_STOP=1 -X -q -d {BASELINE_DB} -f "$f" >/dev/null; done',
        ],
        "building the baseline schema",
    )
    # Like the test template: nobody connects to it, so copying it never races.
    _sql(
        postgres_container,
        "postgres",
        f"ALTER DATABASE {BASELINE_DB} WITH IS_TEMPLATE true ALLOW_CONNECTIONS false",
    )
    return BASELINE_DB


@pytest.fixture
def fresh(postgres_container: RunningServer) -> Iterator[list[str]]:
    """Names of scratch databases a test creates; all dropped afterwards."""
    created: list[str] = []
    yield created
    for name in created:
        _sql(postgres_container, "postgres", f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


def _scratch(prefix: str) -> str:
    """A new folder inside the container (not on the host) for fixture migrations."""
    return f"/scratch/{prefix}_{uuid.uuid4().hex[:8]}"


def _copy(server: RunningServer, template: str, created: list[str]) -> str:
    name = f"m_{uuid.uuid4().hex[:16]}"
    _sql(server, "postgres", f'CREATE DATABASE "{name}" TEMPLATE {template}')
    created.append(name)
    return name


@pytest.fixture(scope="session")
def built_schema(postgres_container: RunningServer) -> Iterator[str]:
    """The schema build.sh produced, read from a copy of the template (nobody may
    connect to the template itself)."""
    created: list[str] = []
    try:
        yield _schema_dump(postgres_container, _copy(postgres_container, TEMPLATE_DB, created))
    finally:
        for name in created:
            _sql(postgres_container, "postgres", f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


def test_build_records_every_migration_for_dbmate(
    postgres_container: RunningServer, fresh: list[str]
) -> None:
    database = _copy(postgres_container, TEMPLATE_DB, fresh)
    rows = _sql(postgres_container, database, "SELECT version FROM dbmate.schema_migrations")
    assert sorted(rows.split()) == VERSIONS


def test_dbmate_finds_nothing_pending_after_build(
    postgres_container: RunningServer, fresh: list[str]
) -> None:
    database = _copy(postgres_container, TEMPLATE_DB, fresh)
    code, output = _dbmate(postgres_container, database, "status", "--exit-code")
    assert code == 0, output
    assert "Pending: 0" in output


def test_dbmate_up_twice_from_the_baseline_gives_the_built_schema(
    postgres_container: RunningServer, baseline: str, built_schema: str, fresh: list[str]
) -> None:
    database = _copy(postgres_container, baseline, fresh)
    for attempt in (1, 2):
        code, output = _dbmate(postgres_container, database, "up")
        assert code == 0, f"dbmate up #{attempt}: {output}"
    assert _schema_dump(postgres_container, database) == built_schema


@pytest.mark.parametrize("applied", range(len(MIGRATIONS)), ids=lambda k: f"from_{k}")
def test_dbmate_upgrades_from_every_earlier_release(
    postgres_container: RunningServer,
    baseline: str,
    built_schema: str,
    fresh: list[str],
    applied: int,
) -> None:
    """A server at any earlier migration (the last release) reaches the same schema."""
    database = _copy(postgres_container, baseline, fresh)
    folder = _scratch(f"release_{applied}")
    postgres_container.put_files(
        folder, {path.name: path.read_text() for path in MIGRATIONS[:applied]}
    )
    if applied:
        code, output = _dbmate(postgres_container, database, "up", migrations=folder)
        assert code == 0, output
    code, output = _dbmate(postgres_container, database, "up")
    assert code == 0, f"exit {code}: {output!r}"
    assert _schema_dump(postgres_container, database) == built_schema


# Rows a live database could hold before step 1.4, in states the new
# constraints only accept once backfilled: an answered assignment without a
# time, a rejected request without a reason, a blocked citizen without a date.
_LEGACY_ROWS = """
INSERT INTO agencies (id, name, agency_type)
VALUES ('00000000-0000-4000-8000-0000000000a1', 'Legacy Agency', 'FIRE');
INSERT INTO users (id, agency_id, role_code, full_name, email, password_hash, status)
VALUES ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1',
        'COMMANDER', 'Legacy', 'legacy@upgrade.test', 'x', 'ACTIVE');
INSERT INTO incidents (id, code, name, disaster_type, severity, lead_agency_id, area)
VALUES ('00000000-0000-4000-8000-0000000000c1', 'LEGACY-1', 'Legacy', 'FLOOD', 2,
        '00000000-0000-4000-8000-0000000000a1',
        ST_Multi(ST_MakeEnvelope(31.20, 30.00, 31.21, 30.01, 4326)));
INSERT INTO missions (id, incident_id, agency_id, code, title, mission_type)
VALUES ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000c1',
        '00000000-0000-4000-8000-0000000000a1', 'LEGACY-M1', 'Legacy', 'DAMAGE_SURVEY');
INSERT INTO mission_assignments (mission_id, user_id, assigned_by, assigned_at, response)
VALUES ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000b1',
        '00000000-0000-4000-8000-0000000000b1', '2026-11-01 10:00+00', 'ACCEPTED');
INSERT INTO citizens (id, phone, is_blocked, created_at)
VALUES ('00000000-0000-4000-8000-0000000000e1', '+20 100 000 9901', true, '2026-11-02 10:00+00');
INSERT INTO citizen_requests (citizen_id, request_type, location, status)
VALUES ('00000000-0000-4000-8000-0000000000e1', 'HAZARD',
        ST_SetSRID(ST_MakePoint(31.205, 30.005), 4326), 'REJECTED');
"""


def test_dbmate_upgrades_a_database_that_holds_data(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    """The migrations backfill existing rows before validating their constraints."""
    database = _copy(postgres_container, baseline, fresh)
    postgres_container.run(
        ["psql", "-v", "ON_ERROR_STOP=1", "-X", "-q", "-d", database,
         "-f", "/database/seed/01_reference_data.sql"],
        "reference data",
    )  # fmt: skip
    _sql(postgres_container, database, _LEGACY_ROWS)

    code, output = _dbmate(postgres_container, database, "up")

    assert code == 0, f"exit {code}: {output!r}"
    answered = _sql(
        postgres_container, database, "SELECT responded_at = assigned_at FROM mission_assignments"
    )
    assert answered == "t"
    reason = _sql(postgres_container, database, "SELECT rejection_reason FROM citizen_requests")
    assert reason == "Rejected before reasons were recorded"
    blocked = _sql(
        postgres_container,
        database,
        "SELECT blocked_at = created_at AND blocked_reason IS NOT NULL FROM citizens",
    )
    assert blocked == "t"


def test_builder_and_dbmate_refuse_two_migrations_with_one_version(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    folder = _scratch("duplicate")
    body = "-- migrate:up\nCREATE TABLE public.zz_{0} (id bigint);\n\n-- migrate:down\n"
    postgres_container.put_files(
        folder,
        {
            "20990101000000_first.sql": body.format("first"),
            "20990101000000_second.sql": body.format("second"),
        },
    )
    for runner in ("builder", "dbmate"):
        database = _copy(postgres_container, baseline, fresh)
        if runner == "builder":
            code, output = _apply(postgres_container, database, folder)
        else:
            code, output = _dbmate(postgres_container, database, "up", migrations=folder)
        assert code != 0, runner
        assert "duplicate" in output.lower(), runner
        assert _sql(postgres_container, database, "SELECT to_regclass('public.zz_first')") == "", (
            runner
        )


_CONCURRENT_INDEX = """-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY zz_agencies_name_idx ON public.agencies (name);

-- migrate:down
-- Forward-only.
"""


def _apply(server: RunningServer, database: str, folder: str) -> tuple[int, str]:
    return server.try_run(["bash", "/database/tools/apply_migrations.sh", database, folder])


def test_builder_runs_a_transaction_false_migration_outside_a_transaction(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    folder = _scratch("concurrent")
    postgres_container.put_files(folder, {"20990101000000_concurrent.sql": _CONCURRENT_INDEX})
    database = _copy(postgres_container, baseline, fresh)

    code, output = _apply(postgres_container, database, folder)

    assert code == 0, output
    assert _sql(postgres_container, database, "SELECT to_regclass('zz_agencies_name_idx')")
    versions = _sql(postgres_container, database, "SELECT version FROM dbmate.schema_migrations")
    assert versions.split() == ["20990101000000"]


def test_a_concurrent_index_really_fails_inside_a_transaction(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    """Proves the test above is not vacuous: the old builder wrapped every migration."""
    database = _copy(postgres_container, baseline, fresh)
    code, output = postgres_container.try_run(
        [
            "psql", "-v", "ON_ERROR_STOP=1", "-X", "-q", "--single-transaction", "-d", database,
            "-c", "CREATE INDEX CONCURRENTLY zz_idx ON public.agencies (name)",
        ]
    )  # fmt: skip
    assert code != 0
    assert "cannot run inside a transaction block" in output


def test_dbmate_runs_the_same_transaction_false_migration(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    folder = _scratch("concurrent")
    postgres_container.put_files(folder, {"20990101000000_concurrent.sql": _CONCURRENT_INDEX})
    database = _copy(postgres_container, baseline, fresh)

    code, output = _dbmate(postgres_container, database, "up", migrations=folder)

    assert code == 0, output
    assert _sql(postgres_container, database, "SELECT to_regclass('zz_agencies_name_idx')")


def test_builder_fails_like_dbmate_on_two_statements_without_a_transaction(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    """dbmate sends the file as one query, which PostgreSQL wraps in an implicit
    transaction; the builder must fail the same way instead of passing locally."""
    folder = _scratch("two_statements")
    two = _CONCURRENT_INDEX.replace("CREATE INDEX", "SET lock_timeout = '2s';\nCREATE INDEX", 1)
    postgres_container.put_files(folder, {"20990101000000_two.sql": two})
    for runner in ("builder", "dbmate"):
        database = _copy(postgres_container, baseline, fresh)
        if runner == "builder":
            code, output = _apply(postgres_container, database, folder)
        else:
            code, output = _dbmate(postgres_container, database, "up", migrations=folder)
        assert code != 0, runner
        assert "cannot run inside a transaction block" in output, runner


def test_a_failing_migration_leaves_nothing_behind(
    postgres_container: RunningServer, baseline: str, fresh: list[str]
) -> None:
    folder = _scratch("failing")
    postgres_container.put_files(
        folder,
        {
            "20990101000000_failing.sql": (
                "-- migrate:up\nSET LOCAL lock_timeout = '2s';\n"
                "SET LOCAL statement_timeout = '30s';\n"
                "CREATE TABLE public.zz_half_done (id int);\nSELECT 1 / 0;\n\n"
                "-- migrate:down\n"
            )
        },
    )
    database = _copy(postgres_container, baseline, fresh)

    code, output = _apply(postgres_container, database, folder)

    assert code != 0
    assert "division by zero" in output
    assert _sql(postgres_container, database, "SELECT to_regclass('public.zz_half_done')") == ""
    assert _sql(postgres_container, database, "SELECT count(*) FROM dbmate.schema_migrations") == (
        "0"
    )


@pytest.mark.parametrize(
    "case",
    [
        (
            "20990101000000_no_down.sql",
            "-- migrate:up\nSELECT 1;\n",
            "needs exactly one '-- migrate:down'",
        ),
        (
            "20990101000000_no_up.sql",
            "SELECT 1;\n-- migrate:down\n",
            "the first line must be '-- migrate:up'",
        ),
        ("2099_short.sql", "-- migrate:up\nSELECT 1;\n-- migrate:down\n", "migration names"),
        (
            "20990101000000_Bad-Name.sql",
            "-- migrate:up\nSELECT 1;\n-- migrate:down\n",
            "migration names",
        ),
    ],
)
def test_builder_refuses_a_malformed_migration(
    postgres_container: RunningServer, baseline: str, fresh: list[str], case: tuple[str, str, str]
) -> None:
    name, content, message = case
    folder = _scratch("malformed")
    postgres_container.put_files(folder, {name: content})
    database = _copy(postgres_container, baseline, fresh)

    code, output = _apply(postgres_container, database, folder)

    assert code != 0
    assert message in output


# A transaction:false migration holds exactly one statement (dbmate sends the
# file as one query; see test_builder_fails_like_dbmate_on_two_statements...), so
# three rules cannot apply to it: its lock and statement timeouts come from the
# deploy's connection, and `IF NOT EXISTS` would silently keep an invalid index
# left by an unfinished CREATE INDEX CONCURRENTLY (checks.sql fails on one instead).
_SINGLE_STATEMENT_EXCLUSIONS = "require-lock-timeout,require-statement-timeout,prefer-robust-stmts"


def _squawk(server: RunningServer, path: str, *, in_transaction: bool) -> tuple[int, str]:
    if in_transaction:
        flags = ["--assume-in-transaction"]
    else:
        flags = ["--exclude", _SINGLE_STATEMENT_EXCLUSIONS]
    return server.try_run(["squawk", "--pg-version", "18", *flags, path])


def _in_transaction(path: Path) -> bool:
    return path.read_text().lstrip().splitlines()[0].strip() == "-- migrate:up"


@pytest.mark.parametrize(
    "path", [p for p in MIGRATIONS if p.name[:14] > SQUAWK_SINCE], ids=lambda p: p.name
)
def test_squawk_passes(postgres_container: RunningServer, path: Path) -> None:
    in_transaction = _in_transaction(path)
    code, output = _squawk(
        postgres_container, f"/database/migrations/{path.name}", in_transaction=in_transaction
    )
    assert code == 0, output


def test_squawk_still_catches_a_blocking_index_without_a_transaction(
    postgres_container: RunningServer,
) -> None:
    """The exclusions above leave the rule that matters: an index built without
    CONCURRENTLY, which blocks writes, still fails."""
    folder = _scratch("squawk_index")
    postgres_container.put_files(
        folder, {"blocking.sql": "CREATE INDEX zz_idx ON public.missions (created_by);\n"}
    )
    code, output = _squawk(postgres_container, f"{folder}/blocking.sql", in_transaction=False)
    assert code != 0
    assert "require-concurrent-index-creation" in output


def test_squawk_catches_a_blocking_migration(postgres_container: RunningServer) -> None:
    """Proves the gate above is not vacuous."""
    folder = _scratch("squawk")
    postgres_container.put_files(
        folder,
        {
            "unsafe.sql": (
                "ALTER TABLE public.missions ADD CONSTRAINT zz_fk "
                "FOREIGN KEY (created_by) REFERENCES public.users (id);\n"
            )
        },
    )
    code, output = _squawk(postgres_container, f"{folder}/unsafe.sql", in_transaction=True)
    assert code != 0
    assert "constraint-missing-not-valid" in output


@pytest.mark.parametrize(
    ("login", "allowed"),
    [("rv_api", True), ("rv_worker", True), ("rv_citizen_api", True), ("rv_bi", False)],
)
async def test_platform_schema_is_closed_to_the_read_only_role(
    database: IsolatedDatabase, login: str, *, allowed: bool
) -> None:
    owner = create_async_engine(database.owner_url, poolclass=NullPool)
    engine = create_async_engine(database.login_url(login), poolclass=NullPool)
    try:
        async with owner.begin() as conn:
            await conn.execute(text("CREATE TABLE platform.zz_probe (id int)"))
            await conn.execute(text("GRANT SELECT ON platform.zz_probe TO PUBLIC"))
        async with engine.connect() as conn:
            if allowed:
                await conn.execute(text("SELECT count(*) FROM platform.zz_probe"))
            else:
                with pytest.raises(DBAPIError, match="permission denied for schema platform"):
                    await conn.execute(text("SELECT count(*) FROM platform.zz_probe"))
    finally:
        await engine.dispose()
        await owner.dispose()


@pytest.mark.parametrize("login", ["rv_api", "rv_worker", "rv_citizen_api"])
async def test_no_application_role_can_create_in_platform(
    database: IsolatedDatabase, login: str
) -> None:
    engine = create_async_engine(database.login_url(login), poolclass=NullPool)
    try:
        async with engine.connect() as conn:
            with pytest.raises(DBAPIError, match="permission denied for schema platform"):
                await conn.execute(text("CREATE TABLE platform.zz_mine (id int)"))
    finally:
        await engine.dispose()


@pytest.mark.parametrize("login", ["rv_api", "rv_worker", "rv_citizen_api", "rv_bi"])
async def test_a_new_owner_function_is_not_executable_until_granted(
    database: IsolatedDatabase, login: str
) -> None:
    owner = create_async_engine(database.owner_url, poolclass=NullPool)
    engine = create_async_engine(database.login_url(login), poolclass=NullPool)
    try:
        async with owner.begin() as conn:
            await conn.execute(
                text(
                    "CREATE FUNCTION public.zz_new_fn() RETURNS int LANGUAGE sql "
                    "SECURITY DEFINER SET search_path = pg_catalog AS 'SELECT 1'"
                )
            )
        async with engine.connect() as conn:
            with pytest.raises(DBAPIError, match="permission denied for function zz_new_fn"):
                await conn.execute(text("SELECT public.zz_new_fn()"))
    finally:
        await engine.dispose()
        await owner.dispose()


def test_session_key_upgrade_preserves_the_schema_with_a_renamed_checksum(
    postgres_container: RunningServer, baseline: str, built_schema: str, fresh: list[str]
) -> None:
    database = _copy(postgres_container, baseline, fresh)
    _sql(
        postgres_container,
        database,
        "ALTER TABLE images RENAME CONSTRAINT images_sha256_key TO legacy_checksum",
    )
    code, output = _dbmate(postgres_container, database, "up")
    assert code == 0, output
    assert _schema_dump(postgres_container, database) == built_schema


def test_image_sources_upgrade_matches_the_original_constraints_by_definition(
    postgres_container: RunningServer, baseline: str, built_schema: str, fresh: list[str]
) -> None:
    database = _copy(postgres_container, baseline, fresh)
    _sql(
        postgres_container,
        database,
        """
        ALTER TABLE inference_runs RENAME CONSTRAINT
          inference_runs_pre_differs_from_post TO legacy_pair;
        DO $$
        DECLARE original name;
        BEGIN
          SELECT c.conname INTO STRICT original FROM pg_constraint c
          JOIN pg_attribute a ON a.attrelid=c.conrelid AND c.conkey=ARRAY[a.attnum]
          WHERE c.conrelid='inference_runs'::regclass AND c.contype='n'
            AND a.attname='post_raster_id';
          EXECUTE format(
            'ALTER TABLE inference_runs RENAME CONSTRAINT %I TO required_post',original
          );
        END $$;
        """,
    )
    code, output = _dbmate(postgres_container, database, "up")
    assert code == 0, output
    assert _schema_dump(postgres_container, database) == built_schema
