-- migrate:up transaction:false
CREATE UNIQUE INDEX CONCURRENTLY incident_agencies_invitation_uq
  ON public.incident_agencies (invitation_id);

-- migrate:down
-- Forward only.
