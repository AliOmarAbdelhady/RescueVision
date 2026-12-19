"""Register accepted, hash-pinned map products. A job UUID is its product UUID."""

from __future__ import annotations

import asyncio
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import TYPE_CHECKING
from uuid import UUID

import rasterio
from botocore.exceptions import BotoCoreError, ClientError
from rasterio.errors import RasterioError
from rasterio.warp import transform_bounds

if TYPE_CHECKING:
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Connection, Job


class InvalidProductError(Exception):
    """The uploaded bytes or the registration scope changed."""


class StorageError(Exception):
    """Object storage cannot currently provide the product."""


def check(
    storage: Quarantine, key: str, digest: str, *, mesh: bool
) -> tuple[float, float, float, float] | None:
    try:
        with TemporaryDirectory() as directory:
            path = Path(directory) / "product"
            body = storage.client.get_object(Bucket=storage.bucket, Key=key)["Body"]
            checksum = hashlib.sha256()
            try:
                with path.open("wb") as stream:
                    for block in body.iter_chunks(1024 * 1024):
                        if stream.tell() + len(block) > 2**31:
                            raise InvalidProductError
                        checksum.update(block)
                        if not mesh:
                            stream.write(block)
            finally:
                body.close()
            if checksum.hexdigest() != digest:
                raise InvalidProductError
            if mesh:
                return None
            with (
                rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO"),
                rasterio.open(path, driver="GTiff") as raster,
            ):
                return transform_bounds(raster.crs, "EPSG:4326", *raster.bounds)
    except (ValueError, RasterioError) as exc:
        raise InvalidProductError from exc
    except (ClientError, BotoCoreError, OSError) as exc:
        raise StorageError from exc


async def register(conn: Connection, storage: Quarantine, job: Job) -> None:
    mesh = job.payload.get("product_type") == "MESH_3D_TILES"
    async with conn.transaction():
        row = await (
            await conn.execute(
                """
           SELECT f.storage_key,f.sha256 FROM media_files f JOIN platform.upload_intents u
             ON u.result_id=f.id JOIN processing_jobs j ON j.requested_by=u.owner_user_id
           WHERE u.incident_id=%s AND j.id=%s AND j.lease_token=%s AND u.incident_id=j.incident_id
             AND u.purpose='RASTER_PRODUCT' AND u.status='ACCEPTED' AND f.mime_type=%s
             AND u.id::text=j.payload->>'intent_id' AND f.sha256=j.payload->>'expected_sha256'
        """,
                (job.incident, job.id, job.token, "application/zip" if mesh else "image/tiff"),
            )
        ).fetchone()
    if not row or not row[0].startswith(f"incidents/{job.incident}/media/"):
        raise InvalidProductError
    bounds = await asyncio.to_thread(check, storage, row[0], row[1], mesh=mesh)
    async with conn.transaction():
        if await (
            await conn.execute("SELECT id FROM raster_products WHERE id=%s", (job.id,))
        ).fetchone():
            return
        current = await (
            await conn.execute(
                """
          SELECT j.session_id,j.correlation_id FROM processing_jobs j
          JOIN incidents i ON i.id=j.incident_id JOIN users u ON u.id=j.requested_by
          JOIN incident_agencies a ON a.incident_id=i.id AND a.agency_id=u.agency_id
          JOIN role_permissions p ON p.role_code=u.role_code AND p.permission_code='analysis.run'
          JOIN capture_sessions s ON s.incident_id=i.id AND s.id=j.session_id
          WHERE j.id=%s AND j.incident_id=%s AND j.lease_token=%s AND j.status='RUNNING'
          AND j.lease_expires_at>now() AND j.job_type='REGISTER_RASTER' AND u.status='ACTIVE'
          AND a.status='ACTIVE' AND NOT i.is_historical AND i.status<>'CLOSED' FOR UPDATE OF j
        """,
                (job.id, job.incident, job.token),
            )
        ).fetchone()
        if not current:
            raise InvalidProductError
        result = await conn.execute(
            """
          WITH area AS (SELECT ST_GeomFromGeoJSON(%s) AS geom)
          INSERT INTO raster_products(id,session_id,product_type,storage_key,resolution_m,bounds)
          SELECT %s,%s,%s,%s,%s,geom FROM area
          WHERE %s OR ST_HausdorffDistance(geom,ST_MakeEnvelope(%s,%s,%s,%s,4326))<0.000001
        """,
            (
                json.dumps(job.payload["bounds"]),
                job.id,
                current[0],
                job.payload["product_type"],
                row[0],
                job.payload.get("resolution_m"),
                mesh,
                *(bounds or (0, 0, 0, 0)),
            ),
        )
        if result.rowcount != 1:
            raise InvalidProductError
        await conn.execute(
            """
          SELECT platform.append_event_worker(%s,'layer.available',1,'[{"all":true}]',
                  jsonb_build_object('job_id',%s::uuid,'layer','rasters'),%s,NULL)
        """,
            (job.incident, job.id, current[1]),
        )


@dataclass(frozen=True, slots=True)
class IngestProductSpec:
    product_id: UUID
    session_id: UUID
    product_type: str
    storage_key: str
    bounds: tuple[float, float, float, float] | None
    resolution_m: float | None = None


async def register_ingest_product(
    conn: Connection,
    job: Job,
    spec: IngestProductSpec,
) -> UUID:
    """Register a verified bulk-ingest orthomosaic or 3D tileset into raster_products.

    Must be called inside an open transaction after ``check()`` verified the bytes.
    Enforces the same authorization, lease, bounds, and layer.available path as ``register()``.
    """
    mesh = spec.product_type == "MESH_3D_TILES"
    if not spec.storage_key.startswith(f"incidents/{job.incident}/media/"):
        raise InvalidProductError
    if not mesh and spec.bounds is None:
        raise InvalidProductError
    if await (
        await conn.execute(
            "SELECT id FROM public.raster_products WHERE id = %s", (spec.product_id,)
        )
    ).fetchone():
        return spec.product_id
    current = await (
        await conn.execute(
            """
          SELECT j.correlation_id FROM public.processing_jobs j
          JOIN public.incidents i ON i.id = j.incident_id
          JOIN public.users u ON u.id = j.requested_by
          JOIN public.incident_agencies a ON a.incident_id = i.id AND a.agency_id = u.agency_id
          JOIN public.role_permissions p
            ON p.role_code = u.role_code AND p.permission_code = 'analysis.run'
          JOIN public.capture_sessions s ON s.incident_id = i.id AND s.id = %s
          WHERE j.id = %s AND j.incident_id = %s AND j.lease_token = %s
            AND j.status = 'RUNNING' AND j.lease_expires_at > now()
            AND j.job_type = 'REGISTER_RASTER' AND u.status = 'ACTIVE'
            AND a.status = 'ACTIVE' AND NOT i.is_historical AND i.status <> 'CLOSED'
          FOR UPDATE OF j
        """,
            (spec.session_id, job.id, job.incident, job.token),
        )
    ).fetchone()
    if not current:
        raise InvalidProductError
    if mesh:
        result = await conn.execute(
            """
          INSERT INTO public.raster_products (
              id, session_id, product_type, storage_key, resolution_m, bounds
          )
          SELECT %s, %s, %s::raster_type, %s, %s, ST_Envelope(i.area)
            FROM public.incidents i
           WHERE i.id = %s
          ON CONFLICT (id) DO NOTHING
        """,
            (
                spec.product_id,
                spec.session_id,
                spec.product_type,
                spec.storage_key,
                spec.resolution_m,
                job.incident,
            ),
        )
    elif spec.bounds is not None:
        west, south, east, north = spec.bounds
        result = await conn.execute(
            """
          INSERT INTO public.raster_products (
              id, session_id, product_type, storage_key, resolution_m, bounds
          ) VALUES (
              %s, %s, %s::raster_type, %s, %s, ST_MakeEnvelope(%s, %s, %s, %s, 4326)
          )
          ON CONFLICT (id) DO NOTHING
        """,
            (
                spec.product_id,
                spec.session_id,
                spec.product_type,
                spec.storage_key,
                spec.resolution_m,
                west,
                south,
                east,
                north,
            ),
        )
    if result.rowcount != 1:
        raise InvalidProductError
    await conn.execute(
        """
      SELECT platform.append_event_worker(%s, 'layer.available', 1, '[{"all":true}]',
              jsonb_build_object('job_id', %s::uuid, 'layer', 'rasters'), %s, NULL)
    """,
        (job.incident, job.id, current[0]),
    )
    return spec.product_id
