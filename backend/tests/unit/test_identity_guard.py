"""The pre-identity allowlist matches one whole call with bound arguments only."""

from __future__ import annotations

import pytest
from rescuevision_api.core.uow import (
    _PROBE,
    CITIZEN_PRE_IDENTITY_FUNCTIONS,
    STAFF_PRE_IDENTITY_FUNCTIONS,
    _called_function,
    _changes_session_state,
)


@pytest.mark.parametrize(
    ("statement", "function"),
    [
        ("SELECT app.set_session_user($1::UUID)", "app.set_session_user"),
        ("SELECT app.set_session_user($1)", "app.set_session_user"),
        ("  select * from APP.GET_LOGIN(CAST($1 AS citext))  ", "app.get_login"),
        ("SELECT * FROM platform.create_session($1, $2, $3, $4, $5)", "platform.create_session"),
        ("SELECT platform.login_state($1::UUID) AS login_state_1", "platform.login_state"),
        ("SELECT * FROM platform.f($1::TIMESTAMP WITH TIME ZONE, $2::UUID[])", "platform.f"),
        ("SELECT platform.f()", "platform.f"),
    ],
)
def test_a_single_call_with_bound_arguments_is_recognised(statement: str, function: str) -> None:
    assert _called_function(statement) == function


@pytest.mark.parametrize(
    "statement",
    [
        "SELECT app.get_login($1), (SELECT count(*) FROM incidents)",
        "SELECT * FROM incidents WHERE app.get_login($1) IS NOT NULL",
        "SELECT * FROM app.get_login($1); DELETE FROM incidents",
        "SELECT * FROM app.get_login('admin@example.test')",
        "SELECT * FROM app.get_login($1 || 'x')",
        "SELECT * FROM app.get_login((SELECT email FROM users LIMIT 1))",
        "SELECT * FROM app.get_login($1) WHERE true",
        "SELECT get_login($1)",
        "WITH x AS (SELECT 1) SELECT * FROM app.get_login($1)",
        "SELECT * FROM app.get_login($1) -- comment",
        "SELECT * FROM app.get_login(CAST((SELECT 1) AS text))",
        "",
    ],
)
def test_anything_more_than_one_bound_call_is_not_recognised(statement: str) -> None:
    assert _called_function(statement) is None


def test_the_allowlist_names_only_calls_that_run_before_sign_in() -> None:
    assert all(name.startswith(("app.", "platform.")) for name in STAFF_PRE_IDENTITY_FUNCTIONS)
    # The setters are only for Database._unit; functions that act for a
    # signed-in user are never on it; the citizen channel has none yet.
    for name in (
        "app.set_session_user",
        "app.set_session_citizen",
        "platform.append_event",
        "platform.revoke_session",
        "app.respond_to_invitation",
    ):
        assert name not in STAFF_PRE_IDENTITY_FUNCTIONS
    assert not CITIZEN_PRE_IDENTITY_FUNCTIONS


@pytest.mark.parametrize(
    "statement",
    [
        "\u017fELECT 1",
        "SELECT platform.issue_action_to\u212aen($1, $2, $3)",
        "SELECT app.get_login($\u0661)",
    ],
)
def test_non_ascii_look_alikes_are_not_recognised(statement: str) -> None:
    assert _called_function(statement) is None
    assert not _PROBE.match(statement)


# What a unit with an identity may run: ordinary data statements, including
# names that merely contain a refused word and PostGIS operators after ``u``.
@pytest.mark.parametrize(
    "statement",
    [
        "SELECT id, asset_config FROM infrastructure_assets WHERE id = $1::UUID",
        "SELECT id FROM view_preset_config WHERE id = $1",
        "SELECT id FROM zones u WHERE u&&$1",
        "SELECT id FROM zones u WHERE u&<$1",
        "SELECT id FROM agencies WHERE code = 'U&A'",
        "SELECT current_setting('app.user_id', true)",
        "SELECT pg_advisory_xact_lock($1)",
        "SELECT id FROM missions WHERE id = $1 FOR UPDATE SKIP LOCKED",
        "  (SELECT 1) UNION (SELECT 2)",
        "WITH moved AS (UPDATE missions SET status = $1 RETURNING id) SELECT id FROM moved",
        "INSERT INTO t (a) VALUES ($1) ON CONFLICT (a) DO UPDATE SET a = excluded.a",
        "UPDATE missions SET status = $1 WHERE id = $2",
        "DELETE FROM zones WHERE id = $1 RETURNING id",
        "VALUES (1)",
        "SHOW statement_timeout",
        "SAVEPOINT sa_savepoint_1",
        "RELEASE SAVEPOINT sa_savepoint_1",
        "ROLLBACK TO SAVEPOINT sa_savepoint_1",
        "INSERT INTO temporary_shelters (name) SELECT name FROM x",
        "WITH x AS (SELECT 1 AS a) INSERT INTO t (a) SELECT a FROM x",
        "SELECT low_estimate AS lo_estimate, high_estimate AS hi_estimate FROM cost_estimates",
        "SELECT min(depth_m) AS lo_bound FROM road_segments",
        "SELECT ts_rank(document, plainto_tsquery($1)) FROM reports",
        "SELECT id FROM routes WHERE pgr_note = $1",
    ],
)
def test_ordinary_data_statements_pass_the_unit_guard(statement: str) -> None:
    assert not _changes_session_state(statement)


@pytest.mark.parametrize(
    "statement",
    [
        # Six ways the step 2.1 re-test switched identity or left state behind.
        "SELECT query_to_xml($1, false, true, '')",
        "SELECT query_to_xml_and_xmlschema($1, false, true, '')",
        "ALTER ROLE CURRENT_USER SET statement_timeout = 0",
        "CREATE FUNCTION pg_temp.sw(u text) RETURNS void LANGUAGE sql AS 'SELECT 1'",
        "CREATE TEMP TABLE leaked (secret text)",
        "DECLARE leaked CURSOR WITH HOLD FOR SELECT id FROM incidents",
        "SELECT pg_advisory_lock(777777)",
        # The same classes, other spellings.
        "SELECT pg_try_advisory_lock_shared(1)",
        "SELECT pg_advisory_unlock_all()",
        "SELECT cursor_to_xml($1, 1, false, true, '')",
        "SELECT * INTO TEMP leaked FROM incidents",
        "SELECT * INTO TEMPORARY leaked FROM incidents",
        "SELECT * INTO UNLOGGED leaked FROM incidents",
        "SELECT * INTO TABLE leaked FROM incidents",
        "SELECT id INTO pg_temp.leaked FROM incidents",
        "SELECT id INTO leaked FROM incidents",
        # Functions that run SQL handed to them as text (step 2.1 re-test 2).
        "SELECT * FROM ts_stat($1)",
        "SELECT * FROM pg_catalog.ts_stat($1, $2)",
        "SELECT ts_rewrite($1::tsquery, $2)",
        "SELECT * FROM pgr_dijkstra($1, 1, 2)",
        "SELECT * FROM public._pgr_dijkstra ($1, 1, 2)",
        "SELECT dblink($1, $2)",
        "SELECT loread($1, 10)",
        "SELECT lowrite($1, $2)",
        "FETCH ALL FROM leaked",
        "CLOSE leaked",
        "GRANT SELECT ON incidents TO PUBLIC",
        "DROP TABLE zones",
        "SELECT lo_import($1)",
        'SELECT "pg_catalog"."set_config"($1, $2, false)',
        'SELECT U&"set\\005fconfig"($1, $2, false)',
        "EXPLAIN ANALYZE SELECT 1",
    ],
)
def test_the_unit_guard_refuses_everything_else(statement: str) -> None:
    assert _changes_session_state(statement)
