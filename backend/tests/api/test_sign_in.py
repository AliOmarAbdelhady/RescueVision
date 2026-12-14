"""Staff sign-in through the real API and database (step 2.2, ID-01 and ID-03 to ID-09).

Every test runs the app against its own database with the real application
logins, so the RLS identity, the MIG-04 functions and the identity guard all
take part. Rules: B4, B6, NFR-SC-01, NFR-SC-04, NFR-SC-05, W11, T6.
"""

from __future__ import annotations

import hashlib
import hmac
import asyncio
import io
import statistics
import time
from functools import cache
from uuid import UUID

import httpx
import pytest
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher
from rescuevision_api.core.auth import SESSION_COOKIE
from rescuevision_api.core.background import BackgroundRunner
from rescuevision_api.core.clock import FixedClock
from rescuevision_api.core.passwords import PasswordHasher
from rescuevision_api.core.ratelimit import RateLimiter
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.fixtures.app import CONSOLE_ORIGIN
from tests.fixtures.email import FakeEmailSender, RecordingSleep
from tests.fixtures.factories import Factory, UserStatus
from tests.fixtures.limits import UnlimitedLimiter

EMAIL = "staff@example.test"
PASSWORD = "correct horse battery staple"
NEW_PASSWORD = "a different long passphrase"
SAME_ORIGIN = {"Origin": CONSOLE_ORIGIN, "Sec-Fetch-Site": "same-origin"}
PEPPER = ("p" * 16 + "q" * 16).encode()  # the pepper make_settings configures
_EVERY_SECRET_TABLE = (
    text("SELECT * FROM platform.staff_sessions"),
    text("SELECT * FROM platform.user_action_tokens"),
    text("SELECT * FROM audit_log"),
    text("SELECT * FROM users"),
)


@pytest.fixture
def limiter(clock: FixedClock) -> RateLimiter:
    """These tests repeat failed sign-ins from one address on purpose; the
    sign-in limit itself is tested in test_rate_limits.py."""
    return UnlimitedLimiter(clock.monotonic_ns)



@cache
def _hasher() -> PasswordHasher:
    return PasswordHasher()


async def _staff(
    factory: Factory, *, email: str = EMAIL, status: UserStatus = "ACTIVE", password_hash: str = ""
) -> UUID:
    agency = await factory.agency()
    return await factory.user(
        agency_id=agency,
        email=email,
        password_hash=password_hash or await _hasher().hash(PASSWORD),
        status=status,
    )


async def _login_web(client: httpx.AsyncClient, email: str = EMAIL) -> httpx.Response:
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": PASSWORD, "client_type": "WEB"},
        headers=SAME_ORIGIN,
    )


async def _login_mobile(
    client: httpx.AsyncClient, email: str = EMAIL, password: str = PASSWORD
) -> httpx.Response:
    return await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password, "client_type": "MOBILE"},
    )


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _token_hash(secret: str) -> str:
    return hmac.new(PEPPER, secret.encode(), hashlib.sha256).hexdigest()


# --- Sign-in (ID-01) -----------------------------------------------------------


async def test_web_sign_in_sets_a_host_only_cookie_and_returns_no_token(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    response = await _login_web(db_client)
    assert response.status_code == 200
    body = response.json()
    assert "access_token" not in body
    assert "refresh_token" not in body
    assert body["client_type"] == "WEB"
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{SESSION_COOKIE}=")
    for attribute in ("Secure", "HttpOnly", "SameSite=lax", "Path=/"):
        assert attribute.lower() in cookie.lower()
    assert "domain=" not in cookie.lower()

    me = await db_client.get("/api/v1/me")
    assert me.status_code == 200
    assert me.json()["email"] == EMAIL


async def test_mobile_sign_in_returns_bearer_and_refresh_tokens(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    user = await _staff(factory)
    response = await _login_mobile(db_client)
    assert response.status_code == 200
    body = response.json()
    assert "set-cookie" not in response.headers
    me = await db_client.get("/api/v1/me", headers=_bearer(body["access_token"]))
    assert me.status_code == 200
    assert me.json()["id"] == str(user)
    assert body["refresh_token"] != body["access_token"]


async def test_wrong_password_and_unknown_email_give_the_same_answer_in_similar_time(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    await _login_mobile(db_client)  # warm up: connections and the first hash
    timings: dict[str, list[float]] = {"wrong": [], "unknown": []}
    bodies: dict[str, dict[str, object]] = {}
    for _ in range(5):  # interleaved, so drift affects both cases alike
        for case, email in (("wrong", EMAIL), ("unknown", "nobody@example.test")):
            started = time.perf_counter()
            response = await _login_mobile(
                db_client, email=email, password="not the password at all"
            )
            timings[case].append(time.perf_counter() - started)
            assert response.status_code == 401
            body = response.json()
            body.pop("correlation_id")
            bodies[case] = body
    assert bodies["wrong"] == bodies["unknown"]
    assert bodies["wrong"]["code"] == "invalid_credentials"
    # Both paths run one Argon2id check; neither may be several times faster.
    ratio = statistics.median(timings["wrong"]) / statistics.median(timings["unknown"])
    assert 0.5 < ratio < 2, timings


async def test_ten_failures_lock_the_account_with_a_growing_delay(
    db_client: httpx.AsyncClient, factory: Factory, sleeps: RecordingSleep
) -> None:
    await _staff(factory)
    for _ in range(10):
        response = await _login_mobile(db_client, password="not the password at all")
        assert response.status_code == 401
    # No delay for the first three; then doubling up to 8 s. The tenth locks the
    # account, and the delay stays at its maximum (it never falls back to 0).
    assert sleeps.calls == [0.0, 0.0, 0.0, 0.5, 1.0, 2.0, 4.0, 8.0, 8.0, 8.0]

    locked = await _login_mobile(db_client)
    assert locked.status_code == 403
    assert locked.json()["code"] == "account_locked"


async def test_a_locked_account_with_a_wrong_password_looks_like_any_wrong_password(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    user = await _staff(factory)
    async with owner.begin() as conn:
        await conn.execute(
            text(
                "INSERT INTO platform.user_security (user_id, locked_until)"
                " VALUES (:u, now() + interval '10 minutes')"
            ),
            {"u": user},
        )
    response = await _login_mobile(db_client, password="not the password at all")
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"


@pytest.mark.parametrize("status", ["SUSPENDED", "INVITED"])
async def test_an_inactive_user_cannot_sign_in(
    db_client: httpx.AsyncClient, factory: Factory, status: UserStatus
) -> None:
    await _staff(factory, status=status)
    wrong = await _login_mobile(db_client, password="not the password at all")
    assert wrong.status_code == 401
    right = await _login_mobile(db_client)
    assert right.status_code == 403
    assert right.json()["code"] == "account_inactive"


async def test_an_old_hash_is_upgraded_on_sign_in(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    old = PasswordHash((Argon2Hasher(time_cost=3, memory_cost=65536, parallelism=4),))
    user = await _staff(factory, password_hash=old.hash(PASSWORD))
    assert (await _login_mobile(db_client)).status_code == 200
    async with owner.connect() as conn:
        stored = await conn.scalar(text("SELECT password_hash FROM users WHERE id = :u"), {"u": user})
    assert isinstance(stored, str)
    assert "m=19456,t=2,p=1" in stored


async def test_an_unusable_stored_hash_fails_like_a_wrong_password(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory, password_hash="$argon2id$damaged")
    response = await _login_mobile(db_client)
    assert response.status_code == 401
    assert response.json()["code"] == "invalid_credentials"


@pytest.mark.parametrize(
    "body",
    [
        {"email": EMAIL, "password": PASSWORD},
        {"email": EMAIL, "password": PASSWORD, "client_type": "DESKTOP"},
        {"email": "not-an-email", "password": PASSWORD, "client_type": "MOBILE"},
        {"email": EMAIL, "password": "x" * 129, "client_type": "MOBILE"},
        {"email": EMAIL, "password": PASSWORD, "client_type": "MOBILE", "role": "PLATFORM_ADMIN"},
        {"email": EMAIL, "password": PASSWORD, "client_type": "MOBILE", "device_info": "d" * 201},
    ],
)
async def test_sign_in_input_is_bounded(
    db_client: httpx.AsyncClient, body: dict[str, object]
) -> None:
    response = await db_client.post("/api/v1/auth/login", json=body)
    assert response.status_code == 422


# --- Browser rules (CSRF) ------------------------------------------------------


@pytest.mark.parametrize(
    "headers",
    [
        {},
        {"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"},
        {"Origin": CONSOLE_ORIGIN, "Sec-Fetch-Site": "cross-site"},
        {"Origin": CONSOLE_ORIGIN},
    ],
)
async def test_a_cookie_write_from_elsewhere_is_refused(
    db_client: httpx.AsyncClient, factory: Factory, headers: dict[str, str]
) -> None:
    await _staff(factory)
    assert (await _login_web(db_client)).status_code == 200
    response = await db_client.post("/api/v1/auth/logout", headers=headers)
    assert response.status_code == 403
    assert response.json()["code"] == "origin_not_allowed"
    assert (await db_client.get("/api/v1/me")).status_code == 200  # still signed in

    web_login = await db_client.post(
        "/api/v1/auth/login",
        json={"email": EMAIL, "password": PASSWORD, "client_type": "WEB"},
        headers=headers,
    )
    assert web_login.status_code == 403


async def test_a_bearer_write_needs_no_origin(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.post("/api/v1/auth/logout", headers=_bearer(token))
    assert response.status_code == 204


async def test_each_credential_works_only_for_its_own_kind_of_session(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    web = await _login_web(db_client)
    web_token = web.cookies[SESSION_COOKIE]
    db_client.cookies.clear()
    assert (await db_client.get("/api/v1/me", headers=_bearer(web_token))).status_code == 401

    mobile = (await _login_mobile(db_client)).json()["access_token"]
    db_client.cookies.set(SESSION_COOKIE, mobile)
    assert (await db_client.get("/api/v1/me")).status_code == 401


@pytest.mark.parametrize(
    "header",
    ["Bearer", "Bearer ", "Basic abc", "Bearer not-a-token", "Token x.y", "Bearer " + "a" * 500],
)
async def test_a_malformed_credential_is_refused(
    db_client: httpx.AsyncClient, factory: Factory, header: str
) -> None:
    await _staff(factory)
    await _login_web(db_client)  # a valid cookie does not rescue a bad header
    response = await db_client.get("/api/v1/me", headers={"Authorization": header})
    assert response.status_code == 401


# --- Sessions over time (ID-03, ID-04, NFR-SC-04) ---------------------------------


async def test_refresh_rotates_and_reuse_ends_the_whole_family(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    first = (await _login_mobile(db_client)).json()
    second = await db_client.post(
        "/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]}
    )
    assert second.status_code == 200
    pair = second.json()
    assert pair["access_token"] != first["access_token"]
    assert (await db_client.get("/api/v1/me", headers=_bearer(pair["access_token"]))).status_code == 200

    replay = await db_client.post(
        "/api/v1/auth/refresh", json={"refresh_token": first["refresh_token"]}
    )
    assert replay.status_code == 401
    assert (await db_client.get("/api/v1/me", headers=_bearer(pair["access_token"]))).status_code == 401
    again = await db_client.post("/api/v1/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert again.status_code == 401


async def test_a_web_session_ends_after_30_idle_minutes_and_slides_while_used(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    await _staff(factory)
    await _login_web(db_client)
    # 29:59 after the last request: still valid, and the window slides back to 30 minutes.
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE platform.staff_sessions SET idle_expires_at = now() + interval '1 second'")
        )
    assert (await db_client.get("/api/v1/me")).status_code == 200
    async with owner.connect() as conn:
        left = await conn.scalar(
            text("SELECT extract(epoch FROM idle_expires_at - now()) FROM platform.staff_sessions")
        )
    assert 29 * 60 < float(left) <= 30 * 60

    # 30:01 after the last request: gone.
    async with owner.begin() as conn:
        await conn.execute(
            text("UPDATE platform.staff_sessions SET idle_expires_at = now() - interval '1 second'")
        )
    assert (await db_client.get("/api/v1/me")).status_code == 401


async def test_a_suspended_users_next_request_is_refused(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    user = await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    async with owner.begin() as conn:
        await conn.execute(text("UPDATE users SET status = 'SUSPENDED' WHERE id = :u"), {"u": user})
    assert (await db_client.get("/api/v1/me", headers=_bearer(token))).status_code == 401


async def test_sign_out_ends_this_session_and_clears_the_cookie(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    await _login_web(db_client)
    other = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.post("/api/v1/auth/logout", headers=SAME_ORIGIN)
    assert response.status_code == 204
    assert 'max-age=0' in response.headers["set-cookie"].lower()
    db_client.cookies.clear()
    assert (await db_client.get("/api/v1/me", headers=_bearer(other))).status_code == 200


async def test_sign_out_everywhere_ends_every_session(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    first = (await _login_mobile(db_client)).json()["access_token"]
    second = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.post(
        "/api/v1/auth/logout", json={"all_sessions": True}, headers=_bearer(first)
    )
    assert response.status_code == 204
    for token in (first, second):
        assert (await db_client.get("/api/v1/me", headers=_bearer(token))).status_code == 401


async def test_signing_out_needs_a_session(db_client: httpx.AsyncClient) -> None:
    assert (await db_client.post("/api/v1/auth/logout")).status_code == 401
    assert (await db_client.get("/api/v1/me")).status_code == 401


# --- Password reset and invitations (ID-05 to ID-07) --------------------------------


async def test_password_reset_end_to_end(
    db_client: httpx.AsyncClient, factory: Factory, mailbox: FakeEmailSender, jobs: BackgroundRunner
) -> None:
    await _staff(factory)
    old_session = (await _login_mobile(db_client)).json()["access_token"]

    requested = await db_client.post("/api/v1/auth/password-reset/request", json={"email": EMAIL})
    await jobs.wait()
    assert requested.status_code == 202
    assert len(mailbox.sent) == 1
    link = mailbox.sent[0].params["link"]
    assert link.startswith(f"{CONSOLE_ORIGIN}/reset-password#token=")
    token = link.split("#token=", 1)[1]

    weak = await db_client.post(
        "/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": "password1234"}
    )
    assert weak.status_code == 422
    assert weak.json()["code"] == "password_too_common"

    done = await db_client.post(
        "/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD}
    )
    assert done.status_code == 204
    assert (await db_client.get("/api/v1/me", headers=_bearer(old_session))).status_code == 401
    assert (await _login_mobile(db_client, password=NEW_PASSWORD)).status_code == 200

    reused = await db_client.post(
        "/api/v1/auth/password-reset/confirm", json={"token": token, "new_password": NEW_PASSWORD}
    )
    assert reused.status_code == 401


@pytest.mark.parametrize("status", ["SUSPENDED", "INVITED"])
async def test_password_reset_answers_the_same_for_unknown_and_inactive_accounts(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
    status: UserStatus,
) -> None:
    await _staff(factory, status=status)
    for email in (EMAIL, "nobody@example.test"):
        response = await db_client.post("/api/v1/auth/password-reset/request", json={"email": email})
        assert response.status_code == 202
        assert response.content == b""
    await jobs.wait()
    assert mailbox.sent == []


async def test_an_invited_user_activates_with_the_e_mailed_token(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    user = await _staff(factory, status="INVITED")
    secret = "s" * 43
    async with owner.begin() as conn:
        token_id = await conn.scalar(
            text(
                "INSERT INTO platform.user_action_tokens (user_id, purpose, token_hash, expires_at)"
                " VALUES (:u, 'INVITE', :h, now() + interval '72 hours') RETURNING id"
            ),
            {"u": user, "h": _token_hash(secret)},
        )
    token = f"{token_id}.{secret}"
    short = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": token, "password": "short"}
    )
    assert short.status_code == 422
    assert short.json()["code"] == "password_too_short"
    accepted = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": token, "password": NEW_PASSWORD}
    )
    assert accepted.status_code == 204
    assert (await _login_mobile(db_client, password=NEW_PASSWORD)).status_code == 200
    again = await db_client.post(
        "/api/v1/auth/invitations/accept", json={"token": token, "password": NEW_PASSWORD}
    )
    assert again.status_code == 401


@pytest.mark.parametrize("token", ["", "abc", "0" * 80, "01234567-89ab-cdef-0123-456789abcdef." + "x" * 43])
async def test_a_bad_action_token_is_refused(db_client: httpx.AsyncClient, token: str) -> None:
    for path, field in (
        ("/api/v1/auth/invitations/accept", "password"),
        ("/api/v1/auth/password-reset/confirm", "new_password"),
    ):
        response = await db_client.post(path, json={"token": token, field: NEW_PASSWORD})
        assert response.status_code in {401, 422}


# --- Own profile (ID-08, ID-09) ------------------------------------------------------


async def test_me_shows_the_profile_agency_and_permissions(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    me = (await db_client.get("/api/v1/me", headers=_bearer(token))).json()
    assert me["role_code"] == "FIELD_RESPONDER"
    assert me["agency"]["name"].startswith("Test Agency")
    assert me["permissions"] == sorted(me["permissions"])
    assert "user.manage" not in me["permissions"]
    assert "password_hash" not in me


async def test_a_user_edits_their_own_name_and_phone(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.patch(
        "/api/v1/me", json={"full_name": "New Name", "phone": "+20 100 555"}, headers=_bearer(token)
    )
    assert response.status_code == 200
    assert response.json()["me"]["full_name"] == "New Name"
    me = (await db_client.get("/api/v1/me", headers=_bearer(token))).json()
    assert (me["full_name"], me["phone"]) == ("New Name", "+20 100 555")


async def test_changing_the_password_needs_the_current_one_and_ends_every_session(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    missing = await db_client.patch(
        "/api/v1/me", json={"new_password": NEW_PASSWORD}, headers=_bearer(token)
    )
    assert missing.status_code == 422
    wrong = await db_client.patch(
        "/api/v1/me",
        json={"current_password": "not the password at all", "new_password": NEW_PASSWORD},
        headers=_bearer(token),
    )
    assert wrong.status_code == 403
    changed = await db_client.patch(
        "/api/v1/me",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=_bearer(token),
    )
    assert changed.status_code == 200
    assert changed.json()["signed_out"] is True
    # A mobile client has no cookie to clear (N7).
    assert "set-cookie" not in changed.headers
    assert (await db_client.get("/api/v1/me", headers=_bearer(token))).status_code == 401
    assert (await _login_mobile(db_client, password=NEW_PASSWORD)).status_code == 200


async def test_a_user_cannot_change_their_role_through_me(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.patch(
        "/api/v1/me", json={"role_code": "PLATFORM_ADMIN"}, headers=_bearer(token)
    )
    assert response.status_code == 422


# --- Secrets stay secret (NFR-SC-01, X3) -----------------------------------------------


async def test_tokens_and_passwords_never_reach_the_logs_or_the_database_in_plain_form(
    db_client: httpx.AsyncClient,
    factory: Factory,
    owner: AsyncEngine,
    log_stream: io.StringIO,
    mailbox: FakeEmailSender,
    jobs: BackgroundRunner,
) -> None:
    await _staff(factory)
    mobile = (await _login_mobile(db_client)).json()
    refreshed = (
        await db_client.post("/api/v1/auth/refresh", json={"refresh_token": mobile["refresh_token"]})
    ).json()
    await db_client.post("/api/v1/auth/password-reset/request", json={"email": EMAIL})
    await jobs.wait()
    reset_token = mailbox.sent[0].params["link"].split("#token=", 1)[1]
    await _login_mobile(db_client, password="not the password at all")

    secrets = [
        PASSWORD,
        "not the password at all",
        *(t.split(".", 1)[1] for t in (mobile["access_token"], mobile["refresh_token"])),
        *(t.split(".", 1)[1] for t in (refreshed["access_token"], refreshed["refresh_token"])),
        reset_token.split(".", 1)[1],
    ]
    logs = log_stream.getvalue()
    async with owner.connect() as conn:
        rows = [row for query in _EVERY_SECRET_TABLE for row in (await conn.execute(query)).all()]
    dump = "\n".join(str(row) for row in rows)
    for secret in secrets:
        assert secret not in logs
        assert secret not in dump
    # What is stored is the peppered hash of the secret.
    access_secret = refreshed["access_token"].split(".", 1)[1]
    assert _token_hash(access_secret) in dump


async def test_a_failing_reset_e_mail_is_logged_not_shown(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    monkeypatch: pytest.MonkeyPatch,
    log_stream: io.StringIO,
    jobs: BackgroundRunner,
) -> None:
    await _staff(factory)

    async def broken(_message: object) -> None:
        msg = "mail server down"
        raise ConnectionError(msg)

    monkeypatch.setattr(mailbox, "send", broken)
    response = await db_client.post("/api/v1/auth/password-reset/request", json={"email": EMAIL})
    assert response.status_code == 202
    await jobs.wait()
    logged = log_stream.getvalue()
    assert "background_job_failed" in logged
    assert "password_reset_request" in logged
    assert "mail server down" not in response.text


# --- Step 2.2 review fixes (Gemini L_test.md) ----------------------------------------


async def test_the_delay_is_the_same_for_unknown_and_existing_e_mails(
    db_client: httpx.AsyncClient, factory: Factory, sleeps: RecordingSleep
) -> None:
    # F1: the delay must not reveal whether an account exists.
    await _staff(factory)
    for _ in range(11):
        await _login_mobile(db_client, password="not the password at all")
    existing = list(sleeps.calls)
    sleeps.calls.clear()
    for _ in range(11):
        await _login_mobile(db_client, "nobody@example.test", "not the password at all")
    assert sleeps.calls == existing
    assert existing[-3:] == [8.0, 8.0, 8.0]


async def test_a_right_password_resets_the_delay(
    db_client: httpx.AsyncClient, factory: Factory, sleeps: RecordingSleep
) -> None:
    await _staff(factory)
    for _ in range(5):
        await _login_mobile(db_client, password="not the password at all")
    assert (await _login_mobile(db_client)).status_code == 200
    sleeps.calls.clear()
    await _login_mobile(db_client, password="not the password at all")
    assert sleeps.calls == [0.0]


async def test_nobody_can_lock_an_invitation_before_it_is_accepted(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # F2: failures on an invited (or suspended) account do not count to the lockout.
    user = await _staff(factory, status="INVITED")
    for _ in range(12):
        await _login_mobile(db_client, password="not the password at all")
    secret = "i" * 43
    async with owner.begin() as conn:
        token_id = await conn.scalar(
            text(
                "INSERT INTO platform.user_action_tokens (user_id, purpose, token_hash, expires_at)"
                " VALUES (:u, 'INVITE', :h, now() + interval '72 hours') RETURNING id"
            ),
            {"u": user, "h": _token_hash(secret)},
        )
        failures = await conn.scalar(
            text(
                "SELECT coalesce((SELECT failed_logins FROM platform.user_security"
                " WHERE user_id = :u), 0)"
            ),
            {"u": user},
        )
    assert failures == 0
    accepted = await db_client.post(
        "/api/v1/auth/invitations/accept",
        json={"token": f"{token_id}.{secret}", "password": NEW_PASSWORD},
    )
    assert accepted.status_code == 204
    assert (await _login_mobile(db_client, password=NEW_PASSWORD)).status_code == 200


@pytest.mark.parametrize(
    ("path", "body"),
    [
        ("/api/v1/auth/login", {"email": "a\x00@example.test", "password": "x", "client_type": "MOBILE"}),
        (
            "/api/v1/auth/login",
            {"email": EMAIL, "password": "x", "client_type": "MOBILE", "device_info": "a\x00b"},
        ),
        ("/api/v1/auth/login", {"email": EMAIL, "password": "x\x00y", "client_type": "MOBILE"}),
        ("/api/v1/auth/login", {"email": "a@b", "password": "x", "client_type": "MOBILE"}),
        ("/api/v1/auth/password-reset/request", {"email": "a\x00@example.test"}),
        ("/api/v1/auth/password-reset/request", {"email": "a@example."}),
        # N2: non-ASCII addresses; PostgreSQL citext and Python disagree on their case.
        ("/api/v1/auth/login", {"email": "adm\u0130n@example.test", "password": "x", "client_type": "MOBILE"}),
        ("/api/v1/auth/login", {"email": "stra\u00dfe@example.test", "password": "x", "client_type": "MOBILE"}),
        ("/api/v1/auth/password-reset/request", {"email": "user@b\u00fccher.test"}),
    ],
)
async def test_control_characters_and_bad_addresses_are_refused_with_422(
    db_client: httpx.AsyncClient, path: str, body: dict[str, object]
) -> None:
    # F3: no NUL byte reaches PostgreSQL; the answer is a 422, never a 500.
    response = await db_client.post(path, json=body)
    assert response.status_code == 422
    assert "\x00" not in response.text


async def test_a_profile_name_with_a_control_character_is_refused(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.patch(
        "/api/v1/me", json={"full_name": "Bad\x00Name"}, headers=_bearer(token)
    )
    assert response.status_code == 422


@pytest.mark.parametrize("path", ["/api/v1/auth/login", "/api/v1/me", "/healthz"])
async def test_no_response_may_be_cached(
    db_client: httpx.AsyncClient, factory: Factory, path: str
) -> None:
    # F5: tokens, cookies and profiles never sit in a browser or proxy cache.
    await _staff(factory)
    login = await _login_mobile(db_client)
    assert login.headers["cache-control"] == "no-store"
    token = login.json()["access_token"]
    response = (
        await db_client.get(path, headers=_bearer(token))
        if path != "/api/v1/auth/login"
        else login
    )
    assert response.headers["cache-control"] == "no-store"
    refreshed = await db_client.post(
        "/api/v1/auth/refresh", json={"refresh_token": login.json()["refresh_token"]}
    )
    assert refreshed.headers["cache-control"] == "no-store"


async def test_guessing_the_current_password_counts_as_failed_sign_ins(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, sleeps: RecordingSleep
) -> None:
    # F6: a stolen session cannot try passwords for free.
    user = await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    other = (await _login_mobile(db_client)).json()["access_token"]
    sleeps.calls.clear()
    statuses = []
    for _ in range(10):
        response = await db_client.patch(
            "/api/v1/me",
            json={"current_password": "not the password at all", "new_password": NEW_PASSWORD},
            headers=_bearer(token),
        )
        statuses.append(response.status_code)
    assert statuses == [403] * 9 + [401]
    assert sleeps.calls[3:5] == [0.5, 1.0]
    # The lockout ended every session, not only the guessing one.
    assert (await db_client.get("/api/v1/me", headers=_bearer(other))).status_code == 401
    async with owner.connect() as conn:
        audited = await conn.scalar(
            text(
                "SELECT count(*) FROM audit_log WHERE entity_table = 'security'"
                " AND entity_id = :u AND action = 'LOGIN_FAILED'"
                " AND after->>'reason' = 'wrong_current_password'"
            ),
            {"u": str(user)},
        )
    assert audited == 10


async def test_a_wrong_current_password_without_a_new_one_is_refused(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    # F8: nothing is silently ignored.
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.patch(
        "/api/v1/me", json={"current_password": "whatever it is"}, headers=_bearer(token)
    )
    assert response.status_code == 422
    assert response.json()["code"] == "new_password_required"


@pytest.mark.parametrize(
    ("body", "status", "stored"),
    [
        ({"full_name": "   "}, 422, None),
        ({"full_name": "  Mona Saleh  "}, 200, ("Mona Saleh", None)),
        ({"phone": "   "}, 200, (None, None)),
        ({"phone": " +20 100 000 0000 "}, 200, (None, "+20 100 000 0000")),
        ({"phone": "() -"}, 422, None),
    ],
)
async def test_profile_text_is_trimmed_and_must_mean_something(
    db_client: httpx.AsyncClient,
    factory: Factory,
    body: dict[str, str],
    status: int,
    stored: tuple[str | None, str | None] | None,
) -> None:
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.patch("/api/v1/me", json=body, headers=_bearer(token))
    assert response.status_code == status
    if stored is not None:
        name, phone = stored
        me = response.json()["me"]
        if name is not None:
            assert me["full_name"] == name
        assert me["phone"] == phone


async def test_a_weak_new_password_is_refused_on_the_profile(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    # F10 (ML6).
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    for weak in ("short", " password1234 "):
        response = await db_client.patch(
            "/api/v1/me",
            json={"current_password": PASSWORD, "new_password": weak},
            headers=_bearer(token),
        )
        assert response.status_code == 422


async def test_a_cookie_profile_change_from_elsewhere_is_refused(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    # F10 (ML2): PATCH is a write, so the cookie needs the console's origin.
    await _staff(factory)
    await _login_web(db_client)
    response = await db_client.patch(
        "/api/v1/me",
        json={"full_name": "Changed"},
        headers={"Origin": "https://evil.example", "Sec-Fetch-Site": "cross-site"},
    )
    assert response.status_code == 403
    assert response.json()["code"] == "origin_not_allowed"


async def test_a_web_password_change_clears_the_cookie(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    # F10 (ML5).
    await _staff(factory)
    await _login_web(db_client)
    response = await db_client.patch(
        "/api/v1/me",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers=SAME_ORIGIN,
    )
    assert response.status_code == 200
    assert response.json()["signed_out"] is True
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{SESSION_COOKIE}=")
    assert "max-age=0" in cookie.lower()


async def test_mobile_sign_out_sets_no_cookie(
    db_client: httpx.AsyncClient, factory: Factory
) -> None:
    # F9 (b).
    await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    response = await db_client.post("/api/v1/auth/logout", headers=_bearer(token))
    assert response.status_code == 204
    assert "set-cookie" not in response.headers


async def test_the_reset_answer_does_not_wait_for_the_e_mail(
    db_client: httpx.AsyncClient,
    factory: Factory,
    mailbox: FakeEmailSender,
    monkeypatch: pytest.MonkeyPatch,
    jobs: BackgroundRunner,
) -> None:
    # F7 (b): the lookup and the e-mail run off the connection.
    await _staff(factory)
    release = asyncio.Event()
    sent: list[object] = []

    async def slow(message: object) -> None:
        await release.wait()
        sent.append(message)

    monkeypatch.setattr(mailbox, "send", slow)
    response = await db_client.post("/api/v1/auth/password-reset/request", json={"email": EMAIL})
    assert response.status_code == 202
    assert jobs.pending == 1
    health = await db_client.get("/healthz")
    assert health.status_code == 200
    assert sent == []
    release.set()
    await jobs.wait()
    assert len(sent) == 1


async def test_a_lockout_from_the_profile_ends_every_session_before_the_delay(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine, sleeps: RecordingSleep
) -> None:
    # N3: a client that disconnects during the wait must not keep its session.
    user = await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    live_at_each_wait: list[int] = []

    async def count_live_sessions() -> None:
        async with owner.connect() as conn:
            live = await conn.scalar(
                text(
                    "SELECT count(*) FROM platform.staff_sessions"
                    " WHERE user_id = :u AND revoked_at IS NULL"
                ),
                {"u": user},
            )
        live_at_each_wait.append(int(live or 0))

    sleeps.during = count_live_sessions
    for _ in range(10):
        await db_client.patch(
            "/api/v1/me",
            json={"current_password": "not the password at all", "new_password": NEW_PASSWORD},
            headers=_bearer(token),
        )
    assert live_at_each_wait == [1] * 9 + [0]


async def test_a_locked_account_cannot_test_a_password_from_the_profile(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # N6b: someone else locked the account from the sign-in form. The user's
    # own session stays, one typo does not end it, and no password is tested.
    user = await _staff(factory)
    token = (await _login_mobile(db_client)).json()["access_token"]
    for _ in range(10):
        await _login_mobile(db_client, password="wrong password guess")
    for password in ("a typo in the password", PASSWORD):
        response = await db_client.patch(
            "/api/v1/me",
            json={"current_password": password, "new_password": NEW_PASSWORD},
            headers=_bearer(token),
        )
        assert response.status_code == 403
        assert response.json()["code"] == "account_locked"
    assert (await db_client.get("/api/v1/me", headers=_bearer(token))).status_code == 200
    async with owner.connect() as conn:
        profile_failures = await conn.scalar(
            text(
                "SELECT count(*) FROM audit_log WHERE entity_table = 'security'"
                " AND entity_id = :u AND after->>'reason' = 'wrong_current_password'"
            ),
            {"u": str(user)},
        )
    assert profile_failures == 0


async def test_a_lockout_is_audited_once(
    db_client: httpx.AsyncClient, factory: Factory, owner: AsyncEngine
) -> None:
    # N6a: failures after the lock do not write another LOCKED_OUT row.
    user = await _staff(factory)
    for _ in range(13):
        await _login_mobile(db_client, password="wrong password guess")
    async with owner.connect() as conn:
        locked = await conn.scalar(
            text(
                "SELECT count(*) FROM audit_log WHERE entity_table = 'security'"
                " AND entity_id = :u AND action = 'LOCKED_OUT'"
            ),
            {"u": str(user)},
        )
    assert locked == 1
