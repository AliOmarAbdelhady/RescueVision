"""Unit tests for the deterministic bulk-ingest pipeline (steps 12–18, plan 04 & 08)."""

import pytest
from rescuevision_api.imagery import ingest_pipeline as p


@pytest.mark.parametrize(
    "bad_entry",
    [
        p.ZipEntryMeta("/etc/passwd", 10, 10),
        p.ZipEntryMeta("C:/windows/system.ini", 10, 10),
        p.ZipEntryMeta("flight/../../escape.jpg", 10, 10),
        p.ZipEntryMeta("flight\\mixed.jpg", 10, 10),
        p.ZipEntryMeta("bad\x00name.jpg", 10, 10),
        p.ZipEntryMeta("/".join(f"d{i}" for i in range(17)) + "/a.jpg", 10, 10),
        p.ZipEntryMeta("a" * 513 + ".jpg", 10, 10),
        p.ZipEntryMeta("nested.zip", 10, 10),
        p.ZipEntryMeta("encrypted.jpg", 10, 10, encrypted=True),
        p.ZipEntryMeta("link.jpg", 10, 10, is_symlink=True),
        p.ZipEntryMeta("bomb.jpg", 10, 2000),
    ],
)
def test_hostile_zip_entries_fail_closed(bad_entry: p.ZipEntryMeta) -> None:
    assert p.validate_zip_entries([bad_entry], max_expanded_bytes=10_000_000) == "archive_invalid"


def test_zip_case_collision_and_budget_exceeded() -> None:
    collision = [p.ZipEntryMeta("Dir/A.jpg", 100, 100), p.ZipEntryMeta("dir/a.jpg", 100, 100)]
    assert p.validate_zip_entries(collision, max_expanded_bytes=10_000) == "archive_invalid"
    too_big = [p.ZipEntryMeta("a.jpg", 1000, 5000)]
    assert p.validate_zip_entries(too_big, max_expanded_bytes=4096) == "size_limit_exceeded"
    clean = [p.ZipEntryMeta("flight_01/img_001.jpg", 1000, 2000)]
    assert p.validate_zip_entries(clean, max_expanded_bytes=10_000) is None


def test_shuffled_inputs_produce_identical_plan_digest() -> None:
    a = p.PlanInput("1", "a" * 64, "PHOTO", None, "VERIFIED", None, altitude_m=40.0)
    b = p.PlanInput("2", "b" * 64, "GEOTIFF", "ORTHOMOSAIC", "VERIFIED", None)
    c = p.PlanInput("3", "c" * 64, "PHOTO", None, "SKIPPED", "duplicate_file")
    assert p.compute_plan_digest([a, b, c]) == p.compute_plan_digest([c, a, b])


def test_models_off_puts_ai_steps_in_waiting_model_and_skips_high_altitude_person() -> None:
    high_alt = p.PlanInput("1", "a" * 64, "PHOTO", None, "VERIFIED", None, altitude_m=250.0)
    ortho = p.PlanInput("2", "b" * 64, "GEOTIFF", "ORTHOMOSAIC", "VERIFIED", None)
    steps = p.build_execution_plan([high_alt, ortho])
    by_key = {s.logical_key: s for s in steps}
    assert "person_detection" not in by_key
    assert by_key["orthomosaic"].state == "PENDING"
    assert by_key["building_damage"].state == "WAITING_MODEL"
    assert by_key["building_damage"].blocker_codes == ("model_unapproved",)
    assert by_key["hazard_detection"].state == "WAITING_MODEL"


def test_video_sampling_is_bounded_and_dag_rejects_cycles() -> None:
    assert p.video_sample_timestamps(0) == []
    assert p.video_sample_timestamps(3.0, interval_s=0.1) == [0.0, 1.0, 2.0, 3.0]
    assert len(p.video_sample_timestamps(7200.0, interval_s=1.0)) == p.MAX_VIDEO_FRAMES
    cyclic = [
        p.PlannedStep("a", "PREFLIGHT", "PENDING", (), ("b",), ()),
        p.PlannedStep("b", "ORTHOMOSAIC", "PENDING", (), ("a",), ()),
    ]
    with pytest.raises(ValueError, match="Cycle"):
        p.validate_dag(cyclic)
