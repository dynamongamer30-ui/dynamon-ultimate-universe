import { Bookmark } from "lucide-react";
import { motion } from "motion/react";
import { useFavorites } from "@/hooks/useFavorites";
import { useAuth } from "@/hooks/useAuth";
import { useGamification } from "@/hooks/useGamification";
import { useNavigate } from "@tanstack/react-router";
import { playSoft } from "@/lib/sound";
import { toast } from "sonner";

export function FavoriteButton({ slug, className = "" }: { slug: string; className?: string }) {
  const { user } = useAuth();
  const { has, toggle, isPending, loading, error } = useFavorites();
  const { award } = useGamification();
  const navigate = useNavigate();
  const fav = has(slug);
  const busy = isPending(slug);
  return (
    <motion.button
      whileTap={{ scale: 0.9 }}
      onClick={async () => {
        if (!user) {
          navigate({ to: "/auth" });
          return;
        }
        playSoft();
        const added = await toggle(slug);
        if (added === null) {
          toast.error("Could not update your vault");
          return;
        }
        if (added) {
          toast.success("Saved to your vault");
          await award(5, "Bookmarked", "favorite", slug);
        }
      }}
      aria-label={fav ? "Remove bookmark" : "Bookmark"}
      type="button"
      aria-pressed={fav}
      aria-busy={busy}
      disabled={!!user && (busy || loading || !!error)}
      title={error ? "Open My favorites to retry loading your vault" : undefined}
      className={`touch-target grid place-items-center rounded-full border border-border bg-card/60 transition-colors disabled:opacity-60 ${fav ? "text-[var(--gold)] border-[var(--gold)]/40" : "text-muted-foreground hover:text-foreground"} ${className}`}
    >
      <Bookmark className={`h-4 w-4 ${fav ? "fill-[var(--gold)]" : ""}`} />
    </motion.button>
  );
}
