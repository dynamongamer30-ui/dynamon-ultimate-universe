CREATE OR REPLACE VIEW public.public_mod_overrides
WITH (security_barrier = true)
AS
SELECT
  slug,
  hidden,
  featured,
  name,
  tagline,
  description,
  version,
  size,
  updated_date,
  youtube_id,
  features,
  changelog,
  downloads_boost,
  likes_boost,
  rating,
  rating_count,
  downloads_absolute,
  likes_absolute,
  real_downloads,
  seed_rating_points,
  seed_rating_count,
  seed_review_likes,
  (NULLIF(mega_enc, '') IS NOT NULL OR NULLIF(download_url, '') IS NOT NULL) AS has_download,
  follow_enc
FROM public.mod_overrides;

REVOKE ALL ON public.public_mod_overrides FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.public_mod_overrides TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
