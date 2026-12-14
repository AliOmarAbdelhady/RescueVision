"""A real PostGIS 18 for tests (roadmap step 1.2; rules T3, B8, D7).

One container per test session, from the image in ``database/test-image``. The
schema, migrations and reference data are built once with
``database/build.sh --no-demo`` into a template database; every test gets its own
copy, so tests never see each other's rows. The demo scenario is never loaded.

The code under test connects only through the real login roles (``rv_api`` in
``rescuevision_app`` and so on), which ``core/db.py`` checks on every connection.
The owner connection exists only to arrange test data and to create databases.
"""

from __future__ import annotations

import io
import os
import re
import secrets
import tarfile
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import docker
from pydantic import SecretStr
from rescuevision_api.core.settings import Settings
from testcontainers.core.config import testcontainers_config
from testcontainers.core.container import DockerContainer

from tests.fixtures.app import make_settings

REPO_ROOT: Final = Path(__file__).resolve().parents[3]
DATABASE_DIR: Final = REPO_ROOT / "database"
IMAGE_TAG: Final = "rescuevision/postgis-test:18-3.6"
# The PostGIS image is published for amd64 only; Apple silicon runs it emulated.
PLATFORM: Final = "linux/amd64"
TEMPLATE_DB: Final = "rv_template"
START_TIMEOUT_S: Final = 180.0
_DB_NAME = re.compile(r"^t_[0-9a-f]{16}$")

# Login role -> the group role from 15_security.sql it belongs to. The last two
# exist only to prove the privileged-login guard refuses them.
LOGINS: Final = {
    "rv_api": "IN ROLE rescuevision_app",
    "rv_citizen_api": "IN ROLE rescuevision_citizen",
    "rv_worker": "IN ROLE rescuevision_worker",
    "rv_bi": "IN ROLE rescuevision_readonly",
    "rv_bypass": "BYPASSRLS IN ROLE rescuevision_app",
    "rv_owner_member": "IN ROLE postgres",
}


class HarnessError(RuntimeError):
    """The test database could not be prepared; the message says which step failed."""


@dataclass(frozen=True, slots=True)
class PostgresServer:
    host: str
    port: int
    admin_password: str
    login_password: str

    def admin_url(self, database: str) -> str:
        """The owner (superuser). Only for creating databases and arranging data."""
        return f"postgresql+asyncpg://postgres:{self.admin_password}@{self.host}:{self.port}/{database}"

    def login_url(self, login: str, database: str) -> str:
        if login not in LOGINS:
            msg = f"unknown test login {login}"
            raise HarnessError(msg)
        return (
            f"postgresql+asyncpg://{login}:{self.login_password}@{self.host}:{self.port}/{database}"
        )


@dataclass(frozen=True, slots=True)
class IsolatedDatabase:
    server: PostgresServer
    name: str

    def __post_init__(self) -> None:
        if not _DB_NAME.fullmatch(self.name):
            msg = f"unexpected test database name {self.name!r}"
            raise HarnessError(msg)

    @property
    def owner_url(self) -> str:
        return self.server.admin_url(self.name)

    def login_url(self, login: str) -> str:
        return self.server.login_url(login, self.name)

    def settings(self, **overrides: object) -> Settings:
        """App settings whose three engines log in as the real application roles."""
        values: dict[str, object] = {
            "database_url_app": SecretStr(self.login_url("rv_api")),
            "database_url_citizen": SecretStr(self.login_url("rv_citizen_api")),
            "database_url_worker": SecretStr(self.login_url("rv_worker")),
            "readiness_timeout_s": 10.0,
        }
        values.update(overrides)
        return make_settings(**values)


def new_database_name() -> str:
    return f"t_{uuid.uuid4().hex[:16]}"


def _database_archive() -> bytes:
    """``database/`` as a tar archive, so the container needs no host mount."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w") as tar:
        tar.add(DATABASE_DIR, arcname="database")
    return buffer.getvalue()


def _run(container: DockerContainer, command: list[str], env: dict[str, str], step: str) -> str:
    exit_code, output = container.get_wrapped_container().exec_run(command, environment=env)
    text = output.decode(errors="replace") if isinstance(output, bytes) else str(output)
    if exit_code != 0:
        msg = f"{step} failed (exit {exit_code}):\n{text[-4000:]}"
        raise HarnessError(msg)
    return text


def _copy_database(container: DockerContainer) -> None:
    if not container.get_wrapped_container().put_archive("/", _database_archive()):
        msg = "copying database/ into the container failed"
        raise HarnessError(msg)


def _wait_until_ready(container: DockerContainer, env: dict[str, str]) -> None:
    """Wait for TCP, not the socket: the image's first start is a socket-only init run."""
    deadline = time.monotonic() + START_TIMEOUT_S
    command = ["pg_isready", "-h", "127.0.0.1", "-U", "postgres"]
    while time.monotonic() < deadline:
        exit_code, _ = container.get_wrapped_container().exec_run(command, environment=env)
        if exit_code == 0:
            return
        time.sleep(0.5)
    msg = f"PostGIS did not accept TCP connections within {START_TIMEOUT_S:.0f} s"
    raise HarnessError(msg)


def build_image() -> None:
    """Build (or reuse from the Docker cache) the test image. Needs the network only once."""
    client = docker.from_env()
    try:
        client.images.build(
            path=str(DATABASE_DIR / "test-image"), tag=IMAGE_TAG, platform=PLATFORM, rm=True
        )
    finally:
        client.close()


@dataclass(frozen=True, slots=True)
class RunningServer:
    container: DockerContainer
    server: PostgresServer


def _point_ryuk_at_the_vm_socket() -> None:
    """Ryuk (testcontainers' clean-up container, which removes our container if the test
    process dies) mounts the Docker socket by its path on the Docker host. Colima and
    Docker Desktop forward a socket that lives under the user's home folder, which does
    not exist inside their VM; there the socket is /var/run/docker.sock. Rootless
    Docker on Linux (/run/user/...) and an explicit override are left alone."""
    if os.environ.get("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE"):
        return
    detected = Path(testcontainers_config.ryuk_docker_socket)
    if detected.is_relative_to(Path.home()):
        testcontainers_config.ryuk_docker_socket = "/var/run/docker.sock"


def start_server() -> RunningServer:
    build_image()
    _point_ryuk_at_the_vm_socket()
    admin_password = secrets.token_urlsafe(24)
    login_password = secrets.token_urlsafe(24)
    container = (
        DockerContainer(IMAGE_TAG)
        .with_env("POSTGRES_PASSWORD", admin_password)
        .with_exposed_ports(5432)
        .with_kwargs(platform=PLATFORM)
    )
    container.start()
    try:
        env = {"PGUSER": "postgres", "PGPASSWORD": admin_password, "PGHOST": "127.0.0.1"}
        _wait_until_ready(container, env)
        _copy_database(container)
        _run(
            container,
            ["bash", "/database/build.sh", "--no-demo"],
            {**env, "DB_NAME": TEMPLATE_DB},
            "database/build.sh --no-demo",
        )
        logins = "; ".join(
            f"CREATE ROLE {name} LOGIN PASSWORD '{login_password}' {membership}"
            for name, membership in LOGINS.items()
        )
        _run(
            container,
            ["psql", "-v", "ON_ERROR_STOP=1", "-X", "-q", "-d", "postgres", "-c", logins],
            env,
            "creating the login roles",
        )
        server = PostgresServer(
            host=container.get_container_host_ip(),
            port=int(container.get_exposed_port(5432)),
            admin_password=admin_password,
            login_password=login_password,
        )
    except BaseException:
        container.stop()
        raise
    return RunningServer(container=container, server=server)


def server_session() -> Iterator[PostgresServer]:
    running = start_server()
    try:
        yield running.server
    finally:
        running.container.stop()
