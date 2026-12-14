"""A limiter that allows everything, for tests that must sign in more often
than the real limits allow from one address with a clock that does not move.

Integration fixtures use the real limiter by default (the ``limiter`` fixture
in tests/conftest.py); a test module opts into this one, by overriding that
fixture, only when it repeats sign-ins on purpose. tests/api/test_rate_limits.py
proves the app uses the real limiter unless told otherwise.
"""

from __future__ import annotations

from collections.abc import Iterable

from rescuevision_api.core.ratelimit import Hit, RateLimiter


class UnlimitedLimiter(RateLimiter):
    def check(self, hits: Iterable[Hit]) -> float | None:
        del hits
        return None

    def peek(self, hits: Iterable[Hit]) -> float | None:
        del hits
        return None
