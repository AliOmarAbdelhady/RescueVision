"""Compute version-pinned scene and building embeddings in bounded batches."""

from __future__ import annotations

import asyncio
import json
from typing import TYPE_CHECKING

from rescuevision_api.jobs import ai, damage
from rescuevision_api.jobs.damage import InvalidAnalysisError
from rescuevision_api.jobs.vision import frames_for

if TYPE_CHECKING:
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Job, Pool


async def embed(pool: Pool, client: ai.Client, job: Job) -> None:
    async with pool.connection() as conn, conn.transaction():
        frames = await frames_for(conn, job, embedding=True)
        if await (
            await conn.execute(
                "SELECT 1 FROM inference_runs WHERE job_id=%s AND status='SUCCEEDED'", (job.id,)
            )
        ).fetchone():
            return
    rows = []
    for frame in frames:
        reply = await client.infer("ai-embed", frame.request(job))
        if not reply.results or not isinstance(reply.results[0], ai.Embedding):
            raise InvalidAnalysisError
        vector = reply.results[0].vector
        if not any(vector):
            raise InvalidAnalysisError
        rows.append({"image": str(frame.id), "value": json.dumps(vector, allow_nan=False)})
    source = frames[0]
    async with pool.connection() as conn, conn.transaction():
        await conn.execute("SELECT id FROM processing_jobs WHERE id=%s FOR UPDATE", (job.id,))
        if frames != await frames_for(conn, job, embedding=True):
            raise InvalidAnalysisError
        await conn.execute(
            """
           INSERT INTO inference_runs(job_id,model_id,image_session_id,model_digest,status,
                                      started_at,finished_at)
           SELECT id,%s,%s,%s,'SUCCEEDED',started_at,now() FROM processing_jobs WHERE id=%s
        """,
            (source.model, source.capture, source.digest, job.id),
        )
        await conn.execute(
            """
           INSERT INTO image_embeddings(model_id,incident_id,source_kind,image_id,embedding)
           SELECT %s,%s,'SCENE_TILE',image,value::vector
           FROM jsonb_to_recordset(%s::jsonb) AS samples(image uuid,value text)
        """,
            (source.model, job.incident, json.dumps(rows)),
        )


async def embed_building(pool: Pool, storage: Quarantine, client: ai.Client, job: Job) -> None:
    async with pool.connection() as conn, conn.transaction():
        source = await damage.raster_source(conn, job)
        if source.crop is None:
            raise InvalidAnalysisError
        if await (
            await conn.execute(
                "SELECT 1 FROM inference_runs WHERE job_id=%s AND status='SUCCEEDED'", (job.id,)
            )
        ).fetchone():
            return
    (tile,) = await damage.prepare_tiles(storage, source, job)
    try:
        reply = await client.infer("ai-embed", damage.tile_request(job, source, tile))
    finally:
        await asyncio.to_thread(storage.client.delete_object, Bucket=storage.bucket, Key=tile.key)
    if reply.failure in {"timeout", "overloaded"}:
        raise ai.UnavailableError
    if (
        not reply.results
        or len(reply.results) != 1
        or not isinstance(reply.results[0], ai.Embedding)
    ):
        raise InvalidAnalysisError
    vector = reply.results[0].vector
    if not any(vector):
        raise InvalidAnalysisError
    async with pool.connection() as conn, conn.transaction():
        await conn.execute("SELECT id FROM processing_jobs WHERE id=%s FOR UPDATE", (job.id,))
        if await damage.raster_source(conn, job) != source:
            raise InvalidAnalysisError
        await conn.execute(
            """
            WITH installed AS (
              INSERT INTO inference_runs(job_id,model_id,post_raster_id,model_digest,
                                         status,started_at,finished_at)
              SELECT id,%s,%s,%s,'SUCCEEDED',started_at,now() FROM processing_jobs
              WHERE id=%s AND NOT EXISTS (
                SELECT FROM inference_runs WHERE job_id=%s AND status='SUCCEEDED')
              RETURNING model_id
            )
            INSERT INTO image_embeddings(model_id,incident_id,source_kind,building_id,embedding)
            SELECT model_id,%s,'BUILDING_CROP',%s,%s::vector FROM installed
            """,
            (
                source.model,
                source.raster,
                source.digest,
                job.id,
                job.id,
                job.incident,
                job.payload["building_id"],
                json.dumps(vector, allow_nan=False),
            ),
        )
