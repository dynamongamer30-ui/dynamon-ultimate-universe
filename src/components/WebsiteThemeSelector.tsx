import { useId, useState } from "react";
import { Check, Palette, Sun, Moon } from "lucide-react";
import { WEBSITE_THEMES, isWebsiteTheme } from "@/lib/websiteThemes";
import { useWebsiteTheme } from "@/hooks/useWebsiteTheme";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { playClick } from "@/lib/sound";

export function WebsiteThemeSelector() {
  const id = useId();
  const { theme, config, setTheme } = useWebsiteTheme();
  const [sheetOpen, setSheetOpen] = useState(false);

  const enabledThemes = WEBSITE_THEMES.filter((option) =>
    config.enabledThemes.includes(option.id),
  );
  const current = enabledThemes.find((t) => t.id === theme) ?? enabledThemes[0];

  return (
    <>


      {/* Mobile (<768px): Thumb-zone BottomSheet trigger */}
      <button
        type="button"
        onClick={() => {
          playClick();
          setSheetOpen(true);
        }}
        aria-label="Choose website theme"
        className="flex min-h-11 w-full min-w-0 items-center justify-between gap-2 rounded-xl border border-border bg-card/75 px-3 text-sm text-foreground backdrop-blur-md transition-colors hover:border-primary/40 md:hidden"
      >
        <span className="inline-flex min-w-0 items-center gap-2.5">
          <Palette className="h-4 w-4 shrink-0 text-primary-ink" aria-hidden="true" />
          <span
            className="h-3 w-3 shrink-0 rounded-full ring-2 ring-primary ring-offset-2 ring-offset-card"
            style={{ backgroundColor: current?.accent }}
            aria-hidden="true"
          />
          <span className="truncate font-medium">{current?.name ?? "Theme"}</span>
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          Switch
        </span>
      </button>

      {/* Desktop (>=768px): Crisp Select with 2px reactive ring on active swatch */}
      <div className="hidden min-w-0 items-center gap-2 rounded-xl border border-border bg-card/75 px-3 text-muted-foreground backdrop-blur-md transition-colors hover:border-primary/40 md:flex">
        <Palette className="h-4 w-4 shrink-0" aria-hidden="true" />
        <label className="sr-only" htmlFor={id}>
          Website theme
        </label>
        <Select
          value={theme}
          onValueChange={(value) => {
            if (isWebsiteTheme(value)) {
              playClick();
              setTheme(value);
            }
          }}
        >
          <SelectTrigger
            id={id}
            aria-label="Website theme"
            className="min-h-11 min-w-0 flex-1 gap-2 border-0 bg-transparent px-0 text-sm text-foreground shadow-none"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent
            className="z-[120] min-w-52 rounded-xl border-border bg-card p-1 text-foreground shadow-xl"
            position="popper"
          >
            {enabledThemes.map((option) => {
              const isActive = option.id === theme;
              return (
                <SelectItem
                  className="min-h-11 cursor-pointer rounded-lg focus:bg-primary/15 focus:text-foreground"
                  key={option.id}
                  value={option.id}
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span
                      className={`h-3 w-3 shrink-0 rounded-full border border-border/80 transition-all ${
                        isActive ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""
                      }`}
                      style={{ backgroundColor: option.accent }}
                      aria-hidden="true"
                    />
                    <span className={isActive ? "font-semibold text-foreground" : ""}>
                      {option.name}
                    </span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Choose Universe Theme"
        subtitle="Applies across all 9 elemental palettes & Dark/Light modes"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {enabledThemes.map((option) => {
            const isActive = option.id === theme;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  playClick();
                  setTheme(option.id);
                  setSheetOpen(false);
                }}
                className={`flex min-h-12 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition-all ${
                  isActive
                    ? "border-primary bg-primary/12 text-foreground shadow-[var(--shadow-glow)]"
                    : "border-border/80 bg-background/50 text-muted-foreground hover:border-primary/40 hover:text-foreground"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={`h-4 w-4 shrink-0 rounded-full border border-border/70 ${
                      isActive ? "ring-2 ring-primary ring-offset-2 ring-offset-card" : ""
                    }`}
                    style={{ backgroundColor: option.accent }}
                    aria-hidden="true"
                  />
                  <span className="text-sm font-semibold text-foreground">{option.name}</span>
                </span>
                {isActive && <Check className="h-4 w-4 text-primary-ink" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </BottomSheet>
    </>
  );
}


export function WebsiteColorModeToggle() {
  const { colorMode, setColorMode } = useWebsiteTheme();
  const isDark = colorMode === "dark";
  const Icon = isDark ? Moon : Sun;
  const nextMode = isDark ? "light" : "dark";

  return (
    <button
      type="button"
      onClick={() => {
        playClick();
        setColorMode(nextMode);
      }}
      aria-label={`Switch to ${nextMode} mode`}
      aria-pressed={isDark}
      title={`Switch to ${nextMode} mode`}
      className="inline-grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-border bg-card/75 text-foreground transition-colors hover:border-primary/45 hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
    >
      <Icon className="h-5 w-5 text-primary-ink" aria-hidden="true" />
    </button>
  );
}
