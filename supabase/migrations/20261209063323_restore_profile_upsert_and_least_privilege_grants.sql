REVOKE ALL PRIVILEGES ON TABLE public.profiles
  FROM PUBLIC, anon, authenticated;

-- Profile creation and editing use a narrow self-service field set. The
-- previous table-level INSERT grant allowed clients to name internal fields,
-- and the missing UPDATE(id, username) column grants broke PostgREST upserts.
REVOKE INSERT (avatar_url, created_at, custom_avatar_url, display_name, gender, id, is_owner, last_active, updated_at, username)
  ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE UPDATE (avatar_url, custom_avatar_url, display_name, gender, last_active, updated_at)
  ON TABLE public.profiles FROM PUBLIC, anon;

GRANT SELECT (id, username, display_name, gender, avatar_url, is_owner, created_at, custom_avatar_url)
  ON TABLE public.profiles TO anon, authenticated;
GRANT INSERT (id, username, display_name, gender, avatar_url)
  ON TABLE public.profiles TO authenticated;
GRANT UPDATE (id, username, display_name, gender, avatar_url, custom_avatar_url)
  ON TABLE public.profiles TO authenticated;

-- Keep internal activity and ownership fields server-managed.
REVOKE INSERT (created_at, custom_avatar_url, is_owner, last_active, updated_at)
  ON TABLE public.profiles FROM authenticated;
REVOKE UPDATE (last_active, updated_at, is_owner)
  ON TABLE public.profiles FROM authenticated;

NOTIFY pgrst, 'reload schema';
