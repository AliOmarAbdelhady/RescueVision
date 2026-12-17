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

import hashlib
import io
import os
import re
import secrets
import tarfile
import time
import uuid
from collections.abc import Iterator
from dataclasses import dataclass, field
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
IMAGE_DIR: Final = DATABASE_DIR / "test-image"
# The PostGIS image is published for amd64 only; Apple silicon runs it emulated.
PLATFORM: Final = "linux/amd64"
TEMPLATE_DB: Final = "rv_template"
START_TIMEOUT_S: Final = 180.0
_DB_NAME = re.compile(r"^t_[0-9a-f]{16}$")

# Group roles that exist only so the guard tests can inherit from them: a
# superuser and a BYPASSRLS role that own nothing.
GROUPS: Final = {
    "rv_super_group": "NOLOGIN SUPERUSER",
    "rv_bypass_group": "NOLOGIN BYPASSRLS",
}

# Login role -> how it is created. The first four are the real application
# logins (one per group role in 15_security.sql); every other one exists only to
# prove the privileged-login guard refuses it.
LOGINS: Final = {
    "rv_api": "IN ROLE rescuevision_app",
    "rv_citizen_api": "IN ROLE rescuevision_citizen",
    "rv_worker": "IN ROLE rescuevision_worker",
    "rv_bi": "IN ROLE rescuevision_readonly",
    "rv_bypass": "BYPASSRLS IN ROLE rescuevision_app",
    "rv_owner_member": "IN ROLE postgres",
    "rv_chain_super": "IN ROLE rv_super_group, rescuevision_app",
    "rv_chain_bypass": "IN ROLE rv_bypass_group, rescuevision_app",
    # Start as rescuevision_app (ALTER ROLE ... SET role) but are a superuser
    # or have BYPASSRLS themselves.
    "rv_masked_super": "SUPERUSER IN ROLE rescuevision_app",
    "rv_masked_bypass": "BYPASSRLS IN ROLE rescuevision_app",
    # Owns a table in a schema other than public (created by the test).
    "rv_other_owner": "IN ROLE rescuevision_app",
}
_LOGIN_SETUP: Final = [
    "ALTER ROLE rv_masked_super SET role = 'rescuevision_app'",
    "ALTER ROLE rv_masked_bypass SET role = 'rescuevision_app'",
]


class HarnessError(RuntimeError):
    """The test database could not be prepared; the message says which step failed."""


@dataclass(frozen=True, slots=True)
class PostgresServer:
    host: str
    port: int
    # Throwaway per-session passwords, still kept out of reprs and tracebacks.
    admin_password: str = field(repr=False)
    login_password: str = field(repr=False)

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


EXEC_EXIT_TIMEOUT_S = 30.0


def exec_in_container(
    container: DockerContainer, command: list[str], env: dict[str, str]
) -> tuple[int, str]:
    """Run a command in the container and return its exit code and output.

    docker-py's ``exec_run`` reads the exit code once, straight after the output
    ends; on a busy engine the process may not be recorded as finished yet and
    the code comes back as ``None``. Poll until Docker reports the real code.
    """
    wrapped = container.get_wrapped_container()
    if wrapped.client is None:
        msg = "the test container has no Docker client"
        raise HarnessError(msg)
    api = wrapped.client.api
    exec_id = api.exec_create(wrapped.id, command, environment=env)["Id"]
    output = api.exec_start(exec_id)
    text = output.decode(errors="replace") if isinstance(output, bytes) else str(output)
    deadline = time.monotonic() + EXEC_EXIT_TIMEOUT_S
    while True:
        state = api.exec_inspect(exec_id)
        if not state["Running"] and state["ExitCode"] is not None:
            return int(state["ExitCode"]), text
        if time.monotonic() >= deadline:
            msg = f"{command[0]} did not report an exit code within {EXEC_EXIT_TIMEOUT_S:.0f} s"
            raise HarnessError(msg)
        time.sleep(0.05)


def _run(
    container: DockerContainer,
    command: list[str],
    env: dict[str, str],
    step: str,
    *,
    hide: tuple[str, ...] = (),
) -> str:
    """Run a command in the container; on failure raise with its output, with
    every string in ``hide`` (passwords psql may echo back) replaced."""
    exit_code, text = exec_in_container(container, command, env)
    if exit_code != 0:
        for secret in hide:
            text = text.replace(secret, "[hidden]")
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
        exit_code, _ = exec_in_container(container, command, env)
        if exit_code == 0:
            return
        time.sleep(0.5)
    msg = f"PostGIS did not accept TCP connections within {START_TIMEOUT_S:.0f} s"
    raise HarnessError(msg)


def image_tag() -> str:
    """The tag names the Dockerfile's content, so two branches with different test
    images never overwrite each other's tag, and a changed Dockerfile is rebuilt."""
    digest = hashlib.sha256((IMAGE_DIR / "Dockerfile").read_bytes()).hexdigest()[:12]
    return f"rescuevision/postgis-test:18-3.6-{digest}"


def build_image() -> str:
    """Build (or reuse from the Docker cache) the test image. Needs the network only once."""
    tag = image_tag()
    client = docker.from_env()
    try:
        client.images.build(path=str(IMAGE_DIR), tag=tag, platform=PLATFORM, rm=True)
    finally:
        client.close()
    return tag


@dataclass(frozen=True, slots=True)
class RunningServer:
    container: DockerContainer
    server: PostgresServer

    @property
    def admin_env(self) -> dict[str, str]:
        """libpq settings for the owner, from inside the container."""
        return {
            "PGUSER": "postgres",
            "PGPASSWORD": self.server.admin_password,
            "PGHOST": "127.0.0.1",
        }

    def run(self, command: list[str], step: str, env: dict[str, str] | None = None) -> str:
        """Run a command in the container as the owner; raise with its output on failure."""
        return _run(self.container, command, {**self.admin_env, **(env or {})}, step)

    def try_run(self, command: list[str], env: dict[str, str] | None = None) -> tuple[int, str]:
        """Run a command in the container and return its exit code and output."""
        return exec_in_container(self.container, command, {**self.admin_env, **(env or {})})

    def put_files(self, folder: str, files: dict[str, str]) -> None:
        """Write text files into a new folder in the container."""
        buffer = io.BytesIO()
        with tarfile.open(fileobj=buffer, mode="w") as tar:
            for name, content in files.items():
                data = content.encode()
                info = tarfile.TarInfo(f"{folder.strip('/')}/{name}")
                info.size = len(data)
                info.mode = 0o644
                tar.addfile(info, io.BytesIO(data))
        if not self.container.get_wrapped_container().put_archive("/", buffer.getvalue()):
            msg = f"writing files into {folder} failed"
            raise HarnessError(msg)


def point_ryuk_at_the_vm_socket() -> None:
    """Ryuk (testcontainers' clean-up container, which removes our container if the test
    process dies) mounts the Docker socket by its path on the Docker host. Colima and
    Docker Desktop forward a socket that lives under the user's home folder, which does
    not exist inside their VM; there the socket is /var/run/docker.sock. Rootless
    Docker on Linux (/run/user/...) and an explicit override are left alone."""
    if os.environ.get("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE") or os.environ.get(
        "RYUK_DOCKER_SOCKET"
    ):
        return
    detected = Path(testcontainers_config.ryuk_docker_socket)
    if detected.is_relative_to(Path.home()):
        testcontainers_config.ryuk_docker_socket = "/var/run/docker.sock"


def start_server() -> RunningServer:
    tag = build_image()
    point_ryuk_at_the_vm_socket()
    admin_password = secrets.token_urlsafe(24)
    login_password = secrets.token_urlsafe(24)
    container = (
        DockerContainer(tag)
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
        roles = "; ".join(
            [f"CREATE ROLE {name} {options}" for name, options in GROUPS.items()]
            + [
                f"CREATE ROLE {name} LOGIN PASSWORD '{login_password}' {membership}"
                for name, membership in LOGINS.items()
            ]
            + _LOGIN_SETUP
            # Nobody connects to the template, so copying it never races (CREATE
            # DATABASE ... TEMPLATE fails while another session is connected).
            + [f"ALTER DATABASE {TEMPLATE_DB} WITH IS_TEMPLATE true ALLOW_CONNECTIONS false"]
        )
        _run(
            container,
            ["psql", "-v", "ON_ERROR_STOP=1", "-X", "-q", "-d", "postgres", "-c", roles],
            env,
            "creating the login roles",
            hide=(login_password, admin_password),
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


def server_session() -> Iterator[RunningServer]:
    running = start_server()
    try:
        yield running
    finally:
        running.container.stop()
