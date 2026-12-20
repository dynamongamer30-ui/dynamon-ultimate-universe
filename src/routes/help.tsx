import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { PageShell } from "@/components/PageShell";
import { HELP_TOPICS } from "@/lib/helpTopics";
import { pageSeoHead } from "@/lib/seo";
export const Route = createFileRoute("/help")({
  head: () =>
    pageSeoHead({
      path: "/help",
      title: "Help & Guide — Dynamon Universe",
      description:
        "Step-by-step help for builds, downloads, DG keys, Phoenix Passes, reward history and account settings.",
    }),
  component: Help,
});
function Help() {
  const [q, setQ] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const topics = HELP_TOPICS.filter((t) =>
    (t.title + " " + t.steps.join(" ")).toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <PageShell>
      <header className="route-hero edge-light rounded-3xl glass p-7 sm:p-10">
        <p className="text-xs font-bold uppercase tracking-widest text-primary-ink">
          Your field guide
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold">Every step, explained.</h1>
        <p className="mt-4 max-w-2xl text-muted-foreground">
          New here? Start with the first topic, or search for the action you need. You can read this
          guide without signing in.
        </p>
        <div className="mt-6">
          <label htmlFor="help-search" className="block text-sm font-medium">
            Search the guide
          </label>
          <div className="relative mt-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              id="help-search"
              type="search"
              disabled={!ready}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Try keys, claim, download or notifications"
              className="control-input min-h-12 w-full rounded-xl border pl-11 pr-11 outline-none transition-colors focus:border-primary"
            />
            {q && (
              <button
                type="button"
                onClick={() => setQ("")}
                aria-label="Clear guide search"
                className="touch-target absolute right-1.5 top-1/2 grid -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </header>
      <p role="status" className="tabular-nums mt-5 text-sm text-muted-foreground">
        {topics.length} {topics.length === 1 ? "topic" : "topics"}
      </p>
      <div className="mt-6 grid gap-4">
        {topics.map((t) => (
          <details
            key={t.id}
            id={t.id}
            className="surface-l1 edge-light rounded-2xl border border-border/80 p-5 transition-colors hover:border-border-strong"
          >
            <summary className="cursor-pointer font-display text-lg font-bold">{t.title}</summary>
            <ol className="mt-4 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-muted-foreground">
              {t.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <Link
              to={t.link}
              className="touch-target press mt-4 inline-flex items-center rounded-xl border border-border bg-card/80 px-4 py-2 text-sm font-semibold transition-colors hover:border-border-strong hover:bg-card"
            >
              Open this feature →
            </Link>
          </details>
        ))}
      </div>
      {!topics.length && (
        <p className="mt-8">
          No matching topic. Try a shorter phrase or{" "}
          <Link to="/contact" className="underline">
            contact support
          </Link>
          .
        </p>
      )}
    </PageShell>
  );
}
