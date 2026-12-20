import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { mods as baseMods, type Mod } from "@/lib/mods";
import brandEmblem from "@/assets/brand/dynamon-gamer-emblem.png";

export type SiteBranding = {
  logoUrl: string;
  faviconUrl: string;
  previewImageUrl: string;
  siteName: string;
  siteTagline: string;
  heroEyebrow: string;
  heroTitle: string;
  heroHighlight: string;
  heroSubtitle: string;
  primaryCta: string;
  secondaryCta: string;
  activeTrainers: string;
  avgRating: string;
};

export type Announcement = {
  enabled: boolean;
  message: string;
  href: string;
  tone: "info" | "success" | "warning";
};

export type Socials = {
  whatsapp: string;
  youtube: string;
  instagram: string;
  telegram: string;
};

export type ModOverride = {
  slug: string;
  hidden: boolean;
  featured: boolean;
  name: string | null;
  tagline: string | null;
  description: string | null;
  version: string | null;
  size: string | null;
  updated_date: string | null;
  youtube_id: string | null;
  features: string[] | null;
  changelog: Mod["changelog"] | null;
  downloads_boost: number;
  likes_boost: number;
  rating: number | null;
  rating_count: number | null;
  seed_rating_points: number | null;
  seed_rating_count: number | null;
  seed_review_likes: number | null;
  downloads_absolute: number | null;
  likes_absolute: number | null;
  real_downloads: number;
  /** Public availability flag; never expose the underlying download destination. */
  has_download: boolean;
  /** Public follow-step destination; users need it to complete the gate. */
  follow_enc: string | null;
};

export type OwnerModOverride = Omit<ModOverride, "has_download"> & {
  download_url: string | null;
  mega_enc: string | null;
};

export const DEFAULT_BRANDING: SiteBranding = {
  logoUrl: brandEmblem,
  faviconUrl: brandEmblem,
  previewImageUrl: "/dynamon-gamer-avatar.png",
  siteName: "Dynamon Universe",
  siteTagline: "Premium Dynamons World mod APK hub",
  heroEyebrow: "Only Dynamons World mods",
  heroTitle: "The premium",
  heroHighlight: "Dynamons World",
  heroSubtitle:
    "Hand-picked, lovingly crafted fan-made builds. Clean injections, real community ratings, and weekly drops — no clutter, no other games. Just Dynamons.",
  primaryCta: "Browse the mods",
  secondaryCta: "What is this?",
  activeTrainers: "20K+",
  avgRating: "4.9",
};

export const DEFAULT_ANNOUNCEMENT: Announcement = {
  enabled: false,
  message: "",
  href: "",
  tone: "info",
};

export const DEFAULT_SOCIALS: Socials = {
  whatsapp: "https://whatsapp.com/channel/0029VbBdAcZ05MUmgk8cQP05",
  youtube: "https://youtube.com/@dynamongamer07",
  instagram: "https://www.instagram.com/stoicist_zayen",
  telegram: "https://t.me/dynamonsworld07",
};

type RawSettings = {
  savedSettings: Record<string, unknown>;
  websiteAppearance: unknown;
  branding: SiteBranding;
  announcement: Announcement;
  socials: Socials;
  overrides: Record<string, ModOverride>;
  featuredSlug: string | null;
  realLikes: Record<string, number>;
  realRatings: Record<string, { sum: number; count: number }>;
};

type Ctx = {
  savedSettings: Record<string, unknown>;
  websiteAppearance: unknown;
  loading: boolean;
  error: string | null;
  branding: SiteBranding;
  announcement: Announcement;
  socials: Socials;
  overrides: Record<string, ModOverride>;
  mods: Mod[]; // merged + visible
  allMods: Mod[]; // merged including hidden
  refresh: (background?: boolean) => Promise<void>;
  featuredSlug: string | null;
};

const C = createContext<Ctx>({
  savedSettings: {},
  websiteAppearance: undefined,
  loading: true,
  error: null,
  branding: DEFAULT_BRANDING,
  announcement: DEFAULT_ANNOUNCEMENT,
  socials: DEFAULT_SOCIALS,
  overrides: {},
  mods: baseMods,
  allMods: baseMods,
  refresh: async () => {},
  featuredSlug: null,
});

function applyOverride(
  mod: Mod,
  o: ModOverride | undefined,
  realLikes: number,
  realRatingSum: number,
  realRatingCount: number,
): Mod {
  if (!o) {
    // No admin override row at all — still fold in real likes/ratings.
    const combinedRating = realRatingCount > 0 ? realRatingSum / realRatingCount : mod.baseRating;
    return {
      ...mod,
      baseLikes: Math.max(0, mod.baseLikes + realLikes),
      baseRating: combinedRating,
      ratingCount: realRatingCount,
    };
  }

  // Downloads = the owner's "set to" seed (or the mod's built-in default)
  // + REAL completed downloads (mod_overrides.real_downloads, incremented
  // server-side by redeem_secure_session on every genuine unlock).
  const downloadsSeed = o.downloads_absolute != null ? o.downloads_absolute : mod.downloads;
  const downloads = Math.max(0, downloadsSeed + (o.real_downloads || 0));

  // Likes = the owner's "set to" seed + REAL per-user likes from mod_likes.
  // Set it to 1000, then every genuine like a user gives adds 1 on top.
  const likesSeed = o.likes_absolute != null ? o.likes_absolute : mod.baseLikes;
  const baseLikes = Math.max(0, likesSeed + realLikes);

  // Rating = weighted blend of the owner's seed (points/count) and real
  // reviews. Set seed to 1000 points / 200 votes (avg 5.0), then every real
  // review adds its stars to the points and 1 to the count — the seed never
  // gets dropped or overwritten, it just keeps getting diluted by real data.
  const seedPoints =
    o.seed_rating_points ?? (o.rating != null ? o.rating * 200 : mod.baseRating * 200);
  const seedCount = o.seed_rating_count ?? 200;
  const totalPoints = seedPoints + realRatingSum;
  const totalCount = seedCount + realRatingCount;
  const combinedRating = totalCount > 0 ? totalPoints / totalCount : mod.baseRating;
  const combinedCount = totalCount;

  return {
    ...mod,
    name: o.name || mod.name,
    tagline: o.tagline || mod.tagline,
    description: o.description || mod.description,
    version: o.version || mod.version,
    size: o.size || mod.size,
    updated: o.updated_date || mod.updated,
    youtubeId: o.youtube_id ?? mod.youtubeId,
    features: o.features && o.features.length ? o.features : mod.features,
    changelog: o.changelog && o.changelog.length ? o.changelog : mod.changelog,
    downloads,
    baseLikes,
    baseRating: combinedRating,
    ratingCount: combinedCount,
  };
}

const SITE_SETTINGS_QUERY_KEY = ["site-settings-bundle"] as const;

async function fetchSiteSettingsBundle(): Promise<RawSettings> {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 10_000);
  try {
    const [
      { data: settings, error: settingsError },
      { data: ov, error: overridesError },
      { data: stats, error: statsError },
    ] = await Promise.all([
      supabase.from("site_settings").select("key, value").abortSignal(controller.signal),
      supabase.from("public_mod_overrides").select("*").abortSignal(controller.signal),
      supabase
        .rpc("get_public_mod_stats", { p_slugs: baseMods.map((mod) => mod.slug) }, { get: true })
        .abortSignal(controller.signal),
    ]);
    if (settingsError || overridesError) throw settingsError || overridesError;

    const map = new Map<string, unknown>();
    (settings ?? []).forEach((r: { key: string; value: unknown }) => map.set(r.key, r.value));

    const overrideMap: Record<string, ModOverride> = {};
    (ov ?? []).forEach((r) => {
      overrideMap[r.slug as string] = r as unknown as ModOverride;
    });

    const realLikes: Record<string, number> = {};
    const realRatings: Record<string, { sum: number; count: number }> = {};
    // Public activity totals must not block configuration or reset known counts on failure.
    if (!statsError && stats) {
      for (const row of stats ?? []) {
        realLikes[row.mod_slug] = row.like_count;
        realRatings[row.mod_slug] = { sum: row.rating_sum, count: row.rating_count };
      }
    }

    const f = map.get("featured") as { slug?: string } | undefined;

    return {
      savedSettings: Object.fromEntries(map),
      websiteAppearance: map.get("website_appearance"),
      branding: {
        ...DEFAULT_BRANDING,
        ...(map.get("branding") as Partial<SiteBranding> | undefined),
      },
      announcement: {
        ...DEFAULT_ANNOUNCEMENT,
        ...(map.get("announcement") as Partial<Announcement> | undefined),
      },
      socials: { ...DEFAULT_SOCIALS, ...(map.get("socials") as Partial<Socials> | undefined) },
      overrides: overrideMap,
      featuredSlug: f?.slug ?? null,
      realLikes,
      realRatings,
    };
  } finally {
    clearTimeout(deadline);
  }
}

export function SiteSettingsProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: SITE_SETTINGS_QUERY_KEY,
    queryFn: fetchSiteSettingsBundle,
    // site_settings / mod_overrides / mod stats change rarely (admin edits,
    // not per-request data) — a 5 minute cache removes the repeated
    // site_settings + mod_overrides + get_public_mod_stats calls that were
    // firing on every page load/navigation and driving Supabase Log
    // Ingestion/Log Query usage.
    staleTime: 5 * 60_000,
    gcTime: 15 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });

  useEffect(() => {
    document.documentElement.dataset.siteSettingsReady = String(!query.isLoading);
  }, [query.isLoading]);

  const refresh = async (background = false) => {
    if (background) {
      await queryClient.invalidateQueries({ queryKey: SITE_SETTINGS_QUERY_KEY, refetchType: "active" });
    } else {
      await query.refetch();
    }
  };

  const data = query.data;
  const overrides = data?.overrides ?? {};
  const featuredSlug = data?.featuredSlug ?? null;
  const realLikes = data?.realLikes ?? {};
  const realRatings = data?.realRatings ?? {};

  const { mods, allMods } = useMemo(() => {
    const merged = baseMods.map((m) => {
      const rl = realLikes[m.slug] || 0;
      const rr = realRatings[m.slug] || { sum: 0, count: 0 };
      return applyOverride(m, overrides[m.slug], rl, rr.sum, rr.count);
    });
    // Re-order to put featured first
    const fSlug = featuredSlug;
    const ordered = fSlug
      ? [...merged].sort((a, b) => (a.slug === fSlug ? -1 : b.slug === fSlug ? 1 : 0))
      : merged;
    const visible = ordered.filter((m) => !overrides[m.slug]?.hidden);
    return { mods: visible, allMods: ordered };
  }, [overrides, featuredSlug, realLikes, realRatings]);

  return (
    <C.Provider
      value={{
        savedSettings: data?.savedSettings ?? {},
        loading: query.isLoading,
        error: query.error ? "Could not load site configuration. Please retry before editing." : null,
        branding: data?.branding ?? DEFAULT_BRANDING,
        announcement: data?.announcement ?? DEFAULT_ANNOUNCEMENT,
        socials: data?.socials ?? DEFAULT_SOCIALS,
        overrides,
        mods,
        allMods,
        refresh,
        featuredSlug,
        websiteAppearance: data?.websiteAppearance,
      }}
    >
      {children}
    </C.Provider>
  );
}

export const useSiteSettings = () => useContext(C);
