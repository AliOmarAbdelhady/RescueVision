-- migrate:up
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';
ALTER TYPE public.job_type ADD VALUE 'EMBED' AFTER 'REPORT';
ALTER TYPE public.job_type ADD VALUE 'IMPORT_BUILDINGS' AFTER 'EMBED';
ALTER TYPE public.job_type ADD VALUE 'IMPORT_ROADS' AFTER 'IMPORT_BUILDINGS';
ALTER TYPE public.job_type ADD VALUE 'REGISTER_RASTER' AFTER 'IMPORT_ROADS';

-- migrate:down
-- Forward only.
