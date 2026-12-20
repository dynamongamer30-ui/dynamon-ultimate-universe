/** A reduced-motion-safe placeholder block for loading states. */
export function Skeleton({
  className = "",
  label = "Loading",
}: {
  className?: string;
  label?: string;
}) {
  return (
    <div role="status" aria-label={label} className={`skeleton-surface rounded-xl ${className}`} />
  );
}

/** A skeleton shaped like a standard ModCard (aspect-[16/10] media + footer) to prevent layout shift. */
export function SkeletonCard() {
  return (
    <div
      className="material-l1 overflow-hidden rounded-2xl border"
      aria-label="Loading build"
    >
      <Skeleton className="aspect-[16/10] w-full rounded-none" />
      <div className="p-4">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="mt-2 h-4 w-1/2" />
      </div>
    </div>
  );
}
