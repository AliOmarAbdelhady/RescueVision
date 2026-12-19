"""Object storage (SeaweedFS S3) client settings (docs/BACKEND.md, "Jobs, uploads and AI").

SeaweedFS needs path-style addressing and signature v4, and does not support the
newer default request checksums, so they are sent only when an operation requires
them. The quarantine client signs single PUTs and multipart uploads.
"""

from __future__ import annotations

import asyncio
import math
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from rescuevision_api.core.errors import ConflictError, InvalidInputError
from rescuevision_api.core.settings import Settings
from rescuevision_api.core.upload_models import PART_SIZE, CitizenIntent, Complete, Part, Upload

if TYPE_CHECKING:
    from mypy_boto3_s3 import S3Client


# botocore is synchronous. Its readiness calls run on their own two threads, so a
# stalled DNS lookup or socket can never take the default thread pool with it.
_PROBE_THREADS = ThreadPoolExecutor(max_workers=2, thread_name_prefix="rv-s3-probe")


class StorageUnavailableError(RuntimeError):
    """Object storage did not answer in time. Carries no endpoint or key."""


def create_s3_client(settings: Settings, *, signing: bool = False) -> S3Client:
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
        endpoint_url=settings.console_origin if signing else settings.s3_endpoint_url,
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


class Quarantine:
    """Keep signed URLs out of idempotency storage and bind each PUT to its size."""

    def __init__(self, client: S3Client, bucket: str, *, signer: S3Client | None = None) -> None:
        self._signer = signer or client
        self.client = client
        self.bucket = bucket

    def download(self, key: str, lifetime: int) -> str:
        return self._signer.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=lifetime,
            HttpMethod="GET",
        )

    def sign_put_part(
        self,
        key: str,
        *,
        size_bytes: int,
        upload_id: str | None,
        part_number: int,
        lifetime: int = 600,
    ) -> str:
        if upload_id is not None:
            return self._signer.generate_presigned_url(
                "upload_part",
                Params={
                    "Bucket": self.bucket,
                    "Key": key,
                    "UploadId": upload_id,
                    "PartNumber": part_number,
                },
                ExpiresIn=lifetime,
                HttpMethod="PUT",
            )
        return self._signer.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentLength": size_bytes},
            ExpiresIn=lifetime,
            HttpMethod="PUT",
        )

    async def begin(self, key: str, mime: str) -> str:
        response = await asyncio.to_thread(
            self.client.create_multipart_upload, Bucket=self.bucket, Key=key, ContentType=mime
        )
        return response["UploadId"]

    def sign(self, row: CitizenIntent) -> Upload:
        urls = []
        part_size = PART_SIZE if row.s3_upload_id else None
        for part, offset in enumerate(
            range(0, row.declared_size, part_size or row.declared_size), 1
        ):
            params: dict[str, object] = {
                "Bucket": self.bucket,
                "Key": row.quarantine_key,
                "ContentLength": min(part_size or row.declared_size, row.declared_size - offset),
            }
            if row.s3_upload_id:
                params.update(UploadId=row.s3_upload_id, PartNumber=part)
            else:
                params.update(ContentType=row.declared_mime)
            urls.append(
                self._signer.generate_presigned_url(
                    "upload_part" if row.s3_upload_id else "put_object",
                    Params=params,
                    ExpiresIn=min(600, max(1, row.remaining)),
                    HttpMethod="PUT",
                )
            )
        return Upload(
            intent_id=row.intent_id, expires_at=row.expires_at, put_urls=urls, part_size=part_size
        )

    async def complete(self, row: CitizenIntent, body: Complete) -> None:
        if row.s3_upload_id:
            parts = body.multipart_etags or []
            if [p.part_number for p in parts] != list(
                range(1, math.ceil(row.declared_size / PART_SIZE) + 1)
            ):
                raise InvalidInputError("upload_parts_invalid")
            try:
                await asyncio.to_thread(
                    self.client.complete_multipart_upload,
                    Bucket=self.bucket,
                    Key=row.quarantine_key,
                    UploadId=row.s3_upload_id,
                    MultipartUpload={
                        "Parts": [{"PartNumber": p.part_number, "ETag": p.etag} for p in parts]
                    },
                )
            except ClientError as exc:
                # Completion may have committed in S3 before a database rollback.
                if exc.response.get("Error", {}).get("Code") != "NoSuchUpload":
                    raise ConflictError("upload_incomplete") from exc
        elif body.multipart_etags is not None:
            raise InvalidInputError("upload_parts_invalid")
        try:
            head = await asyncio.to_thread(
                self.client.head_object, Bucket=self.bucket, Key=row.quarantine_key
            )
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ConflictError("upload_incomplete") from exc
            raise
        if head["ContentLength"] != row.declared_size:
            raise ConflictError("upload_incomplete")

    async def complete_object(
        self,
        key: str,
        *,
        declared_size: int,
        upload_id: str | None,
        multipart_etags: list[Part] | None,
    ) -> None:
        """Finish any multipart upload and confirm the object exists with exact size (B7)."""
        if upload_id:
            parts = multipart_etags or []
            if [p.part_number for p in parts] != list(
                range(1, math.ceil(declared_size / PART_SIZE) + 1)
            ):
                raise InvalidInputError("upload_parts_invalid")
            try:
                await asyncio.to_thread(
                    self.client.complete_multipart_upload,
                    Bucket=self.bucket,
                    Key=key,
                    UploadId=upload_id,
                    MultipartUpload={
                        "Parts": [{"PartNumber": p.part_number, "ETag": p.etag} for p in parts]
                    },
                )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") != "NoSuchUpload":
                    raise ConflictError("upload_incomplete") from exc
        elif multipart_etags is not None:
            raise InvalidInputError("upload_parts_invalid")
        try:
            head = await asyncio.to_thread(self.client.head_object, Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                raise ConflictError("upload_incomplete") from exc
            raise
        if head["ContentLength"] != declared_size:
            raise ConflictError("upload_incomplete")

    async def _head_part(self, key: str, declared_size: int) -> list[tuple[int, int, str]]:
        try:
            head = await asyncio.to_thread(self.client.head_object, Bucket=self.bucket, Key=key)
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") in {"404", "NoSuchKey", "NotFound"}:
                return []
            raise
        if head.get("ContentLength") == declared_size and head.get("ETag"):
            return [(1, int(head["ContentLength"]), str(head["ETag"]))]
        return []

    async def list_uploaded_parts(
        self, key: str, upload_id: str | None, declared_size: int
    ) -> list[tuple[int, int, str]]:
        """Query storage for parts actually received so resume sends only missing parts."""
        if upload_id is None:
            return await self._head_part(key, declared_size)
        found: list[tuple[int, int, str]] = []
        marker: int | None = None
        while True:
            try:
                if marker is not None:
                    resp = await asyncio.to_thread(
                        self.client.list_parts,
                        Bucket=self.bucket,
                        Key=key,
                        UploadId=upload_id,
                        PartNumberMarker=marker,
                    )
                else:
                    resp = await asyncio.to_thread(
                        self.client.list_parts,
                        Bucket=self.bucket,
                        Key=key,
                        UploadId=upload_id,
                    )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") == "NoSuchUpload":
                    return []
                raise
            for part in resp.get("Parts", []):
                found.append((int(part["PartNumber"]), int(part["Size"]), str(part["ETag"])))
            if not resp.get("IsTruncated"):
                break
            marker = int(resp["NextPartNumberMarker"])
        return sorted(found, key=lambda item: item[0])

    async def abort_multipart(self, key: str, upload_id: str) -> None:
        try:
            await asyncio.to_thread(
                self.client.abort_multipart_upload,
                Bucket=self.bucket,
                Key=key,
                UploadId=upload_id,
            )
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") != "NoSuchUpload":
                raise
