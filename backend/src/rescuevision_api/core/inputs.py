"""The base for every request body and query model, and the bounded field types (B2).

Unknown fields are refused, models are frozen, and no string may contain a
control character (C0 or C1): PostgreSQL refuses NUL in text, and control
characters have no place in names, e-mails, tokens or passwords. The 422 names
the field and never echoes the value (X2).

The text types (``Name``, ``ShortText``, ``LongText``) also check themselves,
wherever they are used (a body, a query or a path). In this order: the raw
value may not hold characters that hide or disguise text in a bilingual
console (checked before trimming, so a leading one is refused rather than
silently removed); then it is trimmed and normalised to NFC; then the
normalised text must fit the type's length (NFC can make a string longer, so
the raw value only has a generous cap) and show at least one visible
character. Disguising characters are every format character (Unicode category
Cf: bidirectional embeddings, overrides and isolates, zero-width space, word
joiner, BOM, soft hyphen, invisible operators, tag characters, ...) except the
marks Arabic needs (right-to-left, left-to-right and Arabic letter marks,
zero-width joiner and non-joiner); line and paragraph separators; and
invisible fillers (combining grapheme joiner, Hangul fillers, Braille blank,
Khmer inherent vowels). At most four combining marks (Mn, Mc or Me) may follow
one another.

Every field an endpoint accepts uses one of the bounded types below (or its
own ``Field`` bounds): text has a maximum length, numbers are finite and
ranged, lists have a maximum size, coordinates are WGS 84 (EPSG:4326), and a
bounding box is ordered and smaller than ``MAX_BBOX_AREA_KM2`` (NFR-PF-01).
Free text keeps its line breaks only where a type says so (``LongText``).
"""

from __future__ import annotations

import json
import math
import re
import unicodedata
from typing import Annotated, Any, Final, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

CONTROL_CHARACTERS: Final = re.compile(r"[\x00-\x1f\x7f-\x9f]")
# Line breaks and tabs are fine in long free text (descriptions, notes); a
# carriage return is accepted only as part of CRLF, which becomes LF.
CONTROL_CHARACTERS_EXCEPT_LINES: Final = re.compile(r"[\x00-\x08\x0b-\x1f\x7f-\x9f]")
# Invisible characters that are not format characters (Cf).
_INVISIBLE: Final = (
    "\u2028\u2029"  # line and paragraph separators
    "\u034f"  # combining grapheme joiner
    "\u115f\u1160\u3164\uffa0\u2800"  # Hangul fillers, Braille blank
    "\u17b4\u17b5"  # Khmer inherent vowels
)
_REFUSED_IN_TEXT: Final = re.compile(f"[\\x00-\\x1f\\x7f-\\x9f{_INVISIBLE}]")
_REFUSED_IN_LONG_TEXT: Final = re.compile(f"[\\x00-\\x08\\x0b-\\x1f\\x7f-\\x9f{_INVISIBLE}]")
# The format characters bilingual text needs: zero-width non-joiner and joiner,
# left-to-right and right-to-left marks, Arabic letter mark.
ALLOWED_FORMAT: Final = frozenset("\u200c\u200d\u200e\u200f\u061c")
MAX_COMBINING_RUN: Final = 4
_COMBINING: Final = frozenset({"Mn", "Mc", "Me"})
_NOT_VISIBLE: Final = frozenset({"Mn", "Mc", "Me", "Cf", "Zs", "Zl", "Zp", "Cc"})
# Normalising to NFC can lengthen text (up to three times); the raw value is
# capped at this multiple of the type's length before any work is done on it.
RAW_LENGTH_FACTOR: Final = 4
MAX_BBOX_AREA_KM2: Final = 25.0
# Each side at most this long, so a box cannot be a thin sliver round the globe.
MAX_BBOX_SIDE_KM: Final = 25.0
MAX_BBOX_SIDE_DEGREES: Final = 1.0
# And at least a metre: anything smaller is not a viewport.
MIN_BBOX_SIDE_KM: Final = 0.001
KM_PER_DEGREE_LATITUDE: Final = 110.574
KM_PER_DEGREE_LONGITUDE_AT_EQUATOR: Final = 111.320


class MultilineText(str):
    """Marks a value that may hold line breaks (see ``LongText``)."""

    __slots__ = ()


def _has_control_character(value: Any) -> bool:
    if isinstance(value, MultilineText):
        return CONTROL_CHARACTERS_EXCEPT_LINES.search(value) is not None
    if isinstance(value, str):
        return CONTROL_CHARACTERS.search(value) is not None
    if isinstance(value, list | tuple | set | frozenset):
        return any(_has_control_character(item) for item in value)
    if isinstance(value, dict):
        return any(
            _has_control_character(key) or _has_control_character(item)
            for key, item in value.items()
        )
    return False


def _plain(value: Any) -> Any:
    """Drop the ``MultilineText`` tag once checked, so only plain ``str`` goes on."""
    if isinstance(value, MultilineText):
        return str(value)
    if isinstance(value, list):
        return [_plain(item) for item in value]
    if isinstance(value, tuple):
        return tuple(_plain(item) for item in value)
    if isinstance(value, set | frozenset):
        return type(value)(_plain(item) for item in value)
    if isinstance(value, dict):
        return {_plain(key): _plain(item) for key, item in value.items()}
    return value


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    @field_validator("*", mode="after")
    @classmethod
    def _no_control_characters(cls, value: Any) -> Any:
        if _has_control_character(value):
            msg = "control characters are not allowed"
            raise ValueError(msg)
        return _plain(value)


def _clean(value: str, *, multiline: bool, max_length: int) -> str:
    text = value.replace("\r\n", "\n") if multiline else value
    refused = _REFUSED_IN_LONG_TEXT if multiline else _REFUSED_IN_TEXT
    if refused.search(text) is not None or any(
        unicodedata.category(char) == "Cf" and char not in ALLOWED_FORMAT for char in text
    ):
        msg = "the text holds a control, invisible or direction-changing character"
        raise ValueError(msg)
    text = unicodedata.normalize("NFC", text.strip())
    if len(text) > max_length:
        msg = f"the text is longer than {max_length} characters"
        raise ValueError(msg)
    run = 0
    for char in text:
        run = run + 1 if unicodedata.category(char) in _COMBINING else 0
        if run > MAX_COMBINING_RUN:
            msg = f"more than {MAX_COMBINING_RUN} combining marks in a row"
            raise ValueError(msg)
    if all(unicodedata.category(char) in _NOT_VISIBLE for char in text):
        msg = "the text has no visible character"
        raise ValueError(msg)
    return text


def _single_line(max_length: int) -> AfterValidator:
    return AfterValidator(lambda value: _clean(value, multiline=False, max_length=max_length))


def _multiline(max_length: int) -> AfterValidator:
    # Tags the value so the model-wide check allows its line breaks and tabs.
    return AfterValidator(
        lambda value: MultilineText(_clean(value, multiline=True, max_length=max_length))
    )


NAME_LENGTH: Final = 120
SHORT_TEXT_LENGTH: Final = 200
LONG_TEXT_LENGTH: Final = 4000

# Bounded text, in characters after normalisation. Leading and trailing spaces
# are removed; empty or invisible text is refused.
Name = Annotated[
    str,
    StringConstraints(min_length=1, max_length=NAME_LENGTH * RAW_LENGTH_FACTOR),
    _single_line(NAME_LENGTH),
]
ShortText = Annotated[
    str,
    StringConstraints(min_length=1, max_length=SHORT_TEXT_LENGTH * RAW_LENGTH_FACTOR),
    _single_line(SHORT_TEXT_LENGTH),
]
LongText = Annotated[
    str,
    StringConstraints(min_length=1, max_length=LONG_TEXT_LENGTH * RAW_LENGTH_FACTOR),
    _multiline(LONG_TEXT_LENGTH),
]
Code = Annotated[
    str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
]


def _not_bool(value: Any) -> Any:
    # JSON true is not the number 1.
    if value is True or value is False:
        msg = "a number is required, not true or false"
        raise ValueError(msg)
    return value


def _no_negative_zero(value: float) -> float:
    return value + 0.0


NotBool = BeforeValidator(_not_bool)
PositiveZero = AfterValidator(_no_negative_zero)
Latitude = Annotated[float, NotBool, Field(ge=-90, le=90, allow_inf_nan=False), PositiveZero]
Longitude = Annotated[float, NotBool, Field(ge=-180, le=180, allow_inf_nan=False), PositiveZero]
Count = Annotated[int, NotBool, Field(ge=0, le=1_000_000)]
Percent = Annotated[float, NotBool, Field(ge=0, le=100, allow_inf_nan=False), PositiveZero]
Meters = Annotated[float, NotBool, Field(ge=0, le=100_000, allow_inf_nan=False), PositiveZero]


class Point(StrictInput):
    lat: Latitude
    lon: Longitude


def bbox_sides_km(
    min_lon: float, min_lat: float, max_lon: float, max_lat: float
) -> tuple[float, float]:
    """Approximate width and height of a small box (equirectangular, a few percent)."""
    mid = math.radians((min_lat + max_lat) / 2)
    width = abs(max_lon - min_lon) * KM_PER_DEGREE_LONGITUDE_AT_EQUATOR * math.cos(mid)
    height = abs(max_lat - min_lat) * KM_PER_DEGREE_LATITUDE
    return width, height


def bbox_area_km2(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> float:
    width, height = bbox_sides_km(min_lon, min_lat, max_lon, max_lat)
    return width * height


class BBox(StrictInput):
    """A map viewport: ordered corners, not empty, at most ``MAX_BBOX_AREA_KM2``,
    and no side longer than ``MAX_BBOX_SIDE_KM`` or ``MAX_BBOX_SIDE_DEGREES``.
    A box never crosses the antimeridian (``min_lon < max_lon``)."""

    min_lon: Longitude
    min_lat: Latitude
    max_lon: Longitude
    max_lat: Latitude

    @model_validator(mode="after")
    def _ordered_and_small(self) -> Self:
        if self.min_lon >= self.max_lon or self.min_lat >= self.max_lat:
            msg = "the box corners must be min_lon,min_lat,max_lon,max_lat with min < max"
            raise ValueError(msg)
        corners = (self.min_lon, self.min_lat, self.max_lon, self.max_lat)
        width, height = bbox_sides_km(*corners)
        if (
            max(width, height) > MAX_BBOX_SIDE_KM
            or self.max_lon - self.min_lon > MAX_BBOX_SIDE_DEGREES
            or self.max_lat - self.min_lat > MAX_BBOX_SIDE_DEGREES
        ):
            msg = f"a side of the box is longer than {MAX_BBOX_SIDE_KM:g} km"
            raise ValueError(msg)
        area = width * height
        if area > MAX_BBOX_AREA_KM2:
            msg = f"the box is larger than {MAX_BBOX_AREA_KM2:g} km²"
            raise ValueError(msg)
        if min(width, height) < MIN_BBOX_SIDE_KM:
            msg = "the box is empty"
            raise ValueError(msg)
        return self

    @classmethod
    def parse(cls, text: str) -> BBox:
        """``minLon,minLat,maxLon,maxLat`` from a query string."""
        if len(text) > 100:
            msg = "the box is too long"
            raise ValueError(msg)
        parts = text.split(",")
        if len(parts) != 4 or not all(_DECIMAL.fullmatch(part) for part in parts):
            msg = "the box needs four plain decimal numbers"
            raise ValueError(msg)
        min_lon, min_lat, max_lon, max_lat = (float(part) for part in parts)
        return cls(min_lon=min_lon, min_lat=min_lat, max_lon=max_lon, max_lat=max_lat)


# ASCII digits only: no spaces, underscores, exponents or other scripts' digits.
_DECIMAL: Final = re.compile(r"-?[0-9]{1,3}(?:\.[0-9]{1,15})?", re.ASCII)


def _bbox_from_query(value: Any) -> Any:
    return BBox.parse(value) if isinstance(value, str) else value


# A ``?bbox=minLon,minLat,maxLon,maxLat`` query parameter; malformed is a 422.
_BBoxText = Annotated[
    str,
    Field(
        max_length=100,
        description="One comma-separated viewport in min_lon,min_lat,max_lon,max_lat order.",
        examples=["31.23,30.04,31.24,30.05"],
    ),
]
BBoxParam = Annotated[BBox, BeforeValidator(_bbox_from_query, json_schema_input_type=_BBoxText)]


# An area (an agency's jurisdiction): GeoJSON MultiPolygon in WGS 84. Bounded
# so one area stays a small fraction of the request body limit; PostGIS then
# checks that the rings do not cross themselves (geometry_is_valid).
MAX_AREA_POLYGONS: Final = 100
MAX_AREA_RINGS: Final = 50
MAX_AREA_POSITIONS: Final = 10_000
MIN_RING_POSITIONS: Final = 4
LonLat = tuple[Longitude, Latitude]
Ring = Annotated[list[LonLat], Field(min_length=MIN_RING_POSITIONS, max_length=MAX_AREA_POSITIONS)]
PolygonRings = Annotated[list[Ring], Field(min_length=1, max_length=MAX_AREA_RINGS)]


class MultiPolygonIn(StrictInput):
    """``{"type": "MultiPolygon", "coordinates": [[[[lon, lat], ...]]]}``: every
    ring closed (its last position repeats its first), at most
    ``MAX_AREA_POSITIONS`` positions in all."""

    type: Literal["MultiPolygon"]
    coordinates: Annotated[list[PolygonRings], Field(min_length=1, max_length=MAX_AREA_POLYGONS)]

    @model_validator(mode="after")
    def _closed_and_bounded(self) -> Self:
        total = 0
        for polygon in self.coordinates:
            for ring in polygon:
                if ring[0] != ring[-1]:
                    msg = "every ring must end where it starts"
                    raise ValueError(msg)
                total += len(ring)
        if total > MAX_AREA_POSITIONS:
            msg = f"the area has more than {MAX_AREA_POSITIONS} positions"
            raise ValueError(msg)
        return self

    def geojson(self) -> str:
        return json.dumps(
            {"type": "MultiPolygon", "coordinates": self.coordinates}, separators=(",", ":")
        )


# A phone number as people write it: digits with + ( ) - and inner spaces, at
# least one digit, at most 32 characters. Not trimmed: a space or control
# character at either end is refused, never silently removed.
PHONE_LENGTH: Final = 32


def _has_digit(value: str) -> str:
    if not any(c in "0123456789" for c in value):
        msg = "a phone number needs digits"
        raise ValueError(msg)
    return value


Phone = Annotated[
    str,
    StringConstraints(
        min_length=1,
        max_length=PHONE_LENGTH,
        pattern=r"^[0-9+()](?:[0-9+()\- ]*[0-9+()])?$",
    ),
    AfterValidator(_has_digit),
]
