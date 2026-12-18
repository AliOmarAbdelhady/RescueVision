"""Encrypted, account-bound TOTP and one-use recovery proofs."""

import secrets
import time
from dataclasses import dataclass, field
from typing import Literal
from uuid import UUID

import pyotp
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from sqlalchemy.ext.asyncio import AsyncSession

from rescuevision_api.core import tokens
from rescuevision_api.core.auth import AuthServices, ClientKind, Principal
from rescuevision_api.core.errors import ConflictError, ForbiddenError, UnauthenticatedError
from rescuevision_api.identity import repository as repo
from rescuevision_api.identity.repository import mfa as db


@dataclass(frozen=True, slots=True)
class Challenge:
    challenge_token: str = field(repr=False)


@dataclass(frozen=True, slots=True, repr=False)
class Proof:
    challenge_token: str
    code: str
    kind: Literal["TOTP", "RECOVERY"]

    @property
    def client(self) -> ClientKind:
        return "WEB" if self.challenge_token.startswith("W") else "MOBILE"


def _cipher(services: AuthServices) -> AESGCM:
    return AESGCM(bytes.fromhex(services.tokens.hash("RescueVision/MFA/seed-encryption/v1")))


def _step(
    services: AuthServices, user: UUID, ciphertext: bytes, code: str
) -> int | Literal["fixed"] | None:
    try:
        secret = (
            _cipher(services).decrypt(ciphertext[:12], ciphertext[12:], user.bytes).decode("ascii")
        )
    except (InvalidTag, UnicodeError, ValueError):
        return None
    fixed = services.dev_fixed_mfa_code
    if fixed is not None and secrets.compare_digest(fixed.get_secret_value(), code):
        return "fixed"
    totp = pyotp.TOTP(secret)
    current = int(time.time()) // totp.interval
    return next(
        (
            step
            for step in (current, current - 1, current + 1)
            if secrets.compare_digest(totp.generate_otp(step), code)
        ),
        None,
    )


def _recovery(services: AuthServices, user: UUID, code: str) -> str:
    return services.tokens.hash(f"RescueVision/MFA/recovery/{user}/{code}")


async def enroll(services: AuthServices, actor: Principal) -> str:
    secret = pyotp.random_base32()
    nonce = secrets.token_bytes(12)
    sealed = nonce + _cipher(services).encrypt(nonce, secret.encode(), actor.user_id.bytes)
    async with services.db.as_user(actor.user_id) as session:
        if await db.setup(session, actor.session_id, sealed) is None:
            raise ConflictError("mfa_setup_unavailable")
    return pyotp.TOTP(secret).provisioning_uri(name=actor.email, issuer_name="RescueVision")


async def confirm(services: AuthServices, actor: Principal, code: str) -> list[str]:
    async with services.db.as_user(actor.user_id) as session:
        seed = await db.setup(session, actor.session_id, None)
        if seed is None:
            raise ConflictError("mfa_setup_unavailable")
        step = _step(services, actor.user_id, seed, code)
        if step == "fixed":
            # Initialize the enrollment watermark before the current authenticator step.
            step = int(time.time()) // 30 - 1
        if step is not None:
            codes = [secrets.token_hex(8) for _ in range(10)]
            hashes = [_recovery(services, actor.user_id, c) for c in codes]
            if await db.enable(session, actor.session_id, step, hashes):
                await repo.write_security_audit(session, "MFA_ENABLED", actor.user_id, None)
                return codes
        await repo.write_security_audit(session, "MFA_FAILED", actor.user_id, None)
    raise ConflictError("mfa_code_invalid")


async def challenge(
    session: AsyncSession, services: AuthServices, user: UUID, kind: ClientKind
) -> Challenge | None:
    if not await db.enabled(session, user):
        return None
    if (await repo.login_state(session, user)).locked_until:
        raise ForbiddenError("account_locked")
    secret = tokens.new_secret()
    marker = kind[0]
    identifier = await repo.issue_action_token(
        session, user, "MFA_CHALLENGE", services.tokens.hash(marker + secret)
    )
    return Challenge(marker + tokens.compose(identifier, secret))


async def verify(session: AsyncSession, services: AuthServices, proof: Proof) -> UUID | None:
    presented = tokens.parse(proof.challenge_token[1:])
    if presented is None or proof.challenge_token[0] not in ("W", "M"):
        raise UnauthenticatedError("invalid_token")
    digest = services.tokens.hash(proof.challenge_token[0] + presented.secret)
    data = await db.consume(session, presented.row_id, digest)
    if not data:
        return None
    user, seed = data
    step = _step(services, user, seed, proof.code) if proof.kind == "TOTP" else None
    if step == "fixed":
        # consume already spent this password challenge. Leave real TOTP and recovery
        # state untouched, including on another fresh challenge in the same interval.
        return user
    recovery = _recovery(services, user, proof.code) if proof.kind == "RECOVERY" else None
    if await db.advance(session, presented.row_id, digest, step, recovery):
        return user
    failed = await repo.record_login_result(session, user, ok=False)
    await repo.write_security_audit(session, "MFA_FAILED", user, None)
    if failed.just_locked:
        await repo.write_security_audit(session, "LOCKED_OUT", user, None)
    return None
