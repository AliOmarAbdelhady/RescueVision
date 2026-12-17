"""The test harness's own small rules (step 1.2 review): the Ryuk socket choice
and passwords kept out of reprs. No Docker needed."""

from __future__ import annotations

import secrets
from pathlib import Path

import pytest
from testcontainers.core.config import testcontainers_config

from tests.fixtures.contract_tools import tools_image_tag
from tests.fixtures.database import PostgresServer, point_ryuk_at_the_vm_socket


@pytest.fixture
def ryuk_socket(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", "RYUK_DOCKER_SOCKET"):
        monkeypatch.delenv(name, raising=False)
    # The backing field, not the property: reading the property while it is
    # empty makes testcontainers ask Docker and leak that client's socket.
    monkeypatch.setattr(testcontainers_config, "_ryuk_docker_socket", "")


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
    point_ryuk_at_the_vm_socket()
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
    point_ryuk_at_the_vm_socket()
    assert testcontainers_config.ryuk_docker_socket == chosen


def test_server_passwords_never_appear_in_its_repr() -> None:
    admin, login = secrets.token_urlsafe(16), secrets.token_urlsafe(16)
    server = PostgresServer(host="localhost", port=5432, admin_password=admin, login_password=login)
    assert admin not in repr(server)
    assert login not in repr(server)


def test_the_tools_image_tag_covers_every_file_in_the_folder(tmp_path: Path) -> None:
    (tmp_path / "Dockerfile").write_text("FROM scratch\n", encoding="utf-8")
    first = tools_image_tag(tmp_path)
    (tmp_path / "severity-levels.txt").write_text("x ERR\n", encoding="utf-8")
    second = tools_image_tag(tmp_path)
    (tmp_path / "severity-levels.txt").write_text("x WARN\n", encoding="utf-8")
    third = tools_image_tag(tmp_path)
    assert len({first, second, third}) == 3
    assert tools_image_tag(tmp_path) == third
