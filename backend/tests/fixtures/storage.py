"""Pinned private SeaweedFS fixture for integration tests."""

import asyncio
from collections.abc import AsyncIterator

import pytest
from botocore.exceptions import BotoCoreError, ClientError
from rescuevision_api.core.storage import Quarantine, create_s3_client
from testcontainers.core.container import DockerContainer

from tests.fixtures.database import IsolatedDatabase, point_ryuk_at_the_vm_socket

IMAGE = (
    "chrislusf/seaweedfs:3.97@"
    "sha256:bb05d66d2963b1cc48073190781c3dd29e2c4c88a2ae2986bf58e38c86d89c6e"
)


@pytest.fixture
async def store(database: IsolatedDatabase) -> AsyncIterator[Quarantine]:
    point_ryuk_at_the_vm_socket()
    container = (
        DockerContainer(IMAGE)
        .with_kwargs(platform="linux/amd64")
        .with_exposed_ports(8333)
        .with_command("server -dir=/data -s3 -ip=127.0.0.1 -ip.bind=0.0.0.0")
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
                        await asyncio.to_thread(client.create_bucket, Bucket=settings.s3_bucket)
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
