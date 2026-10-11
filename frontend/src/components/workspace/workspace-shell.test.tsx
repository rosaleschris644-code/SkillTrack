import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";

const navigationMocks = vi.hoisted(() => ({ pathname: "/workspace" }));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMocks.pathname,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import type { SafeUser } from "@/lib/auth/types";

beforeEach(() => {
  navigationMocks.pathname = "/workspace";
});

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

describe("WorkspaceShell Question Bank navigation", () => {
  it("shows a dedicated Question Bank link for a teacher", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });

    expect(screen.getByRole("link", { name: /^question bank$/i })).toHaveAttribute(
      "href",
      "/workspace/question-bank",
    );
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)(
    "hides Question Bank navigation for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });
      expect(screen.queryByRole("link", { name: /^question bank$/i })).not.toBeInTheDocument();
    },
  );

  it("marks Question Bank current without marking Assessments current", () => {
    navigationMocks.pathname = "/workspace/question-bank";
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });
    expect(screen.getByRole("link", { name: /^question bank$/i })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /^assessments$/i })).not.toHaveAttribute("aria-current");
  });
});

describe("WorkspaceShell administrator workspace overview", () => {
  it("shows School Setup as a real dashboard action", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(
      screen.getByRole("heading", { name: "School setup", level: 3 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Open school setup" }),
    ).toHaveAttribute("href", "/workspace/school-setup");
  });

  it("describes user administration as an implemented SkillTrack capability card, not Django-Admin-only or Planned", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(screen.getByText("User administration")).toBeInTheDocument();
    expect(
      screen.getByText(/manage teacher, student, and parent accounts/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/handled through django admin for this prototype/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/advanced administration remains available through django admin/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("User access")).not.toBeInTheDocument();
    expect(
      screen.queryByText("Manage approved accounts and role assignments."),
    ).not.toBeInTheDocument();
  });

  it("shows a Curriculum configuration capability card", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(screen.getByText("Curriculum configuration")).toBeInTheDocument();
    expect(
      screen.getByText(
        /manage frameworks, grade levels, subjects, and curriculum offerings/i,
      ),
    ).toBeInTheDocument();
  });

  it("links all three administration actions to their existing routes", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(
      screen.getByRole("link", { name: /open school setup/i }),
    ).toHaveAttribute("href", "/workspace/school-setup");
    expect(
      screen.getByRole("link", { name: /manage users/i }),
    ).toHaveAttribute("href", "/workspace/users");
    expect(
      screen.getByRole("link", { name: /manage curriculum/i }),
    ).toHaveAttribute("href", "/workspace/curriculum");

    const supportingActions = screen.getByRole("navigation", {
      name: "Administration tools supporting actions",
    });
    expect(supportingActions).toHaveClass("sm:grid-cols-2");
    expect(supportingActions).not.toHaveClass("lg:grid-cols-3");
  });

  it("does not show speculative administration modules", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(screen.queryByText("Assessment governance")).not.toBeInTheDocument();
    expect(screen.queryByText("System reports")).not.toBeInTheDocument();
  });

  it("does not render a Teacher, Student, or Parent capability card", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });

    expect(
      screen.queryByRole("link", { name: /open assessments/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /view assigned assessments/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^view reports$/i }),
    ).not.toBeInTheDocument();
  });
});

describe("WorkspaceShell teacher workspace overview", () => {
  it("renders one consolidated operational dashboard without legacy Teacher tools", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.TEACHER,
    });

    expect(
      container.querySelectorAll("[data-teacher-operational-dashboard]"),
    ).toHaveLength(1);
    expect(
      screen.queryByRole("region", { name: "Teaching tools" }),
    ).not.toBeInTheDocument();
    expect(
      container.querySelector("[data-dashboard-capabilities]"),
    ).not.toBeInTheDocument();
  });

  it("does not render the Teacher operational dashboard for other roles", () => {
    for (const role of ["ADMIN", "STUDENT", "PARENT"] as const) {
      const { container, unmount } = renderWithAuth(<WorkspaceShell />, {
        user: MOCK_USERS[role],
      });
      expect(
        container.querySelector("[data-teacher-operational-dashboard]"),
      ).toBeNull();
      unmount();
    }
  });

  it("places the Teacher operational dashboard after the welcome header", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.TEACHER,
    });

    const welcome = screen.getByRole("heading", {
      name: "Welcome back, Terry.",
    }).closest("section");
    const dashboard = container.querySelector(
      "[data-teacher-operational-dashboard]",
    );

    expect(welcome).not.toBeNull();
    expect(dashboard).not.toBeNull();
    expect(
      welcome!.compareDocumentPosition(dashboard!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("does not render an Admin or Parent capability card", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.TEACHER });

    expect(
      screen.queryByRole("link", { name: /manage users/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /^view reports$/i }),
    ).not.toBeInTheDocument();
  });
});

describe("WorkspaceShell student workspace overview", () => {
  it("shows exactly one implemented capability card: Assigned assessments", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.STUDENT,
    });

    expect(
      screen.getByRole("heading", {
        name: /^assigned assessments$/i,
        level: 3,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /view assigned assessments/i }),
    ).toHaveAttribute("href", "/workspace/assigned");

    expect(container.querySelectorAll("[data-workspace-tool]")).toHaveLength(
      1,
    );
  });

  it("still renders the live Student summary panel", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.STUDENT });

    expect(screen.getByText("Live summary")).toBeInTheDocument();
  });

  it("places live Student progress before the Assigned Assessments workflow", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.STUDENT });

    const summary = screen
      .getByRole("heading", { name: "Assessment progress" })
      .closest("section");
    const workflows = screen.getByRole("region", { name: "Learning tools" });

    expect(summary).not.toBeNull();
    expect(
      summary!.compareDocumentPosition(workflows) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("does not render an Admin or Teacher capability card", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.STUDENT });

    expect(
      screen.queryByRole("link", { name: /manage users/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /open assessments/i }),
    ).not.toBeInTheDocument();
  });
});

describe("WorkspaceShell parent workspace overview", () => {
  it("shows exactly one implemented capability card: Reports", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.PARENT,
    });

    expect(
      screen.getByRole("heading", { name: /^reports$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^view reports$/i }),
    ).toHaveAttribute("href", "/workspace/reports");

    expect(container.querySelectorAll("[data-workspace-tool]")).toHaveLength(
      1,
    );
  });

  it("does not expose any report contents on the workspace home", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.PARENT });

    expect(screen.queryByText(/earned/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown/i)).not.toBeInTheDocument();
  });

  it("does not render an Admin or Teacher capability card", () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.PARENT });

    expect(
      screen.queryByRole("link", { name: /manage users/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /open assessments/i }),
    ).not.toBeInTheDocument();
  });
});

describe("WorkspaceShell removed status banners", () => {
  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)(
    "no longer shows the generic 'Your workspace is ready' banner for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS[role] });

      expect(
        screen.queryByText("Your workspace is ready"),
      ).not.toBeInTheDocument();
    },
  );

  it("uses the expanded centered width and layered canvas only for the Teacher landing page", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.TEACHER,
    });

    expect(container.querySelector("[data-workspace-content]")).toHaveClass(
      "w-full",
      "max-w-[90rem]",
    );
    expect(container.querySelector("main")).toHaveClass(
      "bg-[#f2f6fa]",
      "dark:bg-background",
    );
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)(
    "preserves the existing landing-page width for role %s",
    (role) => {
      const { container } = renderWithAuth(<WorkspaceShell />, {
        user: MOCK_USERS[role],
      });

      expect(container.querySelector("[data-workspace-content]")).toHaveClass(
        "max-w-6xl",
      );
      expect(
        container.querySelector("[data-workspace-content]"),
      ).not.toHaveClass("max-w-[90rem]");
      expect(container.querySelector("main")).not.toHaveClass(
        "bg-[#f2f6fa]",
      );
    },
  );

  it("preserves the normal content width on non-dashboard Teacher pages", () => {
    const { container } = renderWithAuth(
      <WorkspaceShell>
        <div>Teacher page</div>
      </WorkspaceShell>,
      { user: MOCK_USERS.TEACHER },
    );

    expect(container.querySelector("[data-workspace-content]")).toHaveClass(
      "max-w-6xl",
    );
    expect(
      container.querySelector("[data-workspace-content]"),
    ).not.toHaveClass("max-w-[90rem]");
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

describe("WorkspaceShell dashboard terminology and current navigation", () => {
  it.each([
    [
      "ADMIN",
      "Administrator",
      "Admin",
      "Ada",
      "Manage your school's setup, users, and curriculum.",
    ],
    [
      "TEACHER",
      "Teacher",
      "Teacher",
      "Terry",
      "Review assessment activity and continue your teaching tasks.",
    ],
    [
      "STUDENT",
      "Student",
      "Student",
      "Sam",
      "Check your assessment progress and continue your learning.",
    ],
    [
      "PARENT",
      "Parent",
      "Parent",
      "Pat",
      "Access approved reports and stay informed about your learner's progress.",
    ],
  ] as const)("personalizes the %s dashboard greeting", (role, roleLabel, dashboardLabel, firstName, description) => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS[role],
    });

    const dashboard = screen.getByRole("link", { name: /dashboard/i });
    expect(dashboard).toHaveAttribute("href", "/workspace");
    expect(dashboard).toHaveAttribute("aria-current", "page");
    expect(
      within(screen.getByRole("main")).getByText(`${dashboardLabel} dashboard`, {
        selector: "p",
      }),
    ).toHaveClass("uppercase");
    expect(
      screen.getByRole("heading", { name: `Welcome back, ${firstName}.` }),
    ).toBeInTheDocument();
    expect(screen.getByText(description)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/\bworkspace\b/i);
  });

  it.each([
    ["ADMIN", "Administrator"],
    ["TEACHER", "Teacher"],
    ["STUDENT", "Student"],
    ["PARENT", "Parent"],
  ] as const)(
    "falls back to the %s role label when the first name is blank",
    (role, roleLabel) => {
      renderWithAuth(<WorkspaceShell />, {
        user: { ...MOCK_USERS[role], first_name: "   " },
      });

      expect(
        screen.getByRole("heading", {
          name: `Welcome back, ${roleLabel}.`,
        }),
      ).toBeInTheDocument();
    },
  );

  it.each([
    ["ADMIN", "/workspace/users", "Users"],
    ["TEACHER", "/workspace/assessments", "Assessments"],
    ["STUDENT", "/workspace/assigned", "Assigned assessments"],
    ["PARENT", "/workspace/reports", "Reports"],
  ] as const)(
    "keeps the %s child navigation current instead of Dashboard",
    (role, pathname, childLabel) => {
      navigationMocks.pathname = pathname;
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      expect(screen.getByRole("link", { name: /dashboard/i })).not.toHaveAttribute(
        "aria-current",
      );
      expect(screen.getByRole("link", { name: childLabel })).toHaveAttribute(
        "aria-current",
        "page",
      );
    },
  );

  it("keeps role dashboards while removing planned-module promotion", () => {
    const { unmount } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.TEACHER,
    });
    expect(
      document.querySelector("[data-teacher-operational-dashboard]"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Planned modules" })).not.toBeInTheDocument();
    expect(screen.queryByText("Looking ahead")).not.toBeInTheDocument();
    unmount();

    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.STUDENT });
    expect(screen.getByRole("heading", { name: "Assigned assessments" })).toBeInTheDocument();
    expect(screen.getByText("Live summary")).toBeInTheDocument();
  });

  it.each([
    ["ADMIN", "Administration tools", "School setup"],
    ["STUDENT", "Learning tools", "Assigned assessments"],
    ["PARENT", "Family tools", "Reports"],
  ] as const)(
    "gives %s one clear primary action and no planned-module section",
    (role, toolsHeading, primaryLabel) => {
      const { container } = renderWithAuth(<WorkspaceShell />, {
        user: MOCK_USERS[role],
      });

      const capabilities = screen.getByRole("region", {
        name: toolsHeading,
      });
      const primaryActions = Array.from(
        container.querySelectorAll('[data-primary-action="true"]'),
      );

      expect(capabilities).toBeInTheDocument();
      expect(primaryActions).toHaveLength(1);
      expect(primaryActions[0]).toHaveTextContent(primaryLabel);
      const workflowLayout = container.querySelector(
        "[data-primary-workflow-layout]",
      );
      expect(workflowLayout).toBeInTheDocument();
      expect(workflowLayout).not.toHaveClass("max-w-4xl");
      expect(container.querySelector("[data-planned-modules]")).toBeNull();
    },
  );
});

describe("WorkspaceShell School Setup navigation", () => {
  it("shows the School Setup link for an administrator", () => {
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.ADMIN,
    });

    expect(
      screen.getByRole("link", { name: /^school setup$/i }),
    ).toHaveAttribute("href", "/workspace/school-setup");
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "hides the School Setup link for role %s",
    (role) => {
      renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      expect(
        screen.queryByRole("link", { name: /^school setup$/i }),
      ).not.toBeInTheDocument();
    },
  );

  it("marks School Setup current on its route", () => {
    navigationMocks.pathname = "/workspace/school-setup";
    renderWithAuth(<WorkspaceShell><div>child content</div></WorkspaceShell>, {
      user: MOCK_USERS.ADMIN,
    });

    expect(
      screen.getByRole("link", { name: /^school setup$/i }),
    ).toHaveAttribute("aria-current", "page");
  });
});

describe("WorkspaceShell layout height", () => {
  it("stretches the shell in a column flex layout so the sidebar/main row can grow to fill the viewport", () => {
    const { container } = renderWithAuth(
      <WorkspaceShell>
        <div>child content</div>
      </WorkspaceShell>,
      { user: MOCK_USERS.TEACHER },
    );

    const shell = container.querySelector("[data-workspace-shell]");
    expect(shell).toHaveClass("flex", "min-h-svh", "flex-col");

    const columns = container.querySelector("[data-workspace-columns]");
    expect(columns).toHaveClass("flex-1");
  });

  it("applies the same stretching layout regardless of route/content length", () => {
    const { container: shortPage } = renderWithAuth(
      <WorkspaceShell>
        <div>short</div>
      </WorkspaceShell>,
      { user: MOCK_USERS.TEACHER },
    );
    const { container: defaultPage } = renderWithAuth(
      <WorkspaceShell />,
      { user: MOCK_USERS.TEACHER },
    );

    expect(
      shortPage.querySelector("[data-workspace-columns]"),
    ).toHaveClass("flex-1");
    expect(
      defaultPage.querySelector("[data-workspace-columns]"),
    ).toHaveClass("flex-1");
  });
});

describe("WorkspaceShell desktop geometry", () => {
  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)(
    "uses the same viewport-wide shell and fixed sidebar track for role %s",
    (role) => {
      const { container } = renderWithAuth(
        <WorkspaceShell>
          <div>child content</div>
        </WorkspaceShell>,
        { user: MOCK_USERS[role] },
      );

      const headerInner = container.querySelector(
        "[data-workspace-header-inner]",
      );
      const columns = container.querySelector("[data-workspace-columns]");

      expect(headerInner).toHaveClass("w-full");
      expect(headerInner).not.toHaveClass("mx-auto", "max-w-[90rem]");
      expect(columns).toHaveClass(
        "w-full",
        "lg:grid-cols-[15rem_minmax(0,1fr)]",
      );
      expect(columns).not.toHaveClass("mx-auto", "max-w-[90rem]");
    },
  );
});

describe("WorkspaceShell mobile navigation", () => {
  it.each([
    [
      "ADMIN",
      "/workspace/school-setup",
      "School Setup",
      ["Dashboard", "Users", "School Setup", "Curriculum"],
    ],
    [
      "TEACHER",
      "/workspace/parent-requests",
      "Parent requests",
      ["Dashboard", "Assessments", "Question Bank", "Parent requests"],
    ],
    [
      "STUDENT",
      "/workspace/assigned",
      "Assigned assessments",
      ["Dashboard", "Assigned assessments"],
    ],
    [
      "PARENT",
      "/workspace/reports",
      "Reports",
      ["Dashboard", "Reports"],
    ],
  ] as const)(
    "shows only the permitted %s destinations and identifies the current page",
    async (role, pathname, currentLabel, expectedLabels) => {
      navigationMocks.pathname = pathname;
      const user = userEvent.setup();
      renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, {
        user: MOCK_USERS[role],
      });

      const trigger = screen.getByRole("button", {
        name: `Open navigation menu. Current page: ${currentLabel}`,
      });
      expect(trigger).toHaveAttribute("aria-expanded", "false");

      await user.click(trigger);

      const menu = await screen.findByRole("menu");
      const menuItems = within(menu).getAllByRole("menuitem");
      expect(menuItems).toHaveLength(expectedLabels.length);
      for (const label of expectedLabels) {
        expect(
          within(menu).getByRole("menuitem", {
            name: new RegExp(`^${label}(?:\\s*Current)?$`, "i"),
          }),
        ).toBeInTheDocument();
      }
      expect(
        within(menu).getByRole("menuitem", {
          name: new RegExp(`^${currentLabel}\\s*Current$`, "i"),
        }),
      ).toHaveAttribute("aria-current", "page");
    },
  );

  it("closes on Escape and restores focus to the navigation trigger", async () => {
    const user = userEvent.setup();
    renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });
    const trigger = screen.getByRole("button", {
      name: /open navigation menu/i,
    });

    await user.click(trigger);
    expect(await screen.findByRole("menu")).toBeInTheDocument();

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("resets an open menu when the current route changes", async () => {
    const user = userEvent.setup();
    const view = renderWithAuth(
      <WorkspaceShell><div>content</div></WorkspaceShell>,
      { user: MOCK_USERS.TEACHER },
    );

    await user.click(screen.getByRole("button", { name: /open navigation menu/i }));
    expect(await screen.findByRole("menu")).toBeInTheDocument();

    navigationMocks.pathname = "/workspace/assessments";
    view.rerender(<WorkspaceShell><div>content</div></WorkspaceShell>);

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Open navigation menu. Current page: Assessments",
      }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("keeps compact mobile header controls and the desktop navigation", () => {
    const { container } = renderWithAuth(
      <WorkspaceShell><div>content</div></WorkspaceShell>,
      { user: MOCK_USERS.PARENT },
    );

    expect(container.querySelector("[data-workspace-header-inner]")).toHaveClass(
      "min-h-14",
      "sm:min-h-16",
    );
    expect(screen.getByLabelText("Initials for Pat Parent")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /theme/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /sign out/i })).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Dashboard navigation" }),
    ).toHaveClass("hidden", "lg:block");
  });

  it("maps the global sans token to Geist for portal-rendered content", () => {
    const globalsCss = readFileSync(
      resolve(process.cwd(), "src/app/globals.css"),
      "utf8",
    );

    expect(globalsCss).toMatch(
      /--font-sans:\s*var\(--font-geist-sans\);/,
    );
    expect(globalsCss).not.toMatch(/--font-sans:\s*var\(--font-sans\);/);
  });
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
