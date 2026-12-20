import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { useEffect, useRef, useState } from "react";
import { createFileRoute, Link, Outlet, useRouterState, useSearch } from "@tanstack/react-router";
import { motion } from "motion/react";
import { Feather, Gift, KeyRound, Copy, Check, Loader2, PartyPopper, Trophy } from "lucide-react";
import { toast } from "sonner";
import { PageShell } from "@/components/PageShell";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import confetti from "canvas-confetti";
import { playClick } from "@/lib/sound";
import { resolveDailyKeyClaimId } from "@/lib/dailyKeyClaim";

type ClaimKind = "trainer_level" | "phoenix_pass" | "daily_key" | "granted_key" | "";

type ClaimSearch = { kind: ClaimKind; ref: string; label: string };

export const Route = createFileRoute("/claim")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Claim your reward — Dynamon Universe" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  validateSearch: (s: Record<string, unknown>): ClaimSearch => ({
    kind: ["trainer_level", "phoenix_pass", "daily_key", "granted_key"].includes(s.kind as string)
      ? (s.kind as ClaimKind)
      : "",
    ref: typeof s.ref === "string" ? s.ref : "",
    label: typeof s.label === "string" ? s.label : "",
  }),
  component: ClaimPage,
});

type Result =
  | { kind: "key"; key: string; title: string }
  | { kind: "pass"; expiresAt: string; title: string }
  | { kind: "error"; message: string };

const uncertainMessage =
  "We couldn't confirm the result. Your reward may already have been claimed. Check Rewards and Notifications before starting another claim.";

function ClaimPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user } = useAuth();
  const search = useSearch({ from: "/claim" }) as ClaimSearch;
  const identity = JSON.stringify([user?.id, search.kind, search.ref, search.label]);
  const current = useRef(identity);
  current.current = identity;

  if (pathname.startsWith("/claim/tesla")) return <Outlet />;
  return (
    <ClaimSession
      key={identity}
      kind={search.kind}
      rewardRef={search.ref}
      label={search.label}
      signedIn={!!user}
      isCurrent={() => current.current === identity}
    />
  );
}

function ClaimSession({
  kind,
  rewardRef: ref,
  label,
  signedIn,
  isCurrent,
}: Omit<ClaimSearch, "ref"> & {
  rewardRef: string;
  signedIn: boolean;
  isCurrent: () => boolean;
}) {
  const reducedMotion = useReducedMotionPreference();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(
    signedIn && kind === "granted_key" && ref
      ? { kind: "key", key: ref, title: label || "Your key" }
      : null,
  );
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const submitted = useRef(false);
  const active = useRef(true);
  const controller = useRef<AbortController | null>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      controller.current?.abort();
      if (copyTimer.current) clearTimeout(copyTimer.current);
    };
  }, []);
  const valid = () => active.current && isCurrent();

  const copy = async (text: string) => {
    try {
      if (!navigator.clipboard) throw new Error("clipboard_unavailable");
      await navigator.clipboard.writeText(text);
      if (valid()) {
        setCopyError(false);
        setCopied(true);
        toast.success("Copied");
        if (copyTimer.current) clearTimeout(copyTimer.current);
        copyTimer.current = setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      if (valid()) {
        setCopied(false);
        setCopyError(true);
      }
    }
  };

  const claim = async () => {
    // Keep the fence after any submission: a lost response can still have committed.
    // In particular, replaying claim_trainer_level can advance a different level.
    if (!signedIn || !valid() || submitted.current || result || !kind || kind === "granted_key")
      return;
    if (kind !== "trainer_level" && !ref) return;
    submitted.current = true;
    setBusy(true);
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort(), 10_000);
    try {
      const dailyId =
        kind === "daily_key"
          ? await resolveDailyKeyClaimId(ref, () =>
              supabase.rpc("my_daily_key").abortSignal(request.signal).retry(false),
            )
          : null;
      if (!valid()) return;
      if (kind === "daily_key" && !dailyId) {
        setResult({
          kind: "error",
          message: "This daily key is no longer available. Check Rewards for your current reward.",
        });
        return;
      }
      const { data, error } = await (
        kind === "trainer_level"
          ? supabase.rpc("claim_trainer_level")
          : kind === "phoenix_pass"
            ? supabase.rpc("claim_phoenix_pass", { p_id: ref })
            : supabase.rpc("claim_daily_key", { p_id: dailyId! })
      )
        .abortSignal(request.signal)
        .retry(false);
      if (!valid()) return;
      if (error || !data || typeof data !== "object" || Array.isArray(data))
        throw new Error("unconfirmed");
      const res = data as {
        ok?: boolean;
        error?: string;
        level?: number;
        reward_kind?: string;
        key?: string;
        expires_at?: string;
      };
      if (res.ok !== true) {
        const messages: Record<string, string> = {
          no_next_level: "You've already claimed every level — nothing left to claim!",
          not_enough_days: "You're not there yet — keep your login streak going.",
          not_signed_in: "Sign in again to check this reward.",
          invalid_or_expired:
            "This pass is unavailable to claim. It may already be active or its claim window may have passed. Check Rewards for your active pass.",
          not_a_winner: "This key isn't available to claim — it may have expired.",
        };
        setResult({ kind: "error", message: messages[res.error || ""] || uncertainMessage });
        return;
      }
      const burstReward = () => {
        if (reducedMotion) return;
        const styles = getComputedStyle(document.documentElement);
        const colors = [
          styles.getPropertyValue("--primary").trim(),
          styles.getPropertyValue("--gold").trim(),
          styles.getPropertyValue("--success").trim(),
          styles.getPropertyValue("--primary-ink").trim(),
        ].filter(Boolean);
        confetti({
          particleCount: 80,
          spread: 70,
          origin: { y: 0.62 },
          colors,
        });
      };

      if (kind === "trainer_level") {
        if (!Number.isInteger(res.level) || res.level! < 1) throw new Error("unconfirmed");
        if (res.reward_kind === "phoenix_pass") {
          setResult({
            kind: "pass",
            expiresAt: "",
            title: `Trainer Level ${res.level}: Phoenix Pass`,
          });
        } else if (
          ["trainer_dg_key", "trainer_vip_key"].includes(res.reward_kind || "") &&
          typeof res.key === "string" &&
          res.key.trim()
        ) {
          setResult({
            kind: "key",
            key: res.key,
            title: `Trainer Level ${res.level}: DG Key`,
          });
        } else throw new Error("unconfirmed");
        playClick();
        burstReward();
        return;
      }

      if (kind === "phoenix_pass") {
        if (typeof res.expires_at !== "string" || !Number.isFinite(Date.parse(res.expires_at)))
          throw new Error("unconfirmed");
        playClick();
        burstReward();
        setResult({ kind: "pass", expiresAt: res.expires_at || "", title: "Phoenix Pass" });
        return;
      }

      if (kind === "daily_key") {
        if (typeof res.key !== "string" || !res.key.trim()) throw new Error("unconfirmed");
        playClick();
        burstReward();
        setResult({ kind: "key", key: res.key, title: "Daily Key" });
        return;
      }
    } catch {
      if (valid()) setResult({ kind: "error", message: uncertainMessage });
    } finally {
      clearTimeout(timer);
      if (valid()) setBusy(false);
    }
  };

  return (
    <PageShell>
      <header
        aria-labelledby="claim-title"
        className="route-hero edge-light rounded-3xl glass p-8 text-center sm:p-12"
      >
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary-ink">
          <Gift className="h-3.5 w-3.5" /> Claim
        </p>
        <h1
          id="claim-title"
          className="mt-3 font-display text-4xl font-black uppercase tracking-tight sm:text-5xl"
        >
          {result?.kind === "key" || result?.kind === "pass"
            ? "Reward claimed"
            : "Claim your reward"}
        </h1>
      </header>

      <div className="mx-auto mt-8 max-w-md">
        {!signedIn ? (
          <div className="surface-l1 edge-light rounded-3xl border border-dashed border-border p-8 text-center text-muted-foreground">
            <Link to="/auth" className="font-semibold text-primary-ink hover:underline">
              Sign in
            </Link>{" "}
            to claim this.
          </div>
        ) : !kind || (kind !== "trainer_level" && !ref) ? (
          <div className="surface-l1 edge-light rounded-3xl border border-dashed border-border p-8 text-center text-muted-foreground">
            Nothing to claim here — open this page from a reward notification.
          </div>
        ) : result?.kind === "key" ? (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            animate={{ opacity: 1, y: 0 }}
            className="surface-l1 edge-light rounded-2xl border border-primary/40 bg-primary/5 p-6 text-center"
          >
            <PartyPopper className="mx-auto h-8 w-8 text-primary-ink" />
            <p className="mt-3 font-display text-lg font-bold">{result.title}</p>
            <div className="mt-4 flex items-center gap-2">
              <code className="min-w-0 flex-1 select-all break-all rounded-xl border border-border bg-background/60 px-3 py-3 text-center font-mono text-sm font-bold tracking-wider">
                {result.key}
              </code>
              <button
                type="button"
                onClick={() => copy(result.key)}
                aria-label="Copy reward key"
                className="touch-target press grid shrink-0 place-items-center rounded-xl border border-border bg-card text-muted-foreground transition hover:border-border-strong hover:text-foreground"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-[var(--success)]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            </div>
            {copyError && (
              <p role="status" className="mt-3 text-sm text-muted-foreground">
                Copy isn't available. Select the key above and copy it manually.
              </p>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              Paste this key into the app to activate it.
            </p>
          </motion.div>
        ) : result?.kind === "pass" ? (
          <motion.div
            initial={reducedMotion ? false : { opacity: 0, y: 10 }}
            transition={reducedMotion ? { duration: 0 } : undefined}
            animate={{ opacity: 1, y: 0 }}
            className="surface-l1 edge-light rounded-2xl border border-[var(--gold)]/40 bg-[var(--gold)]/10 p-6 text-center"
          >
            <Feather className="mx-auto h-8 w-8 text-[var(--gold)]" />
            <p className="mt-3 font-display text-lg font-bold">{result.title} claimed 🔥</p>
            <p className="mt-2 text-sm text-muted-foreground">
              {result.expiresAt
                ? `Expires ${new Date(result.expiresAt).toLocaleString()}. `
                : "Check Rewards for your pass expiry. "}
              Use it on a mod's download page.
            </p>
            <Link
              to="/mods"
              onMouseDown={playClick}
              className="press mt-4 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-primary-foreground glow-primary transition hover:brightness-110"
              style={{ background: "var(--gradient-primary)" }}
            >
              Pick a mod
            </Link>
          </motion.div>
        ) : result?.kind === "error" ? (
          <div
            role="alert"
            className="surface-l1 edge-light flex flex-col items-center gap-5 rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center"
          >
            <p className="w-full text-sm leading-relaxed text-destructive">{result.message}</p>
            <Link
              to="/rewards"
              className="touch-target press inline-flex max-w-full items-center justify-center rounded-xl border border-border bg-card/80 px-4 py-2 text-sm font-semibold transition-colors hover:border-border-strong hover:bg-card"
            >
              Check Rewards
            </Link>
          </div>
        ) : (
          <div className="surface-l1 edge-light rounded-2xl border border-border/80 p-6 text-center">
            {kind === "trainer_level" && <Trophy className="mx-auto h-8 w-8 text-primary-ink" />}
            {kind === "phoenix_pass" && <Feather className="mx-auto h-8 w-8 text-[var(--gold)]" />}
            {kind === "daily_key" && <KeyRound className="mx-auto h-8 w-8 text-primary-ink" />}
            <p className="mt-3 text-sm text-muted-foreground">
              {kind === "trainer_level"
                ? "Claim your next Trainer Rank reward."
                : "Tap below to collect your reward."}
            </p>
            <button
              type="button"
              onClick={claim}
              disabled={busy}
              aria-busy={busy}
              className="touch-target press animate-pulse-glow mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-bold text-primary-foreground glow-primary transition hover:brightness-110 disabled:opacity-60"
              style={{ background: "var(--gradient-primary)" }}
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Claiming…
                </>
              ) : (
                "Claim now"
              )}
            </button>
          </div>
        )}
      </div>
    </PageShell>
  );
}
