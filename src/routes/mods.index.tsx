import { SavedSearches } from "@/components/SavedSearches";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Search, SearchX, SlidersHorizontal, TrendingUp, Clock, Heart, Download, Star, Sparkles, X } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { BuildComparison } from "@/components/BuildComparison";
import { ModCard } from "@/components/ModCard";
import { ThemedSelect } from "@/components/ThemedSelect";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { formatCount, elementTheme, mods as catalogMods, type Element } from "@/lib/mods";
import { compareVersions, sortByLatest } from "@/lib/versionSort";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { itemListJsonLd, pageSeoHead } from "@/lib/seo";
import {
  DISCOVERY_ELEMENTS,
  DISCOVERY_BADGES,
  normalizeDiscoverySearch,
  type DiscoverySearch,
  type DiscoverySort,
} from "@/lib/modDiscovery";

export const Route = createFileRoute("/mods/")({
  validateSearch: normalizeDiscoverySearch,
  head: () => {
    const { links, meta } = pageSeoHead({
      path: "/mods",
      title: "All Dynamons World Builds — Compare Features, Versions & Ratings",
      description:
        "Browse Dynamons World builds by element, version, popularity, downloads, and community rating. Compare feature notes and choose the edition that fits your play style.",
    });
    return {
      meta,
      links,
      scripts: [
        itemListJsonLd(
          catalogMods.map((mod) => ({
            name: mod.name,
            path: `/mods/${mod.slug}`,
            image: mod.image,
          })),
        ),
      ],
    };
  },
  component: ModsPage,
});

function ModsPage() {
  const { mods } = useSiteSettings();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const search: DiscoverySearch = Route.useSearch();
  const navigate = Route.useNavigate();
  const compareSlugs = (search.compare?.split(",") ?? []).filter((slug) =>
    mods.some((mod) => mod.slug === slug),
  );
  const compared = compareSlugs.map((slug) => mods.find((mod) => mod.slug === slug)!);
  const setCompareSlugs = (next: string[]) =>
    updateSearch({ compare: next.join(",") || undefined });
  const toggleCompare = (slug: string) =>
    setCompareSlugs(
      compareSlugs.includes(slug)
        ? compareSlugs.filter((s) => s !== slug)
        : compareSlugs.length < 3
          ? [...compareSlugs, slug]
          : compareSlugs,
    );
  const q = search.q ?? "";
  const sort = search.sort ?? "latest";
  const elements = useMemo(
    () => new Set((search.elements?.split(",") ?? []) as Element[]),
    [search.elements],
  );
  const minRating = search.rating ?? 0;
  const version = search.version ?? "all";
  const updateSearch = (patch: DiscoverySearch, replace = false) => {
    void navigate({
      search: (previous: DiscoverySearch) => normalizeDiscoverySearch({ ...previous, ...patch }),
      replace,
      resetScroll: false,
    });
  };
  const setQ = (q: string) => updateSearch({ q }, true);
  const setSort = (sort: DiscoverySort) => updateSearch({ sort });
  const setMinRating = (rating: number) => updateSearch({ rating });
  const setVersion = (version: string) => updateSearch({ version });
  const clearFilters = () =>
    updateSearch({ elements: undefined, rating: undefined, version: undefined });

  const totalDownloads = useMemo(() => mods.reduce((s, m) => s + m.downloads, 0), [mods]);
  const versions = useMemo(
    () => Array.from(new Set(mods.map((m) => m.version))).sort((a, b) => compareVersions(b, a)),
    [mods],
  );

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = mods.filter((m) => {
      if (
        term &&
        !(m.name + " " + m.tagline + " " + m.features.join(" ")).toLowerCase().includes(term)
      )
        return false;
      if (elements.size > 0 && !elements.has(m.element)) return false;
      if (minRating > 0 && m.baseRating < minRating) return false;
      if (version !== "all" && m.version !== version) return false;
      return true;
    });
    if (sort === "latest") return sortByLatest(list);
    return [...list].sort((a, b) => {
      if (sort === "downloads") return b.downloads - a.downloads;
      if (sort === "likes") return b.baseLikes - a.baseLikes;
      if (sort === "newest") return +new Date(b.updated) - +new Date(a.updated);
      return b.downloads * 0.6 + b.baseLikes * 4 - (a.downloads * 0.6 + a.baseLikes * 4);
    });
  }, [mods, q, sort, elements, minRating, version]);

  const sorts: { id: DiscoverySort; label: string; icon: React.ReactNode }[] = [
    { id: "latest", label: "Latest Version", icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: "popular", label: "Most Popular", icon: <TrendingUp className="h-3.5 w-3.5" /> },
    { id: "downloads", label: "Most Downloaded", icon: <Download className="h-3.5 w-3.5" /> },
    { id: "likes", label: "Most Liked", icon: <Heart className="h-3.5 w-3.5" /> },
    { id: "newest", label: "Recently Updated", icon: <Clock className="h-3.5 w-3.5" /> },
  ];

  const toggleElement = (el: Element) => {
    const next = new Set(elements);
    if (next.has(el)) next.delete(el);
    else next.add(el);
    updateSearch({ elements: [...next].join(",") });
  };

  const activeFilters = elements.size + (minRating > 0 ? 1 : 0) + (version !== "all" ? 1 : 0);

  return (
    <PageShell>
      <header aria-labelledby="mods-title" className="route-hero pt-4 sm:pt-8">
        <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink">
          <span className="inline-block h-px w-8 bg-primary" aria-hidden />
          The vault
        </p>
        <h1
          id="mods-title"
          className="mt-4 font-display text-4xl font-black uppercase tracking-tight text-balance sm:text-6xl"
        >
          All Dynamon mods
        </h1>
        <p className="page-copy mt-4 max-w-2xl leading-relaxed text-muted-foreground text-pretty">
          Every build below is fan-made and exclusively for Dynamons World.{" "}
          {formatCount(totalDownloads)}+ downloads across all builds.
        </p>

        <div className="mt-8 grid gap-4">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-primary-ink">
                Discover
              </p>
              <h2 className="mt-1 font-display text-xl font-bold tracking-tight sm:text-2xl">
                Search the vault
              </h2>
            </div>
            <span className="tabular-nums rounded-full border border-border/80 bg-card/70 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              {filtered.length} {filtered.length === 1 ? "build" : "builds"}
            </span>
          </div>
          <div className="group relative rounded-2xl border border-border/80 bg-card/40 p-1.5 shadow-lg shadow-primary/5 transition-colors focus-within:border-primary/45">
            <label htmlFor="mods-search" className="sr-only">
              Search mods, features
            </label>
            <Search
              className="pointer-events-none absolute left-5 top-1/2 z-10 h-[18px] w-[18px] -translate-y-1/2 text-primary-ink"
              aria-hidden="true"
            />
            <input
              id="mods-search"
              name="q"
              maxLength={200}
              type="search"
              autoComplete="off"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search mods, features…"
              aria-describedby="mods-result-status"
              className="control-input h-14 w-full rounded-xl border border-transparent bg-background/70 py-3 pl-12 pr-12 text-sm shadow-inner outline-none transition-[background-color,border-color,box-shadow] placeholder:text-muted-foreground/75 focus:border-primary/35 focus:bg-background focus:ring-2 focus:ring-primary/15"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="Clear mod search"
                className="touch-target absolute right-2 top-1/2 grid -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sort builds">
            {sorts.map((s) => (
              <button
                key={s.id}
                onClick={() => setSort(s.id)}
                aria-pressed={sort === s.id}
                className={`press touch-target inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                  sort === s.id
                    ? "border-primary/60 bg-primary/15 text-primary-ink"
                    : "border-border bg-card/80 text-muted-foreground hover:border-primary/35 hover:text-foreground"
                }`}
              >
                {s.icon} {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Advanced filters */}
        <div
          role="region"
          aria-label="Build filters"
          className="filter-tray edge-light mt-5 space-y-3 rounded-2xl border bg-card/70 p-4 backdrop-blur-md"
        >
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter by element"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
              <Sparkles className="h-3 w-3" /> Element
            </span>
            {DISCOVERY_ELEMENTS.map((el) => {
              const active = elements.has(el);
              const t = elementTheme[el];
              return (
                <button
                  key={el}
                  onClick={() => toggleElement(el)}
                  aria-pressed={active}
                  className={`touch-target rounded-lg border px-3 py-1 text-xs font-bold uppercase tracking-widest transition-colors ${active ? t.chip : "border-border bg-secondary text-muted-foreground hover:text-foreground"}`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
          <div
            className="flex flex-wrap items-center gap-3"
            role="group"
            aria-label="Filter by minimum rating"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
              <Star className="h-3 w-3" /> Min rating
            </span>
            {[0, 4, 4.5, 4.7, 4.9].map((r) => (
              <button
                key={r}
                onClick={() => setMinRating(r)}
                aria-pressed={minRating === r}
                className={`tabular-nums touch-target rounded-lg border px-3 py-1 text-xs font-semibold transition-colors ${minRating === r ? "border-gold/50 bg-gold/15 text-gold" : "border-border bg-secondary text-muted-foreground hover:text-foreground"}`}
              >
                {r === 0 ? "Any" : `${r}+`}
              </button>
            ))}
            <span className="ml-2 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Version
            </span>
            <ThemedSelect
              value={version}
              onValueChange={setVersion}
              ariaLabel="Filter by version"
              contentClassName="max-w-[calc(100vw-2rem)] [&_[role=option]]:break-all"
              className="h-auto w-full min-w-0 max-w-full rounded-md bg-secondary px-3 py-1 text-xs font-semibold sm:w-auto sm:max-w-[18rem]"
              options={[
                { value: "all", label: "All" },
                ...versions.map((v) => ({ value: v, label: `v${v}` })),
                ...(version !== "all" && !versions.includes(version)
                  ? [{ value: version, label: `v${version} (unavailable)` }]
                  : []),
              ]}
            />
            {activeFilters > 0 && (
              <button
                onClick={clearFilters}
                className="touch-target ml-auto rounded-md px-3 py-1 text-xs font-semibold text-destructive hover:bg-destructive/10"
              >
                Clear {activeFilters} filter{activeFilters > 1 ? "s" : ""}
              </button>
            )}
          </div>
        </div>

        {activeFilters > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2" aria-label="Active filters">
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-muted-foreground">
              Active
            </span>
            {[...elements].map((el) => (
              <button
                key={el}
                type="button"
                aria-label={`Remove ${elementTheme[el].label} filter`}
                onClick={() => toggleElement(el)}
                className="touch-target inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-semibold text-primary-ink"
              >
                {elementTheme[el].label}
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            ))}
            {minRating > 0 && (
              <button
                type="button"
                aria-label="Remove minimum rating filter"
                onClick={() => setMinRating(0)}
                className="touch-target inline-flex items-center gap-1 rounded-full border border-[var(--gold)]/35 bg-[var(--gold)]/10 px-3 py-1 text-xs font-semibold text-[var(--gold)]"
              >
                {minRating}+ rating
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
            {version !== "all" && (
              <button
                type="button"
                aria-label="Remove version filter"
                onClick={() => setVersion("all")}
                className="touch-target inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-border bg-secondary px-3 py-1 text-xs font-semibold text-muted-foreground"
              >
                <span className="truncate">v{version}</span>
                <X className="h-3 w-3 shrink-0" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={clearFilters}
              className="touch-target ml-auto inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Reset all
            </button>
          </div>
        )}
      </header>

      <SavedSearches
        search={search}
        open={(preset) =>
          void navigate({ search: normalizeDiscoverySearch(preset), resetScroll: false })
        }
      />
      <div
        id="mods-result-status"
        aria-live="polite"
        className="mt-5 flex flex-wrap items-center gap-3 text-sm text-muted-foreground"
      >
        <span className="tabular-nums">
          {filtered.length} {filtered.length === 1 ? "build" : "builds"} found
          {activeFilters > 0 || q ? " with the current discovery settings" : ""}.
        </span>
        {(activeFilters > 0 || q.trim().length > 0) && (
          <button
            type="button"
            onClick={() => {
              setQ("");
              clearFilters();
            }}
            className="touch-target inline-flex items-center gap-1 rounded-full border border-border/80 bg-card/70 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:text-primary-ink"
          >
            <X className="h-3 w-3" aria-hidden="true" />
            Clear all
          </button>
        )}
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        Choose two or three builds to compare their versions, sizes and listed features.
      </p>
      <BuildComparison builds={compared} remove={toggleCompare} clear={() => setCompareSlugs([])} />

      {filtered.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-border bg-card/30 p-8 text-center sm:p-12">
          <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl border border-border bg-card text-primary-ink">
            <SearchX className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="font-display text-lg font-bold uppercase tracking-tight">No builds found</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Try a different search or clear the active filters.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            {(activeFilters > 0 || q) && (
              <button
                type="button"
                onClick={() =>
                  updateSearch({
                    q: undefined,
                    elements: undefined,
                    rating: undefined,
                    version: undefined,
                  })
                }
                className="touch-target inline-flex items-center justify-center rounded-xl border border-primary/45 bg-primary/15 px-4 py-2 text-sm font-semibold text-primary-ink hover:bg-primary/25"
              >
                Reset discovery
              </button>
            )}
            <Link
              to="/rewards"
              className="touch-target inline-flex items-center justify-center rounded-xl border border-border bg-card px-4 py-2 text-sm font-semibold text-muted-foreground hover:border-primary/40 hover:text-foreground"
            >
              Visit Daily Rewards
            </Link>
          </div>
        </div>
      ) : (
        <section
          aria-labelledby="mods-grid-title"
          className="mods-grid mt-6 grid gap-6 sm:mt-8 sm:grid-cols-2 xl:grid-cols-3"
        >
          <h2 id="mods-grid-title" className="sr-only">
            Available Dynamon builds
          </h2>
          {filtered.map((m, i) => (
            <ModCard
              key={m.slug}
              mod={m}
              index={i}
              featured={i === 0}
              badge={DISCOVERY_BADGES[sort]}
              headingLevel="h2"
              comparison={{
                selected: compareSlugs.includes(m.slug),
                disabled: compareSlugs.length >= 3 && !compareSlugs.includes(m.slug),
                toggle: () => toggleCompare(m.slug),
              }}
            />
          ))}
        </section>
      )}

      {/* One-Handed Floating Filter Pill (Mobile <768px) */}
      <div className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-border bg-card/95 p-1.5 shadow-[var(--material-l3-shadow)] backdrop-blur-xl md:hidden">
        <button
          type="button"
          onClick={() => setMobileFilterOpen(true)}
          className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-sm"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Filters</span>
          {activeFilters > 0 && (
            <span className="tabular-nums rounded-full bg-background/25 px-1.5 py-0.5 text-[10px]">
              {activeFilters}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => document.getElementById("mods-search")?.focus()}
          aria-label="Jump to search"
          className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Search</span>
        </button>
      </div>

      {/* Swipe-Down Mobile Filter BottomSheet */}
      <BottomSheet
        open={mobileFilterOpen}
        onClose={() => setMobileFilterOpen(false)}
        title="Filter & Sort Builds"
        subtitle={`${filtered.length} matching builds`}
      >
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Element
            </p>
            <div className="flex flex-wrap gap-2">
              {DISCOVERY_ELEMENTS.map((el) => {
                const active = elements.has(el);
                const t = elementTheme[el];
                return (
                  <button
                    key={el}
                    type="button"
                    onClick={() => toggleElement(el)}
                    aria-pressed={active}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors ${
                      active
                        ? t.chip
                        : "border-border bg-secondary text-muted-foreground"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Minimum Rating
            </p>
            <div className="flex flex-wrap gap-2">
              {[0, 4, 4.5, 4.7, 4.9].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setMinRating(r)}
                  className={`tabular-nums rounded-xl border px-3.5 py-1.5 text-xs font-semibold ${
                    minRating === r
                      ? "border-primary bg-primary/15 text-primary-ink"
                      : "border-border bg-secondary text-muted-foreground"
                  }`}
                >
                  {r === 0 ? "Any" : `${r}+`}
                </button>
              ))}
            </div>
          </div>
          {activeFilters > 0 && (
            <button
              type="button"
              onClick={() => {
                updateSearch({
                  q: undefined,
                  elements: undefined,
                  rating: undefined,
                  version: undefined,
                });
                setMobileFilterOpen(false);
              }}
              className="w-full rounded-xl border border-border bg-background/60 py-2.5 text-xs font-bold text-foreground"
            >
              Reset all filters
            </button>
          )}
        </div>
      </BottomSheet>
    </PageShell>
  );
}
