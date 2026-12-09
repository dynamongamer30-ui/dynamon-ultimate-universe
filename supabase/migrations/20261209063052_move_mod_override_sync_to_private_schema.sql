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
    slug, hidden, featured, name, tagline, description, version, size, updated_date,
    youtube_id, features, changelog, downloads_boost, likes_boost, rating, rating_count,
    downloads_absolute, likes_absolute, real_downloads, seed_rating_points,
    seed_rating_count, seed_review_likes, has_download, follow_enc
  ) VALUES (
    NEW.slug, NEW.hidden, NEW.featured, NEW.name, NEW.tagline, NEW.description, NEW.version,
    NEW.size, NEW.updated_date, NEW.youtube_id, NEW.features, NEW.changelog,
    NEW.downloads_boost, NEW.likes_boost, NEW.rating, NEW.rating_count,
    NEW.downloads_absolute, NEW.likes_absolute, NEW.real_downloads,
    NEW.seed_rating_points, NEW.seed_rating_count, NEW.seed_review_likes,
    (NULLIF(NEW.mega_enc, '') IS NOT NULL OR NULLIF(NEW.download_url, '') IS NOT NULL),
    NEW.follow_enc
  )
  ON CONFLICT (slug) DO UPDATE SET
    hidden=EXCLUDED.hidden, featured=EXCLUDED.featured, name=EXCLUDED.name,
    tagline=EXCLUDED.tagline, description=EXCLUDED.description, version=EXCLUDED.version,
    size=EXCLUDED.size, updated_date=EXCLUDED.updated_date, youtube_id=EXCLUDED.youtube_id,
    features=EXCLUDED.features, changelog=EXCLUDED.changelog,
    downloads_boost=EXCLUDED.downloads_boost, likes_boost=EXCLUDED.likes_boost,
    rating=EXCLUDED.rating, rating_count=EXCLUDED.rating_count,
    downloads_absolute=EXCLUDED.downloads_absolute, likes_absolute=EXCLUDED.likes_absolute,
    real_downloads=EXCLUDED.real_downloads, seed_rating_points=EXCLUDED.seed_rating_points,
    seed_rating_count=EXCLUDED.seed_rating_count, seed_review_likes=EXCLUDED.seed_review_likes,
    has_download=EXCLUDED.has_download, follow_enc=EXCLUDED.follow_enc;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION secure_internal.sync_public_mod_overrides() FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS mod_overrides_sync_public ON public.mod_overrides;
CREATE TRIGGER mod_overrides_sync_public
  AFTER INSERT OR UPDATE OR DELETE ON public.mod_overrides
  FOR EACH ROW EXECUTE FUNCTION secure_internal.sync_public_mod_overrides();
DROP FUNCTION IF EXISTS public.sync_public_mod_overrides();
NOTIFY pgrst, 'reload schema';
