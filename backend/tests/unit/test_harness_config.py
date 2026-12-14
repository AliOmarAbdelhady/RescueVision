"""The test harness's own small rules (step 1.2 review): the Ryuk socket choice
and passwords kept out of reprs. No Docker needed."""

from __future__ import annotations

import secrets
from pathlib import Path

import pytest
from testcontainers.core.config import testcontainers_config

from tests.fixtures.database import PostgresServer, _point_ryuk_at_the_vm_socket


@pytest.fixture
def ryuk_socket(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "RYUK_DOCKER_SOCKET"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(testcontainers_config, "ryuk_docker_socket", "")


@pytest.mark.usefixtures("ryuk_socket")
@pytest.mark.parametrize(
    ("detected", "expected"),
    [
        (str(Path.home() / ".colima/default/docker.sock"), "/var/run/docker.sock"),
        (str(Path.home() / ".docker/run/docker.sock"), "/var/run/docker.sock"),
        ("/var/run/docker.sock", "/var/run/docker.sock"),
        ("/run/user/1000/docker.sock", "/run/user/1000/docker.sock"),
    ],
)
def test_ryuk_uses_the_vm_socket_only_for_a_forwarded_home_socket(
    detected: str, expected: str
) -> None:
    testcontainers_config.ryuk_docker_socket = detected
    _point_ryuk_at_the_vm_socket()
    assert testcontainers_config.ryuk_docker_socket == expected


@pytest.mark.usefixtures("ryuk_socket")
@pytest.mark.parametrize(
    "variable", ["TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "RYUK_DOCKER_SOCKET"]
)
def test_an_explicit_socket_setting_is_left_alone(
    monkeypatch: pytest.MonkeyPatch, variable: str
) -> None:
    chosen = str(Path.home() / "custom/docker.sock")
    monkeypatch.setenv(variable, chosen)
    testcontainers_config.ryuk_docker_socket = chosen
    _point_ryuk_at_the_vm_socket()
    assert testcontainers_config.ryuk_docker_socket == chosen


def test_server_passwords_never_appear_in_its_repr() -> None:
    admin, login = secrets.token_urlsafe(16), secrets.token_urlsafe(16)
    server = PostgresServer(host="localhost", port=5432, admin_password=admin, login_password=login)
    assert admin not in repr(server)
    assert login not in repr(server)
