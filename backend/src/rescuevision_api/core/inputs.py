"""The base for every request body (B2; step 2.4 adds the bounded field types).

Unknown fields are refused, models are frozen, and no string may contain an
ASCII control character: PostgreSQL refuses NUL in text, and control
characters have no place in names, e-mails, tokens or passwords. The 422 names
the field and never echoes the value (X2).
"""

from __future__ import annotations

import re
from typing import Any, Final

from pydantic import BaseModel, ConfigDict, field_validator

CONTROL_CHARACTERS: Final = re.compile(r"[\x00-\x1f\x7f]")


def _has_control_character(value: Any) -> bool:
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


class StrictInput(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    @field_validator("*", mode="after")
    @classmethod
    def _no_control_characters(cls, value: Any) -> Any:
        if _has_control_character(value):
            msg = "control characters are not allowed"
            raise ValueError(msg)
        return value
