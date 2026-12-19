"""Unit tests for real file verification, hostile ZIPs, EXIF/GeoTIFF metadata and S3 guards.

Every test here runs locally without Docker and fails against commit 769f222.
"""

from __future__ import annotations

import hashlib
import zipfile
from dataclasses import dataclass
from typing import TYPE_CHECKING, Any, cast

import numpy as np
import pytest
import rasterio
from botocore.exceptions import ClientError
from PIL import Image
from rasterio.transform import from_bounds
from rescuevision_api.core.errors import ConflictError
from rescuevision_api.core.settings import Settings
from rescuevision_api.core.storage import Quarantine
from rescuevision_api.imagery import ingest_pipeline as pipe
from rescuevision_api.jobs import ingest_inspect as inspect
from rescuevision_api.jobs import ingest_worker
from rescuevision_api.jobs.validation import RejectedFileError

if TYPE_CHECKING:
    from pathlib import Path


@dataclass(frozen=True, slots=True)
class _JpegOpts:
    with_gps: bool = False
    altitude_m: float | None = None
    camera: str | None = None
    captured: str | None = None
    description: str | None = None


def _make_jpeg(path: Path, opts: _JpegOpts | None = None) -> tuple[int, str]:
    cfg = opts or _JpegOpts()
    img = Image.new("RGB", (32, 32), color=(40, 120, 200))
    exif = img.getexif()
    if cfg.camera:
        exif[272] = cfg.camera
    if cfg.captured:
        exif[36867] = cfg.captured
    if cfg.description:
        exif[270] = cfg.description
    if cfg.with_gps:
        gps: dict[int, Any] = {
            1: "N",
            2: (30.0, 2.0, 42.0),
            3: "E",
            4: (31.0, 14.0, 6.0),
        }
        if cfg.altitude_m is not None:
            gps[5] = 0
            gps[6] = cfg.altitude_m
        exif[0x8825] = gps
    img.save(path, format="JPEG", exif=exif.tobytes() if len(exif) else b"")
    raw = path.read_bytes()
    return len(raw), hashlib.sha256(raw).hexdigest()


def _make_geotiff(path: Path, *, with_crs: bool = True) -> tuple[int, str]:
    data = np.zeros((3, 16, 16), dtype=np.uint8)
    transform = from_bounds(31.23, 30.04, 31.24, 30.05, 16, 16)
    with rasterio.open(
        path,
        "w",
        driver="GTiff",
        height=16,
        width=16,
        count=3,
        dtype="uint8",
        crs="EPSG:4326" if with_crs else None,
        transform=transform,
    ) as dst:
        dst.write(data)
    raw = path.read_bytes()
    return len(raw), hashlib.sha256(raw).hexdigest()


class _FakeS3:
    def __init__(
        self,
        *,
        objects: dict[str, tuple[int, str]] | None = None,
        parts: dict[tuple[str, str], list[dict[str, object]]] | None = None,
    ) -> None:
        self.objects = objects or {}
        self.parts = parts or {}
        self.aborted: list[tuple[str, str]] = []

    def head_object(self, **kwargs: object) -> dict[str, object]:
        key = str(kwargs["Key"])
        if key not in self.objects:
            raise ClientError({"Error": {"Code": "404", "Message": "Not Found"}}, "HeadObject")
        size, etag = self.objects[key]
        return {"ContentLength": size, "ETag": etag}

    def list_parts(self, **kwargs: object) -> dict[str, object]:
        key, uid = str(kwargs["Key"]), str(kwargs["UploadId"])
        return {"Parts": self.parts.get((key, uid), []), "IsTruncated": False}

    def abort_multipart_upload(self, **kwargs: object) -> None:
        self.aborted.append((str(kwargs["Key"]), str(kwargs["UploadId"])))


async def test_complete_without_object_and_wrong_size_refused() -> None:
    s3 = _FakeS3(objects={"quarantine/wrong": (999, '"abcd"')})
    store = Quarantine(cast("Any", s3), "rv-bucket")
    with pytest.raises(ConflictError) as missing:
        await store.complete_object(
            "quarantine/never-uploaded",
            declared_size=1024,
            upload_id=None,
            multipart_etags=None,
        )
    assert missing.value.problem_code == "upload_incomplete"
    with pytest.raises(ConflictError) as wrong_size:
        await store.complete_object(
            "quarantine/wrong",
            declared_size=1024,
            upload_id=None,
            multipart_etags=None,
        )
    assert wrong_size.value.problem_code == "upload_incomplete"


async def test_list_uploaded_parts_reports_only_storage_confirmed_parts() -> None:
    s3 = _FakeS3(
        parts={
            ("quarantine/big", "uid-1"): [
                {"PartNumber": 1, "Size": 8 * 1024 * 1024, "ETag": '"' + "1" * 32 + '"'},
                {"PartNumber": 3, "Size": 8 * 1024 * 1024, "ETag": '"' + "3" * 32 + '"'},
            ]
        }
    )
    store = Quarantine(cast("Any", s3), "rv-bucket")
    confirmed = await store.list_uploaded_parts("quarantine/big", "uid-1", 32 * 1024 * 1024)
    assert [num for num, _, _ in confirmed] == [1, 3]


def test_verify_rejects_wrong_size_wrong_hash_and_disguised_mime(tmp_path: Path) -> None:
    jpg = tmp_path / "sample.jpg"
    size, digest = _make_jpeg(jpg)

    with pytest.raises(RejectedFileError, match="size_mismatch"):
        inspect.verify_ingest_file(jpg, inspect.VerifySpec(size + 1, digest, "image/jpeg", "PHOTO"))

    with pytest.raises(RejectedFileError, match="hash_mismatch"):
        inspect.verify_ingest_file(jpg, inspect.VerifySpec(size, "0" * 64, "image/jpeg", "PHOTO"))

    fake = tmp_path / "disguised.jpg"
    fake.write_text("not actually a jpeg image at all", encoding="utf-8")
    fake_raw = fake.read_bytes()
    with pytest.raises(RejectedFileError, match="mime_mismatch"):
        inspect.verify_ingest_file(
            fake,
            inspect.VerifySpec(
                len(fake_raw), hashlib.sha256(fake_raw).hexdigest(), "image/jpeg", "PHOTO"
            ),
        )


def test_real_hostile_zip_fails_closed_and_clean_siblings_survive_corrupt_leaf(
    tmp_path: Path,
) -> None:
    traversal_zip = tmp_path / "traversal.zip"
    with zipfile.ZipFile(traversal_zip, "w") as zf:
        zf.writestr("../escape.jpg", b"evil")
    with pytest.raises(RejectedFileError, match="archive_invalid"):
        inspect.extract_zip_safely(traversal_zip, tmp_path / "out1", max_expanded_bytes=10_000_000)

    bomb_zip = tmp_path / "bomb.zip"
    with zipfile.ZipFile(bomb_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("zeros.jpg", b"\x00" * 500_000)
    with pytest.raises(RejectedFileError, match="archive_invalid"):
        inspect.extract_zip_safely(bomb_zip, tmp_path / "out2", max_expanded_bytes=10_000_000)

    good_jpg = tmp_path / "good.jpg"
    _make_jpeg(good_jpg, _JpegOpts(with_gps=True, altitude_m=45.0))
    mixed_zip = tmp_path / "mixed.zip"
    with zipfile.ZipFile(mixed_zip, "w") as zf:
        zf.write(good_jpg, arcname="flight/good.jpg")
        zf.writestr("flight/corrupt.jpg", b"\xff\xd8\xff\xe0corrupt-bytes")
    out_dir = tmp_path / "out3"
    out_dir.mkdir()
    members = inspect.extract_zip_safely(mixed_zip, out_dir, max_expanded_bytes=10_000_000)
    by_name = {m.relative_path: m for m in members}
    assert by_name["flight/good.jpg"].state == "VERIFIED"
    assert by_name["flight/good.jpg"].inspected is not None
    assert by_name["flight/corrupt.jpg"].state == "REJECTED"
    assert by_name["flight/corrupt.jpg"].skip_reason in ("corrupt_media", "unsupported_type")


def test_exif_metadata_high_altitude_rule_and_grouping(tmp_path: Path) -> None:
    high_jpg = tmp_path / "high.jpg"
    size_h, digest_h = _make_jpeg(
        high_jpg,
        _JpegOpts(
            with_gps=True,
            altitude_m=240.0,
            camera="Mavic 3",
            captured="2026:12:19 10:00:00",
        ),
    )
    inspected_h = inspect.verify_ingest_file(
        high_jpg, inspect.VerifySpec(size_h, digest_h, "image/jpeg", "PHOTO")
    )
    assert inspected_h.altitude_m == 240.0
    assert inspected_h.lat is not None
    assert inspected_h.captured_at == "2026-12-19T10:00:00+00:00"
    assert not inspected_h.missing_gps

    steps = pipe.build_execution_plan(
        [
            pipe.PlanInput(
                file_id="f-high",
                sha256=inspected_h.sha256,
                media_kind="PHOTO",
                product_target=None,
                state="VERIFIED",
                skip_reason=None,
                altitude_m=inspected_h.altitude_m,
                captured_at=inspected_h.captured_at,
            )
        ]
    )
    assert all(s.stage != "PERSON_DETECTION" for s in steps)

    conflict_jpg = tmp_path / "conflict.jpg"
    size_c, digest_c = _make_jpeg(
        conflict_jpg,
        _JpegOpts(
            with_gps=False,
            camera="FLIR Duo",
            captured="2026:12:19 10:05:00",
            description="Thermal RGB capture",
        ),
    )
    inspected_c = inspect.verify_ingest_file(
        conflict_jpg, inspect.VerifySpec(size_c, digest_c, "image/jpeg", "PHOTO")
    )
    assert inspected_c.missing_gps
    assert inspected_c.conflicting_thermal
    groups = inspect.group_verified_files(
        [
            inspect.GroupableFile(
                file_id="f-c",
                sha256=inspected_c.sha256,
                media_kind="PHOTO",
                camera_model=inspected_c.camera_model,
                captured_at=inspected_c.captured_at,
                missing_gps=inspected_c.missing_gps,
                conflicting_thermal=inspected_c.conflicting_thermal,
            )
        ]
    )
    assert groups[0].needs_review_reasons == ("missing_gps", "conflicting_thermal_tags")


def test_real_geotiff_verification_and_parent_state_precedence(tmp_path: Path) -> None:
    good_tif = tmp_path / "ortho.tif"
    size, digest = _make_geotiff(good_tif, with_crs=True)
    inspected = inspect.verify_ingest_file(
        good_tif, inspect.VerifySpec(size, digest, "image/tiff", "GEOTIFF", "ORTHOMOSAIC")
    )
    assert inspected.media_kind == "GEOTIFF"
    assert inspected.lat is not None
    assert inspected.lon is not None

    bad_tif = tmp_path / "no_crs.tif"
    bad_size, bad_digest = _make_geotiff(bad_tif, with_crs=False)
    with pytest.raises(RejectedFileError, match="missing_crs"):
        inspect.verify_ingest_file(
            bad_tif,
            inspect.VerifySpec(bad_size, bad_digest, "image/tiff", "GEOTIFF", "ORTHOMOSAIC"),
        )

    assert ingest_worker.compute_parent_state(["SUCCEEDED", "SUCCEEDED"]) == "COMPLETED"
    assert ingest_worker.compute_parent_state(["SUCCEEDED", "WAITING_MODEL"]) == "WAITING"
    assert ingest_worker.compute_parent_state(["RUNNING", "WAITING_MODEL"]) == "RUNNING"
    assert ingest_worker.compute_parent_state(["SUCCEEDED"], cancelled=True) == "CANCELLED"
    assert Settings.model_fields["retention_purge_enabled"].default is False
