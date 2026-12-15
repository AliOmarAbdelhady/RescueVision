"""Rate limits by bucket (B6, OWASP API4, OD-21).

One API process holds the counters in memory. Each route names one bucket
with ``limited("bucket")`` in its ``dependencies``; routers use
``LimitedRoute`` so the address check runs before FastAPI reads or parses the
body. Over a limit the answer is 429 ``rate_limited`` with ``Retry-After``.

Every bucket is checked twice, in this order:

1. per client address, before anything else runs (no body parsing, no
   session lookup): the shared floor that every non-reserved route counts
   against, and the bucket's own per-address rate. An IPv6 client is also
   counted per /64 network (with ``NET_FACTOR`` times the budget), so a host
   that owns a whole prefix cannot mint fresh budgets by changing address.
   A flood of forged tokens or malformed bodies is refused here;
2. per account, after the session is resolved, for buckets that have one.

These limits count attempts, not successes: a request refused later (by the
account limit, a bad body or a wrong password) has still used its place in
the address limits, because it still cost work.

A reserved bucket (SOS) is never refused by the shared floor or another
bucket's counters (B13); it has its own, generous per-address limit before
the session lookup and its own per-account limit after it.

``Retry-After`` says when the gate that refused the request opens. A request
refused at the address check may still meet its account limit afterwards.

The counters are GCRA (a leaky bucket kept as one due time per key), in exact
integers: a key may send ``count`` requests at once and then one every
``period / count``, measured on a monotonic clock, so a change of the wall
clock neither forgives nor invents debt. The store is bounded per class of
rule (sign-in and reset rules apart from the rest): when full it first forgets
keys whose limit has fully recovered (forgetting them loses nothing), and only
then the least recently used one.

The client address is the TCP peer unless the peer is one of the trusted
proxies (Caddy); then it is the right-most ``X-Forwarded-For`` address that is
not a trusted proxy. Anyone else's ``X-Forwarded-For`` is ignored. Addresses
are normalised (an IPv4-mapped IPv6 address is its IPv4 address); a scoped,
malformed or overlong hop falls back to the peer.
"""

from __future__ import annotations

import ipaddress
import math
from collections import OrderedDict
from collections.abc import Callable, Coroutine, Iterable, Sequence
from dataclasses import dataclass, field
from itertools import islice
from typing import Annotated, Any, Final

from fastapi import Depends, Request, Response
from fastapi.params import Depends as DependsParam
from fastapi.routing import APIRoute

from rescuevision_api.core.auth import Principal, current_principal
from rescuevision_api.core.errors import RateLimitedError
from rescuevision_api.core.logging import get_logger

log = get_logger(__name__)

LIMITER_STATE_KEY: Final = "rate_limiter"
# Set on the request scope once the address check has run for it.
ADMITTED_KEY: Final = "rescuevision.rate_limit_admitted"
MAX_KEYS: Final = 100_000
NS_PER_S: Final = 1_000_000_000
# An IPv6 /64 may spend this many times one address's budget.
NET_FACTOR: Final = 4
IPV6_NET_PREFIX: Final = 64
# Longer X-Forwarded-For headers are not read: the peer is used.
MAX_FORWARDED_LENGTH: Final = 1024
_MAX_HOP_LENGTH: Final = 45  # the longest textual IPv6 address
# How many of the oldest keys are searched for recovered ones when a store is full.
_RECLAIM_WINDOW: Final = 64

Address = ipaddress.IPv4Address | ipaddress.IPv6Address
Network = ipaddress.IPv4Network | ipaddress.IPv6Network


@dataclass(frozen=True, slots=True)
class Rate:
    """``count`` requests per ``period_s`` seconds, all of them at once if need be."""

    count: int
    period_s: float

    def __post_init__(self) -> None:
        if self.count < 1 or self.period_s <= 0 or self.period_ns < 1:
            msg = "a rate needs a positive count and period"
            raise ValueError(msg)

    @property
    def period_ns(self) -> int:
        return round(self.period_s * NS_PER_S)

    def times(self, factor: int) -> Rate:
        return Rate(self.count * factor, self.period_s)


Hit = tuple[str, str, Rate]


@dataclass(frozen=True, slots=True)
class Bucket:
    name: str
    per_ip: Rate | None = None
    per_account: Rate | None = None
    reserved: bool = False


MINUTE: Final = 60.0
HOUR: Final = 3600.0

# The shared per-address floor of every non-reserved route.
FLOOR: Final = Rate(600, MINUTE)

# Starting budgets from 07-security-and-rate-limits.md ("Rate limits").
BUCKETS: Final = {
    bucket.name: bucket
    for bucket in (
        Bucket("utility_feed", per_ip=Rate(60, MINUTE)),
        Bucket("otp_send", per_ip=Rate(10, HOUR)),
        Bucket("otp_verify", per_ip=Rate(60, MINUTE)),
        Bucket("citizen_upload", per_ip=Rate(60, MINUTE)),
        Bucket("citizen_read", per_ip=Rate(300, MINUTE)),
        Bucket("citizen_write", per_ip=Rate(60, MINUTE)),
        Bucket("auth_login", per_ip=Rate(10, MINUTE)),
        Bucket("auth_refresh", per_ip=Rate(60, MINUTE)),
        Bucket("auth_token", per_ip=Rate(10, MINUTE)),
        Bucket("reset_request", per_ip=Rate(5, HOUR)),
        Bucket("read", per_account=Rate(300, MINUTE)),
        Bucket("write", per_account=Rate(60, MINUTE)),
        Bucket("position", per_account=Rate(30, MINUTE)),
        Bucket("sos", per_ip=Rate(120, MINUTE), per_account=Rate(10, MINUTE), reserved=True),
        Bucket("upload", per_account=Rate(30, MINUTE)),
        Bucket("admin", per_account=Rate(30, MINUTE)),
    )
}
# Not a route bucket: one reset e-mail per address per two minutes, checked by
# the service whether or not the address belongs to anyone.
RESET_ADDRESS: Final = Rate(1, 120.0)
RESET_ADDRESS_RULE: Final = "reset_address"
# Rules kept in their own store, so a flood of other keys cannot push them out.
_SENSITIVE_RULES: Final = frozenset(
    {"auth_login", "auth_refresh", "auth_token", "reset_request", RESET_ADDRESS_RULE}
)


def _store_of(rule: str) -> str:
    return "sensitive" if rule.split(":", 1)[0] in _SENSITIVE_RULES else "general"


@dataclass
class _Store:
    # (rule, key) -> (due time scaled by the rate's count, that count)
    due: OrderedDict[tuple[str, str], tuple[int, int]] = field(default_factory=OrderedDict)
    evicted_live: int = 0


_Plan = list[tuple[_Store, tuple[str, str], int, int]]


class RateLimiter:
    """GCRA counters keyed by (rule, key), bounded to ``max_keys`` per store.

    ``ticks`` is a monotonic clock in nanoseconds (``time.monotonic_ns`` in
    production, the test clock's in tests).
    """

    def __init__(self, ticks: Callable[[], int], max_keys: int = MAX_KEYS) -> None:
        if max_keys < 1:
            msg = "max_keys must be positive"
            raise ValueError(msg)
        self._ticks = ticks
        self._max_keys = max_keys
        self._stores: dict[str, _Store] = {}

    def __len__(self) -> int:
        return sum(len(store.due) for store in self._stores.values())

    @property
    def evicted_live(self) -> int:
        """Keys forgotten before their limit recovered (the store was full)."""
        return sum(store.evicted_live for store in self._stores.values())

    def _plan(self, hits: Iterable[Hit]) -> tuple[int, _Plan]:
        """The longest wait in nanoseconds (0: allowed) and the due times to write."""
        now = self._ticks()
        planned: _Plan = []
        wait = 0
        for rule, key, rate in hits:
            store = self._stores.setdefault(_store_of(rule), _Store())
            slot = (rule, key)
            # Everything is scaled by the count, so each step is exactly the
            # period: no rounding, whatever the rate.
            scaled_now = now * rate.count
            due, _count = store.due.get(slot, (scaled_now, rate.count))
            due = max(due, scaled_now) + rate.period_ns
            over = due - scaled_now - rate.period_ns * rate.count
            if over > 0:
                wait = max(wait, -(-over // rate.count))
            planned.append((store, slot, due, rate.count))
        return wait, planned

    def peek(self, hits: Iterable[Hit]) -> float | None:
        """Like ``check``, but counts nothing."""
        wait, _planned = self._plan(hits)
        return wait / NS_PER_S if wait > 0 else None

    def check(self, hits: Iterable[Hit]) -> float | None:
        """Count one request against every (rule, key, rate), or none of them.

        Returns None when all allow it, otherwise the seconds to wait; a
        refused request uses up nothing.
        """
        wait, planned = self._plan(hits)
        if wait > 0:
            return wait / NS_PER_S
        for store, slot, due, count in planned:
            store.due[slot] = (due, count)
            store.due.move_to_end(slot)
        for store in {id(s): s for s, _slot, _due, _count in planned}.values():
            self._trim(store)
        return None

    def require(self, hits: Iterable[Hit]) -> None:
        wait = self.check(hits)
        if wait is not None:
            raise RateLimitedError(math.ceil(wait))

    def _trim(self, store: _Store) -> None:
        excess = len(store.due) - self._max_keys
        if excess <= 0:
            return
        now = self._ticks()
        # A key whose due time has passed has its whole budget back:
        # forgetting it changes nothing. Those go first.
        recovered = [
            slot
            for slot, (due, count) in islice(store.due.items(), _RECLAIM_WINDOW)
            if due <= now * count
        ][:excess]
        for slot in recovered:
            del store.due[slot]
        live = excess - len(recovered)
        for _ in range(live):
            store.due.popitem(last=False)
        if live:
            store.evicted_live += live
            log.warning("rate_limit_store_full", evicted=live)


def parse_networks(values: Sequence[str]) -> tuple[Network, ...]:
    return tuple(ipaddress.ip_network(value) for value in values)


def _address(text: str) -> Address | None:
    """A plain IP address, normalised; None for anything else (a scope, a name)."""
    if len(text) > _MAX_HOP_LENGTH or "%" in text:
        return None
    try:
        address = ipaddress.ip_address(text)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        return address.ipv4_mapped
    return address


def client_address(request: Request, trusted: Sequence[Network]) -> Address | None:
    """The address to limit: the peer, or what a trusted proxy says it saw.

    None when the peer is not an IP address at all (all such peers share one
    budget).
    """
    peer = _address(request.client.host) if request.client is not None else None
    if peer is None or not any(peer in network for network in trusted):
        return peer
    values = request.headers.getlist("x-forwarded-for")
    if sum(len(value) for value in values) > MAX_FORWARDED_LENGTH:
        return peer
    hops = [hop.strip() for value in values for hop in value.split(",")]
    for hop in reversed(hops):
        address = _address(hop)
        if address is None:
            # A malformed hop: nothing to its left can be trusted either.
            return peer
        if not any(address in network for network in trusted):
            return address
    return peer


def client_keys(address: Address | None) -> tuple[str, str | None]:
    """The address key, and for IPv6 the key of its /64 network."""
    if address is None:
        return "unknown", None
    if isinstance(address, ipaddress.IPv6Address):
        net = ipaddress.ip_network(f"{address}/{IPV6_NET_PREFIX}", strict=False)
        return str(address), str(net)
    return str(address), None


@dataclass(frozen=True, slots=True)
class LimiterState:
    limiter: RateLimiter
    trusted_proxies: tuple[Network, ...]


def limiter_state(request: Request) -> LimiterState:
    state: LimiterState = getattr(request.app.state, LIMITER_STATE_KEY)
    return state


def address_hits(bucket: Bucket, host: str, net: str | None) -> list[Hit]:
    """The address rules one request spends: the floor (unless the bucket is
    reserved) and the bucket's per-address rate, for the host and, for IPv6,
    for its /64 at ``NET_FACTOR`` times the rate."""
    rates: list[tuple[str, Rate]] = []
    if not bucket.reserved:
        rates.append(("floor", FLOOR))
    if bucket.per_ip is not None:
        rates.append((bucket.name, bucket.per_ip))
    hits: list[Hit] = [(f"{rule}:ip", host, rate) for rule, rate in rates]
    if net is not None:
        hits += [(f"{rule}:net", net, rate.times(NET_FACTOR)) for rule, rate in rates]
    return hits


@dataclass(frozen=True, slots=True)
class ByIp:
    """The address check of a bucket: the shared floor and the per-address rate.

    ``LimitedRoute`` runs it before the body is read; as a route dependency it
    only runs (for a route without ``LimitedRoute``) if that has not happened.
    """

    bucket: Bucket

    def admit(self, request: Request) -> None:
        state = limiter_state(request)
        host, net = client_keys(client_address(request, state.trusted_proxies))
        state.limiter.require(address_hits(self.bucket, host, net))
        request.scope[ADMITTED_KEY] = True

    async def __call__(self, request: Request) -> None:
        if not request.scope.get(ADMITTED_KEY):
            self.admit(request)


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
    """The route ``dependencies`` for ``name``: the address check, then the account check."""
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


class LimitedRoute(APIRoute):
    """A route whose address check runs before FastAPI reads and parses the body."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()
        bucket = bucket_of(dependency.call for dependency in self.dependant.dependencies)
        if bucket is None:
            return handler
        check = ByIp(bucket)

        async def admitted(request: Request) -> Response:
            check.admit(request)
            return await handler(request)

        return admitted
