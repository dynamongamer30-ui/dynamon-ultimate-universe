import { useSiteSettings } from "@/hooks/useSiteSettings";
import { Megaphone, X } from "lucide-react";
import { useEffect, useState } from "react";

export function AnnouncementBanner() {
  const { announcement } = useSiteSettings();
  const [dismissed, setDismissed] = useState(false);
  const key = `announce:${announcement.message}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      setDismissed(localStorage.getItem(key) === "1");
    } catch {
      setDismissed(false);
    }
  }, [key]);

  if (!announcement.enabled || !announcement.message || dismissed) return null;
  const tone =
    announcement.tone === "warning"
      ? "from-[var(--warning)]/25 to-[var(--gold)]/15 border-[var(--warning)]/40 text-foreground"
      : announcement.tone === "success"
        ? "from-[var(--success)]/25 to-[var(--primary)]/15 border-[var(--success)]/40 text-foreground"
        : "from-primary/30 to-accent/20 border-primary/40 text-foreground";

  return (
    <div
      className={`relative z-40 border-b bg-gradient-to-r px-3 py-1.5 text-xs font-medium sm:px-4 sm:py-2.5 sm:text-center sm:text-sm ${tone}`}
    >
      <div className="mx-auto flex w-full max-w-7xl items-start gap-2 text-left sm:items-center sm:justify-center sm:gap-1.5 sm:text-center">
        <Megaphone className="mt-3 h-4 w-4 shrink-0 sm:mt-0" aria-hidden="true" />
        {announcement.href ? (
          <a
            href={announcement.href}
            target="_blank"
            rel="noreferrer"
            className="touch-target inline-flex min-h-11 min-w-0 flex-1 items-center justify-start rounded-lg px-1 leading-snug [overflow-wrap:anywhere] hover:bg-white/5 hover:underline sm:max-w-full sm:flex-initial sm:justify-center sm:px-2 sm:text-center"
          >
            {announcement.message}
          </a>
        ) : (
          <span className="min-w-0 flex-1 leading-snug [overflow-wrap:anywhere] sm:max-w-full sm:flex-initial sm:text-center">
            {announcement.message}
          </span>
        )}
        <button
          onClick={() => {
            try {
              localStorage.setItem(key, "1");
            } catch {
              /* Dismissal still applies to the current page. */
            }
            setDismissed(true);
          }}
          className="touch-target ml-auto grid shrink-0 place-items-center self-start rounded-full hover:bg-white/10 sm:ml-2 sm:self-auto"
          aria-label="Dismiss announcement"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
