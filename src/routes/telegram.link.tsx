import { useAuth } from "@/hooks/useAuth";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/PageShell";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Bot, CheckCircle2, Globe, KeyRound, Loader2, ShieldCheck, XCircle } from "lucide-react";

export const Route = createFileRoute("/telegram/link")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Approve Telegram link - Dynamon Gamer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TelegramLinkPage,
});

type RpcClient = {
  rpc: (name: string, args: { p_token: string }) => Promise<{
    data: unknown;
    error: { message: string } | null;
  }>;
};

const ERROR_TEXT: Record<string, string> = {
  sign_in_required: "Sign in with Google to approve this link.",
  invalid_token: "This link is not valid. Go back to the bot and press /link to get a new one.",
  already_used: "This link has already been used. Go back to the bot and press /link for a new one.",
  expired: "This link has expired (links last 10 minutes). Go back to the bot and press /link for a new one.",
  account_already_linked: "This website account is already linked to a Telegram account. Unlink it in the bot first with /unlink.",
  telegram_already_linked: "This Telegram account is already linked to another website account. Unlink it in the bot first with /unlink.",
};

function TelegramLinkPage() {
  const { user, loading } = useAuth();
  const reducedMotion = useReducedMotionPreference();
  const navigate = useNavigate();
  const attempted = useRef(false);
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token");
    setToken(value && /^[A-Za-z0-9_-]{20,128}$/.test(value) ? value : null);
  }, []);

  useEffect(() => {
    if (loading) return;
    if (!token) {
      setBusy(false);
      setError("This link is missing its code. Go back to the bot and press /link to get a new one.");
      return;
    }
    if (!user) {
      try {
        sessionStorage.setItem("dg_after_auth", "/telegram/link?token=" + encodeURIComponent(token));
      } catch {
        // The user can reopen the bot link after signing in.
      }
      navigate({ to: "/auth" });
      return;
    }
    if (attempted.current) return;
    attempted.current = true;

    let active = true;
    (async () => {
      setBusy(true);
      setError(null);
      try {
        const client = supabase as unknown as RpcClient;
        const { data, error: rpcError } = await client.rpc("approve_bot_link", { p_token: token });
        if (!active) return;
        if (rpcError) throw new Error(rpcError.message);
        const result = data as { ok?: boolean; error?: string } | null;
        if (result?.ok === true) {
          setDone(true);
        } else {
          const code = result?.error ?? "invalid_token";
          setError(ERROR_TEXT[code] ?? "The link could not be approved. Try again from the bot.");
        }
      } catch {
        if (!active) return;
        setError("Something went wrong while approving the link. Please try again in a minute.");
      } finally {
        if (active) setBusy(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [loading, user, token, navigate]);

  return (
    <PageShell>
      <main className="mx-auto max-w-2xl px-4 py-10 sm:py-16">
        <section className="surface-l1 edge-light rounded-2xl p-6 sm:p-8">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/10 text-primary-ink">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            Approve Telegram link
          </h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            This connects the Telegram account that asked for the link to your Dynamon Gamer website account.
            Only approve if you started this link yourself in the bot.
          </p>

          {/* Live Telegram Pairing Nodes + 2D Packet-Flow Visualizer */}
          <div
            aria-label="Telegram pairing flow"
            className="mt-6 flex items-center justify-between gap-2 rounded-2xl border border-border/80 bg-background/50 px-4 py-4 sm:px-6"
          >
            {[
              { label: "Browser", Icon: Globe, active: true },
              { label: "Token", Icon: KeyRound, active: busy || done },
              { label: "Telegram Bot", Icon: Bot, active: done },
            ].map((node, idx) => {
              const ringClass = done
                ? "dual-ring-halo-sm state-success"
                : !busy && error
                  ? "dual-ring-halo-sm state-error"
                  : node.active
                    ? "dual-ring-halo-sm"
                    : "border border-border bg-card";
              const NodeIcon = node.Icon;
              return (
                <div key={node.label} className="contents">
                  <div className="flex flex-col items-center gap-1.5">
                    <div className={ringClass}>
                      <div className="dual-ring-inner grid h-11 w-11 place-items-center text-foreground">
                        <NodeIcon
                          className={`h-5 w-5 ${
                            done
                              ? "text-[var(--success)]"
                              : !busy && error
                                ? "text-destructive"
                                : "text-primary-ink"
                          }`}
                          aria-hidden="true"
                        />
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-muted-foreground">
                      {node.label}
                    </span>
                  </div>
                  {idx < 2 && (
                    <div className="relative mx-1 h-1 flex-1 overflow-hidden rounded-full bg-border">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          done
                            ? "w-full bg-[var(--success)]"
                            : busy
                              ? "w-2/3 animate-pulse bg-primary"
                              : "w-1/3 bg-destructive/60"
                        }`}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {busy ? (
            <div role="status" className="mt-8 flex items-center gap-3 text-sm text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
              Approving the link…
            </div>
          ) : done ? (
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, scale: 0.96, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={reducedMotion ? { duration: 0 } : { type: "spring", stiffness: 320, damping: 22 }}
              className="mt-8 rounded-xl border border-[var(--success)]/35 bg-[var(--success)]/10 p-4"
            >
              <p className="flex items-center gap-2 text-sm font-semibold text-[var(--success)]">
                <CheckCircle2 className="h-4 w-4" /> Telegram is now linked
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                You can close this page and return to the bot. It will confirm the link.
              </p>
            </motion.div>
          ) : (
            <div
              className={`mt-8 rounded-xl border border-destructive/35 bg-destructive/10 p-4 ${!reducedMotion ? "ritual-shake" : ""}`}
            >
              <p role="alert" className="flex items-start gap-2 text-sm text-destructive">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
              </p>
            </div>
          )}

          <div className="mt-8 border-t border-border pt-5">
            <Link to="/profile" className="text-sm font-semibold text-primary-ink hover:underline">
              Back to website profile
            </Link>
          </div>
        </section>
      </main>
    </PageShell>
  );
}
