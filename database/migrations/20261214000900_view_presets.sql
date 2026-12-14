-- migrate:up
-- MIG-12. Presentation defaults never confer permissions.
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '30s';

CREATE TABLE platform.view_presets (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  agency_type public.agency_type,
  role_code text NOT NULL REFERENCES public.roles(code),
  version bigint NOT NULL DEFAULT 1 CHECK (version > 0),
  layout jsonb NOT NULL,
  CONSTRAINT preset_scope CHECK ((agency_type IS NULL) = (role_code = 'PLATFORM_ADMIN')),
  CONSTRAINT preset_size CHECK (octet_length(layout::text) <= 8192),
  CONSTRAINT preset_layout CHECK (
    jsonb_typeof(layout) = 'object' AND layout ?& ARRAY['accent','widgets','layers','filters']
    AND jsonb_typeof(layout->'accent') = 'string'
    AND layout->>'accent' = lower(coalesce(agency_type::text, 'platform'))
    AND jsonb_typeof(layout->'widgets') = 'array'
    AND jsonb_array_length(layout->'widgets') BETWEEN 1 AND 24
    AND jsonb_typeof(layout->'layers') = 'array'
    AND jsonb_array_length(layout->'layers') <= 24
    AND jsonb_typeof(layout->'filters') = 'object'
  ),
  UNIQUE NULLS NOT DISTINCT (agency_type, role_code)
);
CREATE INDEX view_presets_role_idx ON platform.view_presets(role_code);
ALTER TABLE platform.view_presets ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON platform.view_presets TO rescuevision_app;
CREATE POLICY presets_read ON platform.view_presets FOR SELECT TO rescuevision_app
  USING ((SELECT app.current_user_id()) IS NOT NULL);
CREATE POLICY presets_manage ON platform.view_presets FOR ALL TO rescuevision_app
  USING ((SELECT app.has_permission('agency.manage')))
  WITH CHECK ((SELECT app.has_permission('agency.manage')));

-- The migration may follow an existing role seed or precede a fresh one.
-- The owner invokes the same idempotent insert in either order.
CREATE FUNCTION platform.seed_view_presets() RETURNS void
LANGUAGE sql SECURITY INVOKER SET search_path = platform, public, pg_temp AS $$
  INSERT INTO platform.view_presets(agency_type, role_code, layout)
  SELECT a.kind, r.code, jsonb_build_object(
    'accent', lower(coalesce(a.kind::text,'platform')),
    'widgets', jsonb_build_array(
      jsonb_build_object('key', CASE r.code
        WHEN 'PLATFORM_ADMIN' THEN 'agencies'
        WHEN 'AGENCY_ADMIN' THEN 'teams'
        WHEN 'FIELD_RESPONDER' THEN 'my_missions'
        WHEN 'ANALYST' THEN 'assessments'
        ELSE 'dispatch' END, 'row', 1, 'column', 1),
      jsonb_build_object('key', CASE r.code
        WHEN 'PLATFORM_ADMIN' THEN 'audit_log'
        WHEN 'AGENCY_ADMIN' THEN 'users'
        ELSE 'incident_map' END, 'row', 1, 'column', 2)),
    'layers', CASE a.kind
      WHEN 'EMS' THEN ARRAY['cases','routes']
      WHEN 'FIRE' THEN ARRAY['hazards','roads']
      WHEN 'POLICE' THEN ARRAY['roads','zones']
      WHEN 'GOVERNMENT' THEN ARRAY['zones','damage']
      ELSE ARRAY[]::text[] END,
    'filters', '{}'::jsonb)
  FROM public.roles r
  CROSS JOIN unnest(array_append(enum_range(NULL::public.agency_type),NULL)) a(kind)
  WHERE (r.code = 'PLATFORM_ADMIN') = (a.kind IS NULL)
  ON CONFLICT (agency_type,role_code) DO NOTHING
$$;
REVOKE EXECUTE ON FUNCTION platform.seed_view_presets() FROM PUBLIC;
SELECT platform.seed_view_presets();

-- migrate:down
-- Forward only.
