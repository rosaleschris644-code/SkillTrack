"use client";

import { useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Same useSyncExternalStore "has this hydrated on the client yet" trick as
// useIsMobile (src/hooks/use-mobile.ts) — the server snapshot and client
// snapshot deliberately differ so React re-renders once hydration completes,
// without a setState call inside an effect.
function subscribe() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

function useHasMounted() {
  return useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);
}

/**
 * Explicit two-state Light/Dark control — never exposes "system" in the UI.
 * `next-themes` still uses system preference as the initial fallback when
 * there is no saved choice; once clicked here, the explicit choice is
 * persisted by next-themes and takes over.
 *
 * Renders a neutral, non-committal placeholder until mounted so the server-
 * rendered and first-client-rendered markup match (no hydration mismatch)
 * and the icon never briefly claims the wrong theme is active.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = useHasMounted();

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-lg"
      data-theme-toggle
      disabled={!mounted}
      aria-label={
        mounted
          ? isDark
            ? "Switch to light theme"
            : "Switch to dark theme"
          : "Toggle theme"
      }
      aria-pressed={mounted ? isDark : undefined}
      onClick={() => setTheme(isDark ? "light" : "dark")}
      className={cn("rounded-xl", className)}
    >
      {mounted ? (
        isDark ? (
          <Sun aria-hidden="true" className="size-4" />
        ) : (
          <Moon aria-hidden="true" className="size-4" />
        )
      ) : (
        <span aria-hidden="true" className="size-4" />
      )}
    </Button>
  );
}
