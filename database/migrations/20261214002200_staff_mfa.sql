-- migrate:up
-- MIG-25. Only encrypted seeds and keyed recovery digests reach PostgreSQL.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

ALTER TABLE platform.user_security
  ADD COLUMN mfa_pending_session uuid,
  ADD COLUMN mfa_pending_until timestamptz;

CREATE FUNCTION platform.mfa_enabled(p_user uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
BEGIN
  -- Serialize the password-to-challenge decision with concurrent enrollment.
  PERFORM platform.lock_user_sessions(p_user);
  RETURN EXISTS (SELECT FROM platform.user_security
                  WHERE user_id=p_user AND mfa_enabled_at IS NOT NULL);
END $$;

CREATE FUNCTION platform.mfa_setup(p_session uuid, p_seed bytea) RETURNS bytea
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE
  actor uuid := app.current_user_id();
  result bytea;
BEGIN
  IF actor IS NULL THEN RETURN NULL; END IF;
  PERFORM platform.lock_user_sessions(actor);
  IF NOT EXISTS (SELECT FROM platform.staff_sessions
                  WHERE id=p_session AND user_id=actor AND revoked_at IS NULL
                    AND access_expires_at>now() AND expires_at>now()) THEN RETURN NULL; END IF;
  IF p_seed IS NOT NULL THEN
    IF octet_length(p_seed) NOT BETWEEN 48 AND 256 THEN RETURN NULL; END IF;
    INSERT INTO platform.user_security AS s
      (user_id,mfa_secret_enc,mfa_pending_session,mfa_pending_until)
    VALUES (actor,p_seed,p_session,now()+interval '5 minutes')
    ON CONFLICT (user_id) DO UPDATE SET mfa_secret_enc=excluded.mfa_secret_enc,
      mfa_pending_session=p_session,mfa_pending_until=excluded.mfa_pending_until
      WHERE s.mfa_enabled_at IS NULL;
  END IF;
  SELECT mfa_secret_enc INTO result FROM platform.user_security
   WHERE user_id=actor AND mfa_enabled_at IS NULL AND mfa_pending_session=p_session
     AND mfa_pending_until>now();
  RETURN result;
END $$;

CREATE FUNCTION platform.mfa_enable(p_session uuid,p_step bigint,p_codes text[]) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE actor uuid := app.current_user_id();
BEGIN
  IF platform.mfa_setup(p_session,NULL) IS NULL OR p_step IS NULL
    OR abs(p_step-extract(epoch FROM now())/30)>2 OR cardinality(p_codes) IS DISTINCT FROM 10
    OR EXISTS (SELECT FROM unnest(p_codes) c WHERE NOT platform.is_token_hash(c))
    OR (SELECT count(DISTINCT c) FROM unnest(p_codes) c)<>10 THEN RETURN false; END IF;
  UPDATE platform.user_security SET mfa_enabled_at=now(),mfa_last_step=p_step,
         recovery_code_hashes=p_codes,mfa_pending_session=NULL,mfa_pending_until=NULL
   WHERE user_id=actor AND mfa_enabled_at IS NULL;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE platform.staff_sessions SET revoked_at=now()
   WHERE user_id=actor AND id<>p_session AND revoked_at IS NULL;
  RETURN true;
END $$;

-- A challenge is spent on the first submission, including an incorrect code.
CREATE FUNCTION platform.mfa_open(p_id uuid,p_hash text)
RETURNS TABLE (actor uuid, seed bytea)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = platform, public, pg_temp AS $$
DECLARE target uuid;
BEGIN
  SELECT user_id INTO target FROM platform.user_action_tokens
   WHERE id=p_id AND purpose='MFA_CHALLENGE' AND token_hash=p_hash
     AND consumed_at IS NULL AND expires_at>now();
  IF target IS NULL THEN RETURN; END IF;
  PERFORM platform.lock_user_sessions(target);
  IF platform.consume_action_token(p_id,p_hash,'MFA_CHALLENGE') IS DISTINCT FROM target
     OR NOT platform.is_active_user(target) THEN RETURN; END IF;
  RETURN QUERY SELECT s.user_id,s.mfa_secret_enc FROM platform.user_security s
   WHERE s.user_id=target AND s.mfa_enabled_at IS NOT NULL
     AND (s.locked_until IS NULL OR s.locked_until<=now());
END $$;

CREATE FUNCTION platform.mfa_advance(p_id uuid,p_hash text,p_step bigint,p_code text)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = platform, public, pg_temp AS $$
DECLARE target uuid;
BEGIN
  SELECT user_id INTO target FROM platform.user_action_tokens
   WHERE id=p_id AND purpose='MFA_CHALLENGE' AND token_hash=p_hash
     AND consumed_at=now() AND expires_at>now() AND xmin=pg_current_xact_id()::xid;
  IF target IS NULL OR (p_step IS NULL)=(p_code IS NULL) THEN RETURN false; END IF;
  UPDATE platform.user_security SET mfa_last_step=coalesce(p_step,mfa_last_step),
         recovery_code_hashes=array_remove(recovery_code_hashes,p_code)
   WHERE user_id=target AND mfa_enabled_at IS NOT NULL
     AND ((p_step>mfa_last_step AND abs(p_step-extract(epoch FROM now())/30)<=2)
          OR p_code=ANY(recovery_code_hashes));
  IF NOT FOUND THEN RETURN false; END IF;
  DELETE FROM platform.user_action_tokens WHERE id=p_id;
  RETURN true;
END $$;

GRANT EXECUTE ON FUNCTION platform.mfa_enabled(uuid), platform.mfa_setup(uuid,bytea),
  platform.mfa_enable(uuid,bigint,text[]), platform.mfa_open(uuid,text),
  platform.mfa_advance(uuid,text,bigint,text) TO rescuevision_app;

-- migrate:down
-- Forward only.
