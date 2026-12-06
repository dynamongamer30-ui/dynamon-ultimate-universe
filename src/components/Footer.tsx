import { Link } from "@tanstack/react-router";
import { SocialStrip, useSocials } from "./SocialStrip";
import { useSiteSettings } from "@/hooks/useSiteSettings";

export function Footer() {
  const SOCIALS = useSocials();
  const { branding } = useSiteSettings();
  return (
    <footer className="site-footer material-l2 mt-24 border-t border-border/60 bg-background/60">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
        <SocialStrip />

        <div className="mt-12 grid gap-10 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1.2fr]">
          <div>
            <div className="flex items-center gap-2">
              <span
                className="grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full"
                style={{ background: "var(--gradient-primary)" }}
              >
                <img
                  src={branding.logoUrl}
                  alt=""
                  className="h-full w-full rounded-full object-cover"
                  onError={(event) => {
                    if (event.currentTarget.getAttribute("src") !== "/dynamon-gamer-avatar.png")
                      event.currentTarget.src = "/dynamon-gamer-avatar.png";
                  }}
                />
              </span>
              <span className="font-display text-lg font-bold">{branding.siteName}</span>
            </div>
            <p className="mt-3 max-w-sm text-sm text-muted-foreground">
              A fan-made hub dedicated only to Dynamons World modded builds. Crafted with care by
              Dynamon Gamer for the community of trainers.
            </p>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-foreground">Explore</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link
                  to="/"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Home
                </Link>
              </li>
              <li>
                <Link
                  to="/mods"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  All Mods
                </Link>
              </li>
              <li>
                <Link
                  to="/about"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  About us
                </Link>
              </li>
              <li>
                <Link to="/help" className="touch-target inline-flex items-center">
                  Help & Guide
                </Link>
              </li>
              <li>
                <Link
                  to="/contact"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  to="/auth"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Sign in
                </Link>
              </li>
              <li>
                <a
                  href="https://ardance.org/4/97d23481fddba82b5b17b7053df015e7"
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Support us
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-foreground">Legal</h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              <li>
                <Link
                  to="/disclaimer"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Disclaimer
                </Link>
              </li>
              <li>
                <Link
                  to="/disclaimer"
                  hash="legal"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Terms of use
                </Link>
              </li>
              <li>
                <Link
                  to="/privacy"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  Privacy policy
                </Link>
              </li>
              <li>
                <Link
                  to="/disclaimer"
                  hash="dmca"
                  className="touch-target inline-flex items-center transition-colors hover:text-primary-ink"
                >
                  DMCA
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h2 className="text-sm font-semibold text-foreground">Community</h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {SOCIALS.map(({ label, href, Icon }) => (
                <li key={label}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="touch-target group inline-flex items-center gap-2.5 text-muted-foreground transition-colors hover:text-primary-ink"
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-lg border border-border bg-card/60 transition-colors group-hover:border-primary/40 group-hover:text-primary-ink">
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-border/60 pt-6 text-xs text-muted-foreground sm:flex-row">
          <p>
            © {new Date().getFullYear()} Dynamon Universe. Not affiliated with the official
            developers of Dynamons World.
          </p>
          <p>All trademarks belong to their respective owners.</p>
        </div>
      </div>
    </footer>
  );
}
