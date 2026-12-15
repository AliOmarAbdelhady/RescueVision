-- migrate:up transaction:false
-- MIG-06 and MIG-13. Keep writes available during index creation.
CREATE INDEX CONCURRENTLY assistance_cases_verified_by_idx ON public.assistance_cases (verified_by);

-- migrate:down
-- Forward only.
