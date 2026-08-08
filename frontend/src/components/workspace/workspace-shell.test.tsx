import { describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  usePathname: () => "/workspace",
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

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
