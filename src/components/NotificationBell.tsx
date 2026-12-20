import { NotificationDetail } from "./NotificationDetail";
import type { AppNotification } from "@/lib/notifications";
import { Link, useLocation } from "@tanstack/react-router";
import { motion, AnimatePresence } from "motion/react";
import { Bell, Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { playClick } from "@/lib/sound";
import { useNotifications } from "@/hooks/useNotifications";
import { NotificationBody } from "@/components/NotificationBody";

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function NotificationBell() {
  const { items, readIds, unreadCount, markAllRead, markOneRead, sender, loading, error, refresh } =
    useNotifications();
  const [opened, setOpened] = useState<AppNotification | null>(null);
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [location.href]);

  useEffect(() => {
    const onOutside = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, []);

  const recent = items.slice(0, 6);

  return (
    <div
      ref={ref}
      className="relative shrink-0"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          trigger.current?.focus();
        }
      }}
    >
      <NotificationDetail notification={opened} onClose={() => setOpened(null)} />
      <button
        ref={trigger}
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          playClick();
        }}
        aria-label="Notifications"
        aria-expanded={open}
        aria-controls="notification-popover"
        className="press touch-target relative grid h-11 w-11 place-items-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      >
        <Bell className="h-4 w-4" />
        {unreadCount > 0 && (
          <motion.span
            key={unreadCount}
            initial={{ scale: 0.7 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 450, damping: 20 }}
            className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-xs font-bold text-primary-foreground shadow-sm"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </motion.span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id="notification-popover"
            role="region"
            aria-label="Recent notifications"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="notification-popover trainer-notification-popover absolute right-0 top-full overlay-popover mt-2 max-h-[min(32rem,calc(100dvh-5rem))] w-[min(24rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl glass-l3 shadow-elev sm:w-80"
          >
            <div className="flex items-center justify-between border-b border-border/60 px-4 py-3">
              <p className="text-sm font-semibold">Notifications</p>
              {!loading && !error && unreadCount > 0 && (
                <button
                  onClick={markAllRead}
                  className="touch-target inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium text-primary-ink hover:bg-primary/10 hover:underline"
                >
                  <Check className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            {loading ? (
              <p role="status" className="px-4 py-8 text-sm text-muted-foreground">
                Loading notifications…
              </p>
            ) : error ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-muted-foreground">Could not load notifications.</p>
                <button
                  type="button"
                  onClick={refresh}
                  className="touch-target mt-3 rounded-full border border-border px-3 py-1.5 text-xs font-semibold text-primary-ink hover:bg-card/60"
                >
                  Try again
                </button>
              </div>
            ) : recent.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-muted-foreground">
                No notifications yet.
              </div>
            ) : (
              <ul className="max-h-80 divide-y divide-border/40 overflow-auto">
                {recent.map((n) => {
                  const unread = !readIds.has(n.id);
                  return (
                    <li key={n.id} className={unread ? "bg-primary/5" : ""}>
                      <div className="px-4 py-3">
                        <div className="flex items-start gap-2">
                          {unread && (
                            <span
                              className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                              aria-hidden
                            />
                          )}
                          <div className={`notification-copy min-w-0 ${unread ? "" : "pl-4"}`}>
                            {sender && (
                              <div className="mb-1 flex items-center gap-1.5">
                                <img
                                  src={
                                    sender.custom_avatar_url ||
                                    sender.avatar_url ||
                                    "/dynamon-gamer-avatar.png"
                                  }
                                  onError={(event) => {
                                    if (
                                      event.currentTarget.getAttribute("src") !==
                                      "/dynamon-gamer-avatar.png"
                                    )
                                      event.currentTarget.src = "/dynamon-gamer-avatar.png";
                                  }}
                                  alt=""
                                  className="h-4 w-4 shrink-0 rounded-full object-cover"
                                />
                                <span className="text-xs font-medium text-primary-ink">
                                  {sender.display_name || "Dynamon Gamer 07"}
                                </span>
                              </div>
                            )}
                            <Link
                              to="/notifications"
                              onClick={() => {
                                if (unread) void markOneRead(n.id);
                                setOpen(false);
                              }}
                              className="touch-target flex items-center rounded-md text-sm font-semibold hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                            >
                              {n.title}
                            </Link>
                            <p className="notification-copy mt-0.5 text-xs text-muted-foreground">
                              <NotificationBody text={n.body} />
                            </p>
                            <p className="mt-1 text-xs uppercase tracking-wide text-muted-foreground/70">
                              {timeAgo(n.created_at)}
                            </p>
                            <button
                              type="button"
                              className="touch-target mt-2 text-xs underline"
                              onClick={() => {
                                setOpen(false);
                                setOpened(n);
                                void markOneRead(n.id);
                              }}
                            >
                              Open notification
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <Link
              to="/notifications"
              onClick={() => setOpen(false)}
              className="block border-t border-border/60 px-4 py-3 text-center text-sm font-medium text-primary-ink hover:bg-card/60"
            >
              View all notifications
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
