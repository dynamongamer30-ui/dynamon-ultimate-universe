import * as React from "react";
import { LockOpen, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic, playSoft, playTap, playUnlock } from "@/lib/sound";

export interface HoldToUnlockSealProps {
  onComplete: () => void;
  durationMs?: number;
  label?: string;
  holdingLabel?: string;
  completedLabel?: string;
  disabled?: boolean;
  completed?: boolean;
  className?: string;
  variant?: "circle" | "pill";
}

export function HoldToUnlockSeal({
  onComplete,
  durationMs = 1500,
  label = "Hold 1.5s to Break Seal",
  holdingLabel = "Channeling Seal...",
  completedLabel = "Seal Broken",
  disabled = false,
  completed: controlledCompleted,
  className,
  variant = "pill",
}: HoldToUnlockSealProps) {
  const [progress, setProgress] = React.useState(0);
  const [holding, setHolding] = React.useState(false);
  const [internalCompleted, setInternalCompleted] = React.useState(false);
  const isCompleted = controlledCompleted ?? internalCompleted;

  const rafRef = React.useRef<number | null>(null);
  const startRef = React.useRef<number>(0);
  const lastTickRef = React.useRef<number>(0);
  const completedFiredRef = React.useRef(false);

  const stopHold = React.useCallback((resetProgress = true) => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setHolding(false);
    if (resetProgress && !completedFiredRef.current) {
      setProgress(0);
    }
  }, []);

  const triggerComplete = React.useCallback(() => {
    if (completedFiredRef.current) return;
    completedFiredRef.current = true;
    setHolding(false);
    setProgress(100);
    setInternalCompleted(true);
    playUnlock();
    onComplete();
  }, [onComplete]);

  const startHold = React.useCallback(() => {
    if (disabled || isCompleted) return;
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      triggerComplete();
      return;
    }
    completedFiredRef.current = false;
    setHolding(true);
    startRef.current = performance.now();
    lastTickRef.current = 0;
    playSoft();
    haptic(10);

    const step = (now: number) => {
      const elapsed = now - startRef.current;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setProgress(pct);

      const quarter = Math.floor(pct / 25);
      if (quarter > lastTickRef.current && quarter < 4) {
        lastTickRef.current = quarter;
        playTap(520 + quarter * 140, 0.045, "triangle", 0.03);
        haptic(8);
      }

      if (pct >= 100) {
        triggerComplete();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [disabled, durationMs, isCompleted, triggerComplete]);

  React.useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  if (variant === "circle") {
    return (
      <div className={cn("flex flex-col items-center gap-3", className)}>
        <button
          type="button"
          disabled={disabled}
          onPointerDown={startHold}
          onPointerUp={() => stopHold(true)}
          onPointerLeave={() => stopHold(true)}
          onPointerCancel={() => stopHold(true)}
          onKeyDown={(e) => {
            if ((e.key === " " || e.key === "Enter") && !e.repeat) {
              e.preventDefault();
              startHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === " " || e.key === "Enter") {
              stopHold(true);
            }
          }}
          aria-label={isCompleted ? completedLabel : label}
          className={cn(
            "dual-ring-halo relative grid h-28 w-28 select-none place-items-center transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            isCompleted && "state-gold seal-pop-3d",
            holding && "scale-95",
            disabled && "cursor-not-allowed opacity-50",
          )}
          style={
            !isCompleted && progress > 0
              ? {
                  background: `conic-gradient(var(--primary) ${progress * 3.6}deg, color-mix(in srgb, var(--border) 60%, transparent) 0deg)`,
                  animation: "none",
                }
              : undefined
          }
        >
          <span className="dual-ring-inner flex h-full w-full flex-col items-center justify-center gap-1 rounded-full border border-border/60 px-2 text-center">
            {isCompleted ? (
              <ShieldCheck className="h-7 w-7 text-[var(--gold)]" aria-hidden="true" />
            ) : (
              <LockOpen
                className={cn(
                  "h-6 w-6 transition-transform duration-200",
                  holding ? "scale-110 text-primary-ink" : "text-muted-foreground",
                )}
                aria-hidden="true"
              />
            )}
            <span className="tabular-nums text-[11px] font-bold uppercase tracking-wider text-foreground">
              {isCompleted ? "Unlocked" : holding ? `${Math.round(progress)}%` : "Hold"}
            </span>
          </span>
        </button>
        <span className="text-xs font-medium text-muted-foreground">
          {isCompleted ? completedLabel : holding ? holdingLabel : label}
        </span>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={startHold}
      onPointerUp={() => stopHold(true)}
      onPointerLeave={() => stopHold(true)}
      onPointerCancel={() => stopHold(true)}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          stopHold(true);
        }
      }}
      aria-label={isCompleted ? completedLabel : label}
      className={cn(
        "group relative inline-flex h-12 w-full select-none items-center justify-center overflow-hidden rounded-2xl border px-5 text-sm font-bold tracking-tight transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-auto",
        isCompleted
          ? "seal-pop-3d border-[var(--gold)] bg-[var(--gold)]/15 text-foreground shadow-[0_0_24px_-6px_var(--gold)]"
          : "border-primary/45 bg-card/90 text-foreground shadow-[var(--shadow-glow)] hover:border-primary",
        holding && "scale-[0.985]",
        disabled && "cursor-not-allowed opacity-50",
        className,
      )}
    >
      {/* Smooth theme-adaptive progress fill */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-75"
        style={{
          width: `${isCompleted ? 100 : progress}%`,
          background: isCompleted
            ? "linear-gradient(90deg, color-mix(in srgb, var(--gold) 28%, transparent), color-mix(in srgb, var(--primary) 22%, transparent))"
            : "linear-gradient(90deg, color-mix(in srgb, var(--primary) 32%, transparent), color-mix(in srgb, var(--gold, var(--secondary)) 26%, transparent))",
        }}
      />
      <span className="relative z-10 inline-flex items-center gap-2.5">
        {isCompleted ? (
          <Sparkles className="h-4 w-4 text-[var(--gold)]" aria-hidden="true" />
        ) : (
          <LockOpen
            className={cn(
              "h-4 w-4 transition-transform",
              holding ? "scale-110 text-primary-ink" : "text-primary-ink",
            )}
            aria-hidden="true"
          />
        )}
        <span>{isCompleted ? completedLabel : holding ? holdingLabel : label}</span>
        {holding && !isCompleted && (
          <span className="tabular-nums rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-bold text-primary-ink">
            {Math.round(progress)}%
          </span>
        )}
      </span>
    </button>
  );
}