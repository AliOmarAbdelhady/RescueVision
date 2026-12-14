"""A limiter that allows everything, for tests about something else.

Many tests sign in again and again from one client address with a clock that
does not move; the real limits are tested in tests/api/test_rate_limits.py,
and a test there proves the app uses the real limiter unless told otherwise.
"""

from __future__ import annotations

from collections.abc import Iterable

from rescuevision_api.core.ratelimit import Rate, RateLimiter


class UnlimitedLimiter(RateLimiter):
    def check(self, hits: Iterable[tuple[str, str, Rate]]) -> float | None:
        del hits
        return None
