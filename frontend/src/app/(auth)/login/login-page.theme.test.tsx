import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import LoginPage from "@/app/(auth)/login/page";

const UNAUTHENTICATED: AuthContextValue = {
  status: "unauthenticated",
  user: null,
  sessionError: null,
  isLoggingOut: false,
  acceptUser: () => {},
  reloadSession: async () => {},
  logout: async () => true,
};

async function renderLoginPage() {
  const jsx = await LoginPage({ searchParams: Promise.resolve({}) });

  return render(
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <AuthContext.Provider value={UNAUTHENTICATED}>
        {jsx}
      </AuthContext.Provider>
    </ThemeProvider>,
  );
}

describe("Login page theme control", () => {
  it("exposes a theme toggle before authentication", async () => {
    await renderLoginPage();

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /switch to dark theme/i }),
      ).toBeEnabled(),
    );
  });
});
