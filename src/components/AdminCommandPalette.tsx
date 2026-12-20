++ b/src/components/AdminCommandPalette.tsx	2026-12-19 22:07:04.231194018 +0000
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import {
  Command,
  KeyRound,
  Sliders,
  Bell,
  LifeBuoy,
  Sparkles,
  BookOpen,
  Link2,
  LayoutDashboard,
  Search,
  CornerDownLeft,
} from "lucide-react";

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

export function AdminCommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ADMIN_ROUTES;
    return ADMIN_ROUTES.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.to.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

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
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const go = (to: (typeof ADMIN_ROUTES)[number]["to"]) => {
    setOpen(false);
    setQuery("");
    navigate({ to });
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open admin command palette"
        className="press touch-target fixed bottom-4 left-4 z-[70] hidden items-center gap-2 rounded-full border border-border bg-card/90 px-3.5 py-2 text-xs font-semibold text-muted-foreground shadow-lg backdrop-blur-md transition-colors hover:border-primary/45 hover:text-foreground sm:inline-flex"
      >
        <Command className="h-3.5 w-3.5 text-primary-ink" aria-hidden="true" />
        <span>Admin Jump</span>
        <kbd className="rounded border border-border bg-background/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[130] flex items-start justify-center bg-black/60 px-4 pt-20 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Admin command palette"
          onClick={() => setOpen(false)}
        >
          <div
            className="glass-l3 edge-light w-full max-w-lg overflow-hidden rounded-2xl border border-border shadow-elev"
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
                go(filtered[activeIndex].to);
              }
            }}
          >
            <div className="flex items-center gap-2.5 border-b border-border/70 px-4 py-3">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to any admin console…"
                aria-label="Search admin routes"
                className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-md border border-border px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Esc
              </button>
            </div>
            <ul className="max-h-80 overflow-y-auto p-2" role="listbox">
              {filtered.length === 0 ? (
                <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                  No matching admin routes.
                </li>
              ) : (
                filtered.map((item, idx) => {
                  const Icon = item.Icon;
                  const active = idx === activeIndex;
                  const current = pathname === item.to;
                  return (
                    <li key={item.to}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => go(item.to)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                          active ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-card/60"
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-border bg-background/60 text-primary-ink">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold text-foreground">
                              {item.label}
                              {current && (
                                <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-bold uppercase text-primary-ink">
                                  Current
                                </span>
                              )}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {item.hint}
                            </span>
                          </span>
                        </span>
                        {active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-primary-ink" />}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}