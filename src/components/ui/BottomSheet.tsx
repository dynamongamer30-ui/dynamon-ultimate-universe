import * as React from "react";
import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { haptic, playSoft } from "@/lib/sound";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  className,
}: BottomSheetProps) {
  const [dragY, setDragY] = React.useState(0);
  const startYRef = React.useRef<number | null>(null);
  const sheetRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) {
      setDragY(0);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startYRef.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (startYRef.current === null) return;
    const delta = Math.max(0, e.clientY - startYRef.current);
    setDragY(delta);
  };

  const handlePointerUp = () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    if (dragY > 88) {
      haptic(8);
      playSoft();
      onClose();
    } else {
      setDragY(0);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close sheet"
        onClick={onClose}
        className="overlay-scrim fixed inset-0 bg-[var(--overlay-scrim)] backdrop-blur-sm transition-opacity"
      />

      {/* Sheet Panel */}
      <div
        ref={sheetRef}
        className={cn(
          "relative z-[var(--z-modal)] flex max-h-[86dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-border bg-card text-foreground shadow-[var(--material-l3-shadow)] transition-transform duration-200 sm:rounded-3xl",
          className,
        )}
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
        }}
      >
        {/* Drag Handle (thumb-zone) */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="flex cursor-grab touch-none flex-col items-center border-b border-border/60 px-5 pb-3 pt-2.5 active:cursor-grabbing"
        >
          <span className="mb-2.5 h-1.5 w-11 rounded-full bg-border-strong/70" aria-hidden="true" />
          <div className="flex w-full items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="truncate font-display text-base font-bold text-foreground">{title}</h2>
              {subtitle && <p className="truncate text-xs text-muted-foreground">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-border/70 bg-background/60 text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))]">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}