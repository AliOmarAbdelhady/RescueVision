"""Real byte inspection, safe ZIP extraction, EXIF/GeoTIFF metadata and grouping (steps 11–13).

Pure local-filesystem logic built on ``jobs/validation.py`` and ``jobs/tiles.py`` so every
hostile fixture (bad size, bad hash, bad MIME, hostile ZIP, missing GPS, high altitude,
conflicting thermal tags) runs directly in unit tests without Docker.
"""

from __future__ import annotations

import hashlib
import stat
import subprocess
import zipfile
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING
from uuid import uuid4

import rasterio
from PIL import ExifTags, Image, UnidentifiedImageError
from rasterio.errors import RasterioError
from rasterio.warp import transform_bounds

from rescuevision_api.imagery import ingest_models as m
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.jobs.validation import RejectedFileError, validate

if TYPE_CHECKING:
    from pathlib import Path

# EXIF tag IDs (standard TIFF/EXIF).
_TAG_MODEL = 272
_TAG_DATETIME = 306
_TAG_DATETIME_ORIGINAL = 36867
_TAG_GPS_IFD = 0x8825
_TAG_IMAGE_DESCRIPTION = 270
_CHUNK_BYTES = 256 * 1024

# Map jobs/validation.py RejectedFileError codes to catalogued SkipReason codes.
_REASON_MAP: Mapping[str, m.SkipReason] = {
    "size_mismatch": "size_limit_exceeded",
    "hash_mismatch": "corrupt_media",
    "mime_mismatch": "unsupported_type",
    "decoded_size": "pixel_limit_exceeded",
    "invalid_image": "corrupt_media",
    "invalid_raster": "corrupt_media",
    "missing_crs": "corrupt_media",
    "invalid_tileset": "archive_invalid",
    "archive_invalid": "archive_invalid",
    "size_limit_exceeded": "size_limit_exceeded",
}


def map_skip_reason(code: str) -> m.SkipReason:
    return _REASON_MAP.get(code, "corrupt_media")


@dataclass(frozen=True, slots=True)
class InspectedFile:
    sha256: str
    size_bytes: int
    real_mime: str
    media_kind: m.IngestMediaKind
    width: int
    height: int
    lat: float | None = None
    lon: float | None = None
    altitude_m: float | None = None
    captured_at: str | None = None
    camera_model: str | None = None
    missing_gps: bool = False
    conflicting_thermal: bool = False
    video_timestamps: tuple[float, ...] = ()
    metadata: dict[str, object] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class ExtractedMember:
    relative_path: str
    local_path: Path | None
    state: m.FileState
    skip_reason: m.SkipReason | None
    inspected: InspectedFile | None


@dataclass(frozen=True, slots=True)
class FlightGroup:
    group_key: str
    media_kind: m.IngestMediaKind
    camera_model: str | None
    file_ids: tuple[str, ...]
    needs_review_reasons: tuple[str, ...]


def _detect_mime(path: Path) -> str:
    with path.open("rb") as handle:
        raw = handle.read(65536)
    return (
        subprocess.run(
            ["/usr/bin/file", "--brief", "--mime-type", "-"],
            input=raw,
            capture_output=True,
            timeout=5,
            check=True,
        )
        .stdout.strip()
        .decode("ascii")
    )


def _dms_to_deg(dms: object, ref: object) -> float | None:
    if not isinstance(dms, (tuple, list)) or len(dms) != 3:
        return None
    try:
        deg = float(dms[0]) + float(dms[1]) / 60.0 + float(dms[2]) / 3600.0
    except (TypeError, ValueError, ZeroDivisionError):
        return None
    if str(ref).upper() in ("S", "W"):
        deg = -deg
    return round(deg, 7)


def _parse_exif_datetime(raw: object) -> str | None:
    if not isinstance(raw, str) or not raw.strip():
        return None
    for fmt in ("%Y:%m:%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S%z", "%Y-%m-%d %H:%M:%S"):
        try:
            dt = datetime.strptime(raw.strip(), fmt).replace(tzinfo=UTC)
            return dt.isoformat()
        except ValueError:
            continue
    return None


def _parse_gps_ifd(gps_ifd: object) -> tuple[float | None, float | None, float | None]:
    if not isinstance(gps_ifd, Mapping):
        return None, None, None
    gps = {ExifTags.GPSTAGS.get(k, k): v for k, v in gps_ifd.items()}
    lat = _dms_to_deg(gps.get("GPSLatitude"), gps.get("GPSLatitudeRef"))
    lon = _dms_to_deg(gps.get("GPSLongitude"), gps.get("GPSLongitudeRef"))
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        lat, lon = None, None
    alt_val: float | None = None
    raw_alt = gps.get("GPSAltitude")
    if raw_alt is not None:
        try:
            candidate = float(raw_alt)
            if gps.get("GPSAltitudeRef") in (1, b"\x01"):
                candidate = -candidate
            if -500 <= candidate <= 20000:
                alt_val = round(candidate, 2)
        except (TypeError, ValueError):
            alt_val = None
    return lat, lon, alt_val


def _extract_photo_metadata(path: Path) -> dict[str, object]:
    meta: dict[str, object] = {
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "captured_at": None,
        "camera_model": None,
        "conflicting_thermal": False,
    }
    try:
        with Image.open(path) as img:
            exif = img.getexif()
            if not exif:
                return meta
            model = exif.get(_TAG_MODEL)
            if isinstance(model, str) and model.strip():
                meta["camera_model"] = model.strip()[:120]
            meta["captured_at"] = _parse_exif_datetime(
                exif.get(_TAG_DATETIME_ORIGINAL) or exif.get(_TAG_DATETIME)
            )
            desc = str(exif.get(_TAG_IMAGE_DESCRIPTION) or "").lower()
            model_lower = str(meta["camera_model"] or "").lower()
            is_thermal = "thermal" in desc or "flir" in model_lower or "lwir" in desc
            if is_thermal and ("rgb" in desc or "visible" in desc):
                meta["conflicting_thermal"] = True
            lat, lon, alt = _parse_gps_ifd(exif.get_ifd(_TAG_GPS_IFD))
            meta["lat"], meta["lon"], meta["altitude_m"] = lat, lon, alt
    except (UnidentifiedImageError, OSError, ValueError):
        return meta
    return meta


def _extract_geotiff_metadata(path: Path) -> dict[str, object]:
    meta: dict[str, object] = {"lat": None, "lon": None, "crs": None, "bands": 0, "bounds": None}
    try:
        with (
            rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO"),
            rasterio.open(path, driver="GTiff") as src,
        ):
            if src.crs:
                west, south, east, north = transform_bounds(src.crs, "EPSG:4326", *src.bounds)
                meta["lat"] = round((south + north) / 2.0, 7)
                meta["lon"] = round((west + east) / 2.0, 7)
                meta["crs"] = str(src.crs)
                meta["bands"] = int(src.count)
                meta["bounds"] = [west, south, east, north]
    except (RasterioError, ValueError):
        return meta
    return meta


def _verify_video(path: Path, size: int, expected_sha256: str | None) -> InspectedFile:
    actual_size = path.stat().st_size
    if actual_size != size:
        raise RejectedFileError("size_mismatch")
    with path.open("rb") as handle:
        header = handle.read(64)
        handle.seek(0)
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    if expected_sha256 is not None and digest != expected_sha256:
        raise RejectedFileError("hash_mismatch")
    real_mime = _detect_mime(path)
    if real_mime not in ("video/mp4", "video/quicktime") and b"ftyp" not in header:
        raise RejectedFileError("mime_mismatch")
    # Default bounded 10-second sample schedule when container duration is unavailable.
    samples = tuple(pipe.video_sample_timestamps(10.0, interval_s=1.0))
    return InspectedFile(
        sha256=digest,
        size_bytes=actual_size,
        real_mime=real_mime,
        media_kind="VIDEO",
        width=0,
        height=0,
        video_timestamps=samples,
        metadata={"sample_timestamps_s": list(samples)},
    )


@dataclass(frozen=True, slots=True)
class VerifySpec:
    declared_size: int
    expected_sha256: str | None
    declared_mime: str | None
    media_kind: m.IngestMediaKind
    product_target: m.ProductTarget | None = None


def verify_ingest_file(path: Path, spec: VerifySpec) -> InspectedFile:
    """Verify exact bytes, SHA-256, real MIME, dimensions/CRS and extract metadata (B7)."""
    if spec.media_kind == "VIDEO":
        return _verify_video(path, spec.declared_size, spec.expected_sha256)

    real_mime = _detect_mime(path)
    if spec.media_kind == "TILE_ARCHIVE" or spec.product_target == "MESH_3D_TILES":
        target_mime = "application/zip"
    elif spec.media_kind == "GEOTIFF" or spec.product_target == "ORTHOMOSAIC":
        target_mime = "image/tiff"
    elif spec.declared_mime in (
        "image/jpeg",
        "image/png",
        "image/webp",
        "image/tiff",
        "application/zip",
    ):
        target_mime = spec.declared_mime
    elif real_mime in ("image/jpeg", "image/png", "image/webp", "image/tiff"):
        target_mime = real_mime
    else:
        raise RejectedFileError("mime_mismatch")

    verified = validate(path, target_mime, spec.declared_size, spec.expected_sha256)
    lat: float | None = None
    lon: float | None = None
    alt: float | None = None
    captured_at: str | None = None
    camera_model: str | None = None
    missing_gps = False
    conflicting_thermal = False
    extra: dict[str, object] = {"width": verified.width, "height": verified.height}

    if target_mime in ("image/jpeg", "image/png", "image/webp"):
        pm = _extract_photo_metadata(path)
        lat = pm["lat"] if isinstance(pm["lat"], float) else None
        lon = pm["lon"] if isinstance(pm["lon"], float) else None
        alt = pm["altitude_m"] if isinstance(pm["altitude_m"], float) else None
        captured_at = pm["captured_at"] if isinstance(pm["captured_at"], str) else None
        camera_model = pm["camera_model"] if isinstance(pm["camera_model"], str) else None
        conflicting_thermal = bool(pm["conflicting_thermal"])
        missing_gps = lat is None or lon is None
        extra.update(
            {
                "captured_at": captured_at,
                "camera_model": camera_model,
                "missing_gps": missing_gps,
                "conflicting_thermal": conflicting_thermal,
            }
        )
    elif target_mime == "image/tiff":
        gm = _extract_geotiff_metadata(path)
        lat = gm["lat"] if isinstance(gm["lat"], float) else None
        lon = gm["lon"] if isinstance(gm["lon"], float) else None
        extra.update(gm)

    resolved_kind: m.IngestMediaKind = (
        "TILE_ARCHIVE"
        if target_mime == "application/zip"
        else "GEOTIFF"
        if target_mime == "image/tiff"
        else "PHOTO"
    )
    return InspectedFile(
        sha256=verified.digest,
        size_bytes=spec.declared_size,
        real_mime=real_mime,
        media_kind=resolved_kind,
        width=verified.width,
        height=verified.height,
        lat=lat,
        lon=lon,
        altitude_m=alt,
        captured_at=captured_at,
        camera_model=camera_model,
        missing_gps=missing_gps,
        conflicting_thermal=conflicting_thermal,
        metadata=extra,
    )


def _zip_info_to_meta(info: zipfile.ZipInfo) -> pipe.ZipEntryMeta:
    mode = info.external_attr >> 16
    return pipe.ZipEntryMeta(
        name=info.filename,
        compressed_size=info.compress_size,
        uncompressed_size=info.file_size,
        encrypted=bool(info.flag_bits & 0x1),
        is_symlink=stat.S_ISLNK(mode),
    )


def _stream_member(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    out_path: Path,
    *,
    remaining_bytes: int,
) -> int:
    member_read = 0
    try:
        with zf.open(info, "r") as src, out_path.open("wb") as dst:
            while True:
                chunk = src.read(_CHUNK_BYTES)
                if not chunk:
                    break
                member_read += len(chunk)
                if member_read > remaining_bytes:
                    out_path.unlink(missing_ok=True)
                    raise RejectedFileError("size_limit_exceeded")
                if info.compress_size > 0 and member_read > info.compress_size * pipe.MAX_ZIP_RATIO:
                    out_path.unlink(missing_ok=True)
                    raise RejectedFileError("archive_invalid")
                dst.write(chunk)
    except (zipfile.BadZipFile, RuntimeError, OSError) as exc:
        out_path.unlink(missing_ok=True)
        raise RejectedFileError("archive_invalid") from exc
    return member_read


def _inspect_extracted_leaf(filename: str, out_path: Path, size: int) -> ExtractedMember:
    kind = pipe.classify_media(filename, None, None)
    if kind == "UNKNOWN":
        out_path.unlink(missing_ok=True)
        return ExtractedMember(filename, None, "SKIPPED", "unsupported_type", None)
    try:
        inspected = verify_ingest_file(out_path, VerifySpec(size, None, None, kind))
    except RejectedFileError as exc:
        out_path.unlink(missing_ok=True)
        return ExtractedMember(filename, None, "REJECTED", map_skip_reason(str(exc)), None)
    return ExtractedMember(filename, out_path, "VERIFIED", None, inspected)


def extract_zip_safely(
    zip_path: Path,
    dest_dir: Path,
    *,
    max_expanded_bytes: int,
    max_entries: int = 10_000,
) -> list[ExtractedMember]:
    """Read real ZIP central directory, enforce plan 08 limits on actual bytes read (step 12).

    Hostile/structural/budget violations abort the whole archive (raises RejectedFileError).
    Ordinary invalid media leaves are isolated as REJECTED while clean siblings survive.
    """
    try:
        zf = zipfile.ZipFile(zip_path, "r")
    except (zipfile.BadZipFile, OSError) as exc:
        raise RejectedFileError("archive_invalid") from exc

    with zf:
        file_infos = [i for i in zf.infolist() if not i.is_dir()]
        bad = pipe.validate_zip_entries(
            [_zip_info_to_meta(i) for i in file_infos],
            max_expanded_bytes=max_expanded_bytes,
            max_entries=max_entries,
        )
        if bad is not None:
            raise RejectedFileError(bad)

        extracted: list[ExtractedMember] = []
        total_read = 0
        for idx, info in enumerate(file_infos):
            out_path = dest_dir / f"leaf_{idx:06d}_{uuid4().hex}"
            member_read = _stream_member(
                zf, info, out_path, remaining_bytes=max_expanded_bytes - total_read
            )
            total_read += member_read
            extracted.append(_inspect_extracted_leaf(info.filename, out_path, member_read))
    return extracted


@dataclass(frozen=True, slots=True)
class GroupableFile:
    file_id: str
    sha256: str
    media_kind: m.IngestMediaKind
    camera_model: str | None
    captured_at: str | None
    missing_gps: bool = False
    conflicting_thermal: bool = False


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
