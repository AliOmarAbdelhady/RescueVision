"""Import pre-normalized OSM or Overture GeoJSON within an incident."""

from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING, Annotated, Literal

from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from rescuevision_api.core.inputs import MultiPolygonIn, PolygonRings
from rescuevision_api.jobs import roads
from rescuevision_api.jobs.validation import MAX_FEATURES

if TYPE_CHECKING:
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Connection, Job


class Shape(BaseModel):
    type: Literal["Polygon"]
    coordinates: PolygonRings


class Feature(BaseModel):
    type: Literal["Feature"]
    id: Annotated[str, Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9_.:/-]+$")]
    geometry: Shape


class Footprints(BaseModel):
    type: Literal["FeatureCollection"]
    features: Annotated[list[Feature], Field(min_length=1, max_length=MAX_FEATURES)]


def read_map(storage: Quarantine, key: str, digest: str) -> Footprints:
    raw = roads.checked_geojson(storage, key, digest)
    try:
        collection = Footprints.model_validate_json(raw)
        for item in collection.features:
            MultiPolygonIn(type="MultiPolygon", coordinates=[item.geometry.coordinates])
    except ValidationError as exc:
        raise roads.InvalidNetworkError from exc
    if len({item.id for item in collection.features}) != len(collection.features):
        raise roads.InvalidNetworkError
    return collection


async def load(conn: Connection, storage: Quarantine, job: Job) -> None:
    asset = await roads.source_object(conn, job)
    data = await asyncio.to_thread(read_map, storage, *asset)
    await install(conn, job, data)


async def install(conn: Connection, job: Job, data: Footprints) -> None:
    source = job.payload.get("source")
    if source not in ("OSM", "OVERTURE"):
        raise roads.InvalidNetworkError
    async with conn.transaction():
        current = await (
            await conn.execute(
                """
          SELECT j.correlation_id FROM processing_jobs j JOIN incidents i ON i.id=j.incident_id
          JOIN users u ON u.id=j.requested_by JOIN incident_agencies a
            ON a.agency_id=u.agency_id AND a.incident_id=i.id
          JOIN role_permissions p ON p.role_code=u.role_code AND p.permission_code='analysis.run'
          WHERE j.id=%s AND j.incident_id=%s AND j.status='RUNNING' AND j.lease_token=%s
            AND j.job_type='IMPORT_BUILDINGS' AND j.lease_expires_at>now()
            AND i.status<>'CLOSED' AND NOT i.is_historical AND a.status='ACTIVE'
            AND u.status='ACTIVE' FOR UPDATE OF i,j
        """,
                (job.id, job.incident, job.token),
            )
        ).fetchone()
        if not current:
            raise roads.InvalidNetworkError
        if await (
            await conn.execute(
                """
           SELECT 1 FROM platform.incident_events WHERE incident_id=%s
             AND type='layer.available' AND payload->>'job_id'=%s
        """,
                (job.incident, str(job.id)),
            )
        ).fetchone():
            return
        result = await conn.execute(
            """
          WITH features AS MATERIALIZED (
            SELECT f->>'id' AS ref,ST_GeomFromGeoJSON(f->'geometry') AS geom
            FROM jsonb_array_elements(%s::jsonb) f
          ), cropped AS MATERIALIZED (
            SELECT ref,CASE WHEN ST_IsValid(geom) THEN
              ST_CollectionExtract(ST_Intersection(geom,i.area),3) END AS shape
            FROM features JOIN incidents i ON i.id=%s
          )
          INSERT INTO buildings(incident_id,external_ref,footprint,source)
          SELECT %s,%s::text||':'||ref,shape,%s::building_source FROM cropped
          WHERE GeometryType(shape)='POLYGON' AND ST_Area(shape::geography) BETWEEN 1 AND 1000000
          ON CONFLICT (incident_id,external_ref) DO NOTHING
        """,
            (
                Jsonb([f.model_dump(mode="json") for f in data.features]),
                job.incident,
                job.incident,
                source,
                source,
            ),
        )
        if result.rowcount < 1:
            raise roads.InvalidNetworkError
        await conn.execute(
            """
           SELECT platform.append_event_worker(%s,'layer.available',1,'[{"all":true}]',
                   jsonb_build_object('job_id',%s::uuid,'layer','buildings'),%s,NULL)
        """,
            (job.incident, job.id, current[0]),
        )
