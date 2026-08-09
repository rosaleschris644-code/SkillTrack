import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for the native <select>/<option> dark-mode contrast fix
 * (Role/Status filters, Add User Role select, and every Curriculum select
 * all render through the shared ui/select.tsx primitive, so this one
 * globals.css fix covers all of them). jsdom cannot render a native <option>
 * popup, so this deliberately checks the CSS source for the `color-scheme`
 * hooks the browser actually keys off, rather than asserting anything about
 * rendered popup appearance.
 */
const cssPath = join(process.cwd(), "src/app/globals.css");
const css = readFileSync(cssPath, "utf-8");

function ruleBody(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `expected to find a "${selector} {" rule block`).toBeGreaterThanOrEqual(0);
  const end = css.indexOf("}", start);
  return css.slice(start, end);
}

describe("globals.css native select dark-mode fix", () => {
  it("declares light color-scheme on :root", () => {
    expect(ruleBody(":root")).toMatch(/color-scheme:\s*light\s*;/);
  });

  it("declares dark color-scheme on .dark", () => {
    expect(ruleBody(".dark")).toMatch(/color-scheme:\s*dark\s*;/);
  });

  it("gives <option> explicit popover-token colors as a Chromium fallback", () => {
    expect(css).toMatch(
      /select option\s*{\s*background-color:\s*var\(--popover\);\s*color:\s*var\(--popover-foreground\);/,
    );
  });
});
