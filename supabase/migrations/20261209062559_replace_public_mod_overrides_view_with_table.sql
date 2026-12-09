DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname = 'public_mod_overrides'
      AND c.relkind = 'v'
  ) THEN
    EXECUTE 'DROP VIEW public.public_mod_overrides';
  END IF;
END;
$$;
CREATE TABLE IF NOT EXISTS public.public_mod_overrides (
  slug text PRIMARY KEY,
  hidden boolean NOT NULL DEFAULT false,
  featured boolean NOT NULL DEFAULT false,
  name text,
  tagline text,
  description text,
  version text,
  size text,
  updated_date text,
  youtube_id text,
  features jsonb,
  changelog jsonb,
  downloads_boost integer NOT NULL DEFAULT 0,
  likes_boost integer NOT NULL DEFAULT 0,
  rating numeric,
  rating_count integer,
  downloads_absolute integer,
  likes_absolute integer,
  real_downloads integer NOT NULL DEFAULT 0,
  seed_rating_points numeric,
  seed_rating_count integer,
  seed_review_likes integer,
  has_download boolean NOT NULL DEFAULT false,
  follow_enc text
);
ALTER TABLE public.public_mod_overrides ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS public_read_public_mod_overrides ON public.public_mod_overrides;
CREATE POLICY public_read_public_mod_overrides
  ON public.public_mod_overrides FOR SELECT TO anon, authenticated USING (true);
REVOKE ALL ON TABLE public.public_mod_overrides FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.public_mod_overrides TO anon, authenticated;

CREATE SCHEMA IF NOT EXISTS secure_internal AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA secure_internal FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION secure_internal.sync_public_mod_overrides()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.public_mod_overrides WHERE slug = OLD.slug;
    RETURN OLD;
  END IF;

  INSERT INTO public.public_mod_overrides (
    slug, hidden, featured, name, tagline, description, version, size,
    updated_date, youtube_id, features, changelog, downloads_boost,
    likes_boost, rating, rating_count, downloads_absolute, likes_absolute,
    real_downloads, seed_rating_points, seed_rating_count, seed_review_likes,
    has_download, follow_enc
  ) VALUES (
    NEW.slug, NEW.hidden, NEW.featured, NEW.name, NEW.tagline, NEW.description,
    NEW.version, NEW.size, NEW.updated_date, NEW.youtube_id, NEW.features,
    NEW.changelog, NEW.downloads_boost, NEW.likes_boost, NEW.rating,
    NEW.rating_count, NEW.downloads_absolute, NEW.likes_absolute,
    NEW.real_downloads, NEW.seed_rating_points, NEW.seed_rating_count,
    NEW.seed_review_likes,
    (NULLIF(NEW.mega_enc, '') IS NOT NULL OR NULLIF(NEW.download_url, '') IS NOT NULL),
    NEW.follow_enc
  )
  ON CONFLICT (slug) DO UPDATE SET
    hidden = EXCLUDED.hidden,
    featured = EXCLUDED.featured,
    name = EXCLUDED.name,
    tagline = EXCLUDED.tagline,
    description = EXCLUDED.description,
    version = EXCLUDED.version,
    size = EXCLUDED.size,
    updated_date = EXCLUDED.updated_date,
    youtube_id = EXCLUDED.youtube_id,
    features = EXCLUDED.features,
    changelog = EXCLUDED.changelog,
    downloads_boost = EXCLUDED.downloads_boost,
    likes_boost = EXCLUDED.likes_boost,
    rating = EXCLUDED.rating,
    rating_count = EXCLUDED.rating_count,
    downloads_absolute = EXCLUDED.downloads_absolute,
    likes_absolute = EXCLUDED.likes_absolute,
    real_downloads = EXCLUDED.real_downloads,
    seed_rating_points = EXCLUDED.seed_rating_points,
    seed_rating_count = EXCLUDED.seed_rating_count,
    seed_review_likes = EXCLUDED.seed_review_likes,
    has_download = EXCLUDED.has_download,
    follow_enc = EXCLUDED.follow_enc;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION secure_internal.sync_public_mod_overrides() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS mod_overrides_sync_public ON public.mod_overrides;
CREATE TRIGGER mod_overrides_sync_public
  AFTER INSERT OR UPDATE OR DELETE ON public.mod_overrides
  FOR EACH ROW EXECUTE FUNCTION secure_internal.sync_public_mod_overrides();

INSERT INTO public.public_mod_overrides (
  slug, hidden, featured, name, tagline, description, version, size,
  updated_date, youtube_id, features, changelog, downloads_boost,
  likes_boost, rating, rating_count, downloads_absolute, likes_absolute,
  real_downloads, seed_rating_points, seed_rating_count, seed_review_likes,
  has_download, follow_enc
)
SELECT
  slug, hidden, featured, name, tagline, description, version, size,
  updated_date, youtube_id, features, changelog, downloads_boost,
  likes_boost, rating, rating_count, downloads_absolute, likes_absolute,
  real_downloads, seed_rating_points, seed_rating_count, seed_review_likes,
  (NULLIF(mega_enc, '') IS NOT NULL OR NULLIF(download_url, '') IS NOT NULL),
  follow_enc
FROM public.mod_overrides
ON CONFLICT (slug) DO UPDATE SET
  hidden = EXCLUDED.hidden, featured = EXCLUDED.featured, name = EXCLUDED.name,
  tagline = EXCLUDED.tagline, description = EXCLUDED.description, version = EXCLUDED.version,
  size = EXCLUDED.size, updated_date = EXCLUDED.updated_date, youtube_id = EXCLUDED.youtube_id,
  features = EXCLUDED.features, changelog = EXCLUDED.changelog,
  downloads_boost = EXCLUDED.downloads_boost, likes_boost = EXCLUDED.likes_boost,
  rating = EXCLUDED.rating, rating_count = EXCLUDED.rating_count,
  downloads_absolute = EXCLUDED.downloads_absolute, likes_absolute = EXCLUDED.likes_absolute,
  real_downloads = EXCLUDED.real_downloads, seed_rating_points = EXCLUDED.seed_rating_points,
  seed_rating_count = EXCLUDED.seed_rating_count, seed_review_likes = EXCLUDED.seed_review_likes,
  has_download = EXCLUDED.has_download, follow_enc = EXCLUDED.follow_enc;

NOTIFY pgrst, 'reload schema';
