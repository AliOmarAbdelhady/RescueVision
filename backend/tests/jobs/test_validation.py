"""Quarantine checks operate on decoded content, independent of the filename."""

import hashlib
from pathlib import Path

import pytest
import rasterio
from PIL import Image
from rasterio.transform import from_origin
from rescuevision_api.jobs.validation import RejectedFileError, validate


def test_type_size_checksum_and_truncated_jpeg(tmp_path: Path) -> None:
    file = tmp_path / "sample.png"
    Image.new("RGB", (24, 16)).save(file, "JPEG")
    size = file.stat().st_size
    digest = hashlib.sha256(file.read_bytes()).hexdigest()
    assert validate(file, "image/jpeg", size, digest).width == 24
    with pytest.raises(RejectedFileError, match="mime_mismatch"):
        validate(file, "image/png", size, None)
    with pytest.raises(RejectedFileError, match="size_mismatch"):
        validate(file, "image/jpeg", size - 1, None)
    with pytest.raises(RejectedFileError, match="hash_mismatch"):
        validate(file, "image/jpeg", size, "0" * 64)
    file.write_bytes(file.read_bytes()[:-8])
    with pytest.raises(RejectedFileError, match="invalid_image"):
        validate(file, "image/jpeg", size - 8, None)


def test_pixel_ceiling_precedes_decoding(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    file = tmp_path / "sample.png"
    Image.new("RGB", (32, 32)).save(file, "PNG")
    monkeypatch.setattr("rescuevision_api.jobs.validation.MAX_IMAGE_PIXELS", 1000)
    with pytest.raises(RejectedFileError, match="decoded_size"):
        validate(file, "image/png", file.stat().st_size, None)


def test_geotiff_requires_crs(tmp_path: Path) -> None:
    file = tmp_path / "capture.tif"
    with rasterio.open(
        file,
        "w",
        driver="GTiff",
        width=10,
        height=10,
        count=1,
        dtype="uint8",
        transform=from_origin(31, 30, 0.01, 0.01),
    ) as dataset:
        dataset.update_tags(source="fixture")
    with pytest.raises(RejectedFileError, match="missing_crs"):
        validate(file, "image/tiff", file.stat().st_size, None)


def test_invalid_base_map_is_rejected(tmp_path: Path) -> None:
    file = tmp_path / "map.geojson"
    for body in (b"garbage", b'{"type":"FeatureCollection","features":[null]}'):
        file.write_bytes(body)
        with pytest.raises(RejectedFileError, match="invalid_geojson"):
            validate(file, "application/geo+json", len(body), None)
