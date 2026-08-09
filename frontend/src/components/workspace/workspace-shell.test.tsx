import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { ThemeProvider } from "next-themes";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import type { SafeUser } from "@/lib/auth/types";

function renderWithThemeAndAuth(user: SafeUser) {
  const authValue: AuthContextValue = {
    status: "authenticated",
    user,
    sessionError: null,
    isLoggingOut: false,
    acceptUser: () => {},
    reloadSession: async () => {},
    logout: async () => true,
  };

  return render(
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem>
      <AuthContext.Provider value={authValue}>
        <WorkspaceShell>
          <div>child content</div>
        </WorkspaceShell>
      </AuthContext.Provider>
    </ThemeProvider>,
  );
}

describe("WorkspaceShell curriculum navigation", () => {
  it("shows the Curriculum link for an administrator", () => {
    renderWithAuth(
      <WorkspaceShell>
        <div>child content</div>
      </WorkspaceShell>,
      { user: MOCK_USERS.ADMIN },
    );

    expect(
      screen.getByRole("link", { name: /curriculum/i }),
    ).toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "hides the Curriculum link for role %s",
    (role) => {
      renderWithAuth(
        <WorkspaceShell>
          <div>child content</div>
        </WorkspaceShell>,
        { user: MOCK_USERS[role] },
      );

      expect(
        screen.queryByRole("link", { name: /curriculum/i }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("WorkspaceShell parent report navigation", () => {
  it("shows Reports only for a parent", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.PARENT,
    });

    expect(
      screen.getByRole("link", { name: /^reports$/i }),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("link", { name: /parent requests/i }),
    ).not.toBeInTheDocument();
  });

  it("shows Parent requests only for a teacher", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });

    expect(
      screen.getByRole("link", { name: /parent requests/i }),
    ).toBeInTheDocument();

    expect(
      screen.queryByRole("link", { name: /^reports$/i }),
    ).not.toBeInTheDocument();
  });

  it.each(["STUDENT", "ADMIN"] as const)(
    "hides Parent report navigation for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      expect(
        screen.queryByRole("link", { name: /^reports$/i }),
      ).not.toBeInTheDocument();

      expect(
        screen.queryByRole("link", { name: /parent requests/i }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("WorkspaceShell assessments navigation", () => {
  it("shows the Assessments link for a teacher", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });

    expect(
      screen.getByRole("link", { name: /^assessments$/i }),
    ).toBeInTheDocument();
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)(
    "hides the Assessments link for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      expect(
        screen.queryByRole("link", { name: /^assessments$/i }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("WorkspaceShell administrator workspace overview", () => {
  it("describes user administration as an implemented SkillTrack module, not Django-Admin-only or Planned", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(screen.getByText("User administration")).toBeInTheDocument();
    expect(
      screen.getByText(/manage teacher, student, and parent accounts/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/handled through django admin for this prototype/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("User access")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Manage approved accounts and role assignments."),
    ).not.toBeInTheDocument();
  });

  it("links to /workspace/users", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(
      screen.getByRole("link", { name: /manage users/i }),
    ).toHaveAttribute("href", "/workspace/users");
  });

  it("still lists the remaining admin modules as planned", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(screen.getByText("Assessment governance")).toBeInTheDocument();
    expect(screen.getByText("System reports")).toBeInTheDocument();
  });
});

describe("WorkspaceShell users navigation", () => {
  it("shows the Users link for an administrator", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.ADMIN,
    });

    expect(
      screen.getByRole("link", { name: /^users$/i }),
    ).toBeInTheDocument();
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "hides the Users link for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      expect(
        screen.queryByRole("link", { name: /^users$/i }),
      ).not.toBeInTheDocument();
    },
  );
});

describe("WorkspaceShell theme toggle", () => {
  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)(
    "is available to role %s",
    async (role) => {
      renderWithThemeAndAuth(MOCK_USERS[role]);

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: /switch to (dark|light) theme/i }),
        ).toBeEnabled(),
      );
    },
  );

  it("does not change nav link availability for a role when rendered with ThemeProvider", async () => {
    renderWithThemeAndAuth(MOCK_USERS.TEACHER);

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /theme/i })).toBeEnabled(),
    );

    expect(
      screen.getByRole("link", { name: /^assessments$/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^users$/i }),
    ).not.toBeInTheDocument();
  });
});
