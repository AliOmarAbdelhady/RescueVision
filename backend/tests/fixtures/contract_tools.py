"""The contract tools container (``contracts/tools``): oasdiff for rule C4 and
openapi-typescript with tsc for rule C1. Built once (the network is needed only
for the first build, T3); files go in through ``put_archive``, never a mount."""

from __future__ import annotations

import hashlib
import io
import tarfile
import uuid
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Final

import docker
from testcontainers.core.container import DockerContainer

from tests.fixtures.database import HarnessError, exec_in_container, point_ryuk_at_the_vm_socket

REPO_ROOT: Final = Path(__file__).resolve().parents[3]
CONTRACTS_DIR: Final = REPO_ROOT / "contracts"
TOOLS_DIR: Final = CONTRACTS_DIR / "tools"
CONTRACT: Final = CONTRACTS_DIR / "openapi.json"
RELEASED_CONTRACT: Final = CONTRACTS_DIR / "released" / "openapi.json"
_IMAGE_INPUTS: Final = ("Dockerfile", "package.json", "package-lock.json")


def tools_image_tag() -> str:
    """The tag names the tools folder's content, so a change is always rebuilt."""
    digest = hashlib.sha256()
    for name in _IMAGE_INPUTS:
        digest.update(name.encode())
        digest.update((TOOLS_DIR / name).read_bytes())
    return f"rescuevision/contract-tools:{digest.hexdigest()[:12]}"


def build_tools_image() -> str:
    """Build the image once. The tag is a content hash, so an image with that tag
    is current; reusing it keeps later runs off the network (``ADD <url>`` would
    otherwise re-check the download on every build)."""
    tag = tools_image_tag()
    client = docker.from_env()
    try:
        try:
            client.images.get(tag)
        except docker.errors.ImageNotFound:
            client.images.build(path=str(TOOLS_DIR), tag=tag, rm=True)
    finally:
        client.close()
    return tag


@dataclass(frozen=True)
class ContractTools:
    container: DockerContainer

    def run(self, files: dict[str, str], script: str) -> tuple[int, str]:
        """Copy ``files`` into a fresh folder and run ``script`` there with ``sh``."""
        folder = f"/work/{uuid.uuid4().hex}"
        buffer = io.BytesIO()
        with tarfile.open(fileobj=buffer, mode="w") as tar:
            directory = tarfile.TarInfo(folder.lstrip("/"))
            directory.type = tarfile.DIRTYPE
            directory.mode = 0o755
            directory.uid = directory.gid = 1000
            tar.addfile(directory)
            for name, content in files.items():
                data = content.encode()
                info = tarfile.TarInfo(f"{folder.lstrip('/')}/{name}")
                info.size = len(data)
                info.mode = 0o644
                info.uid = info.gid = 1000
                tar.addfile(info, io.BytesIO(data))
        if not self.container.get_wrapped_container().put_archive("/", buffer.getvalue()):
            msg = "copying files into the contract tools container failed"
            raise HarnessError(msg)
        return exec_in_container(self.container, ["sh", "-ec", f"cd {folder}\n{script}"], {})


def tools_session() -> Iterator[ContractTools]:
    """Start the tools container for the session; always stopped (Ryuk covers a kill)."""
    tag = build_tools_image()
    point_ryuk_at_the_vm_socket()
    container = DockerContainer(tag).with_command(["sleep", "infinity"])
    container.start()
    try:
        yield ContractTools(container)
    finally:
        container.stop()
