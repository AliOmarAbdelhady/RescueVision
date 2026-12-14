"""The pre-identity allowlist matches one whole call with bound arguments only."""

from __future__ import annotations

import pytest
from rescuevision_api.core.uow import PRE_IDENTITY_FUNCTIONS, _called_function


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
    assert "app.set_session_user" in PRE_IDENTITY_FUNCTIONS
    assert all(name.startswith(("app.", "platform.")) for name in PRE_IDENTITY_FUNCTIONS)
    # Functions that act for a signed-in user are never on it.
    for name in ("platform.append_event", "platform.revoke_session", "app.respond_to_invitation"):
        assert name not in PRE_IDENTITY_FUNCTIONS
