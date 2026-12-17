"""B14. Exercise the checked-in proxy configuration on HTTP responses."""

import io

import httpx
import pytest

from tests.fixtures.factories import Factory
from tests.fixtures.staff import signed_in


@pytest.mark.parametrize("edge_client", [1_000_000_000], indirect=True)
async def test_query_values_stay_out_of_proxy_and_api_logs(
    edge_client: httpx.AsyncClient, log_stream: io.StringIO, factory: Factory
) -> None:
    admin = await signed_in(
        edge_client, factory, agency_id=await factory.agency(), role="AGENCY_ADMIN"
    )
    unknown = {"name": "private-edge-sentinel"}
    declared = {"role_code": "private-edge-sentinel"}
    for target, params, headers, expected in (
        ("/healthz", {}, {}, 200),
        ("/api/v1/me", {}, {}, 401),
        ("/healthz", unknown, {}, 422),
        ("/api/v1/me", unknown, {}, 422),
        ("/missing", unknown, {}, 404),
        ("/api/v1/users", declared, {}, 401),
        ("/api/v1/users", declared, admin.headers, 200),
    ):
        reply = await edge_client.get(target, params=params, headers=headers)
        assert reply.status_code == expected
        assert reply.headers["cache-control"] == "no-store"
        assert reply.headers["x-frame-options"] == "DENY"
        assert reply.headers["x-content-type-options"] == "nosniff"
        assert reply.headers["referrer-policy"] == "no-referrer"
        assert "frame-ancestors 'none'" in reply.headers["content-security-policy"]
        assert "server" not in reply.headers
    assert "private-edge-sentinel" not in log_stream.getvalue()
