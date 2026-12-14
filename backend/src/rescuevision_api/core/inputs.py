"""The base for every request body and query model, and the bounded field types (B2).

Unknown fields are refused, models are frozen, and no string may contain an
ASCII control character: PostgreSQL refuses NUL in text, and control
characters have no place in names, e-mails, tokens or passwords. The 422 names
the field and never echoes the value (X2).

Every field an endpoint accepts uses one of the bounded types below (or its
own ``Field`` bounds): text has a maximum length, numbers are finite and
ranged, lists have a maximum size, coordinates are WGS 84 (EPSG:4326), and a
bounding box is ordered and smaller than ``MAX_BBOX_AREA_KM2`` (NFR-PF-01).
Free text keeps its line breaks only where a type says so (``LongText``).
"""

from __future__ import annotations

import math
import re
from typing import Annotated, Any, Final, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

CONTROL_CHARACTERS: Final = re.compile(r"[\x00-\x1f\x7f]")
# Line breaks and tabs are fine in long free text (descriptions, notes).
CONTROL_CHARACTERS_EXCEPT_LINES: Final = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
MAX_BBOX_AREA_KM2: Final = 25.0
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


def _multiline(value: str) -> MultilineText:
    return MultilineText(value)


# Bounded text. Leading and trailing spaces are removed; an empty name is refused.
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
ShortText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
LongText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=4000),
    # Tags the value so the control-character check allows line breaks and tabs.
    AfterValidator(_multiline),
]
Code = Annotated[
    str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]*$")
]
Latitude = Annotated[float, Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Field(ge=-180, le=180, allow_inf_nan=False)]
Count = Annotated[int, Field(ge=0, le=1_000_000)]
Percent = Annotated[float, Field(ge=0, le=100, allow_inf_nan=False)]
Meters = Annotated[float, Field(ge=0, le=100_000, allow_inf_nan=False)]


class Point(StrictInput):
    lat: Latitude
    lon: Longitude


def bbox_area_km2(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> float:
    """Approximate area of a small box (equirectangular, good to a few percent)."""
    mid = math.radians((min_lat + max_lat) / 2)
    width = (max_lon - min_lon) * KM_PER_DEGREE_LONGITUDE_AT_EQUATOR * math.cos(mid)
    height = (max_lat - min_lat) * KM_PER_DEGREE_LATITUDE
    return abs(width * height)


class BBox(StrictInput):
    """A map viewport: ordered corners, not empty, at most ``MAX_BBOX_AREA_KM2``."""

    min_lon: Longitude
    min_lat: Latitude
    max_lon: Longitude
    max_lat: Latitude

    @model_validator(mode="after")
    def _ordered_and_small(self) -> Self:
        if self.min_lon >= self.max_lon or self.min_lat >= self.max_lat:
            msg = "the box corners must be min_lon,min_lat,max_lon,max_lat with min < max"
            raise ValueError(msg)
        if bbox_area_km2(self.min_lon, self.min_lat, self.max_lon, self.max_lat) > (
            MAX_BBOX_AREA_KM2
        ):
            msg = f"the box is larger than {MAX_BBOX_AREA_KM2:g} km²"
            raise ValueError(msg)
        return self

    @classmethod
    def parse(cls, text: str) -> BBox:
        """``minLon,minLat,maxLon,maxLat`` from a query string."""
        if len(text) > 100:
            msg = "the box is too long"
            raise ValueError(msg)
        parts = text.split(",")
        if len(parts) != 4:
            msg = "the box needs four numbers"
            raise ValueError(msg)
        min_lon, min_lat, max_lon, max_lat = (float(part) for part in parts)
        return cls(min_lon=min_lon, min_lat=min_lat, max_lon=max_lon, max_lat=max_lat)
