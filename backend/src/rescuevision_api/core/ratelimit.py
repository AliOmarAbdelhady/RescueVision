"""Rate limits by bucket (B6, OWASP API4, OD-21).

One API process holds the counters in memory. Each route names one bucket
with ``limited("bucket")`` in its ``dependencies``. Over a limit the answer is
429 ``rate_limited`` with ``Retry-After``.

Every bucket is checked twice, in this order:

1. per client IP, before anything else runs (no session lookup, no body
   work), together with a floor that every non-reserved route shares, so a
   flood of forged tokens never reaches the database;
2. per account, after the session is resolved, for buckets that have one.

A reserved bucket (SOS) is never refused by the shared floor or by another
bucket's counters: it only counts against itself (B13).

The algorithm is GCRA (a leaky bucket kept as one timestamp per key): a key
may send ``count`` requests at once and then one every ``period / count``.
The store is bounded: when full it forgets the least recently used key,
which is usually one whose limit has already expired.

The client IP is the TCP peer unless the peer is one of the trusted proxies
(Caddy); then it is the right-most ``X-Forwarded-For`` address that is not a
trusted proxy. Anyone else's ``X-Forwarded-For`` is ignored.
"""

from __future__ import annotations

import ipaddress
import math
from collections import OrderedDict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Final

from fastapi import Depends, Request
from fastapi.params import Depends as DependsParam

from rescuevision_api.core.auth import Principal, current_principal
from rescuevision_api.core.clock import Clock
from rescuevision_api.core.errors import RateLimitedError

LIMITER_STATE_KEY: Final = "rate_limiter"
MAX_KEYS: Final = 100_000
NS_PER_S: Final = 1_000_000_000
_EPOCH: Final = datetime(1970, 1, 1, tzinfo=UTC)

Network = ipaddress.IPv4Network | ipaddress.IPv6Network


@dataclass(frozen=True, slots=True)
class Rate:
    """``count`` requests per ``period_s`` seconds, all of them at once if need be."""

    count: int
    period_s: float

    def __post_init__(self) -> None:
        if self.count < 1 or self.period_s <= 0:
            msg = "a rate needs a positive count and period"
            raise ValueError(msg)

    @property
    def interval_ns(self) -> int:
        return max(1, round(self.period_s * NS_PER_S / self.count))


@dataclass(frozen=True, slots=True)
class Bucket:
    name: str
    per_ip: Rate | None = None
    per_account: Rate | None = None
    reserved: bool = False


MINUTE: Final = 60.0
HOUR: Final = 3600.0

# The shared per-IP floor of every non-reserved route.
FLOOR: Final = Rate(600, MINUTE)

# Starting budgets from 07-security-and-rate-limits.md ("Rate limits").
BUCKETS: Final = {
    bucket.name: bucket
    for bucket in (
        Bucket("auth_login", per_ip=Rate(10, MINUTE)),
        Bucket("auth_refresh", per_ip=Rate(60, MINUTE)),
        Bucket("auth_token", per_ip=Rate(10, MINUTE)),
        Bucket("reset_request", per_ip=Rate(5, HOUR)),
        Bucket("read", per_account=Rate(300, MINUTE)),
        Bucket("write", per_account=Rate(60, MINUTE)),
        Bucket("position", per_account=Rate(30, MINUTE)),
        Bucket("sos", per_account=Rate(10, MINUTE), reserved=True),
        Bucket("upload", per_account=Rate(30, MINUTE)),
        Bucket("admin", per_account=Rate(30, MINUTE)),
    )
}
# Not a route bucket: one reset e-mail per address per two minutes, checked by
# the service whether or not the address belongs to anyone.
RESET_ADDRESS: Final = Rate(1, 120.0)


class RateLimiter:
    """GCRA counters keyed by (rule, key), bounded to ``max_keys``."""

    def __init__(self, clock: Clock, max_keys: int = MAX_KEYS) -> None:
        if max_keys < 1:
            msg = "max_keys must be positive"
            raise ValueError(msg)
        self._clock = clock
        self._max_keys = max_keys
        self._due: OrderedDict[tuple[str, str], int] = OrderedDict()

    def __len__(self) -> int:
        return len(self._due)

    def check(self, hits: Iterable[tuple[str, str, Rate]]) -> float | None:
        """Count one request against every (rule, key, rate), or none of them.

        Returns None when all allow it, otherwise the seconds to wait; a
        refused request uses up nothing.
        """
        # Whole nanoseconds, so a burst of exactly ``count`` is never refused
        # by a rounding error in the last place.
        now = (self._clock.now() - _EPOCH) // timedelta(microseconds=1) * 1000
        planned: list[tuple[tuple[str, str], int]] = []
        wait = 0
        for rule, key, rate in hits:
            slot = (rule, key)
            interval = rate.interval_ns
            due = max(self._due.get(slot, now), now) + interval
            # How far past its burst this request would put the key (<= 0: fine).
            wait = max(wait, due - now - interval * rate.count)
            planned.append((slot, due))
        if wait > 0:
            return wait / NS_PER_S
        for slot, due in planned:
            self._due[slot] = due
            self._due.move_to_end(slot)
        while len(self._due) > self._max_keys:
            self._due.popitem(last=False)
        return None

    def require(self, hits: Iterable[tuple[str, str, Rate]]) -> None:
        wait = self.check(hits)
        if wait is not None:
            raise RateLimitedError(math.ceil(wait))


def parse_networks(values: Sequence[str]) -> tuple[Network, ...]:
    return tuple(ipaddress.ip_network(value, strict=False) for value in values)


def client_ip(request: Request, trusted: Sequence[Network]) -> str:
    """The address to limit: the peer, or what a trusted proxy says it saw."""
    peer = request.client.host if request.client is not None else "unknown"
    if not _is_trusted(peer, trusted):
        return peer
    hops = [
        hop.strip()
        for value in request.headers.getlist("x-forwarded-for")
        for hop in value.split(",")
    ]
    for hop in reversed(hops):
        try:
            address = ipaddress.ip_address(hop)
        except ValueError:
            # A malformed hop: nothing to its left can be trusted either.
            return peer
        if not any(address in network for network in trusted):
            return str(address)
    return peer


def _is_trusted(host: str, trusted: Sequence[Network]) -> bool:
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return any(address in network for network in trusted)


@dataclass(frozen=True, slots=True)
class LimiterState:
    limiter: RateLimiter
    trusted_proxies: tuple[Network, ...]


def limiter_state(request: Request) -> LimiterState:
    state: LimiterState = getattr(request.app.state, LIMITER_STATE_KEY)
    return state


@dataclass(frozen=True, slots=True)
class ByIp:
    """Route dependency: the shared floor and the bucket's per-IP rate."""

    bucket: Bucket

    async def __call__(self, request: Request) -> None:
        state = limiter_state(request)
        ip = client_ip(request, state.trusted_proxies)
        hits: list[tuple[str, str, Rate]] = []
        if not self.bucket.reserved:
            hits.append(("floor", ip, FLOOR))
        if self.bucket.per_ip is not None:
            hits.append((f"{self.bucket.name}:ip", ip, self.bucket.per_ip))
        state.limiter.require(hits)


@dataclass(frozen=True, slots=True)
class ByAccount:
    """Route dependency: the bucket's per-account rate, after sign-in."""

    bucket: Bucket
    rate: Rate

    async def __call__(
        self, request: Request, principal: Annotated[Principal, Depends(current_principal)]
    ) -> None:
        limiter_state(request).limiter.require(
            [(f"{self.bucket.name}:account", str(principal.user_id), self.rate)]
        )


def limited(name: str) -> list[DependsParam]:
    """The route ``dependencies`` for bucket ``name``: the IP check, then the account check."""
    bucket = BUCKETS[name]
    dependencies = [Depends(ByIp(bucket))]
    if bucket.per_account is not None:
        dependencies.append(Depends(ByAccount(bucket, bucket.per_account)))
    return dependencies


def bucket_of(calls: Iterable[object]) -> Bucket | None:
    """The bucket a route declared, found among its dependency callables."""
    for call in calls:
        if isinstance(call, ByIp):
            return call.bucket
    return None
