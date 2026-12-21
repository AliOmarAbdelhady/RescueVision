"""Typed capture metadata. Raw EXIF and object keys never leave the repository."""

from datetime import datetime
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import BBoxParam, MultiPolygonIn, Point, PolygonRings, StrictInput
from rescuevision_api.core.pagination import PageQuery

Source = Literal["DRONE", "SATELLITE", "SIMULATION", "FIELD_PHONE"]
Phase = Literal["PRE_EVENT", "POST_EVENT"]
Status = Literal["UPLOADING", "PROCESSING", "READY", "FAILED"]
Band = Literal["RGB", "THERMAL"]
Kind = Literal["PHOTO", "VIDEO_FRAME"]


class CaptureIn(StrictInput):
    source_type: Source
    phase: Phase
    provider: Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")] | None = None
    mission_id: UUID | None = None
    captured_from: AwareDatetime | None = None
    captured_to: AwareDatetime | None = None

    @model_validator(mode="after")
    def ordered(self) -> Self:
        if self.captured_from and self.captured_to and self.captured_from > self.captured_to:
            msg = "capture end precedes start"
            raise ValueError(msg)
        return self


class CaptureQuery(PageQuery):
    phase: Phase | None = None
    source_type: Source | None = None
    status: Status | None = None


class CaptureSession(BaseModel):
    id: UUID
    incident_id: UUID
    mission_id: UUID | None
    source_type: Source
    phase: Phase
    provider: str | None
    captured_from: datetime | None
    captured_to: datetime | None
    status: Status
    created_at: datetime


class CaptureSummary(CaptureSession):
    valid: int
    missing_gps: int
    excluded: int
    own_duplicates: int
    raster_count: int


class ImageQuery(PageQuery):
    spectral_band: Band | None = None
    media_kind: Kind | None = None
    needs_geolocation: bool | None = None
    include_excluded: bool = False


class Pose(Point):
    altitude: Annotated[float, Field(ge=-1000, le=100000)]


class Correction(StrictInput):
    camera_position: Pose
    altitude_agl_m: Annotated[float, Field(ge=0, le=99999)] | None = None
    gps_accuracy_m: Annotated[float, Field(ge=0, le=10000)]


class CaptureImage(BaseModel):
    id: UUID
    session_id: UUID
    media_kind: Kind
    frame_index: int | None
    width_px: int
    height_px: int
    spectral_band: Band
    captured_at: datetime | None
    camera_position: Pose | None
    altitude_agl_m: float | None
    gps_accuracy_m: float | None
    gimbal_pitch: float | None
    gimbal_yaw: float | None
    gimbal_roll: float | None
    gsd_cm: float | None
    excluded: bool
    excluded_reason: str | None


class ImageDetail(CaptureImage):
    download_url: str | None = Field(default=None, repr=False)


Task = Literal[
    "BUILDING_SEGMENTATION",
    "DAMAGE_CLASSIFICATION",
    "CHANGE_DETECTION",
    "PERSON_DETECTION",
    "PERSON_TRACKING",
    "ROAD_CONDITION",
    "HAZARD_SEGMENTATION",
    "FIRE_SMOKE_DETECTION",
    "IMAGE_EMBEDDING",
]
MetricName = Annotated[str, Field(min_length=1, max_length=80, pattern=r"^[A-Za-z0-9_.-]+$")]
Score = Annotated[float, Field(strict=True, allow_inf_nan=False, ge=-1e12, le=1e12)]
Metrics = Annotated[dict[MetricName, Score], Field(min_length=1, max_length=100)]
Dataset = Annotated[str, Field(min_length=1, max_length=100, pattern=r"\S")]
Datasets = Annotated[list[Dataset], Field(max_length=20)]
Weights = Annotated[
    str,
    Field(max_length=512, pattern=r"^models/([a-zA-Z0-9_-]+/)*[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.onnx$"),
]
Digest = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class ModelQuery(PageQuery):
    task: Task | None = None
    is_active: bool | None = None


class Evidence(StrictInput):
    weights_uri: Weights | None = None
    weights_sha256: Digest | None = None
    metrics: Metrics | None = None
    training_datasets: Datasets | None = None

    @model_validator(mode="after")
    def pair(self) -> Self:
        if (self.weights_uri is None) != (self.weights_sha256 is None):
            msg = "weights and checksum must be supplied together"
            raise ValueError(msg)
        return self


class Register(Evidence):
    name: Annotated[str, Field(min_length=1, max_length=100, pattern=r"\S")]
    version: Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_.-]+$")]
    task: Task
    architecture: Annotated[str, Field(min_length=1, max_length=120, pattern=r"\S")]


class Model(BaseModel):
    revision: Digest
    id: UUID
    name: str
    version: str
    task: Task
    architecture: str
    training_datasets: list[str]
    weights_sha256: str | None
    metrics: dict[str, object] | None
    is_active: bool
    created_at: datetime


JobType = Literal[
    "ANALYZE",
    "STITCH",
    "EMBED",
    "ROUTE",
    "REPORT",
    "IMPORT_BUILDINGS",
    "IMPORT_ROADS",
    "REGISTER_RASTER",
]
JobStatus = Literal["QUEUED", "RUNNING", "SUCCEEDED", "FAILED"]


class Analyze(StrictInput):
    building_id: UUID | None = None
    job_type: Literal["ANALYZE", "EMBED", "STITCH"]
    session_id: UUID
    pre_session_id: UUID | None = None
    tasks: Annotated[list[Task], Field(min_length=1, max_length=9)]


class JobQuery(PageQuery):
    job_type: JobType | None = None
    status: JobStatus | None = None
    session_id: UUID | None = None


class Job(BaseModel):
    id: UUID
    incident_id: UUID
    session_id: UUID | None
    job_type: JobType
    status: JobStatus
    progress_pct: int
    queued_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    retried_from_job_id: UUID | None
    error_code: str | None


class JobDetail(Job):
    inference_run_ids: list[UUID]
    skipped_low_resolution: int


class JobReceipt(StorableAnswer):
    job_id: UUID


class AnalysisAccepted(BaseModel):
    job_id: UUID
    status_url: str


Product = Literal[
    "ORTHOMOSAIC",
    "DSM",
    "DTM",
    "POINT_CLOUD",
    "MESH_3D_TILES",
    "DAMAGE_MASK",
    "CHANGE_MASK",
    "FLOOD_MASK",
]
Layer = Literal["buildings", "roads", "hazards", "alerts", "zones", "cases", "tracks"]


class Footprint(StrictInput):
    type: Literal["Polygon"]
    coordinates: PolygonRings

    @model_validator(mode="after")
    def bounded(self) -> Self:
        MultiPolygonIn(type="MultiPolygon", coordinates=[self.coordinates])
        return self


class ProductIn(StrictInput):
    product_type: Literal["ORTHOMOSAIC", "DSM", "DTM", "MESH_3D_TILES"]
    intent_id: UUID
    expected_sha256: Digest
    resolution_m: Annotated[float, Field(ge=0.001, le=99999)] | None = None
    bounds: Footprint


class Products(PageQuery):
    product_type: Product | None = None
    phase: Phase | None = None
    session_id: UUID | None = None
    bbox: BBoxParam | None = None


class MaskProvenance(BaseModel):
    run_id: UUID
    source_raster_id: UUID
    model_name: str
    model_version: str
    model_digest: Digest
    task: Task


class Raster(BaseModel):
    provenance: MaskProvenance | None = None
    id: UUID
    session_id: UUID
    product_type: Product
    resolution_m: float | None
    bounds: Footprint
    created_at: datetime
    download_url: str | None = Field(default=None, repr=False)


class LayerInfo(BaseModel):
    layer: str
    count: int
    updated_at: datetime | None


class MapInfo(BaseModel):
    layers: list[LayerInfo]
    ai_unavailable: bool


class Export(StrictInput):
    layer: Layer
    bbox: BBoxParam | None = None


class ExportProperties(BaseModel):
    category: str | None


class ExportFeature(BaseModel):
    type: Literal["Feature"]
    id: str
    geometry: dict[str, object] | None
    properties: ExportProperties


class FeatureCollection(BaseModel):
    type: Literal["FeatureCollection"]
    features: Annotated[list[ExportFeature], Field(max_length=5000)]


BoardLayer = Literal[
    "area",
    "building",
    "road",
    "hazard",
    "asset",
    "alert",
    "zone",
    "facility",
    "case",
    "mission",
    "route",
    "sos",
]


class BoardProperties(BaseModel):
    """What a map marker says. Category and status are codes the client translates."""

    layer: BoardLayer
    category: str
    name: str | None = None
    status: str | None = None
    severity: int | None = None
    people: int | None = None
    use: str | None = None
    agency: str | None = None
    mission_id: UUID | None = None
    height_m: float | None = None
    depth_cm: int | None = None
    capacity: int | None = None
    available: int | None = None


class BoardFeature(BaseModel):
    type: Literal["Feature"]
    id: str
    geometry: dict[str, object]
    properties: BoardProperties


class Board(BaseModel):
    type: Literal["FeatureCollection"]
    features: Annotated[list[BoardFeature], Field(max_length=5000)]
