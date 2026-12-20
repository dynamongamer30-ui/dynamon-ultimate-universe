import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Bell,
  BookOpen,
  Command,
  CornerDownLeft,
  Flame,
  Gift,
  Heart,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  LockOpen,
  Palette,
  Search,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { useWebsiteTheme } from "@/hooks/useWebsiteTheme";
import { HELP_TOPICS } from "@/lib/helpTopics";
import { WEBSITE_THEMES } from "@/lib/websiteThemes";
import {
  getFeedbackPreference,
  playClick,
  playToggle,
  setFeedbackPreference,
  subscribeToFeedbackPreference,
} from "@/lib/sound";

type PaletteItem = {
  id: string;
  group: "Builds" | "Elements" | "Quick Actions" | "Help & Guides" | "Admin Consoles";
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  onSelect: () => void;
};

const ADMIN_ROUTES = [
  { to: "/admin", label: "Admin Overview", hint: "Dashboard, stats & quick health", Icon: LayoutDashboard },
  { to: "/admin-keys", label: "License Keys", hint: "Generate, inspect & revoke keys", Icon: KeyRound },
  { to: "/admin-control", label: "Site Control", hint: "Mods, themes, branding & settings", Icon: Sliders },
  { to: "/admin-notifications", label: "Notifications", hint: "Broadcast announcements & alerts", Icon: Bell },
  { to: "/admin-support", label: "Support Queue", hint: "Review user reports & tickets", Icon: LifeBuoy },
  { to: "/admin-loader", label: "Loader & App", hint: "Native loader config & release links", Icon: Sparkles },
  { to: "/admin-guides", label: "Guides & Help", hint: "Manage help topics & walkthroughs", Icon: BookOpen },
  { to: "/admin-account-links", label: "Account Links", hint: "Inspect & manage Telegram links", Icon: Link2 },
] as const;

export const OPEN_COMMAND_PALETTE_EVENT = "dynamon-open-command-palette";

export function openCommandPalette() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
  }
}

export function GlobalCommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [feedbackPref, setFeedbackPref] = useState(() => getFeedbackPreference());
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { mods } = useSiteSettings();
  const isOwner = pathname.startsWith("/admin");
  const { theme, config, setTheme } = useWebsiteTheme();

  useEffect(() => {
    return subscribeToFeedbackPreference(setFeedbackPref);
  }, []);

  useEffect(() => {
    setOpen(false);
    setQuery("");
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    const onOpenEvent = () => setOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenEvent);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, onOpenEvent);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const list: PaletteItem[] = [];

    // Builds
    for (const m of mods) {
      list.push({
        id: `mod-${m.slug}`,
        group: "Builds",
        label: m.name,
        hint: `${m.element} · v${m.version} · ${m.tagline}`,
        icon: Sparkles,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/mods/$slug", params: { slug: m.slug } });
        },
      });
    }

    // Elements
    const elements = Array.from(new Set(mods.map((m) => m.element).filter(Boolean)));
    for (const el of elements) {
      list.push({
        id: `el-${el}`,
        group: "Elements",
        label: `${el} Builds`,
        hint: `Filter catalog by ${el} element`,
        icon: Flame,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/mods", search: { element: el } as never });
        },
      });
    }

    // Quick Actions
    const isMuted = feedbackPref === "off";
    list.push(
      {
        id: "action-sound",
        group: "Quick Actions",
        label: isMuted ? "Unmute Sound & Haptics" : "Mute Sound & Haptics",
        hint: "Toggle synthesized Web Audio & mobile vibration",
        icon: isMuted ? VolumeX : Volume2,
        onSelect: () => {
          const next = isMuted ? "full" : "off";
          setFeedbackPreference(next);
          playToggle(!isMuted ? false : true);
          setOpen(false);
        },
      },
      {
        id: "action-unlock",
        group: "Quick Actions",
        label: "Unlock Daily Key",
        hint: "Go to 4-step verification ritual",
        icon: LockOpen,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/unlock" });
        },
      },
      {
        id: "action-rewards",
        group: "Quick Actions",
        label: "Rewards & Phoenix Pass",
        hint: "Daily draw countdown, winners & check-in",
        icon: Gift,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/rewards" });
        },
      },
      {
        id: "action-favorites",
        group: "Quick Actions",
        label: "Saved Favorites",
        hint: "Your bookmarked builds",
        icon: Heart,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/favorites" });
        },
      },
      {
        id: "action-telegram",
        group: "Quick Actions",
        label: "Link Telegram Bot",
        hint: "Pair browser session with Dynamon Bot",
        icon: Link2,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/telegram/link" });
        },
      },
    );

    // Enabled Themes
    for (const t of WEBSITE_THEMES.filter((x) => config.enabledThemes.includes(x.id))) {
      list.push({
        id: `theme-${t.id}`,
        group: "Quick Actions",
        label: `Switch Theme: ${t.name}`,
        hint: t.id === theme ? "Currently active" : "Apply palette immediately",
        icon: Palette,
        onSelect: () => {
          setTheme(t.id);
          playClick();
          setOpen(false);
        },
      });
    }

    // Help FAQs
    for (const topic of HELP_TOPICS) {
      list.push({
        id: `help-${topic.id}`,
        group: "Help & Guides",
        label: topic.title,
        hint: topic.steps[0] ?? "Help guide",
        icon: BookOpen,
        onSelect: () => {
          setOpen(false);
          navigate({ to: "/help" });
        },
      });
    }

    // Admin Consoles (Owners only)
    if (isOwner) {
      for (const route of ADMIN_ROUTES) {
        list.push({
          id: `admin-${route.to}`,
          group: "Admin Consoles",
          label: route.label,
          hint: route.hint,
          icon: route.Icon,
          onSelect: () => {
            setOpen(false);
            navigate({ to: route.to });
          },
        });
      }
    }

    return list;
  }, [mods, feedbackPref, config.enabledThemes, theme, setTheme, isOwner, navigate]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.hint.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q),
      )
      .slice(0, 16);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[130] flex items-start justify-center bg-[var(--overlay-scrim)] px-4 pt-16 backdrop-blur-sm sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Global command palette"
      onClick={() => setOpen(false)}
    >
      <div
        className="glass-l3 edge-light w-full max-w-xl overflow-hidden rounded-2xl border border-border shadow-[var(--material-l3-shadow)]"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActiveIndex((i) =>
              filtered.length ? (i - 1 + filtered.length) % filtered.length : 0,
            );
          } else if (e.key === "Enter" && filtered[activeIndex]) {
            e.preventDefault();
            filtered[activeIndex].onSelect();
          }
        }}
      >
        <div className="flex items-center gap-3 border-b border-border/80 px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to builds, elements, themes, help, or admin..."
            aria-label="Search commands"
            className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
          />
          <kbd className="rounded border border-border bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            ESC
          </kbd>
        </div>

        <ul className="max-h-96 overflow-y-auto p-2" role="listbox">
          {filtered.length === 0 ? (
            <li className="px-3 py-8 text-center text-sm text-muted-foreground">
              No matching builds, themes, or commands.
            </li>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <li key={item.id} role="option" aria-selected={active}>
                  <button
                    type="button"
                    onClick={() => {
                      playClick();
                      item.onSelect();
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                      active
                        ? "bg-primary/15 text-foreground"
                        : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg border ${
                          active
                            ? "border-primary/40 bg-primary/15 text-primary-ink"
                            : "border-border/70 bg-card/80 text-muted-foreground"
                        }`}
                      >
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-center gap-2">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {item.label}
                          </span>
                          <span className="rounded-md border border-border/70 bg-background/60 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {item.group}
                          </span>
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {item.hint}
                        </span>
                      </span>
                    </span>
                    {active && (
                      <CornerDownLeft
                        className="h-3.5 w-3.5 shrink-0 text-primary-ink"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                </li>
              );
            })
          )}
        </ul>

        <div className="flex items-center justify-between border-t border-border/70 bg-background/40 px-4 py-2 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Command className="h-3 w-3 text-primary-ink" aria-hidden="true" />
            <span>Fuzzy jump across builds, themes &amp; guides</span>
          </span>
          <span className="hidden sm:inline">↑↓ Navigate · ↵ Select</span>
        </div>
      </div>
    </div>
  );
}