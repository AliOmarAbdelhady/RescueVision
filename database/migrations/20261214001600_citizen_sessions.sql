-- migrate:up
-- MIG-05 (OD-13). Existing citizens only. OD-09 registration remains owner-only.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.citizen_otp_challenges (
  id uuid PRIMARY KEY,
  phone text NOT NULL CHECK (phone ~ '^\+[1-9][0-9]{6,14}$'),
  code_hmac bytea NOT NULL CHECK (octet_length(code_hmac)=32),
  requester_ip inet NOT NULL,
  attempts bigint NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '5 minutes',
  consumed_at timestamptz,
  CHECK (expires_at>created_at AND expires_at<=created_at+interval '5 minutes')
);
CREATE INDEX citizen_otp_phone_idx ON platform.citizen_otp_challenges(phone,created_at);
CREATE INDEX citizen_otp_ip_idx ON platform.citizen_otp_challenges(requester_ip,created_at);
CREATE TABLE platform.citizen_sessions (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  citizen_id uuid NOT NULL REFERENCES public.citizens(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now()+interval '24 hours',
  revoked_at timestamptz,
  last_seen_at timestamptz,
  CHECK (expires_at>created_at AND expires_at<=created_at+interval '24 hours')
);
CREATE INDEX citizen_sessions_owner_idx ON platform.citizen_sessions(citizen_id);
ALTER TABLE platform.citizen_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.citizen_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON platform.citizen_otp_challenges,platform.citizen_sessions FROM PUBLIC;
GRANT SELECT(id,citizen_id,expires_at,revoked_at),UPDATE(revoked_at)
  ON platform.citizen_sessions TO rescuevision_citizen;
CREATE POLICY citizen_sessions_own ON platform.citizen_sessions FOR SELECT TO rescuevision_citizen
  USING (citizen_id=(SELECT app.current_citizen_id()));
CREATE POLICY citizen_sessions_logout ON platform.citizen_sessions FOR UPDATE TO rescuevision_citizen
  USING (citizen_id=(SELECT app.current_citizen_id()) AND revoked_at IS NULL)
  WITH CHECK (citizen_id=(SELECT app.current_citizen_id()) AND revoked_at IS NOT NULL);

CREATE FUNCTION platform.issue_citizen_otp(p_id uuid,p_phone text,p_ip inet,p_hash bytea)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path=platform,public,pg_temp AS $$
BEGIN
  IF p_ip IS NULL OR masklen(p_ip)<>(CASE WHEN family(p_ip)=4 THEN 32 ELSE 128 END) THEN
    RETURN false;
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(host(p_ip),601));
  PERFORM pg_advisory_xact_lock(hashtextextended(p_phone,602));
  IF (SELECT count(*) FROM citizen_otp_challenges WHERE phone=p_phone
      AND created_at>now()-interval '15 minutes')>=3
    OR (SELECT count(*) FROM citizen_otp_challenges WHERE requester_ip=p_ip
      AND created_at>now()-interval '1 hour')>=10 THEN RETURN false; END IF;
  UPDATE citizen_otp_challenges SET consumed_at=now() WHERE phone=p_phone
    AND consumed_at IS NULL AND expires_at>now();
  INSERT INTO citizen_otp_challenges(id,phone,requester_ip,code_hmac)
    VALUES(p_id,p_phone,p_ip,p_hash);
  RETURN true;
END $$;

CREATE FUNCTION platform.verify_citizen_otp(p_id uuid,p_phone text,p_hash bytea,p_session_hash text)
RETURNS TABLE(outcome text,session_id uuid,valid_until timestamptz)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=platform,public,pg_temp AS $$
DECLARE challenge citizen_otp_challenges%ROWTYPE; actor uuid; blocked boolean;
        pad bytea:=public.gen_random_bytes(32);
BEGIN
  outcome:='invalid';
  SELECT * INTO challenge FROM citizen_otp_challenges WHERE id=p_id FOR UPDATE;
  IF NOT FOUND OR challenge.consumed_at IS NOT NULL OR challenge.attempts>=5
    OR challenge.expires_at<=clock_timestamp() THEN RETURN NEXT; RETURN; END IF;
  -- The attempt commits even for a wrong code. A fresh blind makes the bytea
  -- comparison independent of matching prefixes of the submitted verifier.
  UPDATE citizen_otp_challenges SET attempts=attempts+1 WHERE id=p_id;
  IF p_phone IS DISTINCT FROM challenge.phone OR p_hash IS NULL OR octet_length(p_hash)<>32
    OR sha256(pad||p_hash)<>sha256(pad||challenge.code_hmac) THEN RETURN NEXT; RETURN; END IF;
  UPDATE citizen_otp_challenges SET consumed_at=now() WHERE id=p_id;
  -- No unauthenticated directory lookup or creation. Only after successful proof.
  SELECT c.id,c.is_blocked INTO actor,blocked FROM public.citizens c
    WHERE c.phone=challenge.phone FOR UPDATE;
  IF NOT FOUND THEN outcome:='registration_required'; RETURN NEXT; RETURN; END IF;
  IF blocked THEN outcome:='blocked'; RETURN NEXT; RETURN; END IF;
  INSERT INTO citizen_sessions(citizen_id,token_hash) VALUES(actor,p_session_hash)
    RETURNING id,expires_at INTO session_id,valid_until;
  outcome:='ok';
  RETURN NEXT;
END $$;

CREATE FUNCTION platform.resolve_citizen_session(p_id uuid,p_hash text)
RETURNS uuid LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=platform,public,pg_temp AS $$
  UPDATE citizen_sessions s SET last_seen_at=now() FROM public.citizens c
  WHERE s.id=p_id AND s.token_hash=p_hash AND s.citizen_id=c.id AND NOT c.is_blocked
    AND s.expires_at>now() AND s.revoked_at IS NULL RETURNING s.citizen_id
$$;

REVOKE EXECUTE ON FUNCTION platform.issue_citizen_otp(uuid,text,inet,bytea),
  platform.verify_citizen_otp(uuid,text,bytea,text),
  platform.resolve_citizen_session(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.issue_citizen_otp(uuid,text,inet,bytea),
  platform.verify_citizen_otp(uuid,text,bytea,text),
  platform.resolve_citizen_session(uuid,text) TO rescuevision_citizen;

-- migrate:down
-- Forward only.
