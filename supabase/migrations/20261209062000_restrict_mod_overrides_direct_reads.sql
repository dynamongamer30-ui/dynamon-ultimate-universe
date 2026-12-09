-- Public pages use public_mod_overrides, which omits download_url and mega_enc.
-- The base table is readable only by the authenticated owner; SECURITY DEFINER
-- handoff routines continue to read it as their trusted owner.
ALTER TABLE public.mod_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_mod_overrides ON public.mod_overrides;
DROP POLICY IF EXISTS mod_overrides_owner_select ON public.mod_overrides;
CREATE POLICY mod_overrides_owner_select
  ON public.mod_overrides
  FOR SELECT
  TO authenticated
  USING ((SELECT public.dg_is_owner()));
REVOKE SELECT ON TABLE public.mod_overrides FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.mod_overrides TO authenticated;
NOTIFY pgrst, 'reload schema';
