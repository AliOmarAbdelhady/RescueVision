"""Object storage (SeaweedFS S3) client settings (docs/backend-plan/06).

SeaweedFS needs path-style addressing and signature v4, and does not support the
newer default request checksums, so they are sent only when an operation requires
them. Pre-signed URLs and uploads come in step 4.3.
"""

from __future__ import annotations

import asyncio
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from rescuevision_api.core.settings import Settings

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client


# botocore is synchronous. Its readiness calls run on their own two threads, so a
# stalled DNS lookup or socket can never take the default thread pool with it.
_PROBE_THREADS = ThreadPoolExecutor(max_workers=2, thread_name_prefix="rv-s3-probe")


class StorageUnavailableError(RuntimeError):
    """Object storage did not answer in time. Carries no endpoint or key."""


def create_s3_client(settings: Settings) -> S3Client:
    config = Config(
        signature_version="s3v4",
        s3={"addressing_style": "path"},
        connect_timeout=settings.readiness_timeout_s,
        read_timeout=settings.readiness_timeout_s,
        retries={"total_max_attempts": 1, "mode": "standard"},
        request_checksum_calculation="when_required",
        response_checksum_validation="when_required",
    )
    return boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        region_name=settings.s3_region,
        aws_access_key_id=settings.s3_access_key_id.get_secret_value(),
        aws_secret_access_key=settings.s3_secret_access_key.get_secret_value(),
        config=config,
    )


async def ping_bucket(client: S3Client, bucket: str, timeout_s: float) -> None:
    """``HEAD`` the bucket or raise ``StorageUnavailableError``."""
    try:
        async with asyncio.timeout(timeout_s):
            await asyncio.get_running_loop().run_in_executor(
                _PROBE_THREADS, lambda: client.head_bucket(Bucket=bucket)
            )
    except (BotoCoreError, ClientError, OSError, TimeoutError) as err:
        raise StorageUnavailableError from err
