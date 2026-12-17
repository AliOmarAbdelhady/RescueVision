"""JSON logs with correlation IDs and redaction of personal data (X3).

Never log tokens, passwords, phone numbers, names, e-mail addresses, exact
locations or media URLs. Redaction works two ways: by key (any field whose name
says it is sensitive) and by value (anything that looks like a phone number, an
e-mail address, a bearer token or a signed URL), so a value logged under an
innocent key is still caught.
"""

from __future__ import annotations

import logging
import re
import sys
from collections.abc import Mapping, MutableMapping
from typing import Any, TextIO

import structlog

REDACTED = "[redacted]"

# A key is sensitive when one of its words is in _SENSITIVE_WORDS, or when the whole
# key (normalised to snake_case, so "newPassword" is "new_password") is in
# _SENSITIVE_KEYS. Words that are only sometimes personal ("name", "hash", "url",
# "mobile") are listed as whole keys instead, so "citizen_name" is redacted but
# "table_name", "sha256_hash" and "status_url" stay readable.
_SENSITIVE_WORDS = frozenset(
    {
        "password",
        "passwd",
        "passphrase",
        "secret",
        "token",
        "authorization",
        "cookie",
        "apikey",
        "pepper",
        "signature",
        "phone",
        "email",
        "lat",
        "latitude",
        "lon",
        "lng",
        "longitude",
        "coordinate",
        "coordinates",
        "location",
        "geom",
        "geometry",
        "positions",
        "dsn",
        "otp",
    }
)
_SENSITIVE_KEYS = frozenset(
    {
        "session",
        "position",
        "api_key",
        "x_api_key",
        "mail",
        "name",
        "full_name",
        "first_name",
        "last_name",
        "user_name",
        "username",
        "citizen_name",
        "responder_name",
        "caller_name",
        "contact_name",
        "person_name",
        "display_name",
        "code_hash",
        "recovery_codes",
        "recovery_code",
        "challenge_token",
        "provisioning_uri",
        "put_urls",
        "storage_key",
        "quarantine_key",
        "query_string",
        "raw_query",
        "bbox",
        "mobile",
        "mobile_number",
        "mobile_phone",
        "url",
        "urls",
        "media_url",
        "media_urls",
        "signed_url",
        "presigned_url",
        "upload_url",
        "download_url",
        "object_url",
        "image_url",
        "photo_url",
    }
)
_CAMEL_BOUNDARY = re.compile(r"(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])")
_KEY_SEPARATORS = re.compile(r"[_.\-\s]+")

_SENSITIVE_VALUE = re.compile(
    # Phone numbers: international (+...), local with a trunk 0, or with an area code in
    # brackets; 9 to 16 digits, single spaces, hyphens or brackets between them.
    r"(?<![\w+-])(?:\+\s?\d|\(\+?\d|0\d)(?:[\s()-]{0,3}\d){7,14}(?![\w-])"
    # ...and grouped numbers without a prefix: 555-123-4567, 20 100 555 0199.
    r"|(?<![\w+-])\d{1,3}(?:[ -]\d{3,4}){2,3}(?![\w-])"
    r"|[\w.+-]+@[\w-]+\.[\w.-]+"  # e-mail addresses
    r"|(?i:bearer|basic)\s+\S+"  # authorization header values
    r"|(?i:rv_session)=[^\s;,]+"  # session cookie values
    r"|[a-z][a-z0-9+.-]*://\S+"  # URLs (signed URLs, DSNs with passwords)
    r"|-?\d{1,3}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}"  # "lat, lon" pairs
    # Well-known text geometry with its coordinates: POINT(31.23 30.04), POLYGON((...)).
    r"|(?i:\b(?:MULTI)?(?:POINT|LINESTRING|POLYGON)\s*(?:ZM|Z|M)?\s*\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))"
)
# Top-level keys the logging plumbing sets itself from validated values. Only at the
# top level: the same names inside a logged payload are scrubbed like anything else.
_TRUSTED_KEYS = frozenset({"level", "timestamp", "logger", "correlation_id"})
_PRIMITIVES = (bool, int, float, type(None))


def _key_is_sensitive(key: str) -> bool:
    normalised = _CAMEL_BOUNDARY.sub("_", key).lower()
    words = [w for w in _KEY_SEPARATORS.split(normalised) if w]
    joined = "_".join(words)
    if joined in _SENSITIVE_KEYS or "api_key" in joined:
        return True
    return any(word in _SENSITIVE_WORDS for word in words)


def _scrub(value: object) -> object:
    if isinstance(value, str):
        return _SENSITIVE_VALUE.sub(REDACTED, value)
    if isinstance(value, _PRIMITIVES):
        return value
    if isinstance(value, Mapping):
        return {str(k): _scrub_item(str(k), v) for k, v in value.items()}
    if isinstance(value, list | tuple | set | frozenset):
        return [_scrub(v) for v in value]
    # Exceptions, URLs, paths and other objects render through repr(): scrub that text.
    return _scrub(repr(value))


def _scrub_item(key: str, value: object) -> object:
    if key.lower() == "code" and re.fullmatch(r"[0-9]{6}|[a-fA-F0-9]{16}", str(value)):
        return REDACTED
    if _key_is_sensitive(key):
        return REDACTED
    return _scrub(value)


def redact(
    _logger: object, _method: str, event_dict: MutableMapping[str, Any]
) -> MutableMapping[str, Any]:
    """structlog processor: replace sensitive fields and values before rendering."""
    for key in list(event_dict):
        if key in _TRUSTED_KEYS:
            continue
        if key in {"event", "exception"}:
            event_dict[key] = _scrub(event_dict[key])
        else:
            event_dict[key] = _scrub_item(key, event_dict[key])
    return event_dict


def configure_logging(level: str = "INFO", stream: TextIO | None = None) -> None:
    """Send every log line, ours and the libraries', through one JSON renderer."""
    shared: list[structlog.types.Processor] = [
        structlog.contextvars.merge_contextvars,
        structlog.stdlib.add_logger_name,
        structlog.stdlib.add_log_level,
        structlog.processors.TimeStamper(fmt="iso", utc=True),
    ]
    structlog.configure(
        processors=[*shared, structlog.stdlib.ProcessorFormatter.wrap_for_formatter],
        logger_factory=structlog.stdlib.LoggerFactory(),
        wrapper_class=structlog.stdlib.BoundLogger,
        cache_logger_on_first_use=False,
    )
    formatter = structlog.stdlib.ProcessorFormatter(
        foreign_pre_chain=shared,
        processors=[
            structlog.stdlib.ProcessorFormatter.remove_processors_meta,
            structlog.processors.format_exc_info,
            redact,
            structlog.processors.JSONRenderer(),
        ],
    )
    handler = logging.StreamHandler(stream or sys.stdout)
    handler.setFormatter(formatter)
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    # Uvicorn's own access log would print raw paths and client addresses; ours replaces it.
    logging.getLogger("uvicorn.access").disabled = True


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    logger: structlog.stdlib.BoundLogger = structlog.stdlib.get_logger(name)
    return logger
