"""Inspect the exact bytes that will be promoted. Never reopen a mutable quarantine key."""

import hashlib
import json
import subprocess
from dataclasses import dataclass
from pathlib import Path

import rasterio
from PIL import Image, UnidentifiedImageError
from rasterio.errors import RasterioError

from rescuevision_api.jobs.tiles import InvalidTilesError, validate_archive

MAX_IMAGE_PIXELS = 50_000_000
MAX_DECODED = 512 * 1024 * 1024
MAX_JSON_BYTES = 32 * 1024 * 1024
MAX_FEATURES = 100_000
FORMATS = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}


class RejectedFileError(Exception):
    """A stable reason code safe to show to the uploader."""


@dataclass(frozen=True, slots=True)
class Verified:
    digest: str
    width: int
    height: int


def _raster(path: Path) -> tuple[int, int]:
    try:
        with (
            rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_PAM_ENABLED="NO"),
            rasterio.open(path, driver="GTiff") as data,
        ):
            if not data.crs:
                raise RejectedFileError("missing_crs")
            if data.width * data.height * data.count * 8 > MAX_DECODED:
                raise RejectedFileError("decoded_size")
            for _, window in data.block_windows(1):
                data.read(window=window)
            return data.width, data.height
    except RasterioError as exc:
        raise RejectedFileError("invalid_raster") from exc


def _photo(path: Path, mime: str) -> tuple[int, int]:
    try:
        with Image.open(path, formats=[FORMATS[mime]]) as image:
            if image.width * image.height > MAX_IMAGE_PIXELS or getattr(image, "n_frames", 1) != 1:
                raise RejectedFileError("decoded_size")
            image.verify()
        with Image.open(path, formats=[FORMATS[mime]]) as image:
            image.load()
            return image.size
    except (
        Image.DecompressionBombError,
        UnidentifiedImageError,
        OSError,
        ValueError,
        SyntaxError,
    ) as exc:
        raise RejectedFileError("invalid_image") from exc


def _geojson(path: Path) -> None:
    if path.stat().st_size > MAX_JSON_BYTES:
        raise RejectedFileError("decoded_size")
    try:
        data = json.loads(path.read_bytes())
    except (UnicodeError, ValueError, RecursionError) as exc:
        raise RejectedFileError("invalid_geojson") from exc
    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        raise RejectedFileError("invalid_geojson")
    features = data.get("features")
    if not isinstance(features, list) or not 1 <= len(features) <= MAX_FEATURES:
        raise RejectedFileError("invalid_geojson")
    for item in features:
        if (
            not isinstance(item, dict)
            or item.get("type") != "Feature"
            or not isinstance(item.get("geometry"), dict)
        ):
            raise RejectedFileError("invalid_geojson")


def validate(path: Path, mime: str, size: int, expected: str | None) -> Verified:
    if path.stat().st_size != size:
        raise RejectedFileError("size_mismatch")
    with path.open("rb") as handle:
        # The system file utility uses libmagic. Inspect stdin only, never a supplied path.
        actual = (
            subprocess.run(
                ["/usr/bin/file", "--brief", "--mime-type", "-"],
                input=handle.read(65536),
                capture_output=True,
                timeout=5,
                check=True,
            )
            .stdout.strip()
            .decode("ascii")
        )
        handle.seek(0)
        digest = hashlib.file_digest(handle, "sha256").hexdigest()
    if expected is not None and expected != digest:
        raise RejectedFileError("hash_mismatch")
    if mime == "application/geo+json":
        _geojson(path)
        return Verified(digest, 0, 0)
    if actual != mime:
        raise RejectedFileError("mime_mismatch")
    if mime == "application/zip":
        try:
            validate_archive(path)
        except InvalidTilesError as exc:
            raise RejectedFileError("invalid_tileset") from exc
        return Verified(digest, 0, 0)
    if mime == "image/tiff":
        width, height = _raster(path)
    elif mime in FORMATS:
        width, height = _photo(path, mime)
    else:
        raise RejectedFileError("mime_mismatch")
    return Verified(digest, width, height)
