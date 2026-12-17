"""The rate limiter and the client address it keys on (step 2.6; B6, B13, OD-21)."""

from __future__ import annotations

import io
import json
from datetime import UTC, datetime, timedelta

import pytest
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.errors import RateLimitedError
from rescuevision_api.core.ratelimit import (
    BUCKETS,
    FLOOR,
    NET_FACTOR,
    NS_PER_S,
    ByAccount,
    ByIp,
    Hit,
    Rate,
    RateLimiter,
    address_hits,
    bucket_of,
    client_address,
    client_keys,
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
    return RateLimiter(clock.monotonic_ns)


def _hit(key: str = "k", rate: Rate = PER_MINUTE_3, rule: str = "r") -> list[Hit]:
    return [(rule, key, rate)]


def _burst(limiter: RateLimiter, n: int, hits: list[Hit]) -> list[float | None]:
    return [limiter.check(hits) for _ in range(n)]


def test_a_rate_needs_a_positive_count_and_period() -> None:
    for count, period in ((0, 60.0), (-1, 60.0), (1, 0.0), (1, -1.0), (1, 1e-12)):
        with pytest.raises(ValueError, match="positive"):
            Rate(count, period)


def test_max_keys_must_be_positive(clock: FixedClock) -> None:
    with pytest.raises(ValueError, match="max_keys"):
        RateLimiter(clock.monotonic_ns, max_keys=0)


def test_allows_the_full_count_at_once_then_refuses(limiter: RateLimiter) -> None:
    assert _burst(limiter, 3, _hit()) == [None, None, None]
    assert limiter.check(_hit()) == pytest.approx(20.0)


@pytest.mark.parametrize(
    "rate",
    [
        Rate(300, 60.0),
        Rate(600, 60.0),
        Rate(7, 60.0),
        Rate(6, 1.0),
        Rate(3, 10.0),
        Rate(10, 1e-6),
        Rate(5, 3600.0),
    ],
)
def test_exactly_the_count_per_period_for_any_rate(clock: FixedClock, rate: Rate) -> None:
    # Exact integers: no rounding drift, whatever count / period gives (P9).
    limiter = RateLimiter(clock.monotonic_ns)
    for _ in range(3):
        assert _burst(limiter, rate.count, _hit(rate=rate)) == [None] * rate.count
        assert limiter.check(_hit(rate=rate)) is not None
        clock.advance(timedelta(seconds=rate.period_s))


def test_six_per_second_gives_six_every_second(limiter: RateLimiter, clock: FixedClock) -> None:
    rate = Rate(6, 1.0)
    assert _burst(limiter, 6, _hit(rate=rate)) == [None] * 6
    clock.advance(timedelta(seconds=1))
    assert _burst(limiter, 6, _hit(rate=rate)) == [None] * 6
    assert limiter.check(_hit(rate=rate)) is not None


def test_one_more_request_is_allowed_after_one_interval(
    limiter: RateLimiter, clock: FixedClock
) -> None:
    _burst(limiter, 3, _hit())
    clock.advance(timedelta(seconds=19.9))
    assert limiter.check(_hit()) is not None
    clock.advance(timedelta(seconds=0.1))
    assert limiter.check(_hit()) is None
    assert limiter.check(_hit()) is not None


def test_a_long_quiet_spell_never_banks_more_than_the_count(
    limiter: RateLimiter, clock: FixedClock
) -> None:
    limiter.require(_hit())
    clock.advance(timedelta(days=30))
    assert _burst(limiter, 3, _hit()) == [None, None, None]
    assert limiter.check(_hit()) is not None


def test_limits_follow_the_monotonic_clock_not_the_wall_clock() -> None:
    # P8: the wall clock may jump; elapsed time is measured on a clock that does not.
    ticks = [10**12]
    limiter = RateLimiter(lambda: ticks[0])
    assert _burst(limiter, 3, _hit()) == [None, None, None]
    ticks[0] += 20 * 10**9
    assert limiter.check(_hit()) is None


def test_the_fixed_clock_moves_both_clocks_together(clock: FixedClock) -> None:
    before = clock.monotonic_ns()
    clock.advance(timedelta(seconds=1.5))
    assert clock.monotonic_ns() - before == 1_500_000_000


class Ticks:
    """A monotonic clock moved by hand, to the nanosecond."""

    def __init__(self) -> None:
        self.now = 10**12

    def __call__(self) -> int:
        return self.now


def test_the_limit_opens_on_the_exact_nanosecond() -> None:
    ticks = Ticks()
    limiter = RateLimiter(ticks)
    once = _hit(rate=Rate(1, 60.0))
    limiter.require(once)
    ticks.now += 60 * NS_PER_S - 1
    assert limiter.check(once) == pytest.approx(1e-9)
    ticks.now += 1
    assert limiter.check(once) is None


def test_the_wait_is_rounded_up_to_the_nanosecond() -> None:
    # 7 per second: the 8th request waits 1/7 s, which is 142,857,142.86 ns.
    ticks = Ticks()
    limiter = RateLimiter(ticks)
    seven = _hit(rate=Rate(7, 1.0))
    assert _burst(limiter, 7, seven) == [None] * 7
    assert limiter.peek(seven) == 142_857_143 / NS_PER_S
    ticks.now += 142_857_142
    assert limiter.check(seven) is not None
    ticks.now += 1
    assert limiter.check(seven) is None


def test_keys_and_rules_are_counted_apart(limiter: RateLimiter) -> None:
    _burst(limiter, 3, _hit("a"))
    assert limiter.check(_hit("a")) is not None
    assert limiter.check(_hit("b")) is None
    assert limiter.check(_hit("a", rule="other")) is None


def test_a_refused_request_uses_nothing_up(limiter: RateLimiter, clock: FixedClock) -> None:
    _burst(limiter, 3, _hit())
    for _ in range(50):
        assert limiter.check(_hit()) is not None
    clock.advance(timedelta(seconds=20))
    assert limiter.check(_hit()) is None


def test_peek_counts_nothing(limiter: RateLimiter) -> None:
    for _ in range(10):
        assert limiter.peek(_hit()) is None
    assert _burst(limiter, 3, _hit()) == [None, None, None]
    assert limiter.peek(_hit()) == pytest.approx(20.0)


def test_several_hits_count_all_or_none(limiter: RateLimiter) -> None:
    tight = Rate(1, 60.0)
    limiter.require(_hit("x", tight, "tight"))
    both: list[Hit] = [("tight", "x", tight), ("loose", "x", PER_MINUTE_3)]
    assert limiter.check(both) == pytest.approx(60.0)
    # The refused pair did not spend the loose rule: three are still left.
    assert _burst(limiter, 3, _hit("x", PER_MINUTE_3, "loose")) == [None, None, None]


def test_the_wait_is_the_longest_of_the_refusing_rules(limiter: RateLimiter) -> None:
    short, long = Rate(1, 10.0), Rate(1, 100.0)
    limiter.require([("s", "k", short), ("l", "k", long)])
    assert limiter.check([("s", "k", short), ("l", "k", long)]) == pytest.approx(100.0)
    assert limiter.check([("l", "k", long), ("s", "k", short)]) == pytest.approx(100.0)


def test_require_raises_429_with_a_whole_retry_after(limiter: RateLimiter) -> None:
    rate = Rate(3, 10.0)
    _burst(limiter, 3, _hit(rate=rate))
    with pytest.raises(RateLimitedError) as caught:
        limiter.require(_hit(rate=rate))
    # 3.33 s rounds up, never down, so a client that obeys it is not refused again.
    assert caught.value.headers == {"Retry-After": "4"}
    assert caught.value.code == "rate_limited"


# --- the bounded store ---------------------------------------------------------------


def test_the_store_never_grows_past_its_bound(clock: FixedClock) -> None:
    limiter = RateLimiter(clock.monotonic_ns, max_keys=10)
    for n in range(1000):
        limiter.require(_hit(str(n)))
    assert len(limiter) == 10


def test_recovered_keys_are_forgotten_before_live_ones(clock: FixedClock) -> None:
    # P3: a live key once fell out as soon as enough other keys arrived.
    limiter = RateLimiter(clock.monotonic_ns, max_keys=3)
    one = Rate(1, 60.0)
    limiter.require(_hit("old-1", Rate(1, 1.0)))
    limiter.require(_hit("old-2", Rate(1, 1.0)))
    clock.advance(timedelta(seconds=2))  # both have recovered
    limiter.require(_hit("live", one))
    limiter.require(_hit("new-1", one))
    limiter.require(_hit("new-2", one))
    assert limiter.evicted_live == 0
    assert limiter.check(_hit("live", one)) is not None  # still counted


def test_a_key_counts_as_recovered_from_the_exact_moment_it_recovers() -> None:
    ticks = Ticks()
    limiter = RateLimiter(ticks, max_keys=2)
    one = Rate(1, 60.0)
    limiter.require(_hit("old", one))
    limiter.require(_hit("live", one))
    ticks.now += 60 * NS_PER_S  # "old" has exactly recovered; "live" too
    limiter.require(_hit("live", one))
    limiter.require(_hit("new", one))
    assert limiter.evicted_live == 0


def test_a_store_full_of_live_keys_forgets_the_oldest_and_says_so(
    clock: FixedClock, log_stream: io.StringIO
) -> None:
    limiter = RateLimiter(clock.monotonic_ns, max_keys=2)
    one = Rate(1, 60.0)
    for key in ("a", "b", "c"):
        limiter.require(_hit(key, one))
    assert limiter.evicted_live == 1
    events = [json.loads(line) for line in log_stream.getvalue().splitlines()]
    full = [event for event in events if event["event"] == "rate_limit_store_full"]
    assert [(event["level"], event["evicted"]) for event in full] == [("warning", 1)]
    assert limiter.check(_hit("a", one)) is None  # "a" was the oldest
    assert limiter.check(_hit("c", one)) is not None


def test_a_used_key_counts_as_recent_for_the_store(clock: FixedClock) -> None:
    limiter = RateLimiter(clock.monotonic_ns, max_keys=2)
    limiter.require(_hit("a"))
    limiter.require(_hit("b"))
    limiter.require(_hit("a"))  # "a" is now the most recent: "b" goes next
    limiter.require(_hit("c"))
    limiter.require(_hit("a"))
    assert limiter.check(_hit("a")) is not None  # "a" kept its three spent requests


def test_a_flood_of_other_keys_cannot_push_out_a_sign_in_or_reset_rule(
    clock: FixedClock,
) -> None:
    limiter = RateLimiter(clock.monotonic_ns, max_keys=5)
    cooldown = _hit("victim", Rate(1, 120.0), "reset_address")
    limiter.require(cooldown)
    for n in range(100):
        limiter.require(_hit(str(n), Rate(1, 60.0), "floor:ip"))
    assert limiter.check(cooldown) is not None


# --- buckets and route wiring -------------------------------------------------------------


def test_every_bucket_has_a_limit_and_only_sos_is_reserved() -> None:
    for bucket in BUCKETS.values():
        assert bucket.per_ip is not None or bucket.per_account is not None, bucket.name
    assert [name for name, bucket in BUCKETS.items() if bucket.reserved] == ["sos"]


def test_sos_has_its_own_address_limit_before_the_session_lookup() -> None:
    # P4: the reserved bucket skips the shared floor, not every limit.
    assert BUCKETS["sos"].per_ip is not None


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


def test_only_the_address_check_marks_a_route_as_limited() -> None:
    write = BUCKETS["write"]
    assert write.per_account is not None
    assert bucket_of([ByAccount(write, write.per_account)]) is None


def test_the_floor_is_looser_than_every_per_ip_bucket() -> None:
    for bucket in BUCKETS.values():
        if bucket.per_ip is not None:
            per_ip, floor = bucket.per_ip, FLOOR
            assert per_ip.period_ns * floor.count > floor.period_ns * per_ip.count, bucket.name


# --- the client address ----------------------------------------------------------------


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


def _client(peer: str | None, forwarded: list[bytes] | None = None) -> str:
    return client_keys(client_address(_request(peer, forwarded), CADDY))[0]


def test_without_trusted_proxies_the_peer_is_the_client() -> None:
    address = client_address(_request("203.0.113.7", [b"198.51.100.1"]), ())
    assert str(address) == "203.0.113.7"


def test_a_spoofed_forwarded_for_from_a_stranger_is_ignored() -> None:
    assert _client("203.0.113.7", [b"198.51.100.1"]) == "203.0.113.7"


def test_the_trusted_proxy_reports_the_client() -> None:
    assert _client("172.18.0.2", [b"198.51.100.1"]) == "198.51.100.1"


def test_only_the_right_most_untrusted_hop_counts() -> None:
    # The client wrote "1.1.1.1" itself; Caddy appended the address it saw.
    assert _client("172.18.0.2", [b"1.1.1.1, 198.51.100.1"]) == "198.51.100.1"


def test_several_forwarded_for_headers_are_read_in_order() -> None:
    assert _client("172.18.0.2", [b"1.1.1.1", b"198.51.100.1, 172.18.0.2"]) == "198.51.100.1"


@pytest.mark.parametrize(
    "hop",
    [b"not-an-ip", b"fe80::1%eth0", b"fe80::1%" + b"x" * 4096, b"1" * 50, b""],
)
def test_a_malformed_scoped_or_overlong_hop_falls_back_to_the_peer(hop: bytes) -> None:
    assert _client("172.18.0.2", [b"1.1.1.1, " + hop]) == "172.18.0.2"


def test_an_overlong_forwarded_for_is_not_read() -> None:
    header = b", ".join([b"198.51.100.1"] * 200)
    assert _client("172.18.0.2", [header]) == "172.18.0.2"


def test_a_proxy_with_no_forwarded_for_is_its_own_client() -> None:
    assert _client("172.18.0.2") == "172.18.0.2"
    assert _client("172.18.0.2", [b"172.18.0.2"]) == "172.18.0.2"


@pytest.mark.parametrize(
    ("peer", "forwarded", "expected"),
    [
        ("172.18.0.2", [b"2001:DB8:0:0::1"], "2001:db8::1"),
        ("172.18.0.2", [b"::ffff:198.51.100.1"], "198.51.100.1"),
        ("::ffff:203.0.113.7", [], "203.0.113.7"),
        ("2001:DB8::7", [], "2001:db8::7"),
    ],
)
def test_addresses_are_normalised_on_both_paths(
    peer: str, forwarded: list[bytes], expected: str
) -> None:
    # P10: an IPv4-mapped IPv6 address is its IPv4 address, peer or hop.
    assert _client(peer, forwarded) == expected


def test_a_mapped_trusted_proxy_is_still_trusted() -> None:
    assert _client("::ffff:172.18.0.2", [b"198.51.100.1"]) == "198.51.100.1"


def test_a_missing_or_named_peer_shares_one_budget_and_is_never_trusted() -> None:
    assert _client(None, [b"198.51.100.1"]) == "unknown"
    assert _client("testclient", [b"198.51.100.1"]) == "unknown"


def test_ipv6_clients_are_also_counted_by_their_64() -> None:
    assert client_keys(client_address(_request("2001:db8:1:2:aaaa::1"), ())) == (
        "2001:db8:1:2:aaaa::1",
        "2001:db8:1:2::/64",
    )
    assert client_keys(client_address(_request("198.51.100.1"), ()))[1] is None


def test_one_64_gets_net_factor_times_one_address(clock: FixedClock) -> None:
    # P2: rotating addresses inside a /64 does not mint fresh budgets.
    limiter = RateLimiter(clock.monotonic_ns)
    bucket = BUCKETS["auth_login"]
    assert bucket.per_ip is not None
    allowed = 0
    for n in range(1000):
        host, net = client_keys(client_address(_request(f"2001:db8:1:2::{n:x}"), ()))
        if limiter.check(address_hits(bucket, host, net)) is None:
            allowed += 1
    assert allowed == bucket.per_ip.count * NET_FACTOR
    # Another /64 is not affected.
    host, net = client_keys(client_address(_request("2001:db8:1:3::1"), ()))
    assert limiter.check(address_hits(bucket, host, net)) is None
