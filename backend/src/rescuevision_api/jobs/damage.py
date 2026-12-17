"""Windowed orthomosaic analysis. Never promote a machine proposal to a verdict."""

from __future__ import annotations

import asyncio
import hashlib
import json
import math
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING
from uuid import UUID, uuid5

import rasterio
from botocore.exceptions import BotoCoreError, ClientError
from rasterio.errors import RasterioError
from rasterio.io import DatasetWriter, MemoryFile
from rasterio.warp import transform_bounds
from rasterio.windows import Window, from_bounds

from rescuevision_api.core.storage import Quarantine
from rescuevision_api.jobs import ai
from rescuevision_api.jobs.validation import MAX_DECODED

if TYPE_CHECKING:
    from rescuevision_api.jobs.worker import Connection, Job, Pool

TILE = 1024
MAX_TILES = 512
MAX_RESULTS = 10000
MAX_FILE = 512 * 1024 * 1024


class InvalidAnalysisError(Exception):
    """A non-retryable missing source or invalid analysis input."""


@dataclass(frozen=True, slots=True)
class Source:
    key: str
    checksum: str
    resolution: float
    raster: UUID
    model: UUID
    name: str
    version: str
    digest: str
    correlation: UUID
    crop: list[float] | None = None


@dataclass(frozen=True, slots=True)
class Tile:
    identifier: UUID
    key: str
    digest: str
    crs: str
    bounds: tuple[float, float, float, float]


@dataclass(frozen=True, slots=True)
class Proposal:
    row: ai.Damage
    tile: Tile

    def record(self) -> dict[str, object]:
        west, south, east, north = self.tile.bounds
        left, top, right, bottom = self.row.bbox
        return {
            "west": west + (east - west) * left,
            "east": west + (east - west) * right,
            "north": north - (north - south) * top,
            "south": north - (north - south) * bottom,
            "grade": self.row.grade,
            "confidence": self.row.confidence,
            "probabilities": self.row.probabilities,
        }


async def raster_source(conn: Connection, job: Job) -> Source:
    row = await (
        await conn.execute(
            """
        SELECT r.storage_key,f.sha256,r.resolution_m::float8,r.id,m.id,m.name,m.version,
               m.weights_sha256,j.correlation_id,
               CASE WHEN b.id IS NOT NULL THEN ARRAY[ST_XMin(b.footprint),ST_YMin(b.footprint),
                 ST_XMax(b.footprint),ST_YMax(b.footprint)] END
        FROM processing_jobs j JOIN capture_sessions s ON s.id=j.session_id
        JOIN raster_products r ON r.session_id=s.id AND r.id::text=j.payload->>'raster_id'
        JOIN media_files f ON f.storage_key=r.storage_key
        JOIN platform.upload_intents intent ON intent.result_id=f.id
         AND intent.incident_id=s.incident_id
        JOIN ai_models m ON m.id::text=j.payload->>'model_id' AND m.is_active
        JOIN incidents i ON i.id=s.incident_id
        LEFT JOIN buildings b ON b.id=(j.payload->>'building_id')::uuid
          AND b.incident_id=j.incident_id AND ST_Covers(r.bounds,b.footprint)
        JOIN users u ON u.id=j.requested_by JOIN incident_agencies a
          ON a.agency_id=u.agency_id AND a.incident_id=i.id
        JOIN role_permissions rp ON rp.role_code=u.role_code AND rp.permission_code='analysis.run'
        WHERE j.id=%s AND j.incident_id=%s AND j.incident_id=s.incident_id
          AND NOT i.is_historical AND i.status<>'CLOSED' AND u.status='ACTIVE' AND a.status='ACTIVE'
          AND j.lease_token=%s AND j.lease_expires_at>now() AND j.status='RUNNING'
          AND j.job_type=%s AND r.product_type='ORTHOMOSAIC' AND r.resolution_m>0
          AND ((j.job_type='ANALYZE' AND m.task='DAMAGE_CLASSIFICATION' AND b.id IS NULL)
            OR (j.job_type='EMBED' AND m.task='IMAGE_EMBEDDING' AND b.id IS NOT NULL
                AND s.phase='POST_EVENT'))
          AND intent.purpose='RASTER_PRODUCT'
          AND intent.status='ACCEPTED' AND j.correlation_id IS NOT NULL
    """,
            (job.id, job.incident, job.token, job.kind),
        )
    ).fetchone()
    if not row or not row[0].startswith(f"incidents/{job.incident}/media/"):
        raise InvalidAnalysisError
    return Source(*row)


def _download(storage: Quarantine, source: Source, path: Path) -> None:
    stream = storage.client.get_object(Bucket=storage.bucket, Key=source.key)["Body"]
    digest = hashlib.sha256()
    try:
        with path.open("wb") as output:
            for block in stream.iter_chunks(1024 * 1024):
                if output.tell() + len(block) > MAX_FILE:
                    raise InvalidAnalysisError
                digest.update(block)
                output.write(block)
    finally:
        stream.close()
    if digest.hexdigest() != source.checksum:
        raise InvalidAnalysisError


def _windows(width: int, height: int, crop: Window | None) -> Iterator[Window]:
    if crop is not None:
        left, top = math.floor(crop.col_off), math.floor(crop.row_off)
        right = math.ceil(crop.col_off + crop.width)
        bottom = math.ceil(crop.row_off + crop.height)
        if not (0 <= left < right <= width and 0 <= top < bottom <= height):
            raise InvalidAnalysisError
        if max(right - left, bottom - top) > TILE:
            raise InvalidAnalysisError
        yield Window(left, top, right - left, bottom - top)
        return
    for top in range(0, height, TILE):
        for left in range(0, width, TILE):
            yield Window(left, top, min(TILE, width - left), min(TILE, height - top))


def _tiles(storage: Quarantine, job: Job, path: Path, crop: list[float] | None) -> list[Tile]:
    tiles = []
    with (
        rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO"),
        rasterio.open(path, driver="GTiff") as data,
    ):
        epsg = data.crs.to_epsg() if data.crs else None
        count = math.ceil(data.width / TILE) * math.ceil(data.height / TILE)
        if (
            not epsg
            or count > MAX_TILES
            or data.width * data.height * data.count * 8 > MAX_DECODED
            or data.transform.b
            or data.transform.d
            or data.transform.a <= 0
            or data.transform.e >= 0
        ):
            raise InvalidAnalysisError
        window_crop = None
        if crop is not None:
            extent = transform_bounds("EPSG:4326", data.crs, crop[0], crop[1], crop[2], crop[3])
            window_crop = from_bounds(*extent, transform=data.transform)
        for window in _windows(data.width, data.height, window_crop):
            left, top = int(window.col_off), int(window.row_off)
            width, height = int(window.width), int(window.height)
            bounds = transform_bounds(data.crs, "EPSG:4326", *data.window_bounds(window))
            identifier = uuid5(job.token if crop is not None else job.id, f"{left}-{top}")
            key = f"incidents/{job.incident}/jobs/{job.id}/{identifier}.tif"
            with MemoryFile() as mem:
                with mem.open(
                    driver="GTiff",
                    width=width,
                    height=height,
                    count=data.count,
                    dtype=data.dtypes[0],
                    crs=data.crs,
                    transform=data.window_transform(window),
                ) as tile:
                    if not isinstance(tile, DatasetWriter):
                        raise InvalidAnalysisError
                    tile.write(data.read(window=window))
                content = mem.read()
            storage.client.put_object(
                Bucket=storage.bucket, Key=key, Body=content, ContentType="image/tiff"
            )
            tiles.append(
                Tile(identifier, key, hashlib.sha256(content).hexdigest(), f"EPSG:{epsg}", bounds)
            )
    return tiles


async def _progress(conn: Connection, job: Job, pct: int) -> None:
    async with conn.transaction():
        updated = await conn.execute(
            """
           UPDATE processing_jobs SET progress_pct=%s WHERE id=%s AND lease_token=%s
            AND status='RUNNING' AND lease_expires_at>now() AND progress_pct<%s
        """,
            (pct, job.id, job.token, pct),
        )
        if updated.rowcount:
            await conn.execute(
                """
              SELECT platform.append_event_worker(incident_id,'job.progress',1,
                jsonb_build_array(jsonb_build_object('users',jsonb_build_array(requested_by))),
                jsonb_build_object('job_id',id,'progress_pct',progress_pct),correlation_id,NULL)
              FROM processing_jobs WHERE id=%s
            """,
                (job.id,),
            )


async def _store(conn: Connection, job: Job, source: Source, proposals: list[Proposal]) -> None:
    async with conn.transaction():
        locked = await (
            await conn.execute(
                """
           SELECT id FROM processing_jobs WHERE id=%s AND lease_token=%s
             AND status='RUNNING' AND lease_expires_at>now() FOR UPDATE
        """,
                (job.id, job.token),
            )
        ).fetchone()
        if not locked or await raster_source(conn, job) != source:
            raise InvalidAnalysisError
        run = await (
            await conn.execute(
                """
           INSERT INTO inference_runs(job_id,model_id,post_raster_id,model_digest,
                                       status,started_at,finished_at)
           SELECT id,%s,%s,%s,'SUCCEEDED',started_at,now() FROM processing_jobs WHERE id=%s
           RETURNING id
        """,
                (source.model, source.raster, source.digest, job.id),
            )
        ).fetchone()
        if not run:
            raise InvalidAnalysisError
        await conn.execute(
            """
           WITH predictions AS (
              SELECT ST_MakeEnvelope(west,south,east,north,4326) AS geom,grade,
                     confidence,probabilities AS p
              FROM jsonb_to_recordset(%s::jsonb) AS f(west float8,south float8,east float8,
                   north float8,grade text,confidence float8,probabilities numeric[])
           ), matched AS (
              SELECT DISTINCT ON (b.id) b.id,p.grade,p.p
              FROM predictions p JOIN buildings b
                ON ST_Covers(p.geom,ST_PointOnSurface(b.footprint))
              WHERE b.incident_id=%s AND b.footprint && p.geom
              ORDER BY b.id,p.confidence DESC,p.grade
           )
           INSERT INTO building_assessments(building_id,inference_run_id,method,damage_grade,
                                    p_no_damage,p_minor,p_major,p_destroyed,review_status,is_current)
           SELECT id,%s,'AI_POST_ONLY',grade::damage_grade,p[1],p[2],p[3],p[4],'PENDING',false
           FROM matched
        """,
            (json.dumps([p.record() for p in proposals], allow_nan=False), job.incident, run[0]),
        )
        await conn.execute(
            """
           SELECT platform.append_event_worker(%s,'layer.available',1,'[{"all":true}]',
                   jsonb_build_object('job_id',%s::uuid,'layer','damage'),%s,NULL)
        """,
            (job.incident, job.id, source.correlation),
        )


async def prepare_tiles(storage: Quarantine, source: Source, job: Job) -> list[Tile]:
    try:
        with TemporaryDirectory() as folder:
            path = Path(folder) / "raster.tif"
            await asyncio.to_thread(_download, storage, source, path)
            return await asyncio.to_thread(_tiles, storage, job, path, source.crop)
    except (RasterioError, ValueError, OverflowError) as exc:
        raise InvalidAnalysisError from exc
    except (BotoCoreError, ClientError, OSError) as exc:
        raise ai.UnavailableError from exc


def tile_request(job: Job, source: Source, tile: Tile) -> ai.Inference:
    return ai.Inference(
        job_id=job.id,
        tile_id=tile.identifier,
        input_key=tile.key,
        input_sha256=tile.digest,
        crs=tile.crs,
        units="m",
        gsd_m=source.resolution,
        model=source.name,
        model_version=source.version,
        model_digest=source.digest,
        deadline=datetime.now(UTC) + timedelta(seconds=45),
    )


async def analyze(pool: Pool, storage: Quarantine, client: ai.Client, job: Job) -> None:
    async with pool.connection() as conn, conn.transaction():
        source = await raster_source(conn, job)
        if await (
            await conn.execute(
                "SELECT 1 FROM inference_runs WHERE job_id=%s AND status='SUCCEEDED'", (job.id,)
            )
        ).fetchone():
            return
    tiles = await prepare_tiles(storage, source, job)
    proposals: list[Proposal] = []
    for index, tile in enumerate(tiles, 1):
        request = tile_request(job, source, tile)
        reply = await client.infer("ai-damage", request)
        if reply.failure in {"timeout", "overloaded"}:
            raise ai.UnavailableError
        if reply.failure:
            raise InvalidAnalysisError
        proposals.extend(
            Proposal(row, tile) for row in reply.results or [] if isinstance(row, ai.Damage)
        )
        if len(proposals) > MAX_RESULTS:
            raise InvalidAnalysisError
        async with pool.connection() as conn:
            await _progress(conn, job, index * 95 // len(tiles))
    async with pool.connection() as conn:
        await _store(conn, job, source, proposals)
