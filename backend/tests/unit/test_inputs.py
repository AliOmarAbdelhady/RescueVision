"""Bounded input types (step 2.4, B2)."""

from __future__ import annotations

import math

import pytest
from pydantic import ValidationError
from rescuevision_api.core.inputs import (
    MAX_BBOX_AREA_KM2,
    BBox,
    Code,
    Count,
    LongText,
    Name,
    Point,
    StrictInput,
    bbox_area_km2,
)


class _Form(StrictInput):
    name: Name
    note: LongText | None = None
    notes: list[LongText] = []
    code: Code | None = None
    count: Count = 0


def test_names_are_trimmed_and_bounded() -> None:
    assert _Form(name="  Cairo Fire  ").name == "Cairo Fire"
    for bad in ("", "   ", "x" * 121):
        with pytest.raises(ValidationError):
            _Form(name=bad)


def test_long_text_keeps_line_breaks_but_no_other_control_character() -> None:
    form = _Form(name="n", note="first line\nsecond\tline", notes=["a\nb"])
    assert form.note == "first line\nsecond\tline"
    assert type(form.note) is str
    assert type(form.notes[0]) is str
    for bad in ("nul\x00", "bell\x07", "x" * 4001):
        with pytest.raises(ValidationError):
            _Form(name="n", note=bad)
    with pytest.raises(ValidationError):
        _Form(name="line\nbreak")


@pytest.mark.parametrize("code", ["A", "MIG-04", "case_1.v2"])
def test_codes_are_plain_identifiers(code: str) -> None:
    assert _Form(name="n", code=code).code == code


@pytest.mark.parametrize("code", ["", "-x", "a b", "a/b", "x" * 65, "é"])
def test_other_codes_are_refused(code: str) -> None:
    with pytest.raises(ValidationError):
        _Form(name="n", code=code)


def test_counts_are_bounded() -> None:
    for bad in (-1, 1_000_001):
        with pytest.raises(ValidationError):
            _Form(name="n", count=bad)


@pytest.mark.parametrize(
    ("lat", "lon"),
    [(91, 0), (-91, 0), (0, 181), (0, -181), (math.nan, 0), (0, math.inf)],
)
def test_coordinates_are_finite_wgs84(lat: float, lon: float) -> None:
    with pytest.raises(ValidationError):
        Point(lat=lat, lon=lon)


def test_a_small_box_in_cairo_is_accepted() -> None:
    box = BBox.parse("31.230,30.040,31.240,30.050")
    assert box.min_lon == pytest.approx(31.23)
    assert 1.0 < bbox_area_km2(31.23, 30.04, 31.24, 30.05) < 1.2


@pytest.mark.parametrize(
    "text",
    [
        "31.24,30.04,31.23,30.05",  # min and max swapped
        "31.23,30.04,31.23,30.05",  # no width
        "31.0,30.0,31.1,30.1",  # about 107 km², over the limit
        "1,2,3",
        "a,b,c,d",
        "nan,30,31,30.01",
        "31.23,30.04,31.24,95",
        "1" * 101,
    ],
)
def test_other_boxes_are_refused(text: str) -> None:
    with pytest.raises((ValidationError, ValueError)):
        BBox.parse(text)


def test_the_area_limit_is_the_documented_one() -> None:
    assert MAX_BBOX_AREA_KM2 == 25.0
