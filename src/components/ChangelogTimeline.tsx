import { useState } from "react";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { motion } from "motion/react";
import { Calendar, ChevronDown, GitCommit } from "lucide-react";
import type { Mod } from "@/lib/mods";
import { formatReleaseDate } from "@/lib/releaseDate";

export function ChangelogTimeline({ entries, glow }: { entries: Mod["changelog"]; glow: string }) {
  const reducedMotion = useReducedMotionPreference();
  const [showAll, setShowAll] = useState(false);
  const hasMore = entries.length > 2;
  const visibleEntries = hasMore && !showAll ? entries.slice(0, 2) : entries;

  return (
    <div className="relative">
      <div
        className="absolute left-[19px] top-2 bottom-2 w-px bg-gradient-to-b from-primary via-primary/30 to-transparent"
        aria-hidden
      />
      <ol className="space-y-5">
        {visibleEntries.map((c, i) => (
          <motion.li
            key={c.version}
            initial={reducedMotion ? false : { opacity: 0, x: -10 }}
            animate={reducedMotion ? { opacity: 1, x: 0 } : undefined}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            transition={reducedMotion ? { duration: 0 } : { delay: i * 0.06 }}
            className="relative pl-12"
          >
            <span
              className="absolute left-2 top-2 grid h-7 w-7 place-items-center rounded-full text-primary-foreground"
              style={{ background: "var(--gradient-primary)", boxShadow: glow }}
            >
              <GitCommit className="h-3.5 w-3.5" />
            </span>
            <div className="rounded-2xl glass p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-bold">v{c.version}</span>
                  {i === 0 && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--success)]/35 bg-[var(--success)]/10 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[var(--success)]">
                      <span
                        className={`h-1.5 w-1.5 rounded-full bg-[var(--success)] ${!reducedMotion ? "animate-pulse" : ""}`}
                        aria-hidden="true"
                      />
                      Latest
                    </span>
                  )}
                </div>
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background/40 px-2.5 py-0.5 text-xs text-muted-foreground">
                  <Calendar className="h-3 w-3" /> {formatReleaseDate(c.date)}
                </span>
              </div>
              <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
                {c.notes.map((n) => (
                  <li key={n} className="flex gap-2">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-primary" /> {n}
                  </li>
                ))}
              </ul>
            </div>
          </motion.li>
        ))}
      </ol>
      {hasMore && (
        <button
          type="button"
          onClick={() => setShowAll((prev) => !prev)}
          className="press touch-target mt-4 ml-12 inline-flex items-center gap-1.5 rounded-xl border border-border bg-card/70 px-4 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
        >
          <span>{showAll ? "Show fewer releases" : `Show ${entries.length - 2} older releases`}</span>
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform ${showAll ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      )}
    </div>
  );
}
