-- migrate:up
-- MIG-04 (roadmap step 1.4): staff sign-in security
-- (docs/backend-plan/07-security-and-rate-limits.md, "Sign-in and sessions").
-- Sign-in happens before any identity is set, so every write it needs goes
-- through a narrow SECURITY DEFINER function granted to the staff API only.
-- Token hashes are lowercase hex of a peppered SHA-256 (64 characters); the API
-- never stores or logs a token itself. Times come from the database clock.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

------------------------------------------------------------------------------
-- Sessions: web (cookie, sliding 30-minute idle window, 12-hour absolute) and
-- mobile (15-minute access token, rotating refresh token, 24-hour refresh
-- window, a family never older than 7 days). Tokens are `<session id>.<secret>`.
--
-- A new table rather than new columns on platform.staff_sessions: a web session
-- has no refresh token, but user_sessions.refresh_token_hash is NOT NULL, and
-- relaxing it on a live table is the kind of change Squawk refuses (D1). The
-- report's user_sessions is superseded by this table; dropping it is a later
-- contract migration that needs the owner (it changes the 56-table count).
------------------------------------------------------------------------------
CREATE TABLE platform.staff_sessions (
  id                 uuid        PRIMARY KEY DEFAULT uuidv7(),
  user_id            uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  client_kind        text        NOT NULL,
  family_id          uuid        NOT NULL,
  access_token_hash  text        NOT NULL,
  refresh_token_hash text,
  device_info        text,
  created_at         timestamptz NOT NULL DEFAULT now(),
  access_expires_at  timestamptz NOT NULL,
  idle_expires_at    timestamptz,
  expires_at         timestamptz NOT NULL,
  -- Fixed when the family starts and copied on every rotation, so deleting old
  -- rows can never extend it: 12 hours for web, 7 days for mobile.
  family_expires_at  timestamptz NOT NULL,
  last_seen_at       timestamptz NOT NULL DEFAULT now(),
  revoked_at         timestamptz,
  replaced_by        uuid        REFERENCES platform.staff_sessions (id) ON DELETE SET NULL,
  CONSTRAINT staff_sessions_client_kind CHECK (client_kind IN ('WEB', 'MOBILE')),
  CONSTRAINT staff_sessions_token_hashes
    CHECK (access_token_hash ~ '^[0-9a-f]{64}$'
           AND (refresh_token_hash IS NULL OR refresh_token_hash ~ '^[0-9a-f]{64}$')),
  -- Mobile sessions refresh; web sessions do not, and have an idle window instead.
  CONSTRAINT staff_sessions_kind
    CHECK (CASE client_kind
             WHEN 'MOBILE' THEN refresh_token_hash IS NOT NULL AND idle_expires_at IS NULL
             ELSE refresh_token_hash IS NULL AND idle_expires_at IS NOT NULL
           END),
  CONSTRAINT staff_sessions_expiry
    CHECK (expires_at > created_at AND access_expires_at <= expires_at
           AND expires_at <= family_expires_at
           AND (idle_expires_at IS NULL OR idle_expires_at <= expires_at)),
  CONSTRAINT staff_sessions_device_info CHECK (device_info IS NULL OR length(device_info) <= 200),
  CONSTRAINT staff_sessions_refresh_unique UNIQUE (refresh_token_hash)
);
CREATE INDEX staff_sessions_user_active_idx ON platform.staff_sessions (user_id) WHERE revoked_at IS NULL;
CREATE INDEX staff_sessions_family_idx ON platform.staff_sessions (family_id);
CREATE INDEX staff_sessions_replaced_by_idx ON platform.staff_sessions (replaced_by);
ALTER TABLE platform.staff_sessions ENABLE ROW LEVEL SECURITY;
-- Sessions are created, rotated and revoked only through the functions below.
-- The API may list the signed-in user's own sessions, never a token hash.
GRANT SELECT (id, user_id, client_kind, family_id, device_info, created_at, access_expires_at,
              idle_expires_at, expires_at, family_expires_at, last_seen_at, revoked_at, replaced_by)
  ON platform.staff_sessions TO rescuevision_app;
CREATE POLICY staff_sessions_own ON platform.staff_sessions FOR SELECT TO rescuevision_app
  USING (user_id = (SELECT app.current_user_id()));

------------------------------------------------------------------------------
-- Per-user sign-in state, readable only through functions.
------------------------------------------------------------------------------
CREATE TABLE platform.user_security (
  user_id              uuid        PRIMARY KEY REFERENCES public.users (id) ON DELETE CASCADE,
  failed_logins        bigint      NOT NULL DEFAULT 0,
  last_failed_at       timestamptz,
  locked_until         timestamptz,
  -- MFA (step 10.1, OD-19): the secret is encrypted by the API; recovery codes hashed.
  mfa_secret_enc       bytea,
  mfa_enabled_at       timestamptz,
  mfa_last_step        bigint,
  recovery_code_hashes text[],
  CONSTRAINT user_security_failed_logins CHECK (failed_logins >= 0),
  CONSTRAINT user_security_mfa CHECK (mfa_enabled_at IS NULL OR mfa_secret_enc IS NOT NULL)
);
ALTER TABLE platform.user_security ENABLE ROW LEVEL SECURITY;

-- Single-use tokens sent by e-mail (invitation, password reset) or held between
-- the password and the MFA code. Format `<id>.<secret>`; only the hash is kept.
CREATE TABLE platform.user_action_tokens (
  id          uuid        PRIMARY KEY DEFAULT uuidv7(),
  user_id     uuid        NOT NULL REFERENCES public.users (id) ON DELETE CASCADE,
  purpose     text        NOT NULL,
  token_hash  text        NOT NULL,
  created_by  uuid        REFERENCES public.users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT user_action_tokens_purpose CHECK (purpose IN ('INVITE', 'PASSWORD_RESET', 'MFA_CHALLENGE')),
  CONSTRAINT user_action_tokens_hash CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  CONSTRAINT user_action_tokens_expiry CHECK (expires_at > created_at),
  CONSTRAINT user_action_tokens_consumed CHECK (consumed_at IS NULL OR consumed_at >= created_at)
);
CREATE INDEX user_action_tokens_user_idx ON platform.user_action_tokens (user_id, purpose)
  WHERE consumed_at IS NULL;
CREATE INDEX user_action_tokens_created_by_idx ON platform.user_action_tokens (created_by);
ALTER TABLE platform.user_action_tokens ENABLE ROW LEVEL SECURITY;
-- No grants on either table: only the functions below (the owner) touch them.

------------------------------------------------------------------------------
-- Helpers (no grants)
------------------------------------------------------------------------------
CREATE FUNCTION platform.is_token_hash(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p ~ '^[0-9a-f]{64}$', false);
$$;

CREATE FUNCTION platform.is_active_user(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = platform, public, pg_temp AS $$
  SELECT EXISTS (SELECT 1 FROM public.users u
                 WHERE u.id = p_user AND u.status = 'ACTIVE' AND u.deleted_at IS NULL);
$$;

-- Every change to a user's sessions or sign-in state takes this lock first,
-- until the end of the transaction. Without it, a refresh committing while a
-- revocation runs could leave a new session the revocation never saw.
-- Lock order, always: the user's row, then the session lock, then session rows.
-- The row lock comes first so that a transaction which updates the user (for
-- example a suspension) and then revokes the sessions takes the locks in the
-- same order as a sign-in, which updates the user after locking: no deadlock
-- whichever of the two the caller does first. A caller that changes the
-- user's row already holds the row lock, so taking it again here is free.
CREATE FUNCTION platform.lock_user_sessions(p_user uuid) RETURNS void
LANGUAGE sql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
  SELECT 1 FROM public.users AS u WHERE u.id = p_user FOR NO KEY UPDATE;
  SELECT pg_advisory_xact_lock(hashtextextended('rescuevision.staff_sessions:' || p_user::text, 0));
$$;

------------------------------------------------------------------------------
-- Security audit: sign-in events happen before an identity is set, so the API
-- writes them through this function. The action comes from a fixed list.
------------------------------------------------------------------------------
CREATE FUNCTION platform.write_security_audit(p_action text, p_user uuid, p_detail jsonb)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('LOGIN_SUCCEEDED', 'LOGIN_FAILED', 'LOCKED_OUT', 'LOGGED_OUT',
                      'SESSIONS_REVOKED', 'REFRESH_REUSED', 'PASSWORD_RESET_REQUESTED',
                      'PASSWORD_RESET', 'INVITATION_SENT', 'INVITATION_ACCEPTED',
                      'MFA_ENABLED', 'MFA_DISABLED', 'MFA_FAILED', 'PERMISSION_DENIED') THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = format('unknown security action %s', p_action);
  END IF;
  IF p_detail IS NOT NULL
     AND (jsonb_typeof(p_detail) <> 'object' OR octet_length(p_detail::text) > 4096) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'security audit detail must be a small object';
  END IF;
  INSERT INTO public.audit_log (actor_user_id, action, entity_table, entity_id, after, ip)
  VALUES (coalesce(app.current_user_id(), p_user), p_action, 'security', p_user::text,
          p_detail, inet_client_addr());
END $$;

------------------------------------------------------------------------------
-- Lockout: progressive delay is computed by the API from failed_logins. Ten
-- failures with no gap of an hour between them lock the account for 15
-- minutes. While locked, nothing moves: more failures do not extend the lock,
-- and a correct password does not lift it.
------------------------------------------------------------------------------
CREATE FUNCTION platform.login_state(p_user uuid)
RETURNS TABLE (failed_logins bigint, locked_until timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
  -- Failures older than an hour no longer count (record_login_result restarts
  -- the count from them), so the progressive delay forgets them too.
  SELECT CASE WHEN s.last_failed_at >= now() - interval '1 hour' THEN s.failed_logins ELSE 0 END,
         CASE WHEN s.locked_until > now() THEN s.locked_until END
  FROM (SELECT p_user AS user_id) AS k
  LEFT JOIN platform.user_security s ON s.user_id = k.user_id;
$$;

-- just_locked: this call set the lock. It is decided under the user lock, so
-- two failures racing at the tenth attempt report (and audit) one lock.
CREATE FUNCTION platform.record_login_result(p_user uuid, p_ok boolean)
RETURNS TABLE (failed_logins bigint, locked_until timestamptz, just_locked boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_locked timestamptz;
  v_just   boolean := false;
  v_rows   bigint;
BEGIN
  IF p_user IS NULL OR p_ok IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22004', MESSAGE = 'record_login_result: user and result are required';
  END IF;
  PERFORM platform.lock_user_sessions(p_user);
  SELECT l.locked_until INTO v_locked FROM platform.login_state(p_user) AS l;
  IF p_ok THEN
    IF v_locked IS NOT NULL THEN
      RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'record_login_result: the account is locked';
    END IF;
    IF NOT platform.is_active_user(p_user) THEN
      RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'record_login_result: the user is not active';
    END IF;
    INSERT INTO platform.user_security AS s (user_id) VALUES (p_user)
    ON CONFLICT (user_id) DO UPDATE SET failed_logins = 0, locked_until = NULL;
    UPDATE public.users SET last_login_at = now() WHERE id = p_user;
  ELSIF v_locked IS NULL THEN
    INSERT INTO platform.user_security AS s (user_id, failed_logins, last_failed_at)
    VALUES (p_user, 1, now())
    ON CONFLICT (user_id) DO UPDATE
      SET failed_logins = CASE WHEN s.last_failed_at < now() - interval '1 hour' THEN 1
                               ELSE s.failed_logins + 1 END,
          last_failed_at = now();
    UPDATE platform.user_security AS s
       SET locked_until = now() + interval '15 minutes', failed_logins = 0
     WHERE s.user_id = p_user AND s.failed_logins >= 10;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    v_just := v_rows > 0;
  END IF;
  RETURN QUERY SELECT l.failed_logins, l.locked_until, v_just FROM platform.login_state(p_user) AS l;
END $$;

------------------------------------------------------------------------------
-- Sessions
------------------------------------------------------------------------------
CREATE FUNCTION platform.create_session(
  p_user         uuid,
  p_client_kind  text,
  p_access_hash  text,
  p_refresh_hash text,
  p_device_info  text
) RETURNS TABLE (session_id uuid, access_expires_at timestamptz, idle_expires_at timestamptz,
                 expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_id uuid := uuidv7();
BEGIN
  -- IS NOT TRUE, not NOT: a NULL argument must be refused, never fall through.
  IF (p_client_kind IN ('WEB', 'MOBILE')
      AND platform.is_token_hash(p_access_hash)
      AND CASE p_client_kind WHEN 'WEB' THEN p_refresh_hash IS NULL
                             ELSE platform.is_token_hash(p_refresh_hash) END
      AND coalesce(length(p_device_info) <= 200, true)) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'create_session: invalid arguments';
  END IF;
  -- Lock first: a suspension committing meanwhile is then seen by the check.
  PERFORM platform.lock_user_sessions(p_user);
  IF NOT platform.is_active_user(p_user) THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'create_session: the user is not active';
  END IF;
  IF (SELECT l.locked_until FROM platform.login_state(p_user) AS l) IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '28000', MESSAGE = 'create_session: the account is locked';
  END IF;

  IF p_client_kind = 'WEB' THEN
    INSERT INTO platform.staff_sessions AS s
      (id, user_id, client_kind, access_token_hash, refresh_token_hash, device_info,
       expires_at, family_expires_at, access_expires_at, idle_expires_at, family_id, last_seen_at)
    VALUES (v_id, p_user, 'WEB', p_access_hash, NULL, p_device_info,
            now() + interval '12 hours', now() + interval '12 hours', now() + interval '12 hours',
            now() + interval '30 minutes', v_id, now());
  ELSE
    INSERT INTO platform.staff_sessions AS s
      (id, user_id, client_kind, access_token_hash, refresh_token_hash, device_info,
       expires_at, family_expires_at, access_expires_at, idle_expires_at, family_id, last_seen_at)
    VALUES (v_id, p_user, 'MOBILE', p_access_hash, p_refresh_hash, p_device_info,
            now() + interval '24 hours', now() + interval '7 days', now() + interval '15 minutes',
            NULL, v_id, now());
  END IF;
  RETURN QUERY SELECT s.id, s.access_expires_at, s.idle_expires_at, s.expires_at
               FROM platform.staff_sessions AS s WHERE s.id = v_id;
END $$;

-- The user behind a presented access token, or no row. A web session's idle
-- window slides on every use (NFR-SC-04), so it is exactly 30 minutes after
-- the last request; a mobile session records its last use at most once a minute.
-- Like every session change it takes the user's lock before writing, so lock
-- order is always user lock, then rows (no deadlock with a revocation). The
-- API calls it in its own short transaction, before the request's unit of
-- work, so the lock is held for milliseconds.
CREATE FUNCTION platform.resolve_session(p_session uuid, p_access_hash text)
RETURNS TABLE (user_id uuid, client_kind text, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  s platform.staff_sessions%ROWTYPE;
BEGIN
  SELECT * INTO s FROM platform.staff_sessions AS us
  WHERE us.id = p_session AND us.access_token_hash = p_access_hash
    AND us.revoked_at IS NULL
    AND us.access_expires_at > now() AND us.expires_at > now()
    AND (us.client_kind = 'MOBILE' OR us.idle_expires_at > now());
  IF NOT FOUND OR NOT platform.is_active_user(s.user_id) THEN
    RETURN;
  END IF;
  IF s.client_kind = 'WEB' OR s.last_seen_at < now() - interval '1 minute' THEN
    PERFORM platform.lock_user_sessions(s.user_id);
    -- The lock may have waited for a revocation or a suspension: check again
    -- with what has committed since, and write only to a row still valid.
    IF NOT platform.is_active_user(s.user_id) THEN
      RETURN;
    END IF;
    UPDATE platform.staff_sessions AS us
       SET last_seen_at = now(),
           idle_expires_at = CASE WHEN us.client_kind = 'WEB'
                                  THEN least(now() + interval '30 minutes', us.expires_at) END
     WHERE us.id = s.id AND us.revoked_at IS NULL
       AND us.access_expires_at > now() AND us.expires_at > now()
       AND (us.client_kind = 'MOBILE' OR us.idle_expires_at > now());
    IF NOT FOUND THEN
      RETURN;
    END IF;
  END IF;
  RETURN QUERY SELECT s.user_id, s.client_kind, s.expires_at;
END $$;

-- Mobile refresh: a new access and refresh token in the same family. Presenting
-- a refresh token that was already rotated is reuse (a copy was stolen): the
-- whole family is revoked and `reused` is true. Any other failure: no row.
CREATE FUNCTION platform.rotate_session(
  p_session          uuid,
  p_refresh_hash     text,
  p_new_access_hash  text,
  p_new_refresh_hash text
) RETURNS TABLE (session_id uuid, access_expires_at timestamptz, expires_at timestamptz,
                 reused boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  s platform.staff_sessions%ROWTYPE;
  v_user uuid;
  v_id uuid := uuidv7();
BEGIN
  IF (platform.is_token_hash(p_new_access_hash) AND platform.is_token_hash(p_new_refresh_hash)) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'rotate_session: invalid arguments';
  END IF;
  SELECT us.user_id INTO v_user FROM platform.staff_sessions AS us
  WHERE us.id = p_session AND us.client_kind = 'MOBILE' AND us.refresh_token_hash = p_refresh_hash;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  -- Serialise with every other rotation, revocation and reset of this user,
  -- then read the row again: a rotation that committed meanwhile is now seen.
  PERFORM platform.lock_user_sessions(v_user);
  SELECT * INTO s FROM platform.staff_sessions AS us
  WHERE us.id = p_session AND us.client_kind = 'MOBILE' AND us.refresh_token_hash = p_refresh_hash
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF s.replaced_by IS NOT NULL THEN
    UPDATE platform.staff_sessions AS us SET revoked_at = coalesce(us.revoked_at, now())
     WHERE us.family_id = s.family_id;
    PERFORM platform.write_security_audit('REFRESH_REUSED', s.user_id,
                                          jsonb_build_object('family_id', s.family_id));
    RETURN QUERY SELECT NULL::uuid, NULL::timestamptz, NULL::timestamptz, true;
    RETURN;
  END IF;
  IF s.revoked_at IS NOT NULL OR s.expires_at <= now() OR s.family_expires_at <= now()
     OR NOT platform.is_active_user(s.user_id) THEN
    RETURN;
  END IF;

  -- The refresh window slides with use, but never past the family's end.
  INSERT INTO platform.staff_sessions AS us
    (id, user_id, client_kind, access_token_hash, refresh_token_hash, device_info,
     expires_at, family_expires_at, access_expires_at, idle_expires_at, family_id, last_seen_at)
  VALUES (v_id, s.user_id, 'MOBILE', p_new_access_hash, p_new_refresh_hash, s.device_info,
          least(now() + interval '24 hours', s.family_expires_at), s.family_expires_at,
          least(now() + interval '15 minutes', s.family_expires_at),
          NULL, s.family_id, now());
  UPDATE platform.staff_sessions AS us SET revoked_at = now(), replaced_by = v_id WHERE us.id = s.id;
  RETURN QUERY SELECT us.id, us.access_expires_at, us.expires_at, false
               FROM platform.staff_sessions AS us WHERE us.id = v_id;
END $$;

-- Sign-out: only the signed-in user may end one of their own sessions. It
-- ends the session's whole family, so signing a phone out during a refresh in
-- flight also ends the session that refresh created.
CREATE FUNCTION platform.revoke_session(p_session uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid := app.current_user_id();
  v_family uuid;
BEGIN
  IF v_user IS NULL THEN
    RETURN false;
  END IF;
  PERFORM platform.lock_user_sessions(v_user);
  SELECT us.family_id INTO v_family FROM platform.staff_sessions AS us
   WHERE us.id = p_session AND us.user_id = v_user;
  UPDATE platform.staff_sessions AS us SET revoked_at = now()
   WHERE us.family_id = v_family AND us.user_id = v_user AND us.revoked_at IS NULL;
  RETURN FOUND;
END $$;

-- Every session of a user: the user themself, an agency admin of the user's
-- agency, or the platform admin (suspension, password change, "sign out
-- everywhere"). Refused for anyone else.
CREATE FUNCTION platform.revoke_user_sessions(p_user uuid) RETURNS bigint
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_count bigint;
  v_target_agency uuid;
  v_target_role text;
BEGIN
  SELECT u.agency_id, u.role_code INTO v_target_agency, v_target_role
  FROM public.users AS u WHERE u.id = p_user;
  -- IS NOT TRUE, not NOT: with no active caller the comparisons are NULL, and
  -- NULL must mean "refused".
  IF (p_user = app.current_user_id()
      OR app.is_platform_admin()
      OR (app.has_permission('user.manage') AND v_target_agency = app.current_agency_id()
          AND v_target_role <> 'PLATFORM_ADMIN')) IS NOT TRUE THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'revoke_user_sessions: not allowed';
  END IF;
  PERFORM platform.lock_user_sessions(p_user);
  UPDATE platform.staff_sessions AS us SET revoked_at = now()
   WHERE us.user_id = p_user AND us.revoked_at IS NULL;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;

------------------------------------------------------------------------------
-- Invitations and password resets
------------------------------------------------------------------------------
-- An invitation is issued by someone who manages the user (identity set); a
-- password reset or an MFA challenge is requested before any identity exists.
-- A new token replaces the user's unused ones for the same purpose.
CREATE FUNCTION platform.issue_action_token(p_user uuid, p_purpose text, p_token_hash text)
RETURNS TABLE (token_id uuid, expires_at timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  u public.users%ROWTYPE;
  v_ttl interval;
BEGIN
  IF NOT platform.is_token_hash(p_token_hash) OR p_purpose IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'issue_action_token: invalid arguments';
  END IF;
  SELECT * INTO u FROM public.users AS x WHERE x.id = p_user AND x.deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'issue_action_token: unknown user';
  END IF;
  CASE p_purpose
    WHEN 'INVITE' THEN
      IF u.status <> 'INVITED'
         OR (app.is_platform_admin()
             OR (app.has_permission('user.manage') AND u.agency_id = app.current_agency_id()
                 AND u.role_code <> 'PLATFORM_ADMIN')) IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'issue_action_token: not allowed to invite this user';
      END IF;
      v_ttl := interval '72 hours';
    WHEN 'PASSWORD_RESET' THEN
      IF u.status <> 'ACTIVE' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'issue_action_token: the user is not active';
      END IF;
      v_ttl := interval '30 minutes';
    WHEN 'MFA_CHALLENGE' THEN
      IF u.status <> 'ACTIVE' THEN
        RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'issue_action_token: the user is not active';
      END IF;
      v_ttl := interval '5 minutes';
    ELSE
      RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'issue_action_token: unknown purpose';
  END CASE;

  DELETE FROM platform.user_action_tokens AS t
   WHERE t.user_id = p_user AND t.purpose = p_purpose AND t.consumed_at IS NULL;
  RETURN QUERY
    INSERT INTO platform.user_action_tokens AS t (user_id, purpose, token_hash, created_by, expires_at)
    VALUES (p_user, p_purpose, p_token_hash, app.current_user_id(), now() + v_ttl)
    RETURNING t.id, t.expires_at;
END $$;

-- Consumes a valid token once and returns its user, or NULL (unknown, wrong
-- secret, wrong purpose, used or expired: the caller cannot tell which).
CREATE FUNCTION platform.consume_action_token(p_token uuid, p_token_hash text, p_purpose text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid;
BEGIN
  UPDATE platform.user_action_tokens AS t SET consumed_at = now()
   WHERE t.id = p_token AND t.token_hash = p_token_hash AND t.purpose = p_purpose
     AND t.consumed_at IS NULL AND t.expires_at > now()
  RETURNING t.user_id INTO v_user;
  RETURN v_user;
END $$;

CREATE FUNCTION platform.is_password_hash(p text) RETURNS boolean
LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(p LIKE '$argon2id$%' AND length(p) BETWEEN 60 AND 512, false);
$$;

-- The invited user sets a password and the account becomes ACTIVE. Called
-- before any identity is set (the invited user cannot sign in yet); with one
-- set, the users column guard would judge the change as that user's.
CREATE FUNCTION platform.accept_invitation(p_token uuid, p_token_hash text, p_password_hash text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid;
BEGIN
  IF nullif(current_setting('app.user_id', true), '') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'accept_invitation: sign out first';
  END IF;
  IF NOT platform.is_password_hash(p_password_hash) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'accept_invitation: not an Argon2id hash';
  END IF;
  v_user := platform.consume_action_token(p_token, p_token_hash, 'INVITE');
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE public.users AS u SET password_hash = p_password_hash, status = 'ACTIVE'
   WHERE u.id = v_user AND u.status = 'INVITED' AND u.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  RETURN v_user;
END $$;

-- A reset sets the new password, clears the lockout and ends every session.
CREATE FUNCTION platform.reset_password(p_token uuid, p_token_hash text, p_password_hash text)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  v_user uuid;
BEGIN
  IF NOT platform.is_password_hash(p_password_hash) THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'reset_password: not an Argon2id hash';
  END IF;
  v_user := platform.consume_action_token(p_token, p_token_hash, 'PASSWORD_RESET');
  IF v_user IS NULL THEN
    RETURN NULL;
  END IF;
  -- Lock first: a suspension committing meanwhile is then seen by the check.
  PERFORM platform.lock_user_sessions(v_user);
  IF NOT platform.is_active_user(v_user) THEN
    RETURN NULL;
  END IF;
  UPDATE public.users AS u SET password_hash = p_password_hash WHERE u.id = v_user;
  UPDATE platform.user_security AS s SET failed_logins = 0, locked_until = NULL WHERE s.user_id = v_user;
  UPDATE platform.staff_sessions AS us SET revoked_at = now()
   WHERE us.user_id = v_user AND us.revoked_at IS NULL;
  UPDATE platform.user_action_tokens AS t SET consumed_at = now()
   WHERE t.user_id = v_user AND t.consumed_at IS NULL;
  RETURN v_user;
END $$;

------------------------------------------------------------------------------
-- Grants: every function above to the staff API only. The helpers stay
-- private (the default privilege from 20261214000100 already keeps PUBLIC out).
------------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION
  platform.write_security_audit(text, uuid, jsonb),
  platform.login_state(uuid),
  platform.record_login_result(uuid, boolean),
  platform.create_session(uuid, text, text, text, text),
  platform.resolve_session(uuid, text),
  platform.rotate_session(uuid, text, text, text),
  platform.revoke_session(uuid),
  platform.revoke_user_sessions(uuid),
  platform.issue_action_token(uuid, text, text),
  platform.accept_invitation(uuid, text, text),
  platform.reset_password(uuid, text, text)
TO rescuevision_app;

-- migrate:down
-- Forward-only (rule D1): a mistake is fixed by a new migration, never by rolling back.
