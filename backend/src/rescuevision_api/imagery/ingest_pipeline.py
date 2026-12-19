"""Pure deterministic bulk-ingest pipeline logic (docs/ingest-plan/04, 08, steps 12–18).

No I/O, no database, no network: every rule is unit-tested directly against
hostile ZIP fixtures, shuffled inputs, disabled models and high-altitude stills.
"""

from __future__ import annotations

import hashlib
import json
import unicodedata
from dataclasses import dataclass
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from collections.abc import Sequence

from rescuevision_api.imagery import ingest_models as m

# Provisional I5 ceilings (docs/ingest-plan/08-security-and-limits.md).
MAX_ZIP_COMPONENTS = 16
MAX_ZIP_PATH_BYTES = 512
MAX_ZIP_RATIO = 100
MAX_VIDEO_SECONDS = 3600
MAX_VIDEO_FRAMES = 3600
MAX_PERSON_DETECTION_ALTITUDE_M = 120.0

_IMAGE_EXTS = frozenset({".jpg", ".jpeg", ".png"})
_TIFF_EXTS = frozenset({".tif", ".tiff"})
_VIDEO_EXTS = frozenset({".mp4", ".mov"})


@dataclass(frozen=True, slots=True)
class ZipEntryMeta:
    """One member read from a ZIP central directory before extraction."""

    name: str
    compressed_size: int
    uncompressed_size: int
    encrypted: bool = False
    is_symlink: bool = False


def _zip_entry_invalid(item: ZipEntryMeta, seen: set[str]) -> bool:
    raw_bytes = item.name.encode("utf-8")
    parts = [p for p in item.name.split("/") if p]
    bad_path = (
        item.encrypted
        or item.is_symlink
        or "\x00" in item.name
        or "\\" in item.name
        or not raw_bytes
        or len(raw_bytes) > MAX_ZIP_PATH_BYTES
        or item.name.startswith("/")
        or (len(item.name) >= 2 and item.name[1] == ":")
        or not parts
        or len(parts) > MAX_ZIP_COMPONENTS
        or any(p in (".", "..") for p in parts)
        or item.name.lower().endswith(".zip")
    )
    if bad_path:
        return True
    normalized = unicodedata.normalize("NFC", item.name).casefold()
    if normalized in seen or item.compressed_size < 0 or item.uncompressed_size < 0:
        return True
    seen.add(normalized)
    return item.uncompressed_size > 0 and (
        item.compressed_size == 0 or item.uncompressed_size > item.compressed_size * MAX_ZIP_RATIO
    )


def validate_zip_entries(
    entries: Sequence[ZipEntryMeta],
    *,
    max_expanded_bytes: int,
    max_entries: int = 10_000,
) -> str | None:
    """Return a skip/reject reason code if any archive rule in plan 08 fails, else None."""
    if not entries or len(entries) > max_entries:
        return "archive_invalid"
    seen_normalized: set[str] = set()
    total_compressed = 0
    total_uncompressed = 0
    for item in entries:
        if _zip_entry_invalid(item, seen_normalized):
            return "archive_invalid"
        total_compressed += item.compressed_size
        total_uncompressed += item.uncompressed_size
        if total_uncompressed > max_expanded_bytes:
            return "size_limit_exceeded"
    if total_uncompressed > 0 and (
        total_compressed == 0 or total_uncompressed > total_compressed * MAX_ZIP_RATIO
    ):
        return "archive_invalid"
    return None


def classify_media(
    relative_path: str,
    mime_type: str | None,
    product_target: m.ProductTarget | None,
) -> m.IngestMediaKind:
    """Classify an uploaded file deterministically from declared product target, MIME and path."""
    lower = relative_path.lower()
    result: m.IngestMediaKind = "UNKNOWN"
    if product_target == "MESH_3D_TILES":
        result = "TILE_ARCHIVE"
    elif product_target == "ORTHOMOSAIC" or (
        mime_type == "image/tiff" or any(lower.endswith(ext) for ext in _TIFF_EXTS)
    ):
        result = "GEOTIFF"
    elif mime_type in ("image/jpeg", "image/png") or any(
        lower.endswith(ext) for ext in _IMAGE_EXTS
    ):
        result = "PHOTO"
    elif mime_type == "video/mp4" or any(lower.endswith(ext) for ext in _VIDEO_EXTS):
        result = "VIDEO"
    elif mime_type == "application/zip" or lower.endswith(".zip"):
        result = "ARCHIVE"
    return result


def video_sample_timestamps(duration_s: float, *, interval_s: float = 1.0) -> list[float]:
    """Deterministic frame timestamps bounded by 1 fps and 3,600 frames per clip (plan 08)."""
    if duration_s <= 0:
        return []
    step = max(interval_s, 1.0)
    bounded_duration = min(duration_s, float(MAX_VIDEO_SECONDS))
    count = min(int(bounded_duration // step) + 1, MAX_VIDEO_FRAMES)
    return [round(i * step, 3) for i in range(count)]


@dataclass(frozen=True, slots=True)
class PlanInput:
    file_id: str
    sha256: str
    media_kind: m.IngestMediaKind
    product_target: m.ProductTarget | None
    state: m.FileState
    skip_reason: m.SkipReason | None
    altitude_m: float | None = None
    captured_at: str | None = None


@dataclass(frozen=True, slots=True)
class PlannedStep:
    logical_key: str
    stage: m.StepStage
    state: m.StepState
    blocker_codes: tuple[m.BlockerCode, ...]
    depends_on: tuple[str, ...]
    input_file_ids: tuple[str, ...]
    reason_code: str | None = None


def compute_plan_digest(files: Sequence[PlanInput]) -> str:
    """Order-independent SHA-256 digest of the frozen batch plan (shuffled inputs match)."""
    canonical = sorted(
        (
            {
                "sha256": f.sha256,
                "media_kind": f.media_kind,
                "product_target": f.product_target,
                "state": f.state,
                "skip_reason": f.skip_reason,
                "altitude_m": f.altitude_m,
                "captured_at": f.captured_at,
            }
            for f in files
        ),
        key=lambda row: (
            str(row["captured_at"] or ""),
            str(row["sha256"]),
            str(row["media_kind"]),
        ),
    )
    raw = json.dumps(canonical, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def build_execution_plan(
    files: Sequence[PlanInput],
    *,
    vision_enabled: bool = False,
    damage_model_approved: bool = False,
    hazard_model_approved: bool = False,
) -> list[PlannedStep]:
    """Build an acyclic execution plan that stays useful with every model off (steps 14, 16–18)."""
    # Only worker-verified files may ever enter an execution plan (B7, step 11).
    active = [f for f in files if f.state == "VERIFIED" and f.skip_reason is None]
    ordered = sorted(active, key=lambda f: (f.captured_at or "", f.sha256, f.file_id))
    all_ids = tuple(f.file_id for f in ordered)
    steps: list[PlannedStep] = [
        PlannedStep(
            logical_key="preflight",
            stage="PREFLIGHT",
            state="SUCCEEDED",
            blocker_codes=(),
            depends_on=(),
            input_file_ids=all_ids,
        )
    ]

    ortho_ids = tuple(
        f.file_id for f in ordered if f.product_target == "ORTHOMOSAIC" or f.media_kind == "GEOTIFF"
    )
    if ortho_ids:
        steps.append(
            PlannedStep(
                logical_key="orthomosaic",
                stage="ORTHOMOSAIC",
                state="PENDING",
                blocker_codes=(),
                depends_on=("preflight",),
                input_file_ids=ortho_ids,
            )
        )

    mesh_ids = tuple(
        f.file_id
        for f in ordered
        if f.product_target == "MESH_3D_TILES" or f.media_kind == "TILE_ARCHIVE"
    )
    if mesh_ids:
        steps.append(
            PlannedStep(
                logical_key="mesh_3d_tiles",
                stage="MESH_3D_TILES",
                state="PENDING",
                blocker_codes=(),
                depends_on=("preflight",),
                input_file_ids=mesh_ids,
            )
        )

    # Close-up / oblique / video frames eligible for person detection (skip high-altitude stills).
    person_ids = tuple(
        f.file_id
        for f in ordered
        if f.media_kind in ("PHOTO", "VIDEO")
        and (f.altitude_m is None or f.altitude_m <= MAX_PERSON_DETECTION_ALTITUDE_M)
    )
    if person_ids:
        steps.append(
            PlannedStep(
                logical_key="person_detection",
                stage="PERSON_DETECTION",
                state="PENDING" if vision_enabled else "WAITING_MODEL",
                blocker_codes=() if vision_enabled else ("model_unapproved",),
                depends_on=("preflight",),
                input_file_ids=person_ids,
                reason_code=None if vision_enabled else "model_unapproved",
            )
        )

    if ortho_ids or person_ids:
        damage_deps = ("orthomosaic",) if ortho_ids else ("preflight",)
        damage_inputs = ortho_ids or person_ids
        steps.append(
            PlannedStep(
                logical_key="building_damage",
                stage="BUILDING_DAMAGE",
                state="PENDING" if damage_model_approved else "WAITING_MODEL",
                blocker_codes=() if damage_model_approved else ("model_unapproved",),
                depends_on=damage_deps,
                input_file_ids=damage_inputs,
                reason_code=None if damage_model_approved else "model_unapproved",
            )
        )
        steps.append(
            PlannedStep(
                logical_key="hazard_detection",
                stage="HAZARD_DETECTION",
                state="PENDING" if hazard_model_approved else "WAITING_MODEL",
                blocker_codes=() if hazard_model_approved else ("model_unapproved",),
                depends_on=damage_deps,
                input_file_ids=damage_inputs,
                reason_code=None if hazard_model_approved else "model_unapproved",
            )
        )

    validate_dag(steps)
    return steps


def validate_dag(steps: Sequence[PlannedStep]) -> None:
    """Raise ValueError on unknown dependencies or cycles (step 14)."""
    by_key = {step.logical_key: step for step in steps}
    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(key: str) -> None:
        if key in visited:
            return
        if key in visiting:
            msg = f"Cycle detected in ingest plan at {key}"
            raise ValueError(msg)
        if key not in by_key:
            msg = f"Unknown dependency {key}"
            raise ValueError(msg)
        visiting.add(key)
        for dep in by_key[key].depends_on:
            visit(dep)
        visiting.remove(key)
        visited.add(key)

    for key in by_key:
        visit(key)


_OWNER_ACTIONS: dict[m.BatchState, tuple[m.BatchAction, ...]] = {
    "DRAFT": ("EDIT", "ADD_FILES", "CANCEL"),
    "UPLOADING": ("EDIT", "ADD_FILES", "CANCEL"),
    "READY": ("EDIT", "CANCEL"),
    "WAITING": ("ADD_SUPPLEMENTAL", "CANCEL"),
    "PREFLIGHT": ("CANCEL",),
    "RUNNING": ("CANCEL",),
    "FAILED": ("CANCEL",),
}
_ANALYZE_ACTION: dict[m.BatchState, m.BatchAction] = {
    "READY": "ANALYZE",
    "WAITING": "RESUME",
}


def allowed_actions(
    state: m.BatchState,
    *,
    is_owner: bool,
    can_upload: bool,
    can_analyze: bool,
    has_files: bool,
) -> list[m.BatchAction]:
    """Compute the actions the current caller may take on this batch."""
    actions: list[m.BatchAction] = []
    if is_owner and can_upload:
        actions.extend(_OWNER_ACTIONS.get(state, ()))
        if has_files and state in ("DRAFT", "UPLOADING", "FAILED"):
            actions.append("PREFLIGHT")
    if can_analyze and state in _ANALYZE_ACTION:
        actions.append(_ANALYZE_ACTION[state])
    return actions


@dataclass(frozen=True, slots=True)
class GroupableFile:
    file_id: str
    sha256: str
    media_kind: m.IngestMediaKind
    camera_model: str | None
    captured_at: str | None
    missing_gps: bool = False
    conflicting_thermal: bool = False


@dataclass(frozen=True, slots=True)
class FlightGroup:
    group_key: str
    media_kind: m.IngestMediaKind
    camera_model: str | None
    file_ids: tuple[str, ...]
    needs_review_reasons: tuple[str, ...]


def group_verified_files(files: Sequence[GroupableFile]) -> list[FlightGroup]:
    """Deterministic flight/session grouping by media kind, camera and date (step 13)."""
    buckets: dict[tuple[m.IngestMediaKind, str | None, str], list[GroupableFile]] = {}
    for item in sorted(files, key=lambda f: (f.captured_at or "", f.sha256, f.file_id)):
        day = (item.captured_at or "unknown")[:10]
        key = (item.media_kind, item.camera_model, day)
        buckets.setdefault(key, []).append(item)
    groups: list[FlightGroup] = []
    for (kind, camera, day), members in sorted(
        buckets.items(), key=lambda kv: (kv[0][0], kv[0][1] or "", kv[0][2])
    ):
        reasons: list[str] = []
        if any(m_item.missing_gps for m_item in members):
            reasons.append("missing_gps")
        if any(m_item.conflicting_thermal for m_item in members):
            reasons.append("conflicting_thermal_tags")
        groups.append(
            FlightGroup(
                group_key=f"{kind}:{camera or 'unknown'}:{day}",
                media_kind=kind,
                camera_model=camera,
                file_ids=tuple(m_item.file_id for m_item in members),
                needs_review_reasons=tuple(reasons),
            )
        )
    return groups


def serialize_groups(groups: Sequence[FlightGroup]) -> list[dict[str, object]]:
    return [
        {
            "group_key": g.group_key,
            "media_kind": g.media_kind,
            "camera_model": g.camera_model,
            "file_ids": list(g.file_ids),
            "needs_review_reasons": list(g.needs_review_reasons),
        }
        for g in groups
    ]
