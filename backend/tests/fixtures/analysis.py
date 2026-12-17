"""An active test-only model and an incident-scoped georeferenced raster."""

from uuid import UUID, uuid4

from rasterio.io import DatasetWriter, MemoryFile
from rasterio.transform import from_bounds
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine


async def raster(owner: AsyncEngine, incident: UUID, capture: UUID) -> str:
    key = f"incidents/{incident}/media/{uuid4()}"
    async with owner.begin() as conn:
        await conn.execute(
            text("""
           INSERT INTO capture_sessions(id,incident_id,source_type,phase)
           VALUES (:id,:incident,'DRONE','POST_EVENT')
        """),
            {"id": capture, "incident": incident},
        )
        await conn.execute(
            text("""
           INSERT INTO raster_products(session_id,product_type,storage_key,resolution_m,bounds)
           VALUES (:id,'ORTHOMOSAIC',:key,0.04,ST_MakeEnvelope(31.231,30.041,31.239,30.049,4326))
        """),
            {"id": capture, "key": key},
        )
        await conn.execute(
            text("""
           INSERT INTO ai_models(name,version,task,architecture,weights_uri,
                                 weights_sha256,metrics,is_active)
           VALUES ('fixture','v1','DAMAGE_CLASSIFICATION','Test','models/test.onnx',
                   repeat('b',64),jsonb_build_object('recall',0.8),true)
        """)
        )
    return key


def geotiff() -> bytes:
    with MemoryFile() as mem:
        with mem.open(
            driver="GTiff",
            width=1024,
            height=32,
            count=1,
            dtype="uint8",
            transform=from_bounds(31.231, 30.041, 31.239, 30.049, 1024, 32),
            crs="EPSG:4326",
        ) as output:
            assert isinstance(output, DatasetWriter)
        return mem.read()
