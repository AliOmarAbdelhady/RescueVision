"""Typed settings. The app refuses to start when a secret is missing or a placeholder (X4).

Values come from environment variables prefixed ``RV_`` or from files in the
secrets directory, which is how SOPS-decrypted secrets are mounted in deployment
(DEC-17). A secret file is named like its environment variable, in any case:
``/run/secrets/rv_session_token_pepper`` sets ``session_token_pepper``. The
directory is looked up when settings are loaded, not at import.
"""

from __future__ import annotations

import ipaddress
import re
from pathlib import Path
from typing import Annotated, Final, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    ValidationError,
    ValidationInfo,
    field_validator,
)
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError

SECRETS_DIR = Path("/run/secrets")
MIN_KEY_LENGTH = 32
UTILITY_KEY_ID: Final = r"^[a-z0-9][a-z0-9_-]{0,63}$"

_PLACEHOLDER = re.compile(
    r"^$|^<.*>$|^\.\.\.$|change[-_ ]?me|placeholder|^x+$|^secret$|^password$|^example|^todo\b",
    re.IGNORECASE,
)


class SettingsError(RuntimeError):
    """Configuration is missing or unsafe. Names the settings, never their values."""


def _is_placeholder(text: str) -> bool:
    return bool(_PLACEHOLDER.search(text.strip()))


def _not_placeholder(value: SecretStr) -> SecretStr:
    if _is_placeholder(value.get_secret_value()):
        msg = "is empty or still a placeholder"
        raise ValueError(msg)
    return value


def _strong_key(value: SecretStr) -> SecretStr:
    _not_placeholder(value)
    if len(value.get_secret_value()) < MIN_KEY_LENGTH:
        msg = f"must be at least {MIN_KEY_LENGTH} characters"
        raise ValueError(msg)
    return value


# A trusted proxy network wider than this would believe X-Forwarded-For from
# far more than the proxy itself (0.0.0.0/0 would believe everyone).
MIN_PROXY_PREFIX: Final = {4: 16, 6: 64}


def _network(value: str) -> str:
    try:
        # strict: "10.0.0.1/16" (host bits set) is a mistake, not 10.0.0.0/16.
        network = ipaddress.ip_network(value)
    except ValueError as err:
        msg = f"not an IP address or network: {value!r}"
        raise ValueError(msg) from err
    if network.prefixlen < MIN_PROXY_PREFIX[network.version]:
        msg = f"trusted proxy network {value!r} is too wide"
        raise ValueError(msg)
    return value


def _postgres_dsn(value: SecretStr) -> SecretStr:
    _not_placeholder(value)
    msg = "must be a postgresql+asyncpg:// URL with a host, a database and a real password"
    try:
        url = make_url(value.get_secret_value())
        port_ok = url.port is None or 0 < url.port < 65536  # parsing the port may raise
    except (ArgumentError, ValueError) as err:
        raise ValueError(msg) from err
    if (
        url.drivername != "postgresql+asyncpg"
        or not url.host
        or not url.username
        or not url.database
        or not url.password
        or _is_placeholder(str(url.password))
        or not port_ok
    ):
        raise ValueError(msg)
    return value


Secret = Annotated[SecretStr, AfterValidator(_not_placeholder)]
Key = Annotated[SecretStr, AfterValidator(_strong_key)]
Dsn = Annotated[SecretStr, AfterValidator(_postgres_dsn)]


ConsoleOrigin = Annotated[
    str, Field(pattern=r"^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$|^http://localhost(:[0-9]{1,5})?$")
]


class StationaryPolicy(BaseModel):
    """Operator-selected evidence thresholds for the review queue."""

    model_config = ConfigDict(extra="forbid", frozen=True)
    duration_s: int = Field(ge=1, le=86400)
    max_gap_s: int = Field(ge=1, le=300)
    radius_m: float = Field(gt=0, le=1000, allow_inf_nan=False)


class Settings(BaseSettings):
    """Every setting the API needs. Secrets have no default, so a missing one stops startup."""

    model_config = SettingsConfigDict(
        env_prefix="RV_",
        extra="forbid",
        frozen=True,
        hide_input_in_errors=True,
    )

    vision_enabled: bool = False
    stationary_policy: StationaryPolicy | None = None
    embeddings_enabled: bool = False
    environment: Literal["development", "test", "production"] = "production"
    tls_mode: Literal["local", "plain", "public"] | None = None
    dev_fixed_mfa_code: SecretStr | None = Field(default=None, repr=False)

    @field_validator("dev_fixed_mfa_code")
    @classmethod
    def _local_mfa(cls, code: SecretStr | None, info: ValidationInfo) -> SecretStr | None:
        if code is None:
            return None
        if info.data.get("environment") != "development" or info.data.get("tls_mode") == "public":
            msg = "requires RV_ENVIRONMENT=development and non-public TLS"
            raise ValueError(msg)
        if not re.fullmatch(r"[0-9]{6}", code.get_secret_value()):
            msg = "requires exactly six ASCII digits"
            raise ValueError(msg)
        return code

    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"
    # Inside the container this is 0.0.0.0, set by the Compose file; Caddy is the only client.
    bind_host: str = Field(default="127.0.0.1", pattern=r"^[0-9a-fA-F.:]+$|^localhost$")
    bind_port: int = Field(default=8000, ge=1, le=65535)

    # One login per database role (B8); none of them owns tables or bypasses RLS.
    database_url_app: Dsn
    database_url_citizen: Dsn
    database_url_worker: Dsn

    session_token_pepper: Key
    cursor_signing_key: Key
    otp_pepper: Key
    # Utility operators allowed to send power states: key id -> HMAC secret, as a
    # JSON object in the secret file rv_utility_feed_keys (OD-37). None: no feed.
    utility_feed_keys: dict[Annotated[str, Field(pattern=UTILITY_KEY_ID)], Key] = Field(
        default_factory=dict, max_length=32, repr=False
    )

    s3_endpoint_url: str = Field(pattern=r"^https?://[^\s]+$")
    s3_region: str = Field(default="us-east-1", min_length=1, max_length=64)
    s3_bucket: str = Field(pattern=r"^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$")
    s3_access_key_id: Secret
    s3_secret_access_key: Secret

    # The web console's origin (scheme, host and port, no path). Cookie writes
    # must come from it (CSRF), and e-mailed links point to it.
    console_origin: ConsoleOrigin
    # Argon2id hashes running at once (19 MiB each); more wait their turn (B13).
    password_hash_concurrency: int = Field(default=4, ge=1, le=32)

    readiness_timeout_s: float = Field(default=2.0, gt=0, le=10)
    # Server-side limits per connection: a runaway query or a transaction left
    # open cannot hold a pooled connection or its locks for long.
    db_statement_timeout_ms: int = Field(default=15_000, ge=1_000, le=60_000)
    db_worker_statement_timeout_ms: int = Field(default=300_000, ge=1_000, le=3_600_000)
    db_idle_in_transaction_timeout_ms: int = Field(default=60_000, ge=1_000, le=600_000)
    max_request_body_bytes: int = Field(default=1_048_576, ge=1024, le=16_777_216)
    # The reverse proxy (Caddy) addresses or networks whose X-Forwarded-For is
    # believed for rate limits; nobody else's is. Empty: use the TCP peer only.
    trusted_proxies: tuple[Annotated[str, AfterValidator(_network)], ...] = Field(
        default=(), max_length=16
    )

    # Live updates (step 2.7, B12, B6). A stream sends a heartbeat and checks
    # the session and the membership again at least this often.
    sse_heartbeat_s: float = Field(default=15.0, gt=0, le=60)
    # A client that takes longer than this to accept one frame is disconnected.
    sse_send_timeout_s: float = Field(default=10.0, gt=0, le=60)
    # A stream reads at most this often, however many wake-ups arrive.
    sse_min_read_interval_s: float = Field(default=0.25, ge=0, le=5)
    sse_max_streams_per_user: int = Field(default=5, ge=1, le=50)
    sse_max_streams: int = Field(default=200, ge=1, le=10_000)
    # On stop, Uvicorn waits this long for open requests (streams) before
    # cancelling them; clients then resume with Last-Event-ID.
    shutdown_grace_s: float = Field(default=10.0, gt=0, le=120)

    # OD-35 data retention purge. Default off so starting this branch against
    # existing local data deletes nothing; enable explicitly in production.
    retention_purge_enabled: bool = False

    # Bulk ingest admission limits (docs/ingest-plan/08-security-and-limits.md).
    # Provisional I5 defaults; tune after capacity trials on the target host.
    ingest_max_entries_per_request: int = Field(default=100, ge=1, le=1000)
    ingest_max_leaves_per_batch: int = Field(default=10_000, ge=1, le=100_000)
    ingest_max_file_bytes: int = Field(default=2 * 1024 * 1024 * 1024, ge=1024)
    ingest_max_batch_incoming_bytes: int = Field(default=50 * 1024 * 1024 * 1024, ge=1024)
    ingest_max_batch_expanded_bytes: int = Field(default=100 * 1024 * 1024 * 1024, ge=1024)
    ingest_max_concurrent_transfers: int = Field(default=4, ge=1, le=16)
    ingest_part_size_bytes: int = Field(default=8 * 1024 * 1024, ge=5 * 1024 * 1024)


def load_settings(secrets_dir: Path | None = None) -> Settings:
    """Load and validate settings, or raise ``SettingsError`` naming what is wrong.

    ``secrets_dir`` defaults to ``/run/secrets`` when that directory exists.
    """
    if secrets_dir is not None and not secrets_dir.is_dir():
        msg = f"refusing to start: secrets directory {secrets_dir} does not exist"
        raise SettingsError(msg)
    directory = secrets_dir or (SECRETS_DIR if SECRETS_DIR.is_dir() else None)
    try:
        return Settings(_secrets_dir=directory)
    except ValidationError as err:
        problems = ", ".join(
            f"RV_{'.'.join(str(p) for p in e['loc']).upper()} {e['msg']}" for e in err.errors()
        )
        msg = f"refusing to start: {problems}"
        raise SettingsError(msg) from err
