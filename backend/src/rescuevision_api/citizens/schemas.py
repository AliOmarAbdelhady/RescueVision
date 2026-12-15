"""Minimal citizen sign-in and language preference."""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, Field

from rescuevision_api.core.inputs import StrictInput

E164 = Annotated[str, Field(pattern=r"^\+[1-9][0-9]{6,14}$")]
Language = Literal["ar", "en"]


class Send(StrictInput):
    phone: E164
    preferred_language: Language = "ar"


class Challenge(BaseModel):
    challenge_id: UUID


class Verify(StrictInput):
    challenge_id: UUID
    phone: E164
    code: Annotated[str, Field(pattern=r"^[0-9]{6}$", repr=False)]


class Session(BaseModel):
    access_token: str = Field(repr=False)
    expires_at: datetime


class Profile(BaseModel):
    preferred_language: Language
    phone_verified_at: datetime | None


class Preference(StrictInput):
    preferred_language: Language


class LoggedOut(BaseModel):
    revoked: Literal[True] = True
