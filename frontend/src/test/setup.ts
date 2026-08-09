import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

afterEach(() => {
  cleanup();
});

/**
 * jsdom does not implement matchMedia. next-themes' ThemeProvider calls it
 * to resolve the "system" preference fallback, so any component using
 * `useTheme`/`ThemeProvider` would otherwise throw in tests. Deterministic
 * fallback: report light-scheme ("prefers-color-scheme: dark" not matched)
 * so tests are stable regardless of the host OS theme.
 */
beforeEach(() => {
  window.matchMedia =
    window.matchMedia ??
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
});
