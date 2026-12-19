"""Real byte inspection, safe ZIP extraction, EXIF/GeoTIFF metadata and grouping (steps 11–13).

Pure local-filesystem logic built on ``jobs/validation.py`` and ``jobs/tiles.py`` so every
hostile fixture (bad size, bad hash, bad MIME, hostile ZIP, missing GPS, relative altitude,
EXIF sub-IFD capture time, MP4 duration, conflicting thermal tags) runs in unit tests
without Docker.
"""

from __future__ import annotations

import hashlib
import re
import stat
import struct
import subprocess
import zipfile
import zlib
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime, tzinfo
from typing import BinaryIO
from uuid import uuid4

import rasterio
from PIL import ExifTags, Image, UnidentifiedImageError
from rasterio.errors import RasterioError
from rasterio.warp import transform_bounds

from rescuevision_api.core.logging import get_logger
from rescuevision_api.imagery import ingest_models as m
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.imagery.ingest_pipeline import (
    FlightGroup,
    GroupableFile,
    group_verified_files,
    serialize_groups,
)
from rescuevision_api.jobs.validation import RejectedFileError, validate

__all__ = [
    "ExtractedMember",
    "FlightGroup",
    "GroupableFile",
    "InspectedFile",
    "VerifySpec",
    "extract_zip_safely",
    "group_verified_files",
    "map_skip_reason",
    "parse_mp4_duration_s",
    "serialize_groups",
    "verify_archive_container",
    "verify_ingest_file",
]

from pathlib import Path

log = get_logger(__name__)

# EXIF tag IDs (standard TIFF/EXIF).
_TAG_MODEL = 272
_TAG_DATETIME = 306
_TAG_EXIF_IFD = 0x8769
_TAG_DATETIME_ORIGINAL = 36867
_TAG_DATETIME_DIGITIZED = 36868
_TAG_OFFSET_TIME = 36880
_TAG_OFFSET_TIME_ORIGINAL = 36881
_TAG_OFFSET_TIME_DIGITIZED = 36882
_TAG_GPS_IFD = 0x8825
_TAG_IMAGE_DESCRIPTION = 270
_CHUNK_BYTES = 256 * 1024
_XMP_SCAN_BYTES = 128 * 1024
_MAX_MP4_BOXES = 256

_XMP_REL_ALT_RE = re.compile(
    rb'(?:RelativeAltitude|AboveGroundAltitude)\s*=\s*"([+-]?\d+(?:\.\d+)?)"'
    rb'|<[A-Za-z0-9_.-]+:(?:RelativeAltitude|AboveGroundAltitude)>\s*([+-]?\d+(?:\.\d+)?)\s*</',
    re.IGNORECASE,
)

# Map jobs/validation.py RejectedFileError codes to catalogued SkipReason codes.
_REASON_MAP: Mapping[str, m.SkipReason] = {
    "size_mismatch": "size_limit_exceeded",
    "hash_mismatch": "corrupt_media",
    "mime_mismatch": "unsupported_type",
    "unsupported_type": "unsupported_type",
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


def _detect_mime(path: Path) -> str:
    try:
        with path.open("rb") as handle:
            raw = handle.read(65536)
        proc = subprocess.run(
            ["/usr/bin/file", "--brief", "--mime-type", "-"],
            input=raw,
            capture_output=True,
            timeout=5,
            check=True,
        )
        return proc.stdout.strip().decode("ascii", errors="replace")
    except (subprocess.TimeoutExpired, subprocess.SubprocessError, OSError) as exc:
        log.warning("ingest_mime_detect_failed", error=type(exc).__name__)
        raise RejectedFileError("unsupported_type") from exc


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


def _parse_tz_offset(raw: object) -> tzinfo | None:
    if not isinstance(raw, str):
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None
    if cleaned.upper() == "Z":
        return UTC
    try:
        return datetime.strptime(cleaned, "%z").tzinfo
    except ValueError:
        return None


_EXIF_DT_RE = re.compile(
    r"^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2}):(\d{2})$"
)


def _parse_exif_datetime(raw: object, offset_raw: object = None) -> tuple[str | None, bool]:
    """Parse EXIF capture time, keeping offset when present and never fabricating UTC."""
    if not isinstance(raw, str) or not raw.strip():
        return None, False
    cleaned = raw.strip()
    try:
        aware = datetime.strptime(cleaned, "%Y-%m-%dT%H:%M:%S%z")
        return aware.isoformat(), True
    except ValueError:
        pass
    match = _EXIF_DT_RE.match(cleaned)
    if match is None:
        return None, False
    y, mo, d, h, mi, s = (int(part) for part in match.groups())
    offset = _parse_tz_offset(offset_raw)
    try:
        dt = datetime(y, mo, d, h, mi, s, tzinfo=offset or UTC)
    except ValueError:
        return None, False
    if offset is not None:
        return dt.isoformat(), True
    return f"{y:04d}-{mo:02d}-{d:02d}T{h:02d}:{mi:02d}:{s:02d}", False


def _parse_gps_ifd(gps_ifd: object) -> tuple[float | None, float | None, float | None]:
    if not isinstance(gps_ifd, Mapping):
        return None, None, None
    gps = {ExifTags.GPSTAGS.get(k, k): v for k, v in gps_ifd.items()}
    lat = _dms_to_deg(gps.get("GPSLatitude"), gps.get("GPSLatitudeRef"))
    lon = _dms_to_deg(gps.get("GPSLongitude"), gps.get("GPSLongitudeRef"))
    if lat is None or lon is None or not (-90 <= lat <= 90 and -180 <= lon <= 180):
        lat, lon = None, None
    alt_msl: float | None = None
    raw_alt = gps.get("GPSAltitude")
    if raw_alt is not None:
        try:
            candidate = float(raw_alt)
            if gps.get("GPSAltitudeRef") in (1, b"\x01"):
                candidate = -candidate
            if -500 <= candidate <= 20000:
                alt_msl = round(candidate, 2)
        except (TypeError, ValueError):
            alt_msl = None
    return lat, lon, alt_msl


def _extract_relative_altitude_m(path: Path) -> float | None:
    """Read drone relative altitude (AGL) from bounded XMP header bytes when present."""
    try:
        with path.open("rb") as handle:
            head = handle.read(_XMP_SCAN_BYTES)
    except OSError:
        return None
    match = _XMP_REL_ALT_RE.search(head)
    if match is None:
        return None
    raw_val = match.group(1) or match.group(2)
    if not raw_val:
        return None
    try:
        val = float(raw_val.decode("ascii"))
    except (ValueError, UnicodeDecodeError):
        return None
    if not (-500.0 <= val <= 20000.0):
        return None
    return round(val, 2)


def _extract_photo_metadata(path: Path) -> dict[str, object]:
    meta: dict[str, object] = {
        "lat": None,
        "lon": None,
        "altitude_m": None,
        "gps_altitude_msl_m": None,
        "captured_at": None,
        "captured_at_tz_known": False,
        "camera_model": None,
        "conflicting_thermal": False,
    }
    meta["altitude_m"] = _extract_relative_altitude_m(path)
    try:
        with Image.open(path) as img:
            exif = img.getexif()
            if not exif:
                return meta
            model = exif.get(_TAG_MODEL)
            if isinstance(model, str) and model.strip():
                meta["camera_model"] = model.strip()[:120]
            exif_ifd = exif.get_ifd(_TAG_EXIF_IFD)
            raw_dt = (
                (exif_ifd.get(_TAG_DATETIME_ORIGINAL) if isinstance(exif_ifd, Mapping) else None)
                or (
                    exif_ifd.get(_TAG_DATETIME_DIGITIZED)
                    if isinstance(exif_ifd, Mapping)
                    else None
                )
                or exif.get(_TAG_DATETIME_ORIGINAL)
                or exif.get(_TAG_DATETIME)
            )
            raw_offset = (
                (
                    exif_ifd.get(_TAG_OFFSET_TIME_ORIGINAL)
                    or exif_ifd.get(_TAG_OFFSET_TIME_DIGITIZED)
                    or exif_ifd.get(_TAG_OFFSET_TIME)
                )
                if isinstance(exif_ifd, Mapping)
                else None
            )
            captured_at, tz_known = _parse_exif_datetime(raw_dt, raw_offset)
            meta["captured_at"] = captured_at
            meta["captured_at_tz_known"] = tz_known
            desc = str(exif.get(_TAG_IMAGE_DESCRIPTION) or "").lower()
            model_lower = str(meta["camera_model"] or "").lower()
            is_thermal = "thermal" in desc or "flir" in model_lower or "lwir" in desc
            if is_thermal and ("rgb" in desc or "visible" in desc):
                meta["conflicting_thermal"] = True
            lat, lon, alt_msl = _parse_gps_ifd(exif.get_ifd(_TAG_GPS_IFD))
            meta["lat"], meta["lon"], meta["gps_altitude_msl_m"] = lat, lon, alt_msl
    except (
        UnidentifiedImageError,
        OSError,
        ValueError,
        TypeError,
        KeyError,
        struct.error,
        AttributeError,
        OverflowError,
    ) as exc:
        log.warning("ingest_exif_parse_failed", error=type(exc).__name__)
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
    except (RasterioError, ValueError, OSError):
        return meta
    return meta


def _read_box_header(handle: BinaryIO, pos: int, end: int) -> tuple[bytes, int, int] | None:
    if pos + 8 > end:
        return None
    handle.seek(pos)
    hdr = handle.read(8)
    if len(hdr) < 8:
        return None
    size, box_type = struct.unpack(">I4s", hdr)
    header_len = 8
    if size == 1:
        if pos + 16 > end:
            return None
        ext = handle.read(8)
        if len(ext) < 8:
            return None
        size = struct.unpack(">Q", ext)[0]
        header_len = 16
    elif size == 0:
        size = end - pos
    if size < header_len or pos + size > end:
        return None
    return box_type, pos + header_len, pos + size


def _parse_mvhd_duration(handle: BinaryIO, start: int, end: int) -> float | None:
    if end - start < 20:
        return None
    handle.seek(start)
    payload = handle.read(min(36, end - start))
    if len(payload) < 20:
        return None
    version = payload[0]
    if version == 0:
        ts_raw, dur_raw = struct.unpack(">II", payload[12:20])
    elif version == 1 and len(payload) >= 32:
        ts_raw, dur_raw = struct.unpack(">IQ", payload[20:32])
    else:
        return None
    timescale = int(ts_raw)
    duration = int(dur_raw)
    if timescale <= 0 or duration <= 0:
        return None
    return round(duration / timescale, 3)


def parse_mp4_duration_s(path: Path) -> float | None:
    """Bounded ISO BMFF (MP4/MOV) mvhd duration parser. Returns None if unreadable."""
    try:
        file_size = path.stat().st_size
        with path.open("rb") as handle:
            pos = 0
            for _ in range(_MAX_MP4_BOXES):
                box = _read_box_header(handle, pos, file_size)
                if box is None:
                    return None
                box_type, body_start, box_end = box
                if box_type == b"moov":
                    cpos = body_start
                    for _ in range(_MAX_MP4_BOXES):
                        child = _read_box_header(handle, cpos, box_end)
                        if child is None:
                            return None
                        ctype, cstart, cend = child
                        if ctype == b"mvhd":
                            return _parse_mvhd_duration(handle, cstart, cend)
                        cpos = cend
                    return None
                pos = box_end
    except (OSError, struct.error, ValueError):
        return None
    return None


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
    duration_s = parse_mp4_duration_s(path)
    if duration_s is not None and duration_s > 0:
        samples = tuple(pipe.video_sample_timestamps(duration_s, interval_s=1.0))
        meta: dict[str, object] = {
            "duration_s": duration_s,
            "duration_known": True,
            "sample_timestamps_s": list(samples),
        }
    else:
        samples = ()
        meta = {
            "duration_s": None,
            "duration_known": False,
            "duration_error": "duration_unreadable",
            "sample_timestamps_s": [],
        }
    return InspectedFile(
        sha256=digest,
        size_bytes=actual_size,
        real_mime=real_mime,
        media_kind="VIDEO",
        width=0,
        height=0,
        video_timestamps=samples,
        metadata=meta,
    )


def verify_archive_container(path: Path, declared_size: int, expected_sha256: str) -> None:
    """Verify a ZIP archive's own byte size, SHA-256 and real MIME before extraction (B7)."""
    actual_size = path.stat().st_size
    if actual_size != declared_size:
        raise RejectedFileError("size_mismatch")
    with path.open("rb") as handle:
        magic = handle.read(4)
        handle.seek(0)
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    if digest != expected_sha256:
        raise RejectedFileError("hash_mismatch")
    real_mime = _detect_mime(path)
    if real_mime not in ("application/zip", "application/x-zip-compressed") and magic not in (
        b"PK\x03\x04",
        b"PK\x05\x06",
    ):
        raise RejectedFileError("mime_mismatch")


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

    try:
        verified = validate(path, target_mime, spec.declared_size, spec.expected_sha256)
    except RejectedFileError:
        raise
    except (
        UnidentifiedImageError,
        RasterioError,
        OSError,
        ValueError,
        struct.error,
        zlib.error,
    ) as exc:
        log.warning("ingest_validate_failed", error=type(exc).__name__)
        raise RejectedFileError("corrupt_media") from exc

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
                "captured_at_tz_known": bool(pm["captured_at_tz_known"]),
                "camera_model": camera_model,
                "gps_altitude_msl_m": pm["gps_altitude_msl_m"],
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
    except (
        zipfile.BadZipFile,
        zipfile.LargeZipFile,
        zlib.error,
        EOFError,
        RuntimeError,
        OSError,
    ) as exc:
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
    except (zipfile.BadZipFile, zipfile.LargeZipFile, zlib.error, EOFError, OSError) as exc:
        raise RejectedFileError("archive_invalid") from exc

    with zf:
        try:
            file_infos = [i for i in zf.infolist() if not i.is_dir()]
        except (zipfile.BadZipFile, zipfile.LargeZipFile, zlib.error, EOFError, OSError) as exc:
            raise RejectedFileError("archive_invalid") from exc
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
