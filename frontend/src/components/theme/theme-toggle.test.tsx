import { beforeEach, describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";

import { ThemeToggle } from "@/components/theme/theme-toggle";

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.classList.remove("dark");
});

function renderToggle(defaultTheme: "light" | "dark" | "system" = "light") {
  return render(
    <ThemeProvider attribute="class" defaultTheme={defaultTheme} enableSystem>
      <ThemeToggle />
    </ThemeProvider>,
  );
}

describe("ThemeToggle", () => {
  it("renders a single accessible control with no System option", async () => {
    renderToggle();

    await waitFor(() =>
      expect(screen.getByRole("button")).toBeEnabled(),
    );

    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(/system/i)).not.toBeInTheDocument();
  });

  it("switches from Light to Dark and applies the .dark class", async () => {
    const user = userEvent.setup();
    renderToggle("light");

    const button = await screen.findByRole("button", {
      name: /switch to dark theme/i,
    });
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(document.documentElement.classList.contains("dark")).toBe(false);

    await user.click(button);

    await waitFor(() =>
      expect(document.documentElement.classList.contains("dark")).toBe(true),
    );
    expect(
      await screen.findByRole("button", { name: /switch to light theme/i }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("switches from Dark back to Light and removes the .dark class", async () => {
    const user = userEvent.setup();
    renderToggle("dark");

    const button = await screen.findByRole("button", {
      name: /switch to light theme/i,
    });
    await waitFor(() =>
      expect(document.documentElement.classList.contains("dark")).toBe(true),
    );

    await user.click(button);

    await waitFor(() =>
      expect(document.documentElement.classList.contains("dark")).toBe(false),
    );
    expect(
      await screen.findByRole("button", { name: /switch to dark theme/i }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  it("persists the explicit choice to localStorage via next-themes", async () => {
    const user = userEvent.setup();
    renderToggle("light");

    const button = await screen.findByRole("button", {
      name: /switch to dark theme/i,
    });
    await user.click(button);

    await waitFor(() =>
      expect(window.localStorage.getItem("theme")).toBe("dark"),
    );
  });

  it("is keyboard operable", async () => {
    const user = userEvent.setup();
    renderToggle("light");

    const button = await screen.findByRole("button", {
      name: /switch to dark theme/i,
    });
    button.focus();
    expect(button).toHaveFocus();

    await user.keyboard("{Enter}");

    await waitFor(() =>
      expect(document.documentElement.classList.contains("dark")).toBe(true),
    );
  });
});
