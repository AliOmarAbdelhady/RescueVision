"""HTTP only: parse, call one service function, return the response model (B1)."""

from dataclasses import dataclass
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Request, Response
from fastapi.responses import JSONResponse

from rescuevision_api.core import upload_models as m
from rescuevision_api.core.auth import (
    AuthServices,
    Principal,
    auth_services,
    current_principal,
    require,
)
from rescuevision_api.core.errors import CORRELATION_STATE_KEY
from rescuevision_api.core.features import EMBEDDINGS, VISION
from rescuevision_api.core.idempotency import Answer, idempotency_key
from rescuevision_api.core.pagination import (
    CursorCodec,
    Page,
    cursor_codec,
)
from rescuevision_api.core.ratelimit import LimitedRoute, limited
from rescuevision_api.imagery import schemas as c
from rescuevision_api.imagery.service import Analysis, Inventory, Scope, Uploads
from rescuevision_api.imagery.service.maps import Maps

router = APIRouter(tags=["uploads"], route_class=LimitedRoute)
MEDIA = "/media/upload-intents"
CAPTURE = "/incidents/{incident_id}/capture-sessions/{session_id}/upload-intents"
IMPORT = "/incidents/{incident_id}/import-upload-intents"
ITEM = "/{intent_id}"
COMPLETE = ITEM + "/complete"
Key = Annotated[str, Depends(idempotency_key)]


def _uploads(
    request: Request,
    services: Annotated[AuthServices, Depends(auth_services)],
    actor: Annotated[Principal, Depends(current_principal)],
) -> Uploads:
    return Uploads(services, actor, request.app.state.quarantine)


Service = Annotated[Uploads, Depends(_uploads)]


def _capture(incident_id: UUID, session_id: UUID) -> Scope:
    return Scope("capture", incident_id, session_id)


def _imports(incident_id: UUID) -> Scope:
    return Scope("import", incident_id)


def _media() -> Scope:
    return Scope("media")


def _accepted(answer: Answer, path: str) -> JSONResponse:
    result = m.Accepted(
        intent_id=UUID(answer.body["intent_id"]), status_url=path.removesuffix("/complete")
    )
    return Answer(answer.status, result.model_dump(mode="json"), answer.replayed).response()


@dataclass(frozen=True, slots=True)
class Completion:
    identifier: UUID
    path: str


def _location(request: Request, intent_id: UUID) -> Completion:
    return Completion(intent_id, request.url.path)


Location = Annotated[Completion, Depends(_location)]


@router.post(MEDIA, status_code=201, response_model=m.Upload, dependencies=limited("upload"))
async def create_media_upload(
    scope: Annotated[Scope, Depends(_media)], body: m.Photo, key: Key, service: Service
) -> JSONResponse:
    return (await service.create(scope, body, key)).response()


@router.get(MEDIA + ITEM, dependencies=limited("read"))
async def get_media_upload(
    scope: Annotated[Scope, Depends(_media)], intent_id: UUID, service: Service
) -> m.Status:
    return await service.status(scope, intent_id)


@router.post(
    MEDIA + COMPLETE, status_code=202, response_model=m.Accepted, dependencies=limited("upload")
)
async def complete_media_upload(
    scope: Annotated[Scope, Depends(_media)],
    body: m.Complete,
    key: Key,
    service: Service,
    location: Location,
) -> JSONResponse:
    return _accepted(await service.complete(scope, location.identifier, body, key), location.path)


@router.post(
    CAPTURE,
    status_code=201,
    response_model=m.Upload,
    dependencies=[*limited("upload"), Depends(require("imagery.upload"))],
)
async def create_capture_upload(
    scope: Annotated[Scope, Depends(_capture)], body: m.Capture, key: Key, service: Service
) -> JSONResponse:
    return (await service.create(scope, body, key)).response()


@router.get(CAPTURE + ITEM, dependencies=[*limited("read"), Depends(require("imagery.upload"))])
async def get_capture_upload(
    scope: Annotated[Scope, Depends(_capture)], intent_id: UUID, service: Service
) -> m.Status:
    return await service.status(scope, intent_id)


@router.post(
    CAPTURE + COMPLETE,
    status_code=202,
    response_model=m.Accepted,
    dependencies=[*limited("upload"), Depends(require("imagery.upload"))],
)
async def complete_capture_upload(
    scope: Annotated[Scope, Depends(_capture)],
    body: m.Complete,
    key: Key,
    service: Service,
    location: Location,
) -> JSONResponse:
    return _accepted(await service.complete(scope, location.identifier, body, key), location.path)


@router.post(
    IMPORT,
    status_code=201,
    response_model=m.Upload,
    dependencies=[*limited("upload"), Depends(require("analysis.run"))],
)
async def create_imports_upload(
    scope: Annotated[Scope, Depends(_imports)], body: m.Import, key: Key, service: Service
) -> JSONResponse:
    return (await service.create(scope, body, key)).response()


@router.get(IMPORT + ITEM, dependencies=[*limited("read"), Depends(require("analysis.run"))])
async def get_imports_upload(
    scope: Annotated[Scope, Depends(_imports)], intent_id: UUID, service: Service
) -> m.Status:
    return await service.status(scope, intent_id)


@router.post(
    IMPORT + COMPLETE,
    status_code=202,
    response_model=m.Accepted,
    dependencies=[*limited("upload"), Depends(require("analysis.run"))],
)
async def complete_imports_upload(
    scope: Annotated[Scope, Depends(_imports)],
    body: m.Complete,
    key: Key,
    service: Service,
    location: Location,
) -> JSONResponse:
    return _accepted(await service.complete(scope, location.identifier, body, key), location.path)


SESSIONS = "/incidents/{incident_id}/capture-sessions"
SESSION = SESSIONS + "/{session_id}"
IMAGE = "/incidents/{incident_id}/images/{image_id}"
VIEW = [*limited("read"), Depends(require("incident.view"))]
UPLOAD = [*limited("write"), Depends(require("imagery.upload"))]


def _inventory(uploads: Service, codec: Annotated[CursorCodec, Depends(cursor_codec)]) -> Inventory:
    return Inventory(uploads.services, uploads.actor, uploads.storage, codec)


Catalog = Annotated[Inventory, Depends(_inventory)]


@router.get(SESSIONS, dependencies=VIEW)
async def list_captures(
    incident_id: UUID, query: Annotated[c.CaptureQuery, Query()], catalog: Catalog
) -> Page[c.CaptureSession]:
    return await catalog.captures(incident_id, query)


@router.post(SESSIONS, dependencies=UPLOAD, status_code=201)
async def create_capture(
    incident_id: UUID, body: c.CaptureIn, catalog: Catalog
) -> c.CaptureSession:
    return await catalog.create(incident_id, body)


@router.get(SESSION, dependencies=VIEW)
async def capture_detail(incident_id: UUID, session_id: UUID, catalog: Catalog) -> c.CaptureSummary:
    return await catalog.summary(incident_id, session_id)


@router.get(SESSION + "/images", dependencies=VIEW)
async def list_images(
    incident_id: UUID, session_id: UUID, query: Annotated[c.ImageQuery, Query()], catalog: Catalog
) -> Page[c.CaptureImage]:
    return await catalog.images(incident_id, session_id, query)


@router.get(IMAGE, dependencies=VIEW)
async def image_detail(
    incident_id: UUID,
    image_id: UUID,
    catalog: Catalog,
    response: Response,
    *,
    include_download_url: bool = False,
) -> c.ImageDetail:
    response.headers["Cache-Control"] = "private, no-store"
    return await catalog.image(incident_id, image_id, download=include_download_url)


@router.patch(IMAGE + "/location", dependencies=UPLOAD)
async def correct_location(
    incident_id: UUID, image_id: UUID, body: c.Correction, catalog: Catalog
) -> c.CaptureImage:
    return await catalog.correct(incident_id, image_id, body)


@router.delete(IMAGE, dependencies=UPLOAD)
async def exclude_image(incident_id: UUID, image_id: UUID, catalog: Catalog) -> c.CaptureImage:
    return await catalog.correct(incident_id, image_id, None)


MODELS = "/admin/ai-models"
MODEL_ADMIN = [*limited("admin"), Depends(require("model.manage"))]


@router.get("/ai-models", dependencies=limited("read"))
async def model_list(query: Annotated[c.ModelQuery, Query()], catalog: Catalog) -> Page[c.Model]:
    return await catalog.models(query)


@router.post(MODELS, dependencies=MODEL_ADMIN, status_code=201)
async def register_model(body: c.Register, catalog: Catalog) -> c.Model:
    return await catalog.register(body)


@router.patch(MODELS + "/{model_id}", dependencies=MODEL_ADMIN)
async def change_model(model_id: UUID, body: c.Evidence, catalog: Catalog) -> c.Model:
    return await catalog.edit_model(model_id, body)


@router.post(MODELS + "/{model_id}/activate", dependencies=MODEL_ADMIN)
async def activate_model(
    model_id: UUID,
    catalog: Catalog,
    revision: Annotated[
        str | None, Header(alias="X-Model-Revision", pattern=r"^[0-9a-f]{64}$")
    ] = None,
) -> c.Model:
    return await catalog.activate(model_id, revision)


JOBS = "/incidents/{incident_id}/jobs"
RUN = [*limited("write"), Depends(require("analysis.run"))]


def _analysis(incident_id: UUID, request: Request, catalog: Catalog) -> Analysis:
    return Analysis(
        catalog,
        incident_id,
        UUID(getattr(request.state, CORRELATION_STATE_KEY)),
        EMBEDDINGS.enabled(
            request.app.state.embeddings_enabled, request.app.state.clock.now().date()
        ),
        VISION.enabled(request.app.state.vision_enabled, request.app.state.clock.now().date()),
    )


AnalysisService = Annotated[Analysis, Depends(_analysis)]


@router.post(JOBS, dependencies=RUN, status_code=202)
async def queue_job(body: c.Analyze, key: Key, service: AnalysisService) -> c.AnalysisAccepted:
    return await service.queue(key, body)


@router.get(JOBS, dependencies=VIEW)
async def list_jobs(query: Annotated[c.JobQuery, Query()], service: AnalysisService) -> Page[c.Job]:
    return await service.listing(query)


@router.get(JOBS + "/{job_id}", dependencies=VIEW)
async def get_job(job_id: UUID, service: AnalysisService) -> c.JobDetail:
    return await service.detail(job_id)


@router.post(JOBS + "/{job_id}/retry", dependencies=RUN, status_code=202)
async def retry_job(job_id: UUID, key: Key, service: AnalysisService) -> c.AnalysisAccepted:
    return await service.queue(key, job_id)


@router.get("/incidents/{incident_id}/rasters", dependencies=VIEW)
async def list_rasters(
    query: Annotated[c.Products, Query()], service: AnalysisService, response: Response
) -> Page[c.Raster]:
    response.headers["Cache-Control"] = "private, no-store"
    return await Maps(service).products(query)


@router.post(
    SESSION + "/rasters/register",
    dependencies=[*limited("upload"), Depends(require("analysis.run"))],
    status_code=202,
)
async def register_raster(
    session_id: UUID, body: c.ProductIn, key: Key, service: AnalysisService
) -> c.AnalysisAccepted:
    return await Maps(service).register(session_id, body, key)


@router.get("/incidents/{incident_id}/layers", dependencies=VIEW)
async def map_layers(service: AnalysisService) -> c.MapInfo:
    return await Maps(service).layers()


class GeoJSONResponse(JSONResponse):
    media_type = "application/geo+json"


@router.get(
    "/incidents/{incident_id}/exports/geojson",
    dependencies=VIEW,
    response_class=GeoJSONResponse,
    response_model=c.FeatureCollection,
)
async def export_geojson(query: Annotated[c.Export, Query()], service: AnalysisService) -> Response:
    return Response(
        await Maps(service).export(query),
        media_type=GeoJSONResponse.media_type,
        headers={"Cache-Control": "private, no-store"},
    )


@router.get(
    "/incidents/{incident_id}/map",
    dependencies=VIEW,
    response_class=GeoJSONResponse,
    response_model=c.Board,
)
async def map_board(service: AnalysisService) -> Response:
    return Response(
        await Maps(service).board(),
        media_type=GeoJSONResponse.media_type,
        headers={"Cache-Control": "private, no-store"},
    )
