import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Lock,
  ShieldCheck,
  KeyRound,
  Unlock,
  Loader2,
  Check,
  X,
  Download,
  ArrowLeft,
  Sparkles,
} from "lucide-react";
import confetti from "canvas-confetti";
import { supabase } from "@/integrations/supabase/client";
import { getDownloadDeviceId } from "@/lib/fingerprint";
import { Cipher } from "@/lib/cipher";
import { playError, playSoft, playUnlock } from "@/lib/sound";
import { reportLovableError } from "@/lib/lovable-error-reporting";

type UnlockSearch = { v?: string; slug?: string; t?: string };

const VERSION_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const Route = createFileRoute("/unlock")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): UnlockSearch => ({
    v: typeof s.v === "string" ? s.v : undefined,
    slug: typeof s.slug === "string" ? s.slug : undefined,
    t: typeof s.t === "string" ? s.t : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Opening the Vault — Dynamon Universe" },
      { name: "description", content: "Hold on while we unlock your download link." },
      { name: "robots", content: "noindex,nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: UnlockPage,
});

type StageStatus = "pending" | "running" | "done" | "error";
type Stage = {
  id: number;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  status: StageStatus;
  message?: string;
};

const INITIAL_STAGES: Stage[] = [
  { id: 0, title: "Getting things ready", Icon: Lock, status: "pending" },
  { id: 1, title: "Checking your request", Icon: KeyRound, status: "pending" },
  { id: 2, title: "Preparing your download", Icon: ShieldCheck, status: "pending" },
  { id: 3, title: "Finishing up", Icon: Unlock, status: "pending" },
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function mapRedeemError(code?: string, retryAfter = 0): string {
  switch (code) {
    case "rate_limited": {
      const seconds = retryAfter > 0 ? retryAfter : 3600;
      return `You've made too many unlock attempts. Please wait about ${seconds} second${seconds === 1 ? "" : "s"} before trying again.`;
    }
    case "not_found":
      return "We couldn't find your download pass. Please start the download again.";
    case "already_used":
      return "This download link has already been used. Each link works only once — please start again.";
    case "fingerprint_mismatch":
      return "This link was started on a different phone. Please finish the download on the same device you started it on.";
    case "version_mismatch":
      return "This build changed while you were waiting. Please start the download again to verify the current version.";
    case "account_mismatch":
      return "This download pass belongs to a different account. Please start again while signed in to your account.";
    case "authentication_required":
      return "Please sign in again, then restart the download from the build page.";
    case "expired":
      return "This link took too long and has expired. Please start the download again.";
    case "too_fast":
      return "This unlock link was opened too early. Wait for the remaining time, then reopen the unlock URL. This page will not redeem itself automatically.";
    case "ambiguous_session":
      return "More than one pending pass matches this version. Return to the mod page and start one download at a time.";
    case "invalid_version":
      return "This unlock URL is missing a valid version. Please restart from the mod page.";
    case "invalid_slug":
      return "This unlock URL contains an invalid mod slug. Please restart from the mod page.";
    case "no_link":
      return "No download link is attached to this page. Please start the download again.";
    case "invalid_token":
      return "This download link isn't valid. Please start again from the mod page.";
    case "invalid_fingerprint":
      return "We couldn't recognise your device. Please start the download again.";
    case "unsafe_destination":
      return "This mod's download link is misconfigured. Please contact support instead of retrying.";
    default:
      return "Something went wrong. Please start the download again.";
  }
}

/** Slow-drifting embers instead of the old Matrix-code rain — same idea
 * (ambient motion behind the card) but reads as "royal/mystical" rather
 * than "hacker terminal", matching the rest of the site. */
function EmberField() {
  const reducedMotion = useReducedMotionPreference();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    if (reducedMotion) return;

    let w = (c.width = window.innerWidth);
    let h = (c.height = window.innerHeight);

    type Ember = {
      x: number;
      y: number;
      r: number;
      vy: number;
      vx: number;
      hue: "gold" | "violet";
      a: number;
    };
    const count = Math.min(70, Math.floor((w * h) / 18000));
    const embers: Ember[] = Array.from({ length: count }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 0.6 + Math.random() * 1.8,
      vy: -(0.15 + Math.random() * 0.35),
      vx: (Math.random() - 0.5) * 0.15,
      hue: Math.random() > 0.65 ? "gold" : "violet",
      a: 0.25 + Math.random() * 0.45,
    }));

    const onResize = () => {
      w = c.width = window.innerWidth;
      h = c.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize);

    let raf = 0;
    let primary = "";
    let highlight = "";
    const readColors = () => {
      const styles = getComputedStyle(document.documentElement);
      primary = styles.getPropertyValue("--primary-ink").trim();
      highlight = styles.getPropertyValue("--muted-foreground").trim();
    };
    readColors();
    const colors = new MutationObserver(readColors);
    colors.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["style", "data-website-theme", "data-color-mode"],
    });
    const draw = () => {
      raf = 0;
      if (document.hidden) return;
      ctx.clearRect(0, 0, w, h);
      for (const e of embers) {
        e.y += e.vy;
        e.x += e.vx;
        if (e.y < -10) {
          e.y = h + 10;
          e.x = Math.random() * w;
        }
        const color = e.hue === "gold" ? highlight : primary;
        ctx.globalAlpha = e.a;
        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.shadowBlur = 6;
        ctx.shadowColor = color;
        ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    };
    const visibility = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, w, h);
      if (!document.hidden) raf = requestAnimationFrame(draw);
    };
    document.addEventListener("visibilitychange", visibility);
    visibility();
    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, w, h);
      colors.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("resize", onResize);
    };
  }, [reducedMotion]);
  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 opacity-70"
    />
  );
}

function ProgressRing({ pct }: { pct: number }) {
  const reducedMotion = useReducedMotionPreference();
  const size = 88;
  const stroke = 5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (pct / 100) * c;
  const isComplete = pct >= 100;
  const isRunning = pct > 0 && pct < 100;
  return (
    <div
      className={`relative shrink-0 rounded-full transition-all duration-300 ${
        isComplete
          ? "dual-ring-halo state-gold seal-pop-3d"
          : isRunning
            ? "dual-ring-halo state-pulse"
            : ""
      }`}
      style={{ width: size, height: size }}
    >
      <div className="dual-ring-inner relative h-full w-full">
      {!reducedMotion && (isRunning || isComplete) && (
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-1.5 rounded-full"
          initial={{ opacity: 0.25, scale: 0.96 }}
          animate={
            isComplete
              ? { opacity: [0.35, 0.7, 0.45], scale: [1, 1.06, 1.02] }
              : { opacity: [0.18, 0.45, 0.18], scale: [0.97, 1.04, 0.97] }
          }
          transition={{ duration: isComplete ? 1.8 : 1.4, repeat: Infinity, ease: "easeInOut" }}
          style={{
            background: isComplete
              ? "radial-gradient(circle, color-mix(in srgb, var(--success) 26%, transparent), transparent 70%)"
              : "radial-gradient(circle, color-mix(in srgb, var(--primary) 24%, transparent), transparent 70%)",
          }}
        />
      )}
      <svg width={size} height={size} className="relative -rotate-90">
        <defs>
          <linearGradient id="unlockRingGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--gold)" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--border)"
          strokeWidth={stroke}
          fill="none"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="url(#unlockRingGradient)"
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={c}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{
            filter: isComplete
              ? "drop-shadow(0 0 14px color-mix(in srgb, var(--success) 65%, transparent))"
              : "drop-shadow(0 0 10px color-mix(in srgb, var(--primary) 55%, transparent))",
            transition: reducedMotion
              ? "none"
              : "stroke-dashoffset 450ms cubic-bezier(0.4,0,0.2,1)",
          }}
        />
      </svg>
      <div
        className="absolute inset-0 grid place-items-center font-display text-base font-bold"
        style={{ color: isComplete ? "var(--success)" : "var(--gold)" }}
      >
        {Math.round(pct)}%
      </div>
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: StageStatus }) {
  const reducedMotion = useReducedMotionPreference();
  return (
    <AnimatePresence mode="wait" initial={false}>
      {status === "running" && (
        <motion.span
          key="running"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.6 }}
          transition={reducedMotion ? { duration: 0 } : undefined}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.6 }}
        >
          <Loader2 className="h-4 w-4 animate-spin" style={{ color: "var(--gold)" }} />
        </motion.span>
      )}
      {status === "done" && (
        <motion.span
          key="done"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.4, rotate: -30 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={
            reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 400, damping: 15 }
          }
        >
          <Check className="h-4 w-4" style={{ color: "var(--success)" }} />
        </motion.span>
      )}
      {status === "error" && (
        <motion.span
          key="error"
          initial={reducedMotion ? false : { opacity: 0, scale: 0.4 }}
          transition={reducedMotion ? { duration: 0 } : undefined}
          animate={{ opacity: 1, scale: 1 }}
        >
          <X className="h-4 w-4" style={{ color: "var(--destructive)" }} />
        </motion.span>
      )}
      {status === "pending" && (
        <motion.span
          key="pending"
          className="h-2 w-2 rounded-full"
          style={{ background: "var(--border)" }}
        />
      )}
    </AnimatePresence>
  );
}
function UnlockPage() {
  const reducedMotion = useReducedMotionPreference();
  const { v: buildVersion, slug: modSlug, t: handoffToken } = Route.useSearch();
  // Read the original URL synchronously as a second source of truth. This
  // protects the one-time credential if router search validation or an
  // intermediary navigation drops a search field before the effect runs.
  const originalUrl = typeof window !== "undefined" ? new URL(window.location.href) : null;
  const urlToken =
    originalUrl?.searchParams.get("t") ||
    originalUrl?.searchParams.get("token") ||
    originalUrl?.searchParams.get("pass") ||
    undefined;
  const capturedToken = handoffToken || urlToken;
  const [stages, setStages] = useState<Stage[]>(INITIAL_STAGES);
  const [done, setDone] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const ran = useRef(false);
  const completed = stages.filter((s) => s.status === "done").length;
  const pct = (completed / stages.length) * 100;
  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    // The token has been captured from router state and the original URL.
    // Remove all credential aliases from the visible URL and history entry.
    try {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.hash);
    } catch {
      // Never persist the token; same-origin replaceState normally succeeds.
    }
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setStage = (id: number, patch: Partial<Stage>) =>
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  async function runStage<T>(id: number, fn: () => Promise<T>): Promise<T> {
    setStage(id, { status: "running" });
    await sleep(420 + Math.random() * 180);
    try {
      const r = await fn();
      setStage(id, { status: "done" });
      playSoft();
      return r;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStage(id, {
        status: "error",
        message:
          msg === "invalid_token"
            ? "Secure pass missing. Return to the mod page and open its secure download link."
            : msg,
      });
      playError();
      throw e;
    }
  }
  async function run() {
    let failureCode: string | undefined;
    let retryAfter = 0;
    try {
      // Discard credentials left by older builds. New passes never enter browser storage.
      try {
        sessionStorage.removeItem("dg_token");
        sessionStorage.removeItem("dg_wait_until");
      } catch {
        /* Storage cleanup is best-effort; it is not used for redemption. */
      }

      const request = await runStage(0, async () => {
        const version = buildVersion?.trim() || "";
        if (!VERSION_RE.test(version)) throw new Error("invalid_version");
        if (modSlug !== undefined && !SLUG_RE.test(modSlug)) throw new Error("invalid_slug");
        return { version, slug: modSlug ?? null };
      });

      // Keep the one-time pass in the URL so the handoff survives a new tab.
      const token = await runStage(1, async () => {
        const value = capturedToken?.trim() || "";
        if (value && value.length <= 2048) return value;

        // Recovery path for legacy/intermediary links that dropped the
        // one-time query parameter. The server returns only this signed-in
        // user's existing pending pass for this exact device, mod and build.
        // It never searches by a client-supplied token and never stores the
        // recovered credential in browser storage.
        if (!request.slug) throw new Error("invalid_token");
        const fingerprint = getDownloadDeviceId();
        if (!fingerprint) {
          throw new Error(
            "Secure pass could not be recovered because site storage is blocked. Enable site storage and restart the download.",
          );
        }
        const { data, error } = await supabase.rpc("create_secure_session", {
          p_slug: request.slug,
          p_fingerprint: fingerprint,
          p_version: request.version,
        });
        if (error) throw new Error("Secure pass recovery failed. Please restart from the mod page.");
        const recovered = data as {
          ok?: boolean;
          token?: string;
          error?: string;
          waitSeconds?: number;
        } | null;
        if (!recovered?.ok || !recovered.token || recovered.token.length > 2048) {
          if (recovered?.error === "authentication_required") {
            throw new Error("Your Google sign-in session is unavailable. Sign in again and restart the download.");
          }
          if (recovered?.error === "rate_limited") {
            throw new Error("Secure pass recovery is temporarily rate limited. Please wait before trying again.");
          }
          throw new Error("No pending secure pass could be recovered. Restart the download from the mod page.");
        }
        // A reused pending pass may still be inside its minimum wait window.
        // Wait only for the server-reported remainder, then redeem that same
        // token once; the database remains authoritative for expiry/one-time use.
        const remaining = Math.max(0, Math.ceil(recovered.waitSeconds || 0));
        if (remaining > 0) {
          setStage(1, {
            status: "running",
            message: `Secure pass recovered. Waiting ${remaining} seconds before verification…`,
          });
          await sleep(remaining * 1000 + 750);
        }
        return recovered.token;
      });

      // This RPC happens only because the unlock URL was opened. The server
      // verifies account, browser profile, version, wait and one-time use.
      let redeemed: { ok: boolean; error?: string; link?: string; encrypted?: boolean } | null =
        null;
      await runStage(2, async () => {
        const { data, error } = await supabase.rpc("redeem_secure_handoff", {
          p_token: token,
          p_version: request.version,
          p_slug: request.slug ?? undefined,
        });
        if (error) throw new Error("Secure channel error. Please try again.");
        redeemed = data as typeof redeemed;
        if (!redeemed || !redeemed.ok) {
          failureCode = redeemed?.error || "unknown";
          const result = redeemed as
            | (typeof redeemed & {
                waitSeconds?: number;
                retryAfter?: number;
              })
            | null;
          retryAfter = Number.isFinite(result?.retryAfter)
            ? Math.max(1, Math.min(3600, Math.ceil(result!.retryAfter!)))
            : Number.isFinite(result?.waitSeconds)
              ? Math.max(1, Math.min(1800, Math.floor(result!.waitSeconds!)))
              : 0;
          throw new Error(failureCode);
        }
      });

      const url = await runStage(3, async () => {
        const r = redeemed!;
        let out = r.link || "";
        if (r.encrypted && out) {
          try {
            out = Cipher.decrypt(out);
          } catch (e) {
            throw new Error(`Cipher error: ${e instanceof Error ? e.message : "unknown"}`);
          }
        }
        if (!out) throw new Error("No download link available.");
        // Only ever hand the browser an http(s) URL with no embedded
        // credentials — the configured value comes from the owner's admin
        // panel, but a malformed or unsafe scheme (javascript:, data:, etc.)
        // must never reach an anchor href or a navigation.
        let parsed: URL;
        try {
          parsed = new URL(out);
        } catch {
          throw new Error("unsafe_destination");
        }
        if (
          !["http:", "https:"].includes(parsed.protocol) ||
          parsed.username ||
          parsed.password
        ) {
          throw new Error("unsafe_destination");
        }
        return parsed.toString();
      });

      setDownloadUrl(url);
      setDone(true);
      playUnlock();
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduced) {
        const rootStyles = getComputedStyle(document.documentElement);
        const cPrimary = rootStyles.getPropertyValue("--primary").trim();
        const cGold = rootStyles.getPropertyValue("--gold").trim();
        const cInk = rootStyles.getPropertyValue("--primary-ink").trim();
        const cFg = rootStyles.getPropertyValue("--foreground").trim();
        confetti({
          particleCount: 140,
          spread: 80,
          origin: { y: 0.6 },
          colors: [cPrimary, cGold, cInk, cFg].filter(Boolean),
        });
      }
      setTimeout(() => {
        window.location.href = url;
      }, 2000);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      failureCode ||= message;
      if (failureCode === "too_fast") {
        setFatalError(
          `This unlock link was opened too early. Wait at least ${retryAfter} more second${retryAfter === 1 ? "" : "s"}, then reopen the unlock URL. This page will not redeem automatically.`,
        );
        return;
      }
      setFatalError(mapRedeemError(failureCode, retryAfter));
      if (
        !["too_fast", "rate_limited", "invalid_token", "not_found", "already_used", "expired", "version_mismatch", "account_mismatch", "invalid_version", "invalid_slug"].includes(failureCode)
      ) {
        const safeCode = failureCode === "unsafe_destination" ? "unsafe_destination" : "unexpected";
        reportLovableError(
          new Error("secure_unlock_failed"),
          { stage: "redeem_or_validate_destination", errorCode: safeCode },
          { mechanism: "manual", handled: true, severity: "warning" },
        );
      }
      if (
        [
          "not_found",
          "expired",
          "already_used",
          "invalid_token",
          "ambiguous_session",
          "invalid_version",
          "invalid_slug",
        ].includes(failureCode)
      ) {
        window.setTimeout(() => {
          const destination = modSlug ? `/mods/${encodeURIComponent(modSlug)}#download` : "/mods";
          window.location.replace(destination);
        }, 1200);
      }
    }
  }
  return (
    <div
      className="relative min-h-screen overflow-hidden"
      style={{ background: "var(--background)", color: "var(--foreground)" }}
    >
      <EmberField />
      {/* royal aurora glow */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div
          className="absolute -top-32 -left-32 h-[420px] w-[420px] rounded-full opacity-25 blur-[120px]"
          style={{ background: "var(--primary)" }}
        />
        <div
          className="absolute top-1/3 -right-32 h-[460px] w-[460px] rounded-full opacity-20 blur-[140px]"
          style={{ background: "var(--gold)" }}
        />
        <div
          className="absolute -bottom-32 left-1/4 h-[420px] w-[420px] rounded-full opacity-15 blur-[150px]"
          style={{ background: "var(--primary)" }}
        />
      </div>

      <main className="relative mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-5 py-12">
        <motion.div
          initial={reducedMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reducedMotion ? { duration: 0 } : { duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className={`edge-light w-full rounded-3xl border p-6 shadow-elev backdrop-blur-xl sm:p-8 ${fatalError && !reducedMotion ? "ritual-shake" : ""}`}
          style={{
            borderColor: fatalError ? "color-mix(in srgb, var(--destructive) 55%, var(--border))" : "var(--border)",
            background: "color-mix(in srgb, var(--card) 88%, transparent)",
          }}
        >
          {/* Top progress bar */}
          <div
            className="mb-6 h-1.5 w-full overflow-hidden rounded-full"
            style={{ background: "var(--border)" }}
          >
            <motion.div
              className="h-full rounded-full"
              style={{
                background: "linear-gradient(90deg, var(--primary), var(--gold))",
                boxShadow: "0 0 18px color-mix(in srgb, var(--primary) 50%, transparent)",
              }}
              animate={{ width: `${pct}%` }}
              transition={
                reducedMotion ? { duration: 0 } : { duration: 0.5, ease: [0.16, 1, 0.3, 1] }
              }
            />
          </div>
          <div className="mb-5 flex items-center gap-4">
            <ProgressRing pct={pct} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  className="tabular-nums inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-widest"
                  style={{
                    borderColor: "color-mix(in srgb, var(--primary) 40%, var(--border))",
                    background: "color-mix(in srgb, var(--primary) 12%, transparent)",
                    color: "var(--primary-ink)",
                  }}
                >
                  Step{" "}
                  {Math.min(
                    stages.length,
                    Math.max(
                      1,
                      stages.filter((s) => s.status === "done").length +
                        (stages.some((s) => s.status === "running") ? 1 : 0),
                    ),
                  )}{" "}
                  of {stages.length}
                </span>
              </div>
              <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight sm:text-2xl">
                Getting your download ready
              </h1>
              <p className="mt-1 text-sm" style={{ color: "var(--muted-foreground)" }}>
                Please wait while we prepare your file.
              </p>
            </div>
          </div>
          <div
            className="mb-5 flex items-center gap-2 rounded-xl border px-3 py-2 text-xs"
            style={{
              borderColor: "var(--border)",
              background: "color-mix(in srgb, var(--background) 60%, transparent)",
              color: "var(--muted-foreground)",
            }}
          >
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: "var(--success)" }} />
            <span>Same-device, single-use secure handoff</span>
          </div>
          <ul className="space-y-2.5">
            {stages.map((s, i) => {
              const I = s.Icon;
              const active = s.status === "running";
              return (
                <motion.li
                  key={s.id}
                  initial={reducedMotion ? false : { opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={
                    reducedMotion
                      ? { duration: 0 }
                      : { delay: i * 0.05, duration: 0.35, ease: [0.16, 1, 0.3, 1] }
                  }
                  className="flex items-start gap-3 rounded-xl border px-3.5 py-3 transition-colors"
                  style={{
                    borderColor: active
                      ? "color-mix(in srgb, var(--primary) 45%, var(--border))"
                      : "var(--border)",
                    background: active
                      ? "color-mix(in srgb, var(--primary) 8%, transparent)"
                      : "color-mix(in srgb, var(--background) 55%, transparent)",
                  }}
                >
                  <span
                    className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg ring-1"
                    style={{
                      background: "color-mix(in srgb, var(--primary) 14%, transparent)",
                      color: "var(--gold)",
                      boxShadow: active
                        ? "0 0 0 3px color-mix(in srgb, var(--primary) 20%, transparent)"
                        : "none",
                    }}
                  >
                    <I className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium" style={{ color: "var(--foreground)" }}>
                        {s.title}
                      </span>
                      <StatusIcon status={s.status} />
                    </div>
                    {s.status === "error" && s.message && (
                      <motion.p
                        initial={reducedMotion ? false : { opacity: 0 }}
                        transition={reducedMotion ? { duration: 0 } : undefined}
                        animate={{ opacity: 1 }}
                        className="mt-1 text-xs"
                        style={{ color: "var(--destructive)" }}
                      >
                        {s.message}
                      </motion.p>
                    )}
                    {s.status === "running" && s.message && (
                      <p className="mt-1 text-xs" style={{ color: "var(--muted-foreground)" }}>
                        {s.message}
                      </p>
                    )}
                  </div>
                </motion.li>
              );
            })}
          </ul>

          <AnimatePresence>
            {done && downloadUrl && (
              <motion.div
                role="status"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={
                  reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 22 }
                }
                className="mt-6 rounded-xl border p-4 text-center"
                style={{
                  borderColor: "color-mix(in srgb, var(--gold) 40%, transparent)",
                  background: "color-mix(in srgb, var(--gold) 8%, transparent)",
                }}
              >
                <p
                  className="flex items-center justify-center gap-1.5 font-display text-base font-semibold"
                  style={{ color: "var(--gold)" }}
                >
                  <Sparkles className="h-4 w-4" /> Unsealed — your download is ready
                </p>
                <p className="mt-1 text-xs" style={{ color: "var(--muted-foreground)" }}>
                  Taking you there in a moment…
                </p>
                <a
                  href={downloadUrl}
                  className="mt-3 inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold text-primary-foreground transition-transform hover:scale-[1.02]"
                  style={{ background: "var(--gradient-primary)", boxShadow: "var(--shadow-glow)" }}
                >
                  <Download className="h-4 w-4" /> Download now
                </a>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {fatalError && (
              <motion.div
                role="alert"
                initial={reducedMotion ? false : { opacity: 0, scale: 0.96 }}
                transition={reducedMotion ? { duration: 0 } : undefined}
                animate={{ opacity: 1, scale: 1 }}
                className="mt-6 rounded-xl border p-4 text-center"
                style={{
                  borderColor: "color-mix(in srgb, var(--destructive) 35%, transparent)",
                  background: "color-mix(in srgb, var(--destructive) 8%, transparent)",
                }}
              >
                <p className="text-sm font-semibold" style={{ color: "var(--destructive)" }}>
                  The vault didn&apos;t open
                </p>
                <p className="mt-1 text-xs" style={{ color: "var(--muted-foreground)" }}>
                  {fatalError}
                </p>
                <Link
                  to="/"
                  className="mt-3 inline-flex items-center justify-center gap-2 rounded-lg border px-4 py-2 text-xs font-medium transition-colors"
                  style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Return home
                </Link>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="touch-target mt-3 ml-2 inline-flex items-center justify-center rounded-lg border px-4 py-2 text-xs font-medium transition-colors hover:bg-card/60"
                  style={{ borderColor: "var(--border)", color: "var(--foreground)" }}
                >
                  Try again
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        <p
          className="mt-6 text-center text-xs tracking-wide"
          style={{ color: "var(--muted-foreground)", opacity: 0.7 }}
        >
          Private link • Works once • Only on this device
        </p>
      </main>
    </div>
  );
}
