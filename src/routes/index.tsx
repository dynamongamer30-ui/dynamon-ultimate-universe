import { ContinueBrowsing } from "@/hooks/useBuildActivity";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";
import { createFileRoute, Link } from "@tanstack/react-router";
import { motion } from "motion/react";
import type { ReactNode } from "react";
import {
  Shield,
  Zap,
  Users,
  ChevronRight,
  Download,
  ArrowRight,
  Gift,
  MessageCircle,
  ArrowUpRight,
} from "lucide-react";
import "@/components/build-experience.css";
import { PageShell } from "@/components/PageShell";
import { ModCard } from "@/components/ModCard";
import { ForYouRail } from "@/components/ForYouRail";
import { usePerspectiveTilt } from "@/components/HeroWebGL";
import { formatCount, elementTheme, mods as catalogMods } from "@/lib/mods";
import { compareVersions, sortByLatest } from "@/lib/versionSort";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { playClick, playHover } from "@/lib/sound";
import { faqPageJsonLd, itemListJsonLd, pageSeoHead } from "@/lib/seo";

export const Route = createFileRoute("/")({
  head: () => {
    const { links, meta } = pageSeoHead({
      path: "/",
      title: "Dynamons World Mod APK Builds, Guides & Rewards | Dynamon Universe",
      description:
        "Compare Dynamons World mod APK builds by features, version, element, ratings, and community signals. Explore release notes, rewards, and guided unlock access.",
    });
    return {
      meta,
      links,
      scripts: [
        faqPageJsonLd(FAQ_ITEMS),
        itemListJsonLd(
          catalogMods.map((mod) => ({
            name: mod.name,
            path: `/mods/${mod.slug}`,
            image: mod.image,
          })),
        ),
      ],
    };
  },
  component: Index,
});

const spring = { type: "spring" as const, stiffness: 120, damping: 20 };

const FAQ_ITEMS = [
  {
    question: "How do I choose the right Dynamons World build?",
    answer:
      "Start with the feature list and version number. Choose a build that matches the way you want to play, whether that is collecting, competitive battles, exploration, or a specific element focus.",
  },
  {
    question: "Where can I see what changed in a release?",
    answer:
      "Every build page includes a changelog tab, a version label, and a concise feature overview so you can compare editions before starting the unlock flow.",
  },
  {
    question: "Why do some download actions require sign-in?",
    answer:
      "Sign-in keeps community features, saved builds, rewards, and device-bound download access connected to one trainer profile.",
  },
];

function Index() {
  const reducedMotion = useReducedMotionPreference();
  const { mods, branding } = useSiteSettings();
  // Newest version first (1.13.33, then 1.13.32, then 1.13.31 ...).
  // The first build is automatically the featured one.
  const sorted = sortByLatest(mods);
  const top = sorted[0];
  const latestVersion = mods.reduce(
    (v, m) => (compareVersions(m.version, v) > 0 ? m.version : v),
    "0",
  );
  const totalDownloads = mods.reduce((s, m) => s + m.downloads, 0);

  if (!top)
    return (
      <PageShell>
        <div className="py-20 text-center text-muted-foreground">No mods available yet.</div>
      </PageShell>
    );

  return (
    <PageShell>
      {/* ── HERO ─────────────────────────────────────────── */}
      <section aria-labelledby="homepage-title" className="home-page-hero relative pt-4 sm:pt-10 lg:pt-14">
        <div className="hero-field royal-hero">
          <div className="royal-hero-grid">
            <div className="min-w-0">
              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : spring}
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink"
              >
                <span className="inline-block h-px w-8 bg-primary" aria-hidden />
                {branding.heroEyebrow}
              </motion.p>

              <h1
                id="homepage-title"
                className="homepage-title mt-6 max-w-[16ch] font-display text-[clamp(1.5rem,7.7vw,4.5rem)] font-bold leading-[1.03] tracking-[-0.045em] lg:text-[clamp(2.25rem,4.6vw,4.5rem)]"
              >
                <span className="homepage-title-line">
                  {branding.heroTitle?.trim() || "The premium"}
                </span>
                <span className="homepage-title-line homepage-title-highlight">
                  {branding.heroHighlight?.trim() || "Dynamons World"}
                </span>
              </h1>

              <motion.p
                initial={reducedMotion ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : { ...spring, delay: 0.12 }}
                className="mt-6 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg text-pretty"
              >
                {branding.heroSubtitle}
              </motion.p>

              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : { ...spring, delay: 0.18 }}
                className="mt-8 flex flex-wrap items-center gap-3"
              >
                <Link
                  to="/mods"
                  onMouseDown={playClick}
                  onMouseEnter={playHover}
                  className="press touch-target group inline-flex items-center gap-2 rounded-xl border border-primary/45 bg-primary px-6 py-3 text-sm font-bold text-primary-foreground glow-primary transition-[filter,box-shadow] hover:brightness-110 hover:shadow-[var(--shadow-glow)]"
                >
                  {branding.primaryCta}
                  <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </Link>
                {branding.secondaryCta && (
                  <Link
                    to="/help"
                    className="touch-target inline-flex items-center rounded-xl border border-border bg-card/60 px-5 py-3 text-sm font-semibold backdrop-blur-sm transition-colors hover:border-primary/45 hover:bg-card/90"
                  >
                    {branding.secondaryCta}
                  </Link>
                )}
              </motion.div>

              {/* Honest stats — machined row */}
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={reducedMotion ? { duration: 0 } : { ...spring, delay: 0.24 }}
                className="mt-8 grid grid-cols-3 divide-x divide-border border-y border-border sm:mt-10"
              >
                <HeroStat value={`${formatCount(totalDownloads)}+`} label="Community downloads" />
                <HeroStat value={`${mods.length}`} label="Curated editions" />
                <HeroStat value={`v${latestVersion}`} label="Latest release" />
              </motion.div>
            </div>

            <div className="min-w-0">
              <Link
                to="/mods/$slug"
                params={{ slug: top.slug }}
                className="featured-build-panel group"
              >
                <img
                  src={top.image}
                  alt={`${top.name} featured build artwork`}
                  width={1024}
                  height={1024}
                  fetchPriority="high"
                  className="featured-build-art"
                />
                <span className="featured-build-copy min-w-0 flex-1">
                  <small>FEATURED RELEASE · v{top.version}</small>
                  <strong>{top.name}</strong>
                  <span className="mt-2 block text-sm text-muted-foreground">{top.tagline}</span>
                </span>
                <span className="featured-build-action">
                  Explore this build <ArrowRight className="h-4 w-4" />
                </span>
              </Link>
              <div className="mt-4 flex flex-wrap gap-2" aria-label="Quick feature searches">
                {["Unlimited", "Unlock", "Coins"].map((q) => (
                  <Link
                    key={q}
                    to="/mods"
                    search={{ q }}
                    className="touch-target inline-flex items-center rounded-full border border-border bg-card px-4 py-2 text-xs font-semibold"
                  >
                    Find: {q}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <ContinueBrowsing />
      {/* ── ELEMENT TICKER ───────────────────────────────── */}
      <section className="mt-14 overflow-hidden border-y border-border py-3" aria-hidden>
        <div className="animate-ticker flex w-max items-center gap-8 whitespace-nowrap">
          {[...mods, ...mods].map((m, i) => (
            <span
              key={`${m.slug}-${i}`}
              className="inline-flex items-center gap-3 text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground"
            >
              <span className={elementTheme[m.element].text}>◆</span>
              {m.name}
            </span>
          ))}
        </div>
      </section>

      {/* ── FEATURE STRIP ────────────────────────────────── */}
      <section
        aria-labelledby="value-signals-title"
        className="home-value-signals mt-12 grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:mt-14 sm:grid-cols-3"
      >
        <h2 id="value-signals-title" className="sr-only">
          Why trainers use the vault
        </h2>
        {[
          {
            Icon: Shield,
            title: "Clear build notes",
            text: "See the features, version, and gameplay focus before you choose an edition.",
          },
          {
            Icon: Zap,
            title: "Release-aware",
            text: "Track active editions and recent updates without hunting through unrelated pages.",
          },
          {
            Icon: Users,
            title: "Community signal",
            text: "Use ratings, favorites, and trainer feedback to make a faster, better-informed choice.",
          },
        ].map(({ Icon, title, text }, i) => (
          <FeaturePanel key={title} Icon={Icon} title={title} text={text} index={i} />
        ))}
      </section>

      {/* ── MODS SHOWCASE ────────────────────────────────── */}
      <section aria-labelledby="showcase-title" className="home-showcase mt-16 sm:mt-20">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink">
              <span className="inline-block h-px w-8 bg-primary" aria-hidden />
              The vault
            </p>
            <h2
              id="showcase-title"
              className="mt-3 font-display text-3xl font-black uppercase tracking-tight sm:text-5xl"
            >
              Start with the
              <br className="sm:hidden" /> latest builds
            </h2>
          </div>
          <Link
            to="/mods"
            onMouseDown={playClick}
            onMouseEnter={playHover}
            className="group hidden shrink-0 items-center gap-2 text-sm font-bold uppercase tracking-wider text-primary-ink sm:inline-flex"
          >
            Compare builds
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        <div className="mt-10 grid gap-6 sm:grid-cols-2">
          {sorted.map((m, i) => (
            <ModCard key={m.slug} mod={m} index={i} featured={i === 0} badge="Latest update" />
          ))}
        </div>

        <div className="mt-8 sm:hidden">
          <Link
            to="/mods"
            onMouseDown={playClick}
            className="press flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-6 py-3 text-sm font-bold uppercase tracking-wider"
          >
            Compare all builds <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* ── COMMUNITY + REWARD PREVIEW ───────────────────── */}
      <motion.section
        aria-labelledby="journey-title"
        initial={reducedMotion ? false : { opacity: 0, y: 18 }}
        animate={reducedMotion ? { opacity: 1, y: 0 } : undefined}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={reducedMotion ? { duration: 0 } : { ...spring, delay: 0.04 }}
        className="home-journey mt-20 grid gap-6 border-t border-border pt-16 lg:grid-cols-[0.8fr_1.2fr] lg:items-stretch"
      >
        <div className="flex flex-col justify-between rounded-[var(--radius-surface)] border border-border bg-card/55 p-6 sm:p-8">
          <div>
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink">
              <span className="inline-block h-px w-8 bg-primary" aria-hidden />
              Your trainer journey
            </p>
            <h2
              id="journey-title"
              className="mt-3 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl"
            >
              Choose with confidence. <span className="text-gradient">Keep your progress.</span>
            </h2>
            <p className="page-copy mt-4 text-sm leading-relaxed text-muted-foreground sm:text-base">
              Save the builds you care about, share useful feedback, and keep reward progress
              connected to your trainer profile.
            </p>
          </div>
          <Link
            to="/rewards"
            onMouseDown={playClick}
            className="press touch-target mt-8 inline-flex w-fit items-center gap-2 rounded-xl border border-primary/35 bg-primary/10 px-4 py-3 text-sm font-bold text-primary-ink transition-colors hover:bg-primary/20"
          >
            View rewards <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <JourneyCard
            icon={<MessageCircle className="h-5 w-5" />}
            eyebrow="Community signal"
            title="Read the room before you unlock"
            text="Ratings, comments, and build notes stay separate so every signal remains understandable."
            href="/mods"
            action="Explore builds"
          />
          <JourneyCard
            icon={<Gift className="h-5 w-5" />}
            eyebrow="Reward loop"
            title="Earn without the noise"
            text="See your level, streaks, and available rewards in one calm progression surface."
            href="/rewards"
            action="Open rewards"
          />
        </div>
      </motion.section>

      <motion.section
        initial={reducedMotion ? false : { opacity: 0, y: 18 }}
        animate={reducedMotion ? { opacity: 1, y: 0 } : undefined}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={reducedMotion ? { duration: 0 } : { ...spring, delay: 0.04 }}
        className="home-faq mt-20 grid gap-10 border-t border-border pt-16 lg:grid-cols-[0.75fr_1.25fr] lg:items-start"
      >
        <div>
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.3em] text-primary-ink">
            <span className="inline-block h-px w-8 bg-primary" aria-hidden />
            Before you choose
          </p>
          <h2
            id="faq-title"
            className="mt-3 font-display text-3xl font-black uppercase tracking-tight sm:text-4xl"
          >
            Questions, answered.
          </h2>
          <p className="page-copy mt-4 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
            The fastest route to the right build is knowing what it changes, when it was updated,
            and how it fits your play style.
          </p>
        </div>
        <div className="grid gap-3">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group rounded-2xl glass px-5 py-4">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-base font-bold tracking-tight marker:content-none">
                {item.question}
                <span
                  className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-primary/30 text-primary-ink transition-transform duration-300 group-open:rotate-45"
                  aria-hidden
                >
                  +
                </span>
              </summary>
              <p className="page-copy max-w-2xl pt-3 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </motion.section>

      <ForYouRail />
    </PageShell>
  );
}

function FeaturePanel({
  Icon,
  title,
  text,
  index,
}: {
  Icon: typeof Shield;
  title: string;
  text: string;
  index: number;
}) {
  const reducedMotion = useReducedMotionPreference();
  const tiltRef = usePerspectiveTilt<HTMLDivElement>();

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, y: 16 }}
      animate={reducedMotion ? { opacity: 1, y: 0 } : undefined}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true }}
      transition={reducedMotion ? { duration: 0 } : { ...spring, delay: index * 0.08 }}
      className="group bg-card p-2 transition-colors hover:bg-secondary"
    >
      <div ref={tiltRef} className="feature-tilt h-full rounded-xl p-4 sm:p-6">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/30 bg-primary/10 text-primary-ink transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
          <Icon className="h-5 w-5" />
        </div>
        <h3 className="mt-4 font-display text-base font-extrabold uppercase tracking-tight">
          {title}
        </h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text}</p>
      </div>
    </motion.div>
  );
}

function JourneyCard({
  icon,
  eyebrow,
  title,
  text,
  href,
  action,
}: {
  icon: ReactNode;
  eyebrow: string;
  title: string;
  text: string;
  href: "/mods" | "/rewards";
  action: string;
}) {
  return (
    <Link
      to={href}
      onMouseDown={playClick}
      className="group material-l1 press flex min-h-56 flex-col justify-between rounded-[var(--radius-surface)] p-6 transition-[border-color,box-shadow,transform] hover:border-primary/45 hover:shadow-[var(--interactive-glow)]"
    >
      <div>
        <span
          className="grid h-10 w-10 place-items-center rounded-xl border border-primary/30 bg-primary/10 text-primary-ink"
          aria-hidden="true"
        >
          {icon}
        </span>
        <p className="mt-5 text-xs font-bold uppercase tracking-[0.2em] text-primary-ink">
          {eyebrow}
        </p>
        <h3 className="mt-2 font-display text-xl font-bold tracking-tight">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
      </div>
      <span className="mt-6 inline-flex items-center gap-2 text-sm font-bold text-foreground group-hover:text-primary-ink">
        {action} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

function HeroStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 px-2 py-3 first:pl-0 last:pr-0 sm:px-6 sm:py-4">
      <p className="truncate font-display text-xl font-black tracking-tight sm:text-3xl">{value}</p>
      <p className="mt-0.5 text-xs font-semibold uppercase leading-tight tracking-[0.12em] text-muted-foreground sm:text-xs sm:tracking-[0.2em]">
        {label}
      </p>
    </div>
  );
}
