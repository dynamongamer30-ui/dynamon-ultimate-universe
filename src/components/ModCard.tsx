import { BuildUpdateIndicator } from "@/hooks/useBuildActivity";
import { useEffect, useRef, useState } from "react";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { Link } from "@tanstack/react-router";
import "./build-experience.css";
import { motion } from "motion/react";

import { Columns3, Download, Heart, Link2, LockOpen, MessageSquare, Star, TrendingUp, X } from "lucide-react";
import type { Mod } from "@/lib/mods";
import { formatCount, elementTheme } from "@/lib/mods";
import { useAuth } from "@/hooks/useAuth";
import { useLikes } from "@/hooks/useLikes";
import { useFavorites } from "@/hooks/useFavorites";
import { useGamification } from "@/hooks/useGamification";
import { FavoriteButton } from "@/components/FavoriteButton";
import { haptic, playClick, playSoft, playHover, playToggle } from "@/lib/sound";
import { toast } from "sonner";
import { useNavigate } from "@tanstack/react-router";

const prefetchedArtwork = new Set<string>();

export function ModCard({
  mod,
  index = 0,
  featured = false,
  badge = "Most popular",
  headingLevel = "h3",
  comparison,
}: {
  mod: Mod;
  index?: number;
  featured?: boolean;
  badge?: string;
  headingLevel?: "h2" | "h3";
  comparison?: { selected: boolean; disabled: boolean; toggle: () => void };
}) {
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const longPressTimer = useRef<number | null>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [swipeDx, setSwipeDx] = useState(0);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const { user } = useAuth();
  const reducedMotion = useReducedMotionPreference();
  const navigate = useNavigate();
  const { award } = useGamification();
  const theme = elementTheme[mod.element];
  const Heading = headingLevel;
  const { has, toggle } = useLikes();
  const { has: isFavorited, toggle: toggleFavorite } = useFavorites();
  const liked = has(mod.slug);
  const favorited = isFavorited(mod.slug);

  useEffect(() => {
    return () => {
      if (longPressTimer.current !== null) window.clearTimeout(longPressTimer.current);
    };
  }, []);

  const prefetchArtwork = () => {
    if (typeof window === "undefined" || prefetchedArtwork.has(mod.image)) return;
    prefetchedArtwork.add(mod.image);
    const img = new Image();
    img.src = mod.image;
  };

  // mod.baseLikes / mod.downloads already come from useSiteSettings fully
  // merged (owner seed + real DB counts) — no local/fake math needed here.
  const totalLikes = mod.baseLikes;
  const totalDownloads = mod.downloads;

  const handleCardPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (swipeStart.current && e.pointerType === "touch") {
      const dx = e.clientX - swipeStart.current.x;
      const dy = e.clientY - swipeStart.current.y;
      if (Math.abs(dy) > 18 || Math.abs(dx) > 14) {
        if (longPressTimer.current !== null) {
          window.clearTimeout(longPressTimer.current);
          longPressTimer.current = null;
        }
      }
      if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 10) {
        setSwipeDx(Math.max(-96, Math.min(96, dx)));
      }
    }
    if (reducedMotion || e.pointerType === "touch") return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const tiltY = ((px - 0.5) * 10).toFixed(2);
    const tiltX = ((0.5 - py) * 10).toFixed(2);
    el.style.setProperty("--tilt-x", `${tiltX}deg`);
    el.style.setProperty("--tilt-y", `${tiltY}deg`);
    el.style.setProperty("--lift-y", "-4px");
    el.style.setProperty("--glint-x", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--glint-y", `${(py * 100).toFixed(1)}%`);
  };

  const handleCardPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "touch") return;
    swipeStart.current = { x: e.clientX, y: e.clientY };
    longPressTimer.current = window.setTimeout(() => {
      haptic(15);
      playSoft();
      setQuickMenuOpen(true);
      swipeStart.current = null;
      setSwipeDx(0);
    }, 520);
  };

  const handleCardPointerUp = async () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    if (swipeDx > 64) {
      haptic(12);
      playToggle(!favorited);
      if (!user) {
        navigate({ to: "/auth" });
      } else {
        await toggleFavorite(mod.slug);
        toast.success(favorited ? "Removed from favorites" : "Saved to favorites");
      }
    } else if (swipeDx < -64 && comparison && (!comparison.disabled || comparison.selected)) {
      haptic(12);
      playToggle(!comparison.selected);
      comparison.toggle();
      toast.success(comparison.selected ? "Removed from compare" : "Added to compare");
    }
    swipeStart.current = null;
    setSwipeDx(0);
  };

  const handleCardPointerLeave = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
    swipeStart.current = null;
    setSwipeDx(0);
    const el = cardRef.current;
    if (!el) return;
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--lift-y", "0px");
  };

  const toggleLike = async () => {
    if (!user) {
      navigate({ to: "/auth" });
      return;
    }
    playSoft();
    const added = await toggle(mod.slug);
    if (added) await award(2, "Liked a mod", "mod_like", mod.slug);
  };

  const handleGet = (e: React.MouseEvent) => {
    // Just navigate to the detail page — that's where the real gated
    // download flow (follow-gate -> secure session -> /unlock) lives.
    // No fake toast/counter here; nothing has actually happened yet.
    if (!user) {
      e.preventDefault();
      navigate({ to: "/auth" });
      return;
    }
    playClick();
  };

  const share = async () => {
    playClick();
    const url = `${window.location.origin}/mods/${mod.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: mod.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success("Link copied");
      }
    } catch {
      /* ignore */
    }
  };

  return (
    <motion.article
      ref={cardRef}
      initial={reducedMotion ? false : { opacity: 0, y: 30 }}
      animate={reducedMotion ? { opacity: 1, y: 0 } : undefined}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-50px" }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { type: "spring", stiffness: 100, damping: 18, delay: index * 0.05 }
      }
      onMouseEnter={() => {
        playHover();
        prefetchArtwork();
      }}
      onFocus={prefetchArtwork}
      onPointerDown={handleCardPointerDown}
      onPointerMove={handleCardPointerMove}
      onPointerUp={handleCardPointerUp}
      onPointerCancel={handleCardPointerLeave}
      onPointerLeave={handleCardPointerLeave}
      onContextMenu={(e) => {
        e.preventDefault();
        setQuickMenuOpen((v) => !v);
      }}
      className={`mod-card mod-card-3d edge-light group relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card/95 hover:border-primary/50 ${
        featured
          ? "border-primary/70 ring-2 ring-primary/65 ring-offset-2 ring-offset-background"
          : "border-border/90"
      }`}
      style={{
        boxShadow: featured ? theme.glow : "var(--shadow-card)",
        transform: swipeDx !== 0 ? `translateX(${swipeDx}px)` : undefined,
      }}
    >
      {/* Swipe gesture visual feedback pills */}
      {swipeDx > 24 && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1.5 rounded-full border border-[var(--success)]/50 bg-card/95 px-3 py-1.5 text-xs font-bold text-[var(--success)] shadow-lg"
        >
          <Heart className="h-3.5 w-3.5 fill-current" />
          <span>{favorited ? "Unfavorite" : "Favorite"}</span>
        </div>
      )}
      {swipeDx < -24 && comparison && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1.5 rounded-full border border-primary/50 bg-card/95 px-3 py-1.5 text-xs font-bold text-primary-ink shadow-lg"
        >
          <Columns3 className="h-3.5 w-3.5" />
          <span>{comparison.selected ? "Remove" : "Compare"}</span>
        </div>
      )}

      {/* Long-press Radial / Quick Action Overlay */}
      {quickMenuOpen && (
        <div
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-2.5 bg-[var(--overlay-scrim)] p-4 backdrop-blur-md"
          onClick={() => setQuickMenuOpen(false)}
        >
          <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary-ink">
            Quick Actions
          </p>
          <div className="grid w-full max-w-[220px] grid-cols-2 gap-2" onClick={(e) => e.stopPropagation()}>
            <Link
              to="/mods/$slug"
              params={{ slug: mod.slug }}
              onClick={() => setQuickMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-primary/50 bg-primary/20 px-3 py-2 text-xs font-semibold text-foreground hover:bg-primary/30"
            >
              <LockOpen className="h-3.5 w-3.5" />
              Unlock
            </Link>
            {comparison && (
              <button
                type="button"
                disabled={comparison.disabled && !comparison.selected}
                onClick={() => {
                  comparison.toggle();
                  setQuickMenuOpen(false);
                }}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card/90 px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/50 disabled:opacity-40"
              >
                <Columns3 className="h-3.5 w-3.5" />
                {comparison.selected ? "Added" : "Compare"}
              </button>
            )}
            <button
              type="button"
              onClick={async () => {
                if (!user) navigate({ to: "/auth" });
                else await toggleFavorite(mod.slug);
                setQuickMenuOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card/90 px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/50"
            >
              <Heart className={`h-3.5 w-3.5 ${favorited ? "fill-current text-[var(--destructive)]" : ""}`} />
              {favorited ? "Saved" : "Favorite"}
            </button>
            <button
              type="button"
              onClick={() => {
                share();
                setQuickMenuOpen(false);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-border bg-card/90 px-3 py-2 text-xs font-semibold text-foreground hover:border-primary/50"
            >
              <Link2 className="h-3.5 w-3.5" />
              Copy Link
            </button>
          </div>
          <button
            type="button"
            onClick={() => setQuickMenuOpen(false)}
            aria-label="Close quick actions"
            className="mt-1 inline-flex items-center gap-1 rounded-full border border-border/80 bg-card/90 px-3 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          >
            <X className="h-3 w-3" /> Close
          </button>
        </div>
      )}

      <div
        className="mod-card-glint pointer-events-none absolute inset-0 z-20 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
        aria-hidden="true"
      />
      {/* Swipe the artwork to open details; download authorization stays in its existing flow. */}
      <Link
        to="/mods/$slug"
        params={{ slug: mod.slug }}
        onMouseDown={playClick}
        className="build-artwork relative block aspect-[16/9] overflow-hidden"
        onPointerDown={(event) => {
          if (event.pointerType === "touch")
            swipeStart.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerCancel={() => {
          swipeStart.current = null;
        }}
        onPointerUp={(event) => {
          const start = swipeStart.current;
          swipeStart.current = null;
          if (!start) return;
          const dx = event.clientX - start.x;
          const dy = event.clientY - start.y;
          if (Math.abs(dx) > 72 && Math.abs(dx) > Math.abs(dy) * 2) {
            event.preventDefault();
            navigate({ to: "/mods/$slug", params: { slug: mod.slug } });
          }
        }}
      >
        <span className="swipe-hint" aria-hidden="true">
          Swipe to explore →
        </span>
        <div
          className="absolute inset-0 z-10 opacity-30 mix-blend-overlay transition-opacity duration-300 group-hover:opacity-55"
          style={{ background: theme.gradient }}
        />
        <img
          src={mod.image}
          alt={mod.name}
          loading="lazy"
          decoding="async"
          width={1024}
          height={1024}
          sizes="(min-width: 640px) 50vw, 100vw"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.06]"
        />
        <div className="absolute inset-0 z-10 bg-[var(--artwork-overlay)]" aria-hidden="true" />

        <div
          className={`mod-card-z-badge absolute left-4 top-4 z-20 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-black uppercase tracking-[0.18em] backdrop-blur-sm ${theme.chip}`}
        >
          {theme.label}
        </div>
        <div className="mod-card-z-badge absolute right-4 top-4 z-20 flex items-center gap-1.5">
          <span className="tabular-nums inline-flex items-center gap-1 rounded-lg border border-border/60 bg-background/80 px-2.5 py-1 text-xs font-bold backdrop-blur-md">
            <Star className="h-3 w-3 fill-gold text-gold" />
            {mod.baseRating.toFixed(1)}
          </span>
          <span className="tabular-nums rounded-lg border border-border/60 bg-background/80 px-2.5 py-1 text-xs font-bold uppercase tracking-wider text-primary-ink backdrop-blur-md">
            v{mod.version}
          </span>
        </div>
        {featured && (
          <div className="mod-card-z-badge absolute bottom-4 left-4 z-20 inline-flex items-center gap-1.5 rounded-lg bg-primary px-2.5 py-1 text-xs font-black uppercase tracking-[0.18em] text-primary-foreground shadow-sm">
            <TrendingUp className="h-3 w-3" /> {badge}
          </div>
        )}
      </Link>

      <div className="relative flex flex-1 flex-col p-5 sm:p-6">
        {comparison && (
          <button
            type="button"
            aria-label={`Compare ${mod.name}`}
            aria-pressed={comparison.selected}
            disabled={comparison.disabled}
            onClick={comparison.toggle}
            className={`compare-select touch-target mb-3 self-start rounded-full border px-3 py-2 text-xs font-semibold ${comparison.selected ? "border-primary bg-primary/10 text-primary-ink" : "border-border text-muted-foreground"}`}
          >
            {comparison.selected ? "Added to comparison ✓" : "Add to comparison"}
          </button>
        )}
        <Link to="/mods/$slug" params={{ slug: mod.slug }} onMouseDown={playClick}>
          <Heading className="font-display text-xl font-extrabold uppercase leading-tight tracking-tight transition-colors hover:text-primary-ink">
            {mod.name}
          </Heading>
        </Link>
        <BuildUpdateIndicator mod={mod} />
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{mod.tagline}</p>

        <div className="mt-4 flex flex-wrap gap-1.5">
          {mod.features.slice(0, 3).map((f) => (
            <span
              key={f}
              className="rounded-md border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground"
            >
              {f}
            </span>
          ))}
        </div>

        <div
          className="mt-4 flex divide-x divide-border rounded-xl border border-border bg-background/50 text-center"
          aria-label="Build signals"
        >
          <Stat label="Downloads" value={formatCount(totalDownloads)} />
          <Stat label="Likes" value={formatCount(totalLikes)} />
          <Stat
            label={mod.ratingCount ? "Reviews" : "Rating"}
            value={mod.ratingCount ? formatCount(mod.ratingCount) : mod.baseRating.toFixed(1)}
          />
        </div>

        <div className="mt-auto grid grid-cols-4 items-center gap-2 pt-5">
          <Link
            to="/mods/$slug"
            params={{ slug: mod.slug }}
            onClick={handleGet}
            className="press touch-target col-span-4 inline-flex min-w-0 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground transition-[filter,box-shadow] hover:brightness-110 hover:shadow-[0_0_30px_-8px_oklch(0.66_0.21_318_/_0.78)] glow-primary"
          >
            <Download className="h-4 w-4 shrink-0" />
            <span className="truncate">{user ? "Download" : "Sign in to download"}</span>
          </Link>
          <button
            onClick={toggleLike}
            aria-label={liked ? "Unlike" : "Like"}
            aria-pressed={liked}
            className={`press touch-target flex shrink-0 items-center justify-center rounded-lg border transition-colors ${liked ? "border-rose-400/50 bg-rose-400/10 text-rose-400" : "border-border bg-secondary text-muted-foreground hover:text-foreground"}`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-rose-400" : ""}`} />
          </button>
          <FavoriteButton slug={mod.slug} />
          <Link
            to="/mods/$slug"
            params={{ slug: mod.slug }}
            hash="comments"
            aria-label="Comments"
            onMouseDown={playClick}
            className="press touch-target flex items-center justify-center rounded-lg border border-border bg-secondary text-muted-foreground transition-colors hover:text-foreground"
          >
            <MessageSquare className="h-4 w-4" />
          </Link>
          <button
            onClick={share}
            aria-label="Share"
            className="press touch-target flex shrink-0 items-center justify-center rounded-lg border border-border bg-secondary text-muted-foreground transition-colors hover:text-foreground"
          >
            <ShareIcon />
          </button>
        </div>
      </div>
    </motion.article>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex-1 px-2 py-2.5">
      <p className="text-sm font-bold">{value}</p>
      <p className="text-xs font-semibold uppercase tracking-[0.15em] text-muted-foreground">
        {label}
      </p>
    </div>
  );
}

function ShareIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
    </svg>
  );
}
