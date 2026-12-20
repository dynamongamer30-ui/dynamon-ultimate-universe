import { useEffect, useRef } from "react";
import { useReducedMotionPreference } from "@/hooks/useReducedMotionPreference";

type Particle = {
  x: number;
  y: number;
  r: number;
  vx: number;
  vy: number;
  alpha: number;
  phase: number;
  tone: "primary" | "gold" | "ink";
};

function getThemeMode(themeId: string): "rise" | "spark" | "float" | "drift" {
  switch (themeId) {
    case "fire":
    case "royal-black":
    case "gold":
      return "rise";
    case "thunder":
      return "spark";
    case "spirit":
    case "water":
    case "diamond":
      return "float";
    default:
      return "drift";
  }
}

export function ElementalParticles() {
  const reducedMotion = useReducedMotionPreference();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || reducedMotion) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    let themeId = document.documentElement.dataset.websiteTheme || "royal-black";
    let mode = getThemeMode(themeId);
    let primaryColor = "";
    let goldColor = "";
    let inkColor = "";

    const readThemeTokens = () => {
      themeId = document.documentElement.dataset.websiteTheme || "royal-black";
      mode = getThemeMode(themeId);
      const styles = getComputedStyle(document.documentElement);
      primaryColor = styles.getPropertyValue("--primary").trim() || "currentColor";
      goldColor = styles.getPropertyValue("--gold").trim() || primaryColor;
      inkColor = styles.getPropertyValue("--primary-ink").trim() || primaryColor;
    };

    readThemeTokens();

    const observer = new MutationObserver(readThemeTokens);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-website-theme", "data-color-mode", "style", "class"],
    });

    const isMobile = width < 768;
    const count = isMobile ? 16 : 34;
    const tones: Particle["tone"][] = ["primary", "gold", "ink"];

    const particles: Particle[] = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.28,
      vy: -(0.12 + Math.random() * 0.32),
      alpha: 0.16 + Math.random() * 0.36,
      phase: (i / count) * Math.PI * 2,
      tone: tones[i % tones.length],
    }));

    const onResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener("resize", onResize, { passive: true });

    let raf = 0;
    let tick = 0;

    const draw = () => {
      raf = 0;
      if (document.hidden) return;
      tick += 0.016;
      ctx.clearRect(0, 0, width, height);

      for (const p of particles) {
        if (mode === "rise") {
          p.y += p.vy;
          p.x += Math.sin(tick + p.phase) * 0.18 + p.vx * 0.4;
        } else if (mode === "spark") {
          p.x += p.vx * 2.1;
          p.y += Math.cos(tick * 2.2 + p.phase) * 0.35 + p.vy * 0.6;
        } else if (mode === "float") {
          p.y += Math.sin(tick * 0.9 + p.phase) * 0.25 - 0.08;
          p.x += Math.cos(tick * 0.7 + p.phase) * 0.22;
        } else {
          p.y += p.vy * 0.55;
          p.x += p.vx * 0.6;
        }

        if (p.y < -12) {
          p.y = height + 12;
          p.x = Math.random() * width;
        } else if (p.y > height + 12) {
          p.y = -12;
          p.x = Math.random() * width;
        }
        if (p.x < -12) p.x = width + 12;
        else if (p.x > width + 12) p.x = -12;

        const color =
          p.tone === "gold" ? goldColor : p.tone === "ink" ? inkColor : primaryColor;
        const pulse = 0.78 + 0.22 * Math.sin(tick * 1.4 + p.phase);

        ctx.globalAlpha = p.alpha * pulse;
        ctx.beginPath();
        ctx.fillStyle = color;
        ctx.shadowBlur = 8;
        ctx.shadowColor = color;
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }

      raf = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      ctx.clearRect(0, 0, width, height);
      if (!document.hidden) raf = requestAnimationFrame(draw);
    };

    document.addEventListener("visibilitychange", onVisibility);
    onVisibility();

    return () => {
      cancelAnimationFrame(raf);
      ctx.clearRect(0, 0, width, height);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
    };
  }, [reducedMotion]);

  if (reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 opacity-60"
    />
  );
}