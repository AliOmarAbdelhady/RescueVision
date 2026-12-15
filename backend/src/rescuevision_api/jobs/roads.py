"""Build a connected graph from approved, pre-split GeoJSON road features."""

from __future__ import annotations

import asyncio
import hashlib
from typing import TYPE_CHECKING, Annotated, Literal

from botocore.exceptions import BotoCoreError, ClientError
from psycopg.types.json import Jsonb
from pydantic import BaseModel, Field, ValidationError

from rescuevision_api.jobs.validation import MAX_FEATURES, MAX_JSON_BYTES

if TYPE_CHECKING:
    from rescuevision_api.core.storage import Quarantine
    from rescuevision_api.jobs.worker import Connection, Job


class InvalidNetworkError(Exception):
    """The supplied graph is missing, invalid, stale or already superseded."""


class StorageError(Exception):
    """The object store could not supply a previously verified file."""


class Line(BaseModel):
    type: Literal["LineString"]
    coordinates: Annotated[
        list[
            tuple[Annotated[float, Field(ge=-180, le=180)], Annotated[float, Field(ge=-90, le=90)]]
        ],
        Field(min_length=2, max_length=4096),
    ]


class Attributes(BaseModel):
    name: Annotated[str, Field(max_length=200, pattern=r"^[^\x00]*$")] | None = None
    road_class: Literal["PRIMARY", "SECONDARY", "RESIDENTIAL", "SERVICE", "PATH"] = "RESIDENTIAL"
    oneway: bool = False
    speed_kmh: Annotated[float, Field(ge=1, le=160)]


class Feature(BaseModel):
    type: Literal["Feature"]
    geometry: Line
    properties: Attributes


class Network(BaseModel):
    type: Literal["FeatureCollection"]
    features: Annotated[list[Feature], Field(min_length=1, max_length=MAX_FEATURES)]


def checked_geojson(storage: Quarantine, key: str, digest: str) -> bytes:
    try:
        response = storage.client.get_object(Bucket=storage.bucket, Key=key)
        stream = response["Body"]
        try:
            data = stream.read(MAX_JSON_BYTES + 1)
        finally:
            stream.close()
    except (BotoCoreError, ClientError, OSError) as exc:
        raise StorageError from exc
    if len(data) > MAX_JSON_BYTES or hashlib.sha256(data).hexdigest() != digest:
        raise InvalidNetworkError
    return data


def read_network(storage: Quarantine, key: str, digest: str) -> Network:
    data = checked_geojson(storage, key, digest)
    try:
        return Network.model_validate_json(data)
    except ValidationError as exc:
        raise InvalidNetworkError from exc


async def source_object(conn: Connection, job: Job) -> tuple[str, str]:
    async with conn.transaction():
        asset = await (
            await conn.execute(
                """
          SELECT f.storage_key,f.sha256 FROM platform.upload_intents u
          JOIN media_files f ON f.id=u.result_id
          JOIN processing_jobs j ON j.incident_id=u.incident_id AND j.requested_by=u.owner_user_id
          WHERE j.id=%s AND j.lease_token=%s AND u.incident_id=%s AND u.result_id=%s
          AND u.purpose='BASE_MAP_IMPORT' AND u.status='ACCEPTED'
          AND f.mime_type='application/geo+json'
        """,
                (job.id, job.token, job.incident, job.payload["media_id"]),
            )
        ).fetchone()
    if not asset:
        raise InvalidNetworkError
    return asset[0], asset[1]


async def load(conn: Connection, storage: Quarantine, job: Job) -> None:
    asset = await source_object(conn, job)
    network = await asyncio.to_thread(read_network, storage, *asset)
    await install(conn, job, network)


async def install(conn: Connection, job: Job, network: Network) -> None:
    """Keep the lease, graph and event atomic even on worker restart."""
    async with conn.transaction():
        current = await (
            await conn.execute(
                """
            SELECT j.correlation_id FROM processing_jobs j JOIN incidents i ON i.id=j.incident_id
            JOIN users u ON u.id=j.requested_by JOIN incident_agencies a
              ON a.incident_id=i.id AND a.agency_id=u.agency_id
            JOIN role_permissions rp ON rp.role_code=u.role_code
              AND rp.permission_code='analysis.run'
            WHERE j.id=%s AND j.lease_token=%s AND j.incident_id=%s
              AND j.job_type='IMPORT_ROADS' AND j.status='RUNNING' AND j.lease_expires_at>now()
              AND a.status='ACTIVE' AND u.status='ACTIVE' AND NOT i.is_historical
              AND i.status<>'CLOSED' FOR UPDATE OF j,i
        """,
                (job.id, job.token, job.incident),
            )
        ).fetchone()
        if current is None:
            raise InvalidNetworkError
        if await (
            await conn.execute(
                """
            SELECT 1 FROM platform.incident_events WHERE incident_id=%s AND type='layer.available'
               AND payload->>'job_id'=%s
        """,
                (job.incident, str(job.id)),
            )
        ).fetchone():
            return
        if await (
            await conn.execute(
                "SELECT 1 FROM road_segments WHERE incident_id=%s LIMIT 1", (job.incident,)
            )
        ).fetchone():
            raise InvalidNetworkError
        result = await conn.execute(
            """
           WITH lines AS MATERIALIZED (
             SELECT ST_GeomFromGeoJSON(f->'geometry') AS geom,f->'properties' AS attrs
             FROM jsonb_array_elements(%s::jsonb) f
           ), valid AS MATERIALIZED (
             SELECT l.*,ST_Length(l.geom::geography) AS metres FROM lines l JOIN incidents i
                ON i.id=%s AND ST_Covers(i.area,l.geom)
             WHERE NOT ST_IsClosed(l.geom) AND ST_IsSimple(l.geom)
           ), points AS (
             SELECT ST_StartPoint(geom) AS p FROM valid UNION SELECT ST_EndPoint(geom) FROM valid
           ), nodes AS (
             INSERT INTO road_nodes(incident_id,geom) SELECT %s,p FROM points RETURNING id,geom
           ), edges AS (
             SELECT a.id AS src,b.id AS dst,v.*,
                 round((metres*3.6/(attrs->>'speed_kmh')::float8)::numeric,2) AS seconds,
                 (attrs->>'oneway')::boolean AS forward_only
             FROM valid v JOIN nodes a ON a.geom=ST_StartPoint(v.geom)
             JOIN nodes b ON b.geom=ST_EndPoint(v.geom)
           )
           INSERT INTO road_segments(incident_id,source,target,geom,name,road_class,oneway,
                                     length_m,base_travel_s,cost,reverse_cost)
           SELECT %s,src,dst,geom,attrs->>'name',(attrs->>'road_class')::road_class,
               forward_only,metres,seconds,seconds,CASE WHEN forward_only THEN -1 ELSE seconds END
           FROM edges WHERE seconds BETWEEN 0.01 AND 99999999 AND metres<100000000
        """,
            (
                Jsonb([f.model_dump(mode="json") for f in network.features]),
                job.incident,
                job.incident,
                job.incident,
            ),
        )
        if result.rowcount != len(network.features):
            raise InvalidNetworkError
        await conn.execute(
            """
           SELECT platform.append_event_worker(%s,'layer.available',1,'[{"all":true}]',
                   jsonb_build_object('job_id',%s::uuid,'layer','roads'),%s,NULL)
        """,
            (job.incident, job.id, current[0]),
        )
