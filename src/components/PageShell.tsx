import type { ReactNode } from "react";
import { Header } from "./Header";
import { Footer } from "./Footer";
import { BackHome } from "./BackHome";
import { useSiteSettings } from "@/hooks/useSiteSettings";
import { SiteGuide } from "./SiteGuide";

export function PageShell({ children, showBackHome = true }: { children: ReactNode; showBackHome?: boolean }) {
  const { loading } = useSiteSettings();
  return (
    <div className="app-shell min-h-screen">
      <Header />
      <main
        id="main-content"
        aria-busy={loading}
        tabIndex={-1}
        className="page-content relative z-[var(--z-content)] mx-auto min-h-[calc(100svh-5rem)] w-full max-w-[90rem] px-4 pb-12 pt-5 sm:px-6 sm:pb-16 sm:pt-7 lg:px-8 lg:pt-9 2xl:px-10"
      >
        {showBackHome && <BackHome />}
        {children}
      </main>
      <Footer />
      <SiteGuide />
    </div>
  );
}
