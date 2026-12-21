"""Pinned private SeaweedFS fixture for integration tests."""

import asyncio
import json
from collections.abc import AsyncIterator, Iterator
from contextlib import suppress
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING

import httpx
import pytest
from asgi_lifespan import LifespanManager
from botocore.exceptions import BotoCoreError, ClientError
from rescuevision_api.core.storage import Quarantine, create_s3_client
from rescuevision_api.main import Replacements
from testcontainers.core.container import DockerContainer

from tests.fixtures.app import build_app, ok_probe
from tests.fixtures.database import IsolatedDatabase, point_ryuk_at_the_vm_socket

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client

IMAGE = (
    "chrislusf/seaweedfs:4.58@"
    "sha256:f26673b1a6c7545d8b68f70513ebe07b71d2c5d1173357039e5b679bcb5ea168"
)


@pytest.fixture
def storage_config(database: IsolatedDatabase) -> Iterator[Path]:
    # Colima shares the home directory but not the macOS pytest temp folder.
    with TemporaryDirectory(dir=Path.home()) as folder:
        config = Path(folder) / "s3.json"
        _write_config(config, database)
        yield config


def _write_config(config: Path, database: IsolatedDatabase) -> None:
    credentials = database.settings()
    config.write_text(
        json.dumps(
            {
                "identities": [
                    {
                        "name": "fixture",
                        "credentials": [
                            {
                                "accessKey": credentials.s3_access_key_id.get_secret_value(),
                                "secretKey": credentials.s3_secret_access_key.get_secret_value(),
                            }
                        ],
                        "actions": ["Admin", "Read", "Write", "List"],
                    }
                ]
            }
        )
    )


def _prepare_bucket(client: "S3Client", bucket: str) -> None:
    """Ready means a file can be saved, which is later than the port opening."""
    with suppress(client.exceptions.BucketAlreadyOwnedByYou, client.exceptions.BucketAlreadyExists):
        client.create_bucket(Bucket=bucket)
    client.put_object(Bucket=bucket, Key="provision/ready", Body=b"ready")
    client.delete_object(Bucket=bucket, Key="provision/ready")


@pytest.fixture
async def store(database: IsolatedDatabase, storage_config: Path) -> AsyncIterator[Quarantine]:
    point_ryuk_at_the_vm_socket()
    container = (
        DockerContainer(IMAGE)
        .with_kwargs(platform="linux/amd64")
        .with_volume_mapping(str(storage_config), "/etc/s3.json", mode="ro")
        .with_exposed_ports(8333)
        .with_command(
            "server -dir=/data -s3 -s3.config=/etc/s3.json -ip=127.0.0.1 -ip.bind=0.0.0.0"
            " -master.volumeSizeLimitMB=1024 -volume.max=64"
        )
    )
    await asyncio.to_thread(container.start)
    try:
        endpoint = f"http://127.0.0.1:{container.get_exposed_port(8333)}"
        settings = database.settings(s3_endpoint_url=endpoint, readiness_timeout_s=5.0)
        client = create_s3_client(settings)
        try:
            async with asyncio.timeout(90):
                for _ in range(90):
                    try:
                        await asyncio.to_thread(_prepare_bucket, client, settings.s3_bucket)
                        break
                    except (BotoCoreError, ClientError, OSError):
                        await asyncio.sleep(1)
                else:
                    pytest.fail("SeaweedFS failed to create the private test bucket")
            yield Quarantine(client, settings.s3_bucket)
        finally:
            client.close()
    finally:
        await asyncio.to_thread(container.stop)


@pytest.fixture
async def upload_api(
    database: IsolatedDatabase, fakes: Replacements, store: Quarantine
) -> AsyncIterator[httpx.AsyncClient]:
    settings = database.settings(
        s3_endpoint_url=store.client.meta.endpoint_url,
        console_origin=store.client.meta.endpoint_url.replace("127.0.0.1", "localhost"),
        readiness_timeout_s=5.0,
    )
    app = build_app(settings, {"database": ok_probe, "storage": ok_probe}, fakes=fakes)
    async with (
        LifespanManager(app) as manager,
        httpx.AsyncClient(
            transport=httpx.ASGITransport(app=manager.app), base_url="https://test"
        ) as client,
    ):
        yield client
