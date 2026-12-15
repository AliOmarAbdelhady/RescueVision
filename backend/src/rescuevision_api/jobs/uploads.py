"""Durable upload work. A lost connection releases the row for the next worker."""

from __future__ import annotations

import asyncio
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING, Any
from uuid import UUID

from botocore.exceptions import BotoCoreError, ClientError
from psycopg.rows import dict_row

from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs.validation import RejectedFileError, Verified, validate

if TYPE_CHECKING:
    from rescuevision_api.jobs.worker import Connection, Pool


def _download(storage: Quarantine, row: dict[str, Any], path: Path) -> Verified:
    response = storage.client.get_object(Bucket=storage.bucket, Key=row["quarantine_key"])
    stream = response["Body"]
    try:
        if response["ContentLength"] != row["declared_size"]:
            raise RejectedFileError("size_mismatch")
        with path.open("wb") as file:
            for block in stream.iter_chunks(1024 * 1024):
                file.write(block)
    finally:
        stream.close()
    return validate(
        path, row["declared_mime"], row["declared_size"], row["metadata"].get("client_sha256")
    )


async def _promote(conn: Connection, storage: Quarantine, row: dict[str, Any], path: Path) -> UUID:
    verified = await asyncio.to_thread(_download, storage, row, path)
    await conn.execute(
        "SELECT pg_advisory_xact_lock(hashtextextended(%s, 432))", (verified.digest,)
    )
    duplicate = await (
        await conn.execute(
            """
        SELECT 1 FROM images WHERE sha256=%s AND session_id=%s UNION ALL
        SELECT 1 FROM media_files WHERE sha256=%s AND %s::uuid IS NULL
          AND uploaded_by_user IS NOT DISTINCT FROM %s
          AND uploaded_by_citizen IS NOT DISTINCT FROM %s LIMIT 1
    """,
            (
                verified.digest,
                row["session_id"],
                verified.digest,
                row["session_id"],
                row["owner_user_id"],
                row["owner_citizen_id"],
            ),
        )
    ).fetchone()
    if duplicate:
        raise RejectedFileError("duplicate")
    result: UUID = row["id"]
    incident = row["incident_id"]
    prefix = f"incidents/{incident}" if incident else f"citizens/{row['owner_citizen_id']}"
    if row["session_id"]:
        key = f"{prefix}/captures/{row['session_id']}/raw/{result}"
        metadata = row["metadata"]
        await conn.execute(
            """
          INSERT INTO images(id,session_id,media_kind,frame_index,storage_key,sha256,
                             width_px,height_px,spectral_band)
          VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s)
        """,
            (
                result,
                row["session_id"],
                metadata["media_kind"],
                metadata["frame_index"],
                key,
                verified.digest,
                verified.width,
                verified.height,
                metadata["spectral_band"],
            ),
        )
    else:
        key = f"{prefix}/media/{result}"
        await conn.execute(
            """
          INSERT INTO media_files(id,storage_key,mime_type,sha256,
                                  uploaded_by_user,uploaded_by_citizen)
          VALUES (%s,%s,%s,%s,%s,%s)
        """,
            (
                result,
                key,
                row["declared_mime"],
                verified.digest,
                row["owner_user_id"],
                row["owner_citizen_id"],
            ),
        )
    # Promote the verified local bytes. A client may still hold a valid quarantine PUT.
    await asyncio.to_thread(
        storage.client.upload_file,
        str(path),
        storage.bucket,
        key,
        ExtraArgs={"ContentType": row["declared_mime"]},
    )
    return result


async def validate_one(conn: Connection, storage: Quarantine) -> bool:
    async with conn.transaction():
        async with conn.cursor(row_factory=dict_row) as cursor:
            await cursor.execute("""
              SELECT * FROM platform.upload_intents
              WHERE status='UPLOADED' OR (status='PENDING' AND expires_at<=now())
              ORDER BY expires_at,id LIMIT 1 FOR UPDATE SKIP LOCKED
            """)
            row = await cursor.fetchone()
        if row is None:
            return False
        result = None
        reason = None
        status = "EXPIRED"
        if row["status"] == "UPLOADED":
            try:
                with TemporaryDirectory() as folder:
                    result = await _promote(conn, storage, row, Path(folder) / "input")
            except RejectedFileError as exc:
                reason = str(exc)
                status = "REJECTED"
            else:
                status = "ACCEPTED"
        await conn.execute(
            """
            UPDATE platform.upload_intents SET status=%s,result_id=%s,reject_code=%s WHERE id=%s
        """,
            (status, result, reason, row["id"]),
        )
        await conn.execute(
            """
            INSERT INTO platform.deleted_objects(key,reason,s3_upload_id,requested_at)
            VALUES (%s,%s,%s,greatest(now(),%s))
        """,
            (
                row["quarantine_key"],
                status,
                row["s3_upload_id"] if status == "EXPIRED" else None,
                row["expires_at"],
            ),
        )
        return True


async def delete_one(conn: Connection, storage: Quarantine) -> bool:
    async with conn.transaction():
        entry = await (
            await conn.execute("""
            SELECT key,s3_upload_id FROM platform.deleted_objects
            WHERE deleted_at IS NULL AND requested_at<=now()
            ORDER BY requested_at LIMIT 1 FOR UPDATE SKIP LOCKED
        """)
        ).fetchone()
        if entry is None:
            return False
        key, upload = entry
        if upload:
            try:
                await asyncio.to_thread(
                    storage.client.abort_multipart_upload,
                    Bucket=storage.bucket,
                    Key=key,
                    UploadId=upload,
                )
            except ClientError as exc:
                if exc.response.get("Error", {}).get("Code") != "NoSuchUpload":
                    raise
        await asyncio.to_thread(storage.client.delete_object, Bucket=storage.bucket, Key=key)
        await conn.execute(
            "UPDATE platform.deleted_objects SET deleted_at=now() WHERE key=%s", (key,)
        )
        return True


async def process(pool: Pool, storage: Quarantine, stop: asyncio.Event) -> None:
    while not stop.is_set():
        try:
            async with pool.connection() as conn:
                validated = await validate_one(conn, storage)
                deleted = await delete_one(conn, storage)
        except (ClientError, BotoCoreError, OSError):
            await asyncio.sleep(3)
        else:
            if not validated and not deleted:
                await asyncio.sleep(1)
