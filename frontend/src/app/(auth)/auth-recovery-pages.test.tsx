import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

import ForgotPasswordPage from "@/app/(auth)/forgot-password/page";
import ResetPasswordPage from "@/app/(auth)/reset-password/page";

function renderPage(page: ReactNode) {
  return render(
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      {page}
    </ThemeProvider>,
  );
}

describe("account recovery page presentation", () => {
  it("uses the established responsive authentication layout for forgot password", async () => {
    const { container } = renderPage(<ForgotPasswordPage />);

    expect(container.querySelector("[data-recovery-layout]")).toHaveClass("lg:grid-cols-[1.08fr_0.92fr]");
    expect(screen.getByRole("heading", { name: "Get back to your SkillTrack account." })).toBeVisible();
    expect(screen.getByRole("button", { name: "Request reset link" })).toHaveClass("w-full");
    expect(screen.getByRole("link", { name: "Back to sign in" })).toHaveAttribute("href", "/login");
    await waitFor(() => expect(screen.getByRole("button", { name: /switch to dark theme/i })).toBeEnabled());
  });

  it("uses the same layout for reset while preserving the reset form", async () => {
    const { container } = renderPage(<ResetPasswordPage />);

    expect(container.querySelector("[data-recovery-layout]")).toHaveClass("lg:grid-cols-[1.08fr_0.92fr]");
    expect(screen.getByRole("heading", { name: "Choose a new password." })).toBeVisible();
    expect(screen.getByText("Reset your password")).toBeVisible();
    expect(screen.getByLabelText("New password")).toBeInTheDocument();
    expect(screen.getByLabelText("Confirm password")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /switch to dark theme/i })).toBeEnabled());
  });
});
