"""Startup refuses missing or placeholder secrets (X4)."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import SecretStr, ValidationError
from rescuevision_api import main
from rescuevision_api.core.settings import SettingsError, load_settings

from tests.fixtures.app import make_settings

REQUIRED = (
    "DATABASE_URL_APP",
    "DATABASE_URL_CITIZEN",
    "DATABASE_URL_WORKER",
    "SESSION_TOKEN_PEPPER",
    "CURSOR_SIGNING_KEY",
    "OTP_PEPPER",
    "S3_ENDPOINT_URL",
    "S3_BUCKET",
    "S3_ACCESS_KEY_ID",
    "S3_SECRET_ACCESS_KEY",
    "CONSOLE_ORIGIN",
)
GOOD_ENV = {
    "RV_ENVIRONMENT": "test",
    "RV_DATABASE_URL_APP": "postgresql+asyncpg://rv_api:a1@db/rescuevision",
    "RV_DATABASE_URL_CITIZEN": "postgresql+asyncpg://rv_citizen_api:b2@db/rescuevision",
    "RV_DATABASE_URL_WORKER": "postgresql+asyncpg://rv_worker:c3@db/rescuevision",
    "RV_SESSION_TOKEN_PEPPER": "S" * 40,
    "RV_CURSOR_SIGNING_KEY": "K" * 40,
    "RV_OTP_PEPPER": "O" * 40,
    "RV_S3_ENDPOINT_URL": "http://seaweedfs:8333",
    "RV_S3_BUCKET": "rescuevision",
    "RV_S3_ACCESS_KEY_ID": "AKIAEXAMPLEKEY01",
    "RV_S3_SECRET_ACCESS_KEY": "a-real-looking-secret-0123456789",
    "RV_CONSOLE_ORIGIN": "https://console.rescuevision.test",
}


@pytest.fixture
def clean_env(monkeypatch: pytest.MonkeyPatch) -> pytest.MonkeyPatch:
    for name in [*GOOD_ENV, "RV_LOG_LEVEL"]:
        monkeypatch.delenv(name, raising=False)
    return monkeypatch


def test_loads_when_every_secret_is_set(clean_env: pytest.MonkeyPatch) -> None:
    for name, value in GOOD_ENV.items():
        clean_env.setenv(name, value)
    settings = load_settings()
    assert settings.environment == "test"
    assert settings.session_token_pepper.get_secret_value() == "S" * 40


@pytest.mark.parametrize("missing", REQUIRED)
def test_refuses_to_start_without_a_required_setting(
    clean_env: pytest.MonkeyPatch, missing: str
) -> None:
    for name, value in GOOD_ENV.items():
        if name != f"RV_{missing}":
            clean_env.setenv(name, value)
    with pytest.raises(SettingsError, match=f"RV_{missing} "):
        load_settings()


@pytest.mark.parametrize(
    "placeholder", ["", "   ", "<change-me>", " <replace-me> ", "changeme", "xxxx", "TODO", "..."]
)
def test_refuses_placeholder_secrets(clean_env: pytest.MonkeyPatch, placeholder: str) -> None:
    for name, value in GOOD_ENV.items():
        clean_env.setenv(name, value)
    clean_env.setenv("RV_S3_SECRET_ACCESS_KEY", placeholder)
    with pytest.raises(SettingsError, match="RV_S3_SECRET_ACCESS_KEY .*placeholder"):
        load_settings()


def test_refuses_a_short_key_and_never_echoes_it(clean_env: pytest.MonkeyPatch) -> None:
    for name, value in GOOD_ENV.items():
        clean_env.setenv(name, value)
    clean_env.setenv("RV_OTP_PEPPER", "short-pepper-value")
    with pytest.raises(SettingsError) as caught:
        load_settings()
    assert "RV_OTP_PEPPER" in str(caught.value)
    assert "short-pepper-value" not in str(caught.value)


def test_key_of_exactly_the_minimum_length_is_accepted() -> None:
    settings = make_settings(otp_pepper=SecretStr("k" * 31 + "z"))
    assert len(settings.otp_pepper.get_secret_value()) == 32
    with pytest.raises(ValidationError):
        make_settings(otp_pepper=SecretStr("k" * 30 + "z"))


def test_refuses_a_dsn_for_another_driver() -> None:
    with pytest.raises(ValidationError, match="postgresql\\+asyncpg"):
        make_settings(database_url_app=SecretStr("postgresql://rv_api:a1@db/rescuevision"))


def test_unknown_setting_is_refused() -> None:
    with pytest.raises(ValidationError):
        make_settings(debug_mode=True)


def test_entry_point_exits_without_secrets(
    clean_env: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    with pytest.raises(SystemExit) as caught:
        main.run()
    assert caught.value.code == 2
    out = capsys.readouterr().out
    assert "startup_refused" in out
    assert "RV_SESSION_TOKEN_PEPPER" in out


def test_loads_every_secret_from_the_secrets_directory(
    clean_env: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """Deployment mounts one file per secret, named like the variable (DEC-17)."""
    for name, value in GOOD_ENV.items():
        (tmp_path / name.lower()).write_text(f"{value}\n")
    settings = load_settings(secrets_dir=tmp_path)
    assert settings.otp_pepper.get_secret_value() == "O" * 40  # trailing newline stripped
    assert settings.database_url_worker.get_secret_value() == GOOD_ENV["RV_DATABASE_URL_WORKER"]


def test_the_committed_env_example_cannot_start_the_api(clean_env: pytest.MonkeyPatch) -> None:
    example = Path(__file__).parents[2] / ".env.example"
    for line in example.read_text().splitlines():
        if line and not line.startswith("#"):
            name, _, value = line.partition("=")
            clean_env.setenv(name, value)
    with pytest.raises(SettingsError) as caught:
        load_settings()
    for name in (
        "SESSION_TOKEN_PEPPER",
        "CURSOR_SIGNING_KEY",
        "OTP_PEPPER",
        "DATABASE_URL_APP",
        "DATABASE_URL_CITIZEN",
        "DATABASE_URL_WORKER",
        "S3_ACCESS_KEY_ID",
        "S3_SECRET_ACCESS_KEY",
    ):
        assert f"RV_{name} " in str(caught.value)


@pytest.mark.parametrize(
    "dsn",
    [
        "postgresql+asyncpg://rv_api:password@db/rescuevision",
        "postgresql+asyncpg://rv_api:...@db/rescuevision",
        "postgresql+asyncpg://rv_api@db/rescuevision",
        "postgresql+asyncpg://rv_api:a1@db:notaport/rescuevision",
        "postgresql+asyncpg://rv_api:a1@db",
        "postgresql+asyncpg://rv_api:a1@/rescuevision",
        " <postgresql+asyncpg://rv_api:a1@db/rescuevision> ",
        "postgresql+asyncpg://:a1@db/rescuevision",
    ],
)
def test_refuses_a_weak_or_malformed_dsn(dsn: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(database_url_app=SecretStr(dsn))


def test_a_random_key_that_happens_to_contain_todo_is_accepted() -> None:
    key = "aB3tOdOq" + "Z" * 32
    assert make_settings(cursor_signing_key=SecretStr(key)).cursor_signing_key


def test_a_missing_secrets_directory_is_refused(tmp_path: Path) -> None:
    with pytest.raises(SettingsError, match="secrets directory"):
        load_settings(secrets_dir=tmp_path / "does-not-exist")


@pytest.mark.parametrize(
    ("field", "low", "high"),
    [
        ("db_statement_timeout_ms", 1_000, 60_000),
        ("db_worker_statement_timeout_ms", 1_000, 3_600_000),
        ("db_idle_in_transaction_timeout_ms", 1_000, 600_000),
    ],
)
def test_database_time_limits_are_bounded(field: str, low: int, high: int) -> None:
    """0 would switch the server-side limit off; nothing outside the range is accepted."""
    for accepted in (low, high):
        assert getattr(make_settings(**{field: accepted}), field) == accepted
    for refused in (0, -1, low - 1, high + 1):
        with pytest.raises(ValidationError):
            make_settings(**{field: refused})


@pytest.mark.parametrize(
    "origin",
    [
        "http://console.rescuevision.test",
        "https://console.rescuevision.test/",
        "https://console.rescuevision.test/path",
        "https://user@console.rescuevision.test",
        "*",
        "",
    ],
)
def test_refuses_a_console_origin_that_is_not_a_bare_https_origin(origin: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(console_origin=origin)


def test_accepts_a_local_development_origin() -> None:
    assert make_settings(console_origin="http://localhost:5173").console_origin


def test_trusted_proxies_default_to_none() -> None:
    assert make_settings().trusted_proxies == ()


def test_accepts_proxy_addresses_and_narrow_networks() -> None:
    proxies = ("172.18.0.2", "10.0.0.0/16", "fd00:1:2:3::/64", "fd00::7")
    assert make_settings(trusted_proxies=proxies).trusted_proxies == proxies


@pytest.mark.parametrize(
    "proxy",
    [
        "0.0.0.0/0",
        "10.0.0.0/8",
        "10.0.0.0/15",
        "::/0",
        "fd00:1::/48",
        "fd00:1:2::/63",
        "10.0.0.1/16",
        "fd00::1/64",
        "caddy",
        "10.0.0.300",
        "",
    ],
)
def test_refuses_a_malformed_or_too_wide_proxy_network(proxy: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(trusted_proxies=(proxy,))


def test_refuses_more_than_sixteen_proxies() -> None:
    proxies = tuple(f"10.0.0.{n}" for n in range(17))
    with pytest.raises(ValidationError):
        make_settings(trusted_proxies=proxies)


def test_trusted_proxies_load_from_a_json_list_in_the_environment(
    clean_env: pytest.MonkeyPatch,
) -> None:
    for name, value in GOOD_ENV.items():
        clean_env.setenv(name, value)
    clean_env.setenv("RV_TRUSTED_PROXIES", '["172.18.0.2", "10.0.0.0/24"]')
    assert load_settings().trusted_proxies == ("172.18.0.2", "10.0.0.0/24")
