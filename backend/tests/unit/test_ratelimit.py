"""The rate limiter and the client address it keys on (step 2.6; B6, B13, OD-21)."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.errors import RateLimitedError
from rescuevision_api.core.ratelimit import (
    BUCKETS,
    FLOOR,
    ByAccount,
    ByIp,
    Rate,
    RateLimiter,
    bucket_of,
    client_ip,
    limited,
    parse_networks,
)
from starlette.requests import Request

START = datetime(2026, 1, 1, tzinfo=UTC)
PER_MINUTE_3 = Rate(3, 60.0)
CADDY = parse_networks(["172.18.0.2"])


@pytest.fixture
def clock() -> FixedClock:
    return FixedClock(START)


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    return RateLimiter(clock)


def _hit(key: str = "k", rate: Rate = PER_MINUTE_3, rule: str = "r") -> list[tuple[str, str, Rate]]:
    return [(rule, key, rate)]


def test_a_rate_needs_a_positive_count_and_period() -> None:
    for count, period in ((0, 60.0), (-1, 60.0), (1, 0.0), (1, -1.0)):
        with pytest.raises(ValueError, match="positive"):
            Rate(count, period)


def test_max_keys_must_be_positive(clock: FixedClock) -> None:
    with pytest.raises(ValueError, match="max_keys"):
        RateLimiter(clock, max_keys=0)


def test_allows_the_full_count_at_once_then_refuses(limiter: RateLimiter) -> None:
    assert [limiter.check(_hit()) for _ in range(3)] == [None, None, None]
    wait = limiter.check(_hit())
    assert wait == pytest.approx(20.0)


@pytest.mark.parametrize(
    "rate",
    [
        Rate(300, 60.0),
        Rate(600, 60.0),
        Rate(7, 60.0),
        Rate(3, 10.0),
        Rate(10, 0.1),
        Rate(5, 3600.0),
    ],
)
def test_a_burst_of_exactly_the_count_is_allowed_for_any_rate(
    clock: FixedClock, rate: Rate
) -> None:
    limiter = RateLimiter(clock)
    assert [limiter.check(_hit(rate=rate)) for _ in range(rate.count)] == [None] * rate.count
    assert limiter.check(_hit(rate=rate)) is not None
    # And again after a full period, however the interval rounds.
    clock.advance(timedelta(seconds=rate.period_s))
    assert [limiter.check(_hit(rate=rate)) for _ in range(rate.count)] == [None] * rate.count
    assert limiter.check(_hit(rate=rate)) is not None


def test_one_more_request_is_allowed_after_one_interval(
    limiter: RateLimiter, clock: FixedClock
) -> None:
    for _ in range(3):
        limiter.require(_hit())
    clock.advance(timedelta(seconds=19.9))
    assert limiter.check(_hit()) is not None
    clock.advance(timedelta(seconds=0.1))
    assert limiter.check(_hit()) is None
    assert limiter.check(_hit()) is not None


def test_a_full_period_restores_the_full_count(limiter: RateLimiter, clock: FixedClock) -> None:
    for _ in range(3):
        limiter.require(_hit())
    clock.advance(timedelta(seconds=60))
    assert [limiter.check(_hit()) for _ in range(3)] == [None, None, None]
    assert limiter.check(_hit()) is not None


def test_a_long_quiet_spell_never_banks_more_than_the_count(
    limiter: RateLimiter, clock: FixedClock
) -> None:
    clock.advance(timedelta(days=30))
    assert [limiter.check(_hit()) for _ in range(3)] == [None, None, None]
    assert limiter.check(_hit()) is not None


def test_keys_and_rules_are_counted_apart(limiter: RateLimiter) -> None:
    for _ in range(3):
        limiter.require(_hit("a"))
    assert limiter.check(_hit("a")) is not None
    assert limiter.check(_hit("b")) is None
    assert limiter.check(_hit("a", rule="other")) is None


def test_a_refused_request_uses_nothing_up(limiter: RateLimiter, clock: FixedClock) -> None:
    for _ in range(3):
        limiter.require(_hit())
    for _ in range(50):
        assert limiter.check(_hit()) is not None
    clock.advance(timedelta(seconds=20))
    assert limiter.check(_hit()) is None


def test_several_hits_count_all_or_none(limiter: RateLimiter) -> None:
    tight = Rate(1, 60.0)
    limiter.require(_hit("x", tight, "tight"))
    both = [("tight", "x", tight), ("loose", "x", PER_MINUTE_3)]
    assert limiter.check(both) == pytest.approx(60.0)
    # The refused pair did not spend the loose rule: three are still left.
    assert [limiter.check(_hit("x", PER_MINUTE_3, "loose")) for _ in range(3)] == [
        None,
        None,
        None,
    ]


def test_the_wait_is_the_longest_of_the_refusing_rules(limiter: RateLimiter) -> None:
    short, long = Rate(1, 10.0), Rate(1, 100.0)
    limiter.require([("s", "k", short), ("l", "k", long)])
    assert limiter.check([("s", "k", short), ("l", "k", long)]) == pytest.approx(100.0)
    assert limiter.check([("l", "k", long), ("s", "k", short)]) == pytest.approx(100.0)


def test_require_raises_429_with_a_whole_retry_after(limiter: RateLimiter) -> None:
    limiter.require(_hit(rate=Rate(3, 10.0)))
    limiter.require(_hit(rate=Rate(3, 10.0)))
    limiter.require(_hit(rate=Rate(3, 10.0)))
    with pytest.raises(RateLimitedError) as caught:
        limiter.require(_hit(rate=Rate(3, 10.0)))
    # 3.33 s rounds up, never down, so a client that obeys it is not refused again.
    assert caught.value.headers == {"Retry-After": "4"}
    assert caught.value.code == "rate_limited"


def test_the_store_forgets_the_least_recently_used_key(clock: FixedClock) -> None:
    limiter = RateLimiter(clock, max_keys=2)
    one = Rate(1, 60.0)
    limiter.require(_hit("a", one))
    limiter.require(_hit("b", one))
    assert limiter.check(_hit("a", one)) is not None  # a refused check touches nothing
    limiter.require(_hit("c", one))  # "a" is the oldest write: it goes
    assert len(limiter) == 2
    assert limiter.check(_hit("b", one)) is not None
    assert limiter.check(_hit("c", one)) is not None
    assert limiter.check(_hit("a", one)) is None


def test_the_store_never_grows_past_its_bound(clock: FixedClock) -> None:
    limiter = RateLimiter(clock, max_keys=10)
    for n in range(1000):
        limiter.require(_hit(str(n)))
    assert len(limiter) == 10


def test_every_bucket_has_a_limit_and_only_sos_is_reserved() -> None:
    for bucket in BUCKETS.values():
        assert bucket.per_ip is not None or bucket.per_account is not None, bucket.name
    assert [name for name, bucket in BUCKETS.items() if bucket.reserved] == ["sos"]


def test_limited_checks_the_address_first_and_then_the_account() -> None:
    ip_only = [dependency.dependency for dependency in limited("auth_login")]
    assert ip_only == [ByIp(BUCKETS["auth_login"])]
    both = [dependency.dependency for dependency in limited("write")]
    write = BUCKETS["write"]
    assert write.per_account is not None
    assert both == [ByIp(write), ByAccount(write, write.per_account)]


def test_limited_refuses_an_unknown_bucket() -> None:
    with pytest.raises(KeyError):
        limited("nope")


def test_bucket_of_finds_the_declared_bucket() -> None:
    calls = [object(), *(d.dependency for d in limited("upload"))]
    assert bucket_of(calls) == BUCKETS["upload"]
    assert bucket_of([object()]) is None


def test_the_floor_is_looser_than_every_per_ip_bucket() -> None:
    for bucket in BUCKETS.values():
        if bucket.per_ip is not None:
            assert bucket.per_ip.interval_ns > FLOOR.interval_ns, bucket.name


def _request(peer: str | None, forwarded: list[bytes] | None = None) -> Request:
    headers = [(b"x-forwarded-for", value) for value in forwarded or []]
    return Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/",
            "headers": headers,
            "client": (peer, 443) if peer is not None else None,
        }
    )


def test_without_trusted_proxies_the_peer_is_the_client() -> None:
    assert client_ip(_request("203.0.113.7", [b"198.51.100.1"]), ()) == "203.0.113.7"


def test_a_spoofed_forwarded_for_from_a_stranger_is_ignored() -> None:
    request = _request("203.0.113.7", [b"198.51.100.1"])
    assert client_ip(request, CADDY) == "203.0.113.7"


def test_the_trusted_proxy_reports_the_client() -> None:
    assert client_ip(_request("172.18.0.2", [b"198.51.100.1"]), CADDY) == "198.51.100.1"


def test_only_the_right_most_untrusted_hop_counts() -> None:
    # The client wrote "1.1.1.1" itself; Caddy appended the address it saw.
    request = _request("172.18.0.2", [b"1.1.1.1, 198.51.100.1"])
    assert client_ip(request, CADDY) == "198.51.100.1"


def test_several_forwarded_for_headers_are_read_in_order() -> None:
    request = _request("172.18.0.2", [b"1.1.1.1", b"198.51.100.1, 172.18.0.2"])
    assert client_ip(request, CADDY) == "198.51.100.1"


def test_a_malformed_hop_falls_back_to_the_peer() -> None:
    request = _request("172.18.0.2", [b"1.1.1.1, not-an-ip"])
    assert client_ip(request, CADDY) == "172.18.0.2"


def test_a_proxy_with_no_forwarded_for_is_its_own_client() -> None:
    assert client_ip(_request("172.18.0.2"), CADDY) == "172.18.0.2"
    assert client_ip(_request("172.18.0.2", [b"172.18.0.2"]), CADDY) == "172.18.0.2"


def test_ipv6_hops_are_normalised() -> None:
    request = _request("172.18.0.2", [b"2001:DB8:0:0::1"])
    assert client_ip(request, CADDY) == "2001:db8::1"


def test_a_missing_or_named_peer_is_never_trusted() -> None:
    assert client_ip(_request(None, [b"198.51.100.1"]), CADDY) == "unknown"
    assert client_ip(_request("testclient", [b"198.51.100.1"]), CADDY) == "testclient"


def test_a_quiet_spell_after_use_never_banks_more_than_the_count(
    limiter: RateLimiter, clock: FixedClock
) -> None:
    limiter.require(_hit())
    clock.advance(timedelta(days=30))
    assert [limiter.check(_hit()) for _ in range(3)] == [None, None, None]
    assert limiter.check(_hit()) is not None


def test_a_used_key_counts_as_recent_for_the_store(clock: FixedClock) -> None:
    limiter = RateLimiter(clock, max_keys=2)
    limiter.require(_hit("a"))
    limiter.require(_hit("b"))
    limiter.require(_hit("a"))  # "a" is now the most recent: "b" goes next
    limiter.require(_hit("c"))
    limiter.require(_hit("a"))
    assert limiter.check(_hit("a")) is not None  # "a" kept its three spent requests


def test_an_interval_below_a_nanosecond_still_limits() -> None:
    clock = FixedClock(START)
    limiter = RateLimiter(clock)
    rate = Rate(10, 1e-9)
    assert rate.interval_ns == 1
    assert [limiter.check(_hit(rate=rate)) for _ in range(10)] == [None] * 10
    assert limiter.check(_hit(rate=rate)) is not None
    assert Rate(3, 2e-9).interval_ns == 1  # rounded, not truncated to zero


def test_only_the_address_check_marks_a_route_as_limited() -> None:
    write = BUCKETS["write"]
    assert write.per_account is not None
    # The address check is the one that runs before the session lookup.
    assert bucket_of([ByAccount(write, write.per_account)]) is None
