import { HELP_TOPICS } from "@/lib/helpTopics";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { motion, AnimatePresence } from "motion/react";
import {
  Menu,
  X,
  Search,
  LogOut,
  User as UserIcon,
  Settings,
  Heart,
  Trophy,
  Shield,
  Bell,
  KeyRound,
  Compass,
  Volume2,
  VolumeX,
  Command,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  getFeedbackPreference,
  playClick,
  playToggle,
  setFeedbackPreference,
  subscribeToFeedbackPreference,
} from "@/lib/sound";
import { useAuth } from "@/hooks/useAuth";
import { useProfile } from "@/hooks/useProfile";
import { useGamification } from "@/hooks/useGamification";
import { NotificationBell } from "@/components/NotificationBell";
import { LevelBadge } from "@/components/LevelBadge";
import { StreakBadge } from "@/components/StreakBadge";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { FeedbackPreferences } from "@/components/FeedbackPreferences";
import { WebsiteThemeSelector, WebsiteColorModeToggle } from "@/components/WebsiteThemeSelector";
import { GlobalCommandPalette, openCommandPalette } from "@/components/GlobalCommandPalette";
import { openSiteGuide } from "@/components/SiteGuide";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";

import { OPEN_UPDATE_PREFERENCES } from "@/lib/updatePreferences";

const nav = [
  { to: "/", label: "Home" },
  { to: "/mods", label: "Mods" },
  { to: "/rewards", label: "Rewards" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

export function Header() {
  const [open, setOpen] = useState(false);
  const [exploreOpen, setExploreOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState("");
  const [scrollProgress, setScrollProgress] = useState(0);
  const [feedbackPref, setFeedbackPref] = useState(() => getFeedbackPreference());
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const reducedMotion = useReducedMotionPreference();
  const { user, signOut } = useAuth();
  const { profile } = useProfile();
  const { streak } = useGamification();
  const searchButtonRef = useRef<HTMLButtonElement>(null);
  const mobileButtonRef = useRef<HTMLButtonElement>(null);
  const accountButtonRef = useRef<HTMLButtonElement>(null);
  const exploreButtonRef = useRef<HTMLButtonElement>(null);
  const explorePanelRef = useRef<HTMLDivElement>(null);
  const accountPanelRef = useRef<HTMLDivElement>(null);
  const mobilePanelRef = useRef<HTMLDivElement>(null);
  useEffect(() => subscribeToFeedbackPreference(setFeedbackPref), []);
  useEffect(() => {
    setOpen(false);
    setExploreOpen(false);
    setAccountOpen(false);
    setSearchOpen(false);
    setQ("");
    setScrollProgress(0);
  }, [pathname]);
  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - doc.clientHeight;
      setScrollProgress(max > 24 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [reducedMotion, pathname]);
  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [open]);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (event.target instanceof Element && event.target.closest("#feedback-preferences-panel"))
        return;
      if (searchOpen) {
        setSearchOpen(false);
        searchButtonRef.current?.focus();
      } else if (open) {
        setOpen(false);
        mobileButtonRef.current?.focus();
      } else if (exploreOpen) {
        setExploreOpen(false);
        exploreButtonRef.current?.focus();
      } else if (accountOpen) {
        setAccountOpen(false);
        accountButtonRef.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [searchOpen, open, exploreOpen, accountOpen]);

  useEffect(() => {
    const panel = exploreOpen ? explorePanelRef.current : accountOpen ? accountPanelRef.current : null;
    if (panel) {
      const first = panel.querySelector<HTMLElement>('a[href], button:not([disabled])');
      first?.focus();
    }
  }, [exploreOpen, accountOpen]);

  useEffect(() => {
    if (!open) return;
    const panel = mobilePanelRef.current;
    const first = panel?.querySelector<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])');
    first?.focus();

    const keepFocusInside = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(
        'a[href]:not([tabindex="-1"]), area[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
      )).filter((item) => item.getClientRects().length > 0 && !item.hasAttribute("disabled") && item.getAttribute("aria-hidden") !== "true");
      if (!items.length) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const firstItem = items[0];
      const lastItem = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === firstItem || !panel.contains(document.activeElement))) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && (document.activeElement === lastItem || !panel.contains(document.activeElement))) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", keepFocusInside);
    return () => document.removeEventListener("keydown", keepFocusInside);
  }, [open]);

  useEffect(() => {
    if (!exploreOpen && !accountOpen) return;
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      const insideExplore = explorePanelRef.current?.contains(target) || exploreButtonRef.current?.contains(target);
      const insideAccount = accountPanelRef.current?.contains(target) || accountButtonRef.current?.contains(target);
      if (!insideExplore && !insideAccount) {
        setExploreOpen(false);
        setAccountOpen(false);
      }
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [exploreOpen, accountOpen]);

  useEffect(() => {
    if (!exploreOpen && !accountOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (explorePanelRef.current?.contains(target) || exploreButtonRef.current?.contains(target) ||
          accountPanelRef.current?.contains(target) || accountButtonRef.current?.contains(target)) return;
      setExploreOpen(false);
      setAccountOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [exploreOpen, accountOpen]);

  const { branding, mods } = useSiteSettings();
  const results = q.trim()
    ? mods.filter((m) =>
        (m.name + " " + m.tagline + " " + m.features.join(" ") + " " + m.element)
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      )
    : [];

  const helpResults = q.trim()
    ? HELP_TOPICS.filter((t) =>
        (t.title + " " + t.steps.join(" ")).toLowerCase().includes(q.trim().toLowerCase()),
      ).slice(0, 4)
    : [];
  const brandLogo = /^(https:\/\/|\/(?!\/))/.test(branding.logoUrl || "")
    ? branding.logoUrl
    : "/dynamon-gamer-avatar.png";
  const avatarUrl = profile?.custom_avatar_url || profile?.avatar_url || undefined;

  return (
    <>
      <header className="site-header sticky top-0 site-chrome border-b border-border/70 bg-[var(--header-surface)] backdrop-blur-xl">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <Link
            to="/"
            onMouseDown={playClick}
            aria-label="Dynamon Universe home"
            className="royal-brand flex min-w-0 items-center gap-2.5 rounded-2xl"
          >
            <img
              src={brandLogo}
              alt=""
              width={56}
              height={56}
              className="h-9 w-9 shrink-0 rounded-xl border border-border/80 object-cover shadow-sm sm:h-11 sm:w-11 lg:h-[50px] lg:w-[50px]"
              onError={(event) => {
                if (event.currentTarget.getAttribute("src") !== "/dynamon-gamer-avatar.png")
                  event.currentTarget.src = "/dynamon-gamer-avatar.png";
              }}
            />
            <span className="min-w-0 max-w-[6.25rem] truncate whitespace-nowrap font-display text-[13.5px] font-bold leading-tight tracking-tight sm:max-w-44 sm:text-base lg:max-w-48 lg:text-lg">
              {branding.siteName}
            </span>
          </Link>

          <nav
            aria-label="Primary navigation"
            className="hidden min-w-0 flex-1 flex-wrap items-center justify-center gap-1 lg:flex"
          >
            {nav.slice(0, 3).map((n) => (
              <Link key={n.to} to={n.to} onMouseDown={playClick}
                className="royal-nav-link touch-target relative whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground [&.active]:text-foreground xl:px-4"
                activeProps={{ className: "active" }} activeOptions={{ exact: n.to === "/" }}>
                {n.label}
              </Link>
            ))}
            <div className="relative">
              <button ref={exploreButtonRef} type="button" onClick={() => { setExploreOpen(v => !v); setAccountOpen(false); }}
                aria-haspopup="true" aria-expanded={exploreOpen} aria-controls="desktop-explore-panel"
                className="royal-nav-link touch-target rounded-xl px-3.5 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary/70 hover:text-foreground">
                Explore <Compass className="ml-1 inline h-3.5 w-3.5" />
              </button>
              {exploreOpen && <div ref={explorePanelRef} id="desktop-explore-panel" role="group" aria-label="Explore links" className="absolute left-0 top-full z-50 mt-2 grid min-w-48 gap-1 rounded-2xl border border-border bg-popover p-2 shadow-xl">
                {nav.slice(3).map(n => <Link key={n.to} to={n.to} onClick={() => setExploreOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">{n.label}</Link>)}
                <Link to="/help" onClick={() => setExploreOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Help & Guide</Link>
              </div>}
            </div>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <WebsiteColorModeToggle />
            <button
              type="button"
              onClick={() => {
                playClick();
                openCommandPalette();
              }}
              aria-label="Open command palette"
              className="hidden h-11 items-center gap-2 rounded-xl border border-border bg-card/80 px-3 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground lg:inline-flex"
            >
              <Command className="h-3.5 w-3.5 text-primary-ink" aria-hidden="true" />
              <span>Jump</span>
              <kbd className="rounded border border-border bg-background/70 px-1.5 py-0.5 font-mono text-[10px]">
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                const isMuted = feedbackPref === "off";
                const next = isMuted ? "full" : "off";
                setFeedbackPreference(next);
                playToggle(isMuted);
              }}
              aria-label={feedbackPref === "off" ? "Unmute sound and haptics" : "Mute sound and haptics"}
              title={feedbackPref === "off" ? "Sound & haptics off" : "Sound & haptics on"}
              className="header-control press touch-target hidden place-items-center rounded-xl border border-border bg-card/80 text-muted-foreground transition-colors hover:border-primary/45 hover:text-foreground sm:grid"
            >
              {feedbackPref === "off" ? (
                <VolumeX className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4 text-primary-ink" aria-hidden="true" />
              )}
            </button>

            <button
              onClick={() => {
                setSearchOpen((v) => !v);
                setOpen(false);
                playClick();
              }}
              aria-label="Search"
              ref={searchButtonRef}
              aria-expanded={searchOpen}
              aria-controls="site-search-panel"
              className="header-control press touch-target grid place-items-center rounded-xl border border-primary/35 bg-gradient-to-br from-primary/20 via-card to-card text-primary-ink shadow-lg shadow-primary/10 transition-[transform,color,border-color,box-shadow] hover:-translate-y-0.5 hover:border-primary/70 hover:shadow-primary/20"
            >
              <Search className="h-[18px] w-[18px]" />
            </button>

            {user && <NotificationBell />}
            <div className="relative hidden sm:block">
              <button ref={accountButtonRef} type="button" onClick={() => { setAccountOpen(v => !v); setExploreOpen(false); }}
                aria-label="Open account menu" aria-haspopup="true" aria-expanded={accountOpen} aria-controls="account-command-menu"
                className={`account-trigger grid shrink-0 place-items-center overflow-hidden rounded-xl transition-transform hover:scale-[1.03] ${user ? `dual-ring-halo-sm rounded-full ${streak.current >= 7 ? "state-gold" : ""}` : "border border-border bg-card/80 text-foreground hover:border-primary/45"}`}>
                <span className="dual-ring-inner grid h-full w-full place-items-center overflow-hidden">
                  {user && avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserIcon className="h-5 w-5" />}
                </span>
              </button>
              {accountOpen && <div ref={accountPanelRef} id="account-command-menu" role="group" aria-label="Account actions" className="absolute right-0 top-full z-50 mt-2 grid min-w-56 gap-1 rounded-2xl border border-border bg-popover p-2 shadow-xl">
                {user ? <>
                  <div className="border-b border-border px-3 py-2 text-xs text-muted-foreground">{user.email || "Trainer"}</div>
                  <div className="flex flex-wrap gap-2 px-3 py-2"><LevelBadge compact />{streak.current > 0 && <StreakBadge compact />}</div>
                  <Link to="/profile" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Profile</Link>
                  <Link to="/favorites" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Favorites</Link>
                  <Link to="/achievements" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Achievements</Link>
                  <Link to="/notifications" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Notifications</Link>
                  <button onClick={() => { setAccountOpen(false); window.dispatchEvent(new Event(OPEN_UPDATE_PREFERENCES)); }} className="rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary">Update preferences</button>
                  {profile?.is_owner && <><Link to="/admin" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Owner dashboard</Link><Link to="/admin-keys" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Key system</Link><Link to="/admin-control" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Control panel</Link><Link to="/admin-notifications" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Send notifications</Link></>}
                  <button onClick={async () => { setAccountOpen(false); await signOut(); }} className="rounded-xl px-3 py-2 text-left text-sm hover:bg-secondary"><LogOut className="mr-2 inline h-4 w-4" />Sign out</button>
                </> : <Link to="/auth" onClick={() => setAccountOpen(false)} className="rounded-xl px-3 py-2 text-sm hover:bg-secondary">Sign in</Link>}
              </div>}
            </div>

            <button
              onClick={() => {
                setOpen((v) => !v);
                setSearchOpen(false);
                playClick();
              }}
              className="header-control touch-target grid place-items-center rounded-xl border border-border lg:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              ref={mobileButtonRef}
              aria-expanded={open}
              aria-controls="mobile-navigation"
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Search panel */}
        <AnimatePresence>
          {searchOpen && (
            <motion.div
              id="site-search-panel"
              initial={reducedMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
              role="region"
              aria-label="Site search"
              className="overflow-hidden border-t border-border/60 bg-background/95 backdrop-blur-xl"
            >
              <div className="mx-auto max-w-3xl px-3 py-4 sm:px-6 sm:py-5">
                <div className="rounded-2xl border border-border/80 bg-card/75 p-3 shadow-xl shadow-primary/5 sm:p-5">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-primary-ink">
                        Quick find
                      </p>
                      <p className="mt-1 font-display text-lg font-bold leading-tight">
                        Search the vault
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Builds, features, elements &amp; guides
                    </p>
                  </div>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-primary-ink" />
                    <label htmlFor="site-search" className="sr-only">
                      Search mods, elements, and features
                    </label>
                    <input
                      id="site-search"
                      name="site-search"
                      type="search"
                      autoComplete="off"
                      aria-controls={q.trim() ? "search-results" : undefined}
                      autoFocus
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.preventDefault();
                          setSearchOpen(false);
                          setQ("");
                          searchButtonRef.current?.focus();
                        }
                      }}
                      placeholder="Search mods, elements, features…"
                      className="h-12 w-full rounded-xl border border-border/80 bg-background/70 py-3 pl-11 pr-12 text-sm shadow-inner outline-none transition-[border-color,box-shadow] placeholder:text-muted-foreground/75 focus:border-primary/70 focus:ring-2 focus:ring-primary/15"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setQ("");
                        searchButtonRef.current?.focus();
                        playClick();
                      }}
                      aria-label="Close search"
                      className="touch-target absolute right-1 top-1/2 grid -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-card hover:text-foreground"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  {q.trim() && (
                    <div id="search-results" aria-live="polite" className="mt-3">
                      {results.length > 0 || helpResults.length > 0 ? (
                        <>
                          <p className="mb-2 px-1 text-xs font-medium text-muted-foreground">
                            {results.length + helpResults.length} matching result
                            {results.length + helpResults.length === 1 ? "" : "s"}
                          </p>
                          <ul className="max-h-72 space-y-1 overflow-auto rounded-xl border border-border/70 bg-background/45 p-2">
                            {helpResults.map((topic) => (
                              <li key={topic.id}>
                                <Link
                                  to="/help"
                                  hash={topic.id}
                                  onClick={() => {
                                    setSearchOpen(false);
                                    setQ("");
                                  }}
                                  className="touch-target flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-card"
                                >
                                  <Compass size={14} />
                                  Guide: {topic.title}
                                </Link>
                              </li>
                            ))}
                            {results.slice(0, 6).map((m) => (
                              <li key={m.slug}>
                                <button
                                  onClick={() => {
                                    setSearchOpen(false);
                                    setQ("");
                                    navigate({ to: "/mods/$slug", params: { slug: m.slug } });
                                  }}
                                  className="touch-target flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-card"
                                >
                                  <img
                                    src={m.image}
                                    alt=""
                                    className="h-9 w-9 rounded-lg object-cover"
                                  />
                                  <div className="min-w-0">
                                    <p className="truncate font-semibold">{m.name}</p>
                                    <p className="truncate text-xs text-muted-foreground">
                                      {m.tagline}
                                    </p>
                                  </div>
                                </button>
                              </li>
                            ))}
                          </ul>
                        </>
                      ) : (
                        <div className="rounded-xl border border-dashed border-border bg-background/45 px-4 py-5 text-center">
                          <p className="text-sm font-semibold">No matches yet</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            Try a build name, element, feature, or help topic.
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {open && <button type="button" aria-label="Close navigation menu" onClick={() => { setOpen(false); mobileButtonRef.current?.focus(); }} className="fixed inset-0 z-40 bg-black/55 backdrop-blur-[2px] lg:hidden" />}
        {open && (
          <motion.div
            ref={mobilePanelRef}
            id="mobile-navigation"
            tabIndex={-1}
            initial={reducedMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={reducedMotion ? { duration: 0 } : { duration: 0.18 }}
            role="navigation"
            aria-label="Mobile navigation"
            className="royal-menu fixed inset-x-0 top-[5rem] z-50 max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain border-t border-border bg-background pb-[calc(1rem+env(safe-area-inset-bottom,0px))] shadow-2xl lg:hidden"
          >
            <div className="royal-menu-inner flex flex-col gap-1 px-4 py-3 sm:px-6">
              {user && (
                <div className="mb-2 flex items-center justify-between gap-3 border-b border-border/60 pb-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <LevelBadge compact />
                    {streak.current > 0 && <StreakBadge compact />}
                  </div>
                  <Link to="/profile" onClick={() => setOpen(false)} className="touch-target inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm">
                    <UserIcon className="h-4 w-4" /> Profile
                  </Link>
                </div>
              )}
              <div className="mb-2 flex flex-wrap items-center gap-3 border-b border-border/60 pb-3">
                <WebsiteThemeSelector />
                <FeedbackPreferences />
                <button
                  type="button"
                  className="touch-target inline-flex items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm"
                  onClick={() => {
                    setOpen(false);
                    mobileButtonRef.current?.focus();
                    openSiteGuide();
                  }}
                >
                  <Compass size={16} aria-hidden="true" /> Quick guide
                </button>
              </div>
              <p className="royal-menu-group-title">Explore</p>
              <div className="grid gap-1 sm:grid-cols-3">
                {nav.map((n) => (
                  <Link
                    key={n.to}
                    to={n.to}
                    onClick={() => setOpen(false)}
                    activeProps={{ className: "active" }}
                    activeOptions={{ exact: n.to === "/" }}
                    className="royal-nav-link touch-target rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground hover:bg-card hover:text-foreground [&.active]:text-foreground"
                  >
                    {n.label}
                  </Link>
                ))}
              </div>
              <Link
                to="/help"
                onClick={() => setOpen(false)}
                className="touch-target mt-2 flex items-center rounded-xl px-3 text-sm"
              >
                Help & Guide
              </Link>
              {user && (
                <div className="mt-3 grid gap-1 border-t border-border pt-3 sm:grid-cols-2">
                  <p className="royal-menu-group-title sm:col-span-2">Your account</p>
                  <Link
                    to="/profile"
                    onClick={() => setOpen(false)}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                  >
                    <Settings className="h-4 w-4" />
                    Edit profile
                  </Link>
                  <Link
                    to="/favorites"
                    onClick={() => setOpen(false)}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                  >
                    <Heart className="h-4 w-4" />
                    My favorites
                  </Link>
                  <Link
                    to="/notifications"
                    onClick={() => setOpen(false)}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                  >
                    <Bell className="h-4 w-4" />
                    Notifications
                  </Link>
                  <Link
                    to="/achievements"
                    onClick={() => setOpen(false)}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                  >
                    <Trophy className="h-4 w-4" />
                    Achievements
                  </Link>
                  <button
                    onClick={() => {
                      setOpen(false);
                      mobileButtonRef.current?.focus();
                      window.dispatchEvent(new Event(OPEN_UPDATE_PREFERENCES));
                    }}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2 text-left"
                  >
                    <Settings className="h-4 w-4" />
                    Update preferences
                  </button>
                  {profile?.is_owner && (
                    <>
                      <Link
                        to="/admin"
                        onClick={() => setOpen(false)}
                        className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                      >
                        <Shield className="h-4 w-4" />
                        Owner dashboard
                      </Link>
                      <Link
                        to="/admin-keys"
                        onClick={() => setOpen(false)}
                        className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                      >
                        <KeyRound className="h-4 w-4" />
                        Key system
                      </Link>
                      <Link
                        to="/admin-control"
                        onClick={() => setOpen(false)}
                        className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                      >
                        <Settings className="h-4 w-4" />
                        Control panel
                      </Link>
                      <Link
                        to="/admin-notifications"
                        onClick={() => setOpen(false)}
                        className="touch-target flex items-center gap-2 rounded-xl px-3 py-2"
                      >
                        <Bell className="h-4 w-4" />
                        Send notifications
                      </Link>
                    </>
                  )}
                  <button
                    onClick={async () => {
                      setOpen(false);
                      await signOut();
                    }}
                    className="touch-target flex items-center gap-2 rounded-xl px-3 py-2 text-left"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              )}
              {!user && (
                <Link
                  to="/auth"
                  onClick={() => setOpen(false)}
                  className="touch-target mt-2 inline-flex items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-primary-foreground"
                  style={{ background: "var(--gradient-primary)" }}
                >
                  <UserIcon className="h-4 w-4" /> Sign in
                </Link>
              )}
            </div>
          </motion.div>
        )}
        {!reducedMotion && scrollProgress > 0.01 && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden bg-transparent"
          >
            <div
              className="h-full origin-left transition-transform duration-75"
              style={{
                transform: `scaleX(${scrollProgress})`,
                background: "var(--gradient-primary)",
              }}
            />
          </div>
        )}
      </header>

      <GlobalCommandPalette />
    </>
  );
}
