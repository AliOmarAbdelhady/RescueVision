"""Compute version-pinned scene embeddings in bounded batches."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from rescuevision_api.jobs import ai
from rescuevision_api.jobs.damage import InvalidAnalysisError
from rescuevision_api.jobs.vision import frames_for

if TYPE_CHECKING:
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
