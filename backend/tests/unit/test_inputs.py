"""Bounded input types (step 2.4, B2)."""

from __future__ import annotations

import json
import math
import unicodedata
from typing import Any

import pytest
from pydantic import TypeAdapter, ValidationError
from rescuevision_api.core.inputs import (
    MAX_AREA_POLYGONS,
    MAX_AREA_POSITIONS,
    MAX_AREA_RINGS,
    MAX_BBOX_AREA_KM2,
    BBox,
    BBoxParam,
    Code,
    Count,
    Latitude,
    LongText,
    Meters,
    MultiPolygonIn,
    Name,
    Percent,
    Phone,
    Point,
    ShortText,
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


# --- step 2.4 review: F-05, F-06, F-12 and the surviving mutants ---------------------


class _Everything(StrictInput):
    name: Name | None = None
    short: ShortText | None = None
    long: LongText | None = None
    tags: list[str] = []
    labels: dict[str, str] = {}
    percent: Percent | None = None
    meters: Meters | None = None
    count: Count | None = None
    lat: Latitude | None = None


def test_a_model_cannot_be_changed_after_validation() -> None:
    form = _Everything(name="Cairo")
    field = "name"
    with pytest.raises(ValidationError):
        setattr(form, field, "Giza")


@pytest.mark.parametrize(
    "fields",
    [
        {"tags": ["ok", "bad\x00"]},
        {"labels": {"bad\x01key": "v"}},
        {"labels": {"k": "bad\x02value"}},
        {"tags": ["c1 \x85 next line"]},
    ],
)
def test_control_characters_are_refused_inside_lists_and_dicts(
    fields: dict[str, object],
) -> None:
    with pytest.raises(ValidationError):
        _Everything.model_validate(fields)


def test_short_text_is_bounded_at_200() -> None:
    assert _Everything(short="x" * 200).short == "x" * 200
    with pytest.raises(ValidationError):
        _Everything(short="x" * 201)


@pytest.mark.parametrize(
    ("field", "good", "bad"),
    [
        ("percent", [0, 100, 55.5], [-0.01, 100.01, math.nan, math.inf]),
        ("meters", [0, 100_000], [-1, 100_000.1, math.inf]),
        ("count", [0, 1_000_000], [-1, 1_000_001]),
    ],
)
def test_numbers_are_bounded(field: str, good: list[float], bad: list[float]) -> None:
    for value in good:
        assert _Everything.model_validate({field: value})
    for value in bad:
        with pytest.raises(ValidationError):
            _Everything.model_validate({field: value})


@pytest.mark.parametrize("field", ["percent", "meters", "count", "lat"])
def test_true_and_false_are_not_numbers(field: str) -> None:
    for value in (True, False):
        with pytest.raises(ValidationError):
            _Everything.model_validate({field: value})


def test_negative_zero_is_plain_zero() -> None:
    form = _Everything(percent=-0.0, lat=-0.0, meters=-0.0)
    for value in (form.percent, form.lat, form.meters):
        assert value is not None
        assert value == 0
        assert math.copysign(1, value) == 1


@pytest.mark.parametrize(
    "text",
    [
        "\u200b",  # zero-width space only
        "\ufeff",  # byte order mark only
        "\u3164",  # Hangul filler only
        "\u2800",  # Braille blank only
        "Cairo\u200bFire",
        "Cairo\u0085Fire",  # C1 next line
        "Cairo\u009b31mRed",  # C1 control sequence introducer
        "Cairo\u2028Fire",  # line separator
        "safe\u202efdp.exe",  # right-to-left override
        "a\u2066b\u2069",  # isolates
        "\u00adhyphen",  # soft hyphen
        "x" + "\u0301" * 5,  # five combining marks in a row (no precomposed form)
        "\u0301\u0301",  # marks with no letter
    ],
)
def test_text_that_hides_or_disguises_itself_is_refused(text: str) -> None:
    for kind in (Name, ShortText, LongText):
        with pytest.raises(ValidationError):
            TypeAdapter(kind).validate_python(text)


@pytest.mark.parametrize(
    "text",
    [
        "\u0645\u064f\u062d\u064e\u0645\u0651\u064e\u062f",  # Arabic with harakat and shadda
        "\u0647\u064a\u0626\u0629 \u0627\u0644\u062f\u0641\u0627\u0639 EMS-3",  # mixed scripts
        "\u200fRTL mark is fine",  # right-to-left mark
        "\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645",  # zero-width non-joiner (Persian)
        "Caf\u00e9",
    ],
)
def test_ordinary_arabic_and_mixed_text_is_accepted(text: str) -> None:
    assert TypeAdapter(Name).validate_python(text) == unicodedata.normalize("NFC", text)


def test_text_is_stored_in_nfc() -> None:
    decomposed = "Cafe\u0301"
    assert TypeAdapter(Name).validate_python(decomposed) == "Caf\u00e9"


def test_standalone_text_types_check_themselves() -> None:
    # F-12: a Name used as a query or path parameter has no StrictInput around it.
    for kind in (Name, ShortText):
        with pytest.raises(ValidationError):
            TypeAdapter(kind).validate_python("abc\x00def")
    with pytest.raises(ValidationError):
        TypeAdapter(LongText).validate_python("abc\x00def")


def test_long_text_turns_crlf_into_lf_and_refuses_a_bare_cr() -> None:
    assert _Everything(long="one\r\ntwo").long == "one\ntwo"
    with pytest.raises(ValidationError):
        _Everything(long="one\rtwo")


def test_multiline_tags_never_leak_out_of_collections() -> None:
    class _Nested(StrictInput):
        pair: tuple[LongText, LongText]
        bag: frozenset[LongText]
        by_key: dict[str, LongText]

    nested = _Nested(pair=("a\nb", "c"), bag=frozenset({"d\ne"}), by_key={"k": "f\ng"})
    assert all(type(v) is str for v in nested.pair)
    assert all(type(v) is str for v in nested.bag)
    assert all(type(v) is str for v in nested.by_key.values())


@pytest.mark.parametrize(
    "text",
    [
        "31.23,30.04,31.24,30.04",  # no height
        "31.23,30.05,31.24,30.04",  # latitudes swapped
        "-180,30.0,180,30.000001",  # a sliver round the globe (F-05)
        "31.23,-90,31.230001,90",  # a sliver from pole to pole
        "-180,89.99,180,90.0",  # a cap round the pole
        "31.23,30.04,31.230000000000004,30.040000000000003",  # sides under a metre
        "31.23,30.04,31.24,30.05,1",  # five numbers
        " 31.23,30.04,31.24,30.05",  # a space
        "3_1.23,30.04,31.24,30.05",  # an underscore
        "\u0663\u0661,\u0663\u0660,\u0663\u0661.01,\u0663\u0660.01",  # Arabic-Indic digits
        "31.23,30.04,31.24,3e1",  # an exponent
        "31.23," + "0" * 60 + ",31.24," + "0" * 40,  # over 100 characters but four parts
    ],
)
def test_more_boxes_are_refused(text: str) -> None:
    with pytest.raises((ValidationError, ValueError)):
        BBox.parse(text)


def test_the_area_limit_is_tight() -> None:
    # About 4.99 km by 4.99 km passes; about 5.1 km by 5.1 km does not.
    side_lon = 4.99 / (111.320 * math.cos(math.radians(30.0)))
    side_lat = 4.99 / 110.574
    assert BBox(min_lon=31.0, min_lat=29.98, max_lon=31.0 + side_lon, max_lat=29.98 + side_lat)
    with pytest.raises(ValidationError):
        BBox(
            min_lon=31.0,
            min_lat=29.97,
            max_lon=31.0 + side_lon * 1.03,
            max_lat=29.97 + side_lat * 1.03,
        )


def test_a_bbox_query_parameter_parses_and_validates() -> None:
    adapter = TypeAdapter(BBoxParam)
    assert adapter.validate_python("31.230,30.040,31.240,30.050").max_lat == pytest.approx(30.05)
    for bad in ("1,2,3", "nan,1,2,3", "-180,30.0,180,30.000001"):
        with pytest.raises(ValidationError):
            adapter.validate_python(bad)


_TEXT_TYPES = [(Name, 120), (ShortText, 200), (LongText, 4000)]


@pytest.mark.parametrize(("kind", "limit"), _TEXT_TYPES)
@pytest.mark.parametrize("char", ["\U0001d160", "\u0958", "\ufb1d"])
def test_the_limit_holds_after_normalisation(kind: Any, limit: int, char: str) -> None:
    # O4 (retest): these each become two or three code points under NFC, so
    # a raw value that fits can grow past the limit.
    expanded = len(unicodedata.normalize("NFC", char))
    assert expanded > 1
    adapter = TypeAdapter(kind)
    fits = char * (limit // expanded)
    assert len(adapter.validate_python(fits)) <= limit
    with pytest.raises(ValidationError):
        adapter.validate_python(char * (limit // expanded + 1))


@pytest.mark.parametrize(("kind", "limit"), _TEXT_TYPES)
def test_decomposed_arabic_counts_like_composed(kind: Any, limit: int) -> None:
    adapter = TypeAdapter(kind)
    composed = "\u0623" * limit  # alef with hamza above
    decomposed = "\u0627\u0654" * limit  # the same letters, decomposed
    assert adapter.validate_python(decomposed) == composed
    assert adapter.validate_python(composed) == composed


@pytest.mark.parametrize(("kind", "limit"), _TEXT_TYPES)
def test_the_raw_value_has_a_cap_before_any_work(kind: Any, limit: int) -> None:
    with pytest.raises(ValidationError, match="string_too_long|at most"):
        TypeAdapter(kind).validate_python("x" * (limit * 4 + 1))


@pytest.mark.parametrize(
    "text",
    [
        "Cairo\U000e0041\U000e0042Fire",  # tag characters (smuggled text)
        "Cairo\u2063Fire",  # invisible separator
        "Cairo\u2061Fire",  # function application
        "Cairo\u034fFire",  # combining grapheme joiner
        "Cairo\u17b4Fire",  # Khmer inherent vowel
        "\u2028Cairo",  # a leading line separator is refused, not trimmed
        "Cairo\u2029",
        "Cairo\u206aFire",  # deprecated format character
        "Cairo\ufff9Fire",  # interlinear annotation
        "\u0633" + "\u093e" * 5,  # five spacing marks after one letter
        "\u093e" * 50,  # nothing but spacing marks
    ],
)
def test_more_invisible_or_disguising_text_is_refused(text: str) -> None:
    with pytest.raises(ValidationError):
        _Form(name=text)


def test_exactly_four_marks_on_a_letter_pass_and_five_fail() -> None:
    assert _Form(name="\u0633" + "\u064e" * 4).name == "\u0633" + "\u064e" * 4
    with pytest.raises(ValidationError):
        _Form(name="\u0633" + "\u064e" * 5)
    # Marks of different kinds count together.
    with pytest.raises(ValidationError):
        _Form(name="\u0633" + "\u064e\u093e\u064e\u093e\u064e")


@pytest.mark.parametrize(
    "text",
    [
        "\u0645\u064f\u062d\u064e\u0645\u0651\u064e\u062f \u0639\u064e\u0628\u0652\u062f\u064f",
        "\u061c\u062d\u0627\u0644\u0629 \u0637\u0648\u0627\u0631\u0626 911",  # Arabic letter mark
        "\u0644\u200d\u0627 and \u200c",  # joiners inside text
        "Team \u200fA\u200e-1",  # direction marks
        "\u0928\u093e\u092e",  # Hindi: a spacing vowel sign after a letter
    ],
)
def test_marks_bilingual_text_needs_are_allowed(text: str) -> None:
    assert _Form(name=text).name == unicodedata.normalize("NFC", text)


def test_a_long_text_still_refuses_line_separators_but_keeps_newlines() -> None:
    assert _Form(name="n", note="a\r\nb").note == "a\nb"
    for bad in ("a\u2028b", "\u2029", "a\u200bb"):
        with pytest.raises(ValidationError):
            _Form(name="n", note=bad)


@pytest.mark.parametrize(
    "text",
    [
        "31,30,31.27,30.001",  # 26 km wide, tiny area: only the side limit refuses it
        "31,30,31.000005,30.01",  # under a metre wide: only the minimum side refuses it
    ],
)
def test_each_box_side_limit_refuses_on_its_own(text: str) -> None:
    with pytest.raises(ValidationError):
        TypeAdapter(BBoxParam).validate_python(text)


# --- Areas (MultiPolygonIn) and phone numbers (step 3.1) -----------------------------

_RING = [[31.0, 30.0], [31.1, 30.0], [31.1, 30.1], [31.0, 30.0]]


def _area(coordinates: object) -> dict[str, object]:
    return {"type": "MultiPolygon", "coordinates": coordinates}


def test_a_closed_area_is_accepted_and_written_back_as_geojson() -> None:
    area = MultiPolygonIn.model_validate(_area([[_RING]]))
    assert json.loads(area.geojson()) == _area([[_RING]])


@pytest.mark.parametrize(
    "coordinates",
    [
        [],
        [[]],
        [[_RING[:3]]],  # three positions: not a ring
        [[[*_RING[:3], [31.0, 30.05]]]],  # open
        [[_RING]] * (MAX_AREA_POLYGONS + 1),
        [[_RING] * (MAX_AREA_RINGS + 1)],
        [[[[200.0, 30.0], [31.1, 30.0], [31.1, 30.1], [200.0, 30.0]]]],
        [[[[31.0, 95.0], [31.1, 30.0], [31.1, 30.1], [31.0, 95.0]]]],
        [[[[31.0, 30.0, 5.0], [31.1, 30.0], [31.1, 30.1], [31.0, 30.0]]]],
        [[[[True, 30.0], [31.1, 30.0], [31.1, 30.1], [True, 30.0]]]],
    ],
)
def test_an_area_that_is_not_closed_or_bounded_is_refused(coordinates: object) -> None:
    with pytest.raises(ValidationError):
        MultiPolygonIn.model_validate(_area(coordinates))


def test_an_area_is_refused_past_the_total_position_limit() -> None:
    per_ring = 1_000
    ring = [[31.0 + i / 10_000, 30.0] for i in range(per_ring - 1)] + [[31.0, 30.0]]
    under = [[ring]] * (MAX_AREA_POSITIONS // per_ring)
    MultiPolygonIn.model_validate(_area(under))
    with pytest.raises(ValidationError, match="more than"):
        MultiPolygonIn.model_validate(_area([*under, [ring]]))


def test_an_area_of_another_geometry_type_is_refused() -> None:
    with pytest.raises(ValidationError):
        MultiPolygonIn.model_validate({"type": "Polygon", "coordinates": [_RING]})
    with pytest.raises(ValidationError):
        MultiPolygonIn.model_validate({**_area([[_RING]]), "bbox": [0, 0, 1, 1]})


class _WithPhone(StrictInput):
    phone: Phone


@pytest.mark.parametrize("raw", ["+20 100 000 0000", "(02) 1234-5678", "112", "1"])
def test_a_phone_number_as_people_write_it_is_accepted(raw: str) -> None:
    assert _WithPhone(phone=raw).phone == raw


@pytest.mark.parametrize(
    "raw", ["", "   ", "+-()", "(+)", "call me", "1" * 33, "١٢٣", "112\n", " 112", "112 "]
)
def test_a_phone_number_without_digits_or_with_other_characters_is_refused(raw: str) -> None:
    with pytest.raises(ValidationError):
        _WithPhone(phone=raw)
