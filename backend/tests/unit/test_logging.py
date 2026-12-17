"""Personal data and secrets never reach the log (X3)."""

from __future__ import annotations

import io
import json
from pathlib import Path

import httpx
import pytest
from fastapi import FastAPI
from rescuevision_api.core.logging import REDACTED, get_logger, redact

CREDENTIAL = "Sentinel-Pa55word!"
PHONE = "+20 100 555 0199"
PHONE_LOCAL = "01005550199"
EMAIL = "sentinel.user@example.org"
BEARER = "rvs_SentinelToken0123456789abcdef"
SIGNED_URL = "https://s3.example.org/bucket/key?X-Amz-Signature=sentinel"
SENTINELS = (CREDENTIAL, PHONE, PHONE_LOCAL, EMAIL, BEARER, SIGNED_URL, "30.04441", "31.23571")


def _assert_clean(text: str) -> None:
    for sentinel in SENTINELS:
        assert sentinel not in text, f"{sentinel!r} reached the log"


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("password", CREDENTIAL),
        ("new_password", CREDENTIAL),
        ("authorization", f"Bearer {BEARER}"),
        ("session_token", BEARER),
        ("phone", PHONE),
        ("email", EMAIL),
        ("full_name", "Sentinel Person"),
        ("latitude", 30.04441),
        ("lon", 31.23571),
        ("location", {"type": "Point", "coordinates": [31.23571, 30.04441]}),
        ("media_url", SIGNED_URL),
        ("media_urls", [SIGNED_URL]),
        ("citizen_name", "Sentinel Person"),
        ("user_name", "Sentinel Person"),
        ("database_dsn", "postgresql+asyncpg://u:p@h/d"),
        ("lat_deg", 30.04441),
        ("session", BEARER),
        ("api_key", BEARER),
        ("newPassword", CREDENTIAL),
        ("accessToken", BEARER),
        ("clientSecret", BEARER),
        ("fullName", "Sentinel Person"),
        ("firstName", "Sentinel"),
        ("databaseDsn", "postgresql+asyncpg://u:p@h/d"),
        ("myApiKey", BEARER),
        ("password_hash", "$argon2id$v=19$..."),
        ("code_hash", "abc"),
        ("mobile_number", PHONE),
        ("DBPassword", CREDENTIAL),
        ("userJWTToken", BEARER),
    ],
)
def test_sensitive_keys_are_redacted(key: str, value: object) -> None:
    out = redact(None, "info", {"event": "x", key: value})
    assert out[key] == REDACTED


@pytest.mark.parametrize(
    "value",
    [
        f"call {PHONE} now",
        f"call {PHONE_LOCAL} now",
        f"mail {EMAIL}",
        f"header Bearer {BEARER}",
        f"fetched {SIGNED_URL}",
        "at 30.04441, 31.23571",
        "call +1 (555) 123-4567 now",
        "call +20 (100) 555-0199 now",
        "call (0100) 555-0199 now",
        "header Basic dXNlcjpwYXNzd29yZA==",
        "Cookie: __Host-rv_session=rvs_secret12345; Path=/",
        "call 555-123-4567 now",
        "call 1-555-123-4567 now",
        "call 20 100 555 0199 now",
        "at POINT(31.23571 30.04441)",
        "at SRID=4326;POINT(31.23571 30.04441)",
        "area POLYGON((31.23571 30.04441, 31.24 30.05, 31.23571 30.04441))",
        "areas MULTIPOLYGON(((31.23571 30.04441, 31.24 30.05, 31.23571 30.04441)))",
    ],
)
def test_sensitive_values_are_redacted_under_innocent_keys(value: str) -> None:
    out = redact(None, "info", {"event": "x", "detail": value, "nested": {"note": [value]}})
    text = json.dumps(out)
    _assert_clean(text)
    for secret in ("555", "dXNlcjpwYXNzd29yZA", "rvs_secret12345"):
        assert secret not in text


def test_objects_and_sets_are_scrubbed_too() -> None:
    out = redact(
        None,
        "info",
        {"event": "x", "err": ValueError(f"call {PHONE}"), "tags": {EMAIL}, "pair": (PHONE,)},
    )
    _assert_clean(json.dumps(out))
    assert "ValueError" in str(out["err"])


@pytest.mark.parametrize(
    "value",
    [
        "0190b1c2-7d3e-7f00-8a1b-2c3d4e5f6a7b",  # UUIDv7 ids stay readable
        "01234567-0123-7123-8123-012345678901",  # even when they are mostly digits
        "2026-12-14",
        "2026-12-14 03:14:41",
        "2026-12-14T03:14:41.1234567+00:00",
        "status 503 after 12.5 ms",
        "elapsed 12345.6789 ms",
        "1765682081000",
    ],
)
def test_ordinary_values_are_kept(value: str) -> None:
    out = redact(None, "info", {"event": "x", "incident_id": value})
    assert out["incident_id"] == value


@pytest.mark.parametrize(
    "key",
    [
        "capture_session_id",
        "status_url",
        "bypass_count",
        "position_count",
        "passed",
        "compass_heading",
        "route",
        "operation",
        "table_name",
        "agency_name",
        "rule_name",
        "service_name",
        "task_name",
        "model_name",
        "sha256_hash",
        "is_mobile",
    ],
)
def test_ordinary_keys_are_kept(key: str) -> None:
    assert redact(None, "info", {"event": "x", key: "kept"})[key] == "kept"


def _fail_with_personal_data() -> None:
    raise ValueError(PHONE)


def test_logger_output_is_json_and_clean(log_stream: io.StringIO) -> None:
    log = get_logger("sentinel")
    log.info(
        "sign_in_attempt",
        password=CREDENTIAL,
        phone=PHONE,
        detail=f"user {EMAIL} with Bearer {BEARER}",
    )
    try:
        _fail_with_personal_data()
    except ValueError:
        log.exception("failed_with_personal_data")
    text = log_stream.getvalue()
    _assert_clean(text)
    lines = [json.loads(line) for line in text.splitlines()]
    assert [line["event"] for line in lines] == ["sign_in_attempt", "failed_with_personal_data"]
    assert lines[0]["logger"] == "sentinel"


@pytest.fixture
def app(app: FastAPI) -> FastAPI:
    log = get_logger("test.route")

    @app.post("/test/sign-in")
    async def sign_in(body: dict[str, str], phone: str) -> dict[str, str]:
        # A careless route that logs everything it got; redaction must still hold.
        log.info("careless_log", body=body, query_phone=phone, phone_number=body.get("phone", ""))
        return {"ok": "yes"}

    return app


async def test_sentinels_sent_through_the_app_never_reach_the_log(
    client: httpx.AsyncClient, log_stream: io.StringIO
) -> None:
    response = await client.post(
        f"/test/sign-in?phone={PHONE_LOCAL}",
        json={"email": EMAIL, "password": CREDENTIAL, "phone": PHONE, "note": PHONE_LOCAL},
        headers={"Authorization": f"Bearer {BEARER}", "Cookie": f"__Host-rv_session={BEARER}"},
    )
    assert response.status_code == 200
    await client.get(f"/no/such/{PHONE_LOCAL}")
    text = log_stream.getvalue()
    assert "careless_log" in text
    _assert_clean(text)


def test_plumbing_key_names_inside_a_payload_are_still_scrubbed() -> None:
    payload = {
        "timestamp": f"call {PHONE}",
        "level": EMAIL,
        "logger": f"Bearer {BEARER}",
        "correlation_id": SIGNED_URL,
    }
    out = redact(None, "info", {"event": "x", "body": payload})
    _assert_clean(json.dumps(out))


def test_top_level_plumbing_keys_are_left_alone() -> None:
    out = redact(None, "info", {"event": "x", "timestamp": "2026-12-14T03:14:41Z"})
    assert out["timestamp"] == "2026-12-14T03:14:41Z"


def test_factor_and_upload_values_never_reach_logs() -> None:
    details = {
        "code": "123456",
        "recovery_codes": ["abcdef0123456789"],
        "put_urls": ["redacted-path"],
        "provisioning_uri": "seed-value",
        "storage_key": "private-path",
        "query_string": "lat=31.23456",
    }
    event = redact(None, "info", {"body": details, "code": "account_locked"})
    assert event["code"] == "account_locked"
    assert all(value == REDACTED for value in event["body"].values())


def test_each_backend_package_uses_the_redacting_log_pipeline(log_stream: io.StringIO) -> None:
    src = Path(__file__).parents[2] / "src"
    modules = set()
    for source in (src / "rescuevision_api").rglob("*.py"):
        module = source.parent if source.name == "__init__.py" else source.with_suffix("")
        modules.add(".".join(module.relative_to(src).parts))
    assert {"rescuevision_api.identity", "rescuevision_api.jobs"} <= modules
    assert {"rescuevision_api.main", "rescuevision_api.identity.service.admin"} <= modules
    for name in sorted(modules):
        get_logger(name).info(
            "privacy_probe",
            context={
                "password": CREDENTIAL,
                "email": EMAIL,
                "phone": PHONE,
                "authorization": f"Bearer {BEARER}",
                "media_url": SIGNED_URL,
                "location": [31.23571, 30.04441],
                "full_name": "Sentinel Person",
                "recovery_code": "private-recovery-value",
                "storage_key": "private-upload-path",
            },
        )
    output = log_stream.getvalue()
    _assert_clean(output)
    entries = [json.loads(line) for line in output.splitlines()]
    probes = [entry for entry in entries if entry["event"] == "privacy_probe"]
    assert {entry["logger"] for entry in probes} == modules
    for probe in probes:
        assert set(probe["context"].values()) == {REDACTED}
