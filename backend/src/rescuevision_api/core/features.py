"""Temporary deployment switches. None controls identity, authorization or audit."""

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True, slots=True)
class Feature:
    owner: str
    expires: date

    def enabled(self, configured: bool, today: date) -> bool:
        return configured and today < self.expires


VISION = Feature("RescueVision backend maintainers", date(2027, 6, 30))
EMBEDDINGS = Feature("RescueVision backend maintainers", date(2027, 6, 30))
