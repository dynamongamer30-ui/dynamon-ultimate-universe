-- Restrict the token redemption wrapper to authenticated callers and keep
-- its SECURITY DEFINER implementation helper private. New PostgreSQL
-- functions default to EXECUTE for PUBLIC unless explicitly revoked.
REVOKE ALL ON FUNCTION public.redeem_secure_handoff(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.redeem_secure_handoff_internal(text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.redeem_secure_handoff(text, text, text)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
