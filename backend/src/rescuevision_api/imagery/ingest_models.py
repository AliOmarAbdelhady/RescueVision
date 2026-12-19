"""Bulk imagery ingest contracts (docs/ingest-plan/06-api-and-events.md, step 09)."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from rescuevision_api.core.idempotency import StorableAnswer
from rescuevision_api.core.inputs import LongText, Name, ShortText, StrictInput
from rescuevision_api.core.pagination import PageQuery
from rescuevision_api.core.upload_models import MIB, PART_SIZE, Part

# Provisional I5 defaults (docs/ingest-plan/08-security-and-limits.md).
MAX_ENTRIES_PER_REQUEST = 100
MAX_FILE_BYTES = 2048 * MIB
MAX_CONCURRENT_FILES = 4
DEFAULT_PART_SIZE = PART_SIZE

BatchState = Literal[
    "DRAFT",
    "UPLOADING",
    "PREFLIGHT",
    "READY",
    "RUNNING",
    "WAITING",
    "COMPLETED",
    "FAILED",
    "CANCELLED",
]
BatchAction = Literal[
    "EDIT",
    "ADD_FILES",
    "PREFLIGHT",
    "ANALYZE",
    "RESUME",
    "CANCEL",
    "ADD_SUPPLEMENTAL",
]
IngestMediaKind = Literal["PHOTO", "VIDEO", "GEOTIFF", "ARCHIVE", "TILE_ARCHIVE", "UNKNOWN"]
ProductTarget = Literal["ORTHOMOSAIC", "MESH_3D_TILES"]
FileState = Literal["DECLARED", "UPLOADING", "UPLOADED", "VERIFIED", "SKIPPED", "REJECTED"]
SkipReason = Literal[
    "duplicate_file",
    "unsupported_type",
    "corrupt_media",
    "missing_gps",
    "outside_incident_area",
    "size_limit_exceeded",
    "pixel_limit_exceeded",
    "archive_invalid",
    "excluded_by_user",
]
StepStage = Literal[
    "VERIFY",
    "PREFLIGHT",
    "ORTHOMOSAIC",
    "MESH_3D_TILES",
    "PERSON_DETECTION",
    "BUILDING_DAMAGE",
    "HAZARD_DETECTION",
]
StepState = Literal[
    "PENDING",
    "RUNNING",
    "SUCCEEDED",
    "FAILED",
    "CANCELLED",
    "WAITING_MODEL",
    "WAITING_CAPABILITY",
    "WAITING_INPUT",
]
BlockerCode = Literal[
    "model_unapproved",
    "capability_disabled",
    "missing_orthomosaic",
    "missing_mesh",
    "missing_gps",
    "upstream_failed",
]
ArtifactKind = Literal["ORTHOMOSAIC", "MESH_3D_TILES", "PREVIEW", "DETECTIONS", "BUILDINGS"]
ProposalDecision = Literal["CONFIRMED", "CORRECTED", "REJECTED"]
ProposalReviewState = Literal["PENDING", "CONFIRMED", "CORRECTED", "REJECTED"]
Revision = Annotated[int, Field(strict=True, ge=1, le=2**63 - 1)]
Sha256Hex = Annotated[str, Field(pattern=r"^[a-f0-9]{64}$")]


class BatchQuery(PageQuery):
    state: BatchState | None = None


class BatchFileQuery(PageQuery):
    state: FileState | None = None
    skip_reason: SkipReason | None = None
    exceptions_only: bool = False


class BatchStepQuery(PageQuery):
    stage: StepStage | None = None
    state: StepState | None = None


class BatchArtifactQuery(PageQuery):
    kind: ArtifactKind | None = None


class BatchProposalQuery(PageQuery):
    review_state: ProposalReviewState | None = None
    kind: Annotated[ShortText | None, Field(max_length=64)] = None


class BatchCreate(StrictInput):
    name: Name


class BatchEdit(StrictInput):
    name: Name
    revision: Revision


class BatchCounts(BaseModel):
    total_files: int = Field(ge=0)
    uploaded_files: int = Field(ge=0)
    verified_files: int = Field(ge=0)
    skipped_files: int = Field(ge=0)
    declared_bytes: int = Field(ge=0)
    uploaded_bytes: int = Field(ge=0)
    by_stage: dict[str, int]
    by_state: dict[str, int]
    by_media_kind: dict[str, int]
    by_skip_reason: dict[str, int]


class BatchGroup(BaseModel):
    group_key: str
    media_kind: IngestMediaKind
    camera_model: str | None = None
    file_ids: list[UUID]
    needs_review_reasons: list[str]


class BatchSummary(StorableAnswer):
    id: UUID
    incident_id: UUID
    parent_id: UUID | None
    name: str
    revision: int
    generation: int
    state: BatchState
    plan_digest: str | None
    part_size: int = DEFAULT_PART_SIZE
    max_concurrent_files: int = MAX_CONCURRENT_FILES
    max_files_per_request: int = MAX_ENTRIES_PER_REQUEST
    max_page_size: int = 100
    allowed_actions: list[BatchAction]
    counts: BatchCounts
    groups: list[BatchGroup] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime
    expires_at: datetime | None


class BatchFileInput(StrictInput):
    client_id: Annotated[ShortText, Field(min_length=1, max_length=128)]
    relative_path: Annotated[ShortText, Field(min_length=1, max_length=512)]
    size_bytes: Annotated[int, Field(ge=1, le=MAX_FILE_BYTES)]
    sha256: Sha256Hex
    mime_type: Annotated[ShortText | None, Field(max_length=120)] = None
    product_target: ProductTarget | None = None


class BatchFilesAdd(StrictInput):
    revision: Revision
    entries: Annotated[
        list[BatchFileInput], Field(min_length=1, max_length=MAX_ENTRIES_PER_REQUEST)
    ]


class BatchFile(StorableAnswer):
    id: UUID
    client_id: str
    relative_path: str
    size_bytes: int
    sha256: str
    mime_type: str | None
    media_kind: IngestMediaKind
    state: FileState
    skip_reason: SkipReason | None
    upload_generation: int
    product_target: ProductTarget | None
    created_at: datetime


class BatchFileCorrected(BatchFile):
    batch_revision: int = Field(
        ge=1, description="New batch revision after this correction; pass to the next edit."
    )


class BatchFilesReceipt(StorableAnswer):
    batch_id: UUID
    revision: int
    items: list[BatchFile]


class BatchFileCorrection(StrictInput):
    revision: Revision
    exclude: bool | None = None
    lat: Annotated[float, Field(ge=-90, le=90)] | None = None
    lon: Annotated[float, Field(ge=-180, le=180)] | None = None
    altitude_m: Annotated[float, Field(ge=-500, le=20000)] | None = None
    reason: Annotated[LongText, Field(min_length=3, max_length=500)]


class ConfirmedPart(BaseModel):
    part_number: int = Field(ge=1, le=256)
    size_bytes: int = Field(ge=1)
    etag: str


class FileParts(BaseModel):
    file_id: UUID
    upload_generation: int
    part_size: int
    total_parts: int
    confirmed: list[ConfirmedPart]


class SignPartsRequest(StrictInput):
    upload_generation: Revision
    part_numbers: Annotated[
        list[Annotated[int, Field(ge=1, le=256)]], Field(min_length=1, max_length=64)
    ]


class SignedPart(BaseModel):
    part_number: int
    put_url: str


class SignedParts(BaseModel):
    file_id: UUID
    upload_generation: int
    expires_at: datetime
    parts: list[SignedPart]


class CompleteFileRequest(StrictInput):
    upload_generation: Revision
    manifest_sha256: Sha256Hex
    multipart_etags: Annotated[list[Part], Field(min_length=1, max_length=256)] | None = None


class FileAccepted(BaseModel):
    file_id: UUID
    state: FileState
    status_url: str


class FileDownload(BaseModel):
    file_id: UUID
    relative_path: str
    mime_type: str | None
    download_url: str
    expires_at: datetime


class PreflightRequest(StrictInput):
    revision: Revision


class PreflightAccepted(BaseModel):
    batch_id: UUID
    revision: int
    status_url: str


class AnalyzeRequest(StrictInput):
    revision: Revision
    plan_digest: Sha256Hex


class AnalyzeAccepted(BaseModel):
    batch_id: UUID
    revision: int
    status_url: str


class BatchStep(BaseModel):
    id: UUID
    stage: StepStage
    state: StepState
    attempt: int
    units_done: int
    units_total: int
    blocker_codes: list[BlockerCode]
    reason_code: str | None
    created_at: datetime
    updated_at: datetime


class BatchArtifact(BaseModel):
    id: UUID
    kind: ArtifactKind
    layer_revision: int
    step_id: UUID
    sha256: str
    size_bytes: int
    download_url: str | None
    expires_at: datetime | None
    created_at: datetime


class StepRetryRequest(StrictInput):
    attempt: Revision


class StepAccepted(BaseModel):
    step_id: UUID
    attempt: int
    status_url: str


class BatchResumeRequest(StrictInput):
    revision: Revision


class BatchCancelRequest(StrictInput):
    generation: Revision


class BatchActionReceipt(BaseModel):
    batch_id: UUID
    state: BatchState
    status_url: str


class ProposalLocation(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class BatchProposal(BaseModel):
    id: UUID
    version: int
    kind: str
    review_state: ProposalReviewState
    source_file_id: UUID | None
    frame_index: int | None
    model_name: str | None
    model_version: str | None
    confidence: float | None
    location: ProposalLocation | None
    created_at: datetime


class ProposalReviewRequest(StrictInput):
    version: Revision
    decision: ProposalDecision
    correction: dict[str, str | int | float | bool | None] | None = None
    reason: Annotated[LongText | None, Field(min_length=3, max_length=500)] = None


class ProposalReviewed(StorableAnswer):
    proposal_id: UUID
    review_state: ProposalDecision
    version: int
