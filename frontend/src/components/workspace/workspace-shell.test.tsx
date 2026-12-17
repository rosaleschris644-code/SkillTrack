import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";

const navigationMocks = vi.hoisted(() => ({ pathname: "/workspace" }));
const parentMocks = vi.hoisted(() => ({ loadParentDashboardSummary: vi.fn(), loadLinkedStudents: vi.fn() }));
const studentMocks = vi.hoisted(() => ({ loadStudentDashboardSummary: vi.fn(), loadTeacherDashboardSummary: vi.fn() }));
const auditMocks = vi.hoisted(() => ({ loadAuditLogs: vi.fn() }));
const availabilityMocks = vi.hoisted(() => ({ loadAiAvailability: vi.fn() }));
vi.mock("@/lib/audit-logs/client", () => auditMocks);
vi.mock("@/lib/system-health/ai-availability-client", () => availabilityMocks);
vi.mock("@/lib/assessments/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/assessments/client")>(),
  loadStudentDashboardSummary: studentMocks.loadStudentDashboardSummary,
  loadTeacherDashboardSummary: studentMocks.loadTeacherDashboardSummary,
}));
vi.mock("@/lib/parent-portal/client", () => ({
  loadParentDashboardSummary: parentMocks.loadParentDashboardSummary,
  loadLinkedStudents: parentMocks.loadLinkedStudents,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => navigationMocks.pathname,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));

vi.mock("@/components/workspace/admin-dashboard-summary", () => ({
  AdminDashboardSummaryPanel: ({ recentActivity }: { recentActivity?: ReactNode }) => (
    <section data-admin-operational-dashboard>Admin operational dashboard{recentActivity}</section>
  ),
}));

import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";
import type { SafeUser } from "@/lib/auth/types";
import type { StudentDashboardSummary } from "@/lib/assessments/types";
import { validStudentDashboardSummary } from "@/lib/assessments/student-dashboard-summary.test-fixtures";

beforeEach(() => {
  availabilityMocks.loadAiAvailability.mockReset().mockResolvedValue(null);
  studentMocks.loadTeacherDashboardSummary.mockReset().mockReturnValue(new Promise(() => {}));
  auditMocks.loadAuditLogs.mockReset().mockResolvedValue({ ok: false, status: 503 });
  navigationMocks.pathname = "/workspace";
  parentMocks.loadParentDashboardSummary.mockReset().mockReturnValue(new Promise(() => {}));
  parentMocks.loadLinkedStudents.mockReset().mockResolvedValue({ ok: true, status: 200, data: [] });
  studentMocks.loadStudentDashboardSummary.mockReset().mockReturnValue(new Promise(() => {}));
});

describe("Workspace notification entry", () => {
  it("keeps the Admin operational dashboard visible when activity fails", async () => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS.ADMIN });
    expect(await screen.findByText("Recent activity could not be loaded. No records are shown.")).toBeInTheDocument();
    expect(screen.getByText("Admin operational dashboard")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View audit logs" })).toHaveAttribute("href", "/workspace/audit-logs");
    expect(screen.getAllByRole("region", { name: "Recent Activity" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Recent Activity" }).closest("[data-admin-operational-dashboard]")).not.toBeNull();
    expect(auditMocks.loadAuditLogs).toHaveBeenCalledTimes(1);
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)("does not mount Admin activity for %s", (role) => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS[role] });
    expect(screen.queryByRole("heading", { name: /^Recent Activity$/ })).not.toBeInTheDocument();
    expect(auditMocks.loadAuditLogs).not.toHaveBeenCalled();
  });
  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)("provides one top-bar notification trigger for %s", (role) => {
    renderWithAuth(<WorkspaceShell><p>Workspace content</p></WorkspaceShell>, { user: MOCK_USERS[role] });
    expect(screen.getAllByRole("button", { name: "Open notifications" })).toHaveLength(1);
    // Keep all three 44px controls usable on narrow phones without crowding branding.
    expect(document.querySelector('[data-slot="avatar"]')).toHaveClass("hidden", "min-[400px]:flex");
    expect(screen.queryByRole("dialog", { name: "Notifications" })).not.toBeInTheDocument();
  });
});

function WorkspaceIdentity({ user }: { user: SafeUser }) {
  const value: AuthContextValue = {
    status: "authenticated", user, sessionError: null, isLoggingOut: false,
    acceptUser: () => {}, reloadSession: async () => {}, logout: async () => true,
  };
  return <AuthContext.Provider value={value}><WorkspaceShell /></AuthContext.Provider>;
}

function studentSummary(label: string): StudentDashboardSummary {
  const summary = validStudentDashboardSummary();
  return {
    ...summary,
    next_assessment: { ...summary.next_assessment!, assessment_title: `${label} next assessment` },
    recent_results: summary.recent_results.map((result) => ({ ...result, assessment_title: `${label} result ${result.submission_id}` })),
    performance_trend: summary.performance_trend.map((result) => ({ ...result, assessment_title: `${label} result ${result.submission_id}` })),
    skill_progress: summary.skill_progress.map((skill) => ({ ...skill, skill_name: `${label} skill` })),
  };
}

function deferredSummary() {
  let resolve!: (value: { ok: true; status: 200; data: StudentDashboardSummary }) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<{ ok: true; status: 200; data: StudentDashboardSummary }>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const studentB: SafeUser = { ...MOCK_USERS.STUDENT, id: 13, username: "student.b", first_name: "Student B" };

describe("WorkspaceShell Student identity isolation", () => {
  it("clears loaded Student A analytics and independently loads Student B without remounting the shell", async () => {
    const next = deferredSummary();
    studentMocks.loadStudentDashboardSummary.mockResolvedValueOnce({ ok: true, status: 200, data: studentSummary("A-only") })
      .mockReturnValueOnce(next.promise);
    const view = render(<WorkspaceIdentity user={MOCK_USERS.STUDENT} />);
    const shell = view.container.querySelector("[data-workspace-shell]");
    await screen.findByRole("link", { name: "Start assessment for A-only next assessment" });
    const oldSignal = studentMocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;

    view.rerender(<WorkspaceIdentity user={studentB} />);
    expect(view.container.querySelector("[data-workspace-shell]")).toBe(shell);
    expect(screen.queryAllByText(/A-only/)).toHaveLength(0);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your dashboard summary.");
    expect(oldSignal.aborted).toBe(true);
    expect(studentMocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(2);
    const nextSignal = studentMocks.loadStudentDashboardSummary.mock.calls[1][0] as AbortSignal;
    expect(nextSignal).not.toBe(oldSignal);
    expect(nextSignal.aborted).toBe(false);

    await act(async () => next.resolve({ ok: true, status: 200, data: studentSummary("B-only") }));
    expect(screen.getByRole("link", { name: "Start assessment for B-only next assessment" })).toBeInTheDocument();
    expect(screen.getByText("B-only skill")).toBeInTheDocument();
    expect(screen.queryAllByText(/A-only/)).toHaveLength(0);
    expect(studentMocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it.each(["resolve", "reject"] as const)("ignores a late Student A %s after Student B has loaded", async (outcome) => {
    const old = deferredSummary();
    studentMocks.loadStudentDashboardSummary.mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce({ ok: true, status: 200, data: studentSummary("B-only") });
    const view = render(<WorkspaceIdentity user={MOCK_USERS.STUDENT} />);
    const shell = view.container.querySelector("[data-workspace-shell]");
    const oldSignal = studentMocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={studentB} />);
    expect(view.container.querySelector("[data-workspace-shell]")).toBe(shell);
    expect(oldSignal.aborted).toBe(true);
    await screen.findByRole("link", { name: "Start assessment for B-only next assessment" });
    expect(studentMocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(2);

    await act(async () => {
      if (outcome === "resolve") old.resolve({ ok: true, status: 200, data: studentSummary("A-only") });
      else old.reject(new Error("A-only private failure"));
    });
    expect(screen.getByRole("link", { name: "Start assessment for B-only next assessment" })).toBeInTheDocument();
    expect(screen.queryAllByText(/A-only/)).toHaveLength(0);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the same Student request and summary when only display metadata changes", async () => {
    studentMocks.loadStudentDashboardSummary.mockResolvedValueOnce({ ok: true, status: 200, data: studentSummary("A-only") });
    const view = render(<WorkspaceIdentity user={MOCK_USERS.STUDENT} />);
    await screen.findByRole("link", { name: "Start assessment for A-only next assessment" });
    const signal = studentMocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={{ ...MOCK_USERS.STUDENT, username: "renamed.student", first_name: "Renamed" }} />);
    expect(screen.getByRole("heading", { name: "Welcome back, Renamed." })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start assessment for A-only next assessment" })).toBeInTheDocument();
    expect(signal.aborted).toBe(false);
    expect(studentMocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it.each(["ADMIN", "TEACHER", "PARENT"] as const)("removes Student analytics and aborts its request on transition to %s", async (role) => {
    studentMocks.loadStudentDashboardSummary.mockResolvedValueOnce({ ok: true, status: 200, data: studentSummary("A-only") });
    const view = render(<WorkspaceIdentity user={MOCK_USERS.STUDENT} />);
    const shell = view.container.querySelector("[data-workspace-shell]");
    await screen.findByRole("link", { name: "Start assessment for A-only next assessment" });
    const signal = studentMocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={MOCK_USERS[role]} />);
    expect(view.container.querySelector("[data-workspace-shell]")).toBe(shell);
    expect(view.container.querySelector("[data-student-operational-dashboard]")).not.toBeInTheDocument();
    expect(screen.queryAllByText(/A-only/)).toHaveLength(0);
    expect(signal.aborted).toBe(true);
    expect(studentMocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });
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

describe("WorkspaceShell My Classes navigation", () => {
  it.each(["/workspace/my-classes", "/workspace/my-classes/18", "/workspace/my-classes/18/performance"])("marks list/detail route %s current on desktop and mobile", async (pathname) => {
    navigationMocks.pathname = pathname;
    renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, { user: MOCK_USERS.TEACHER });
    const desktop = screen.getByRole("navigation", { name: "Dashboard navigation" });
    expect(within(desktop).getByRole("link", { name: "My Classes" })).toHaveAttribute("aria-current", "page");
    expect(within(desktop).getByRole("link", { name: "My Classes" })).toHaveAttribute("href", "/workspace/my-classes");
    expect(within(desktop).getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/workspace", "/workspace/my-classes", "/workspace/assessments", "/workspace/question-bank", "/workspace/parent-requests",
    ]);
    const trigger = screen.getByRole("button", { name: "Open navigation menu. Current page: My Classes" });
    await userEvent.setup().click(trigger);
    expect(await screen.findByRole("menuitem", { name: /^My Classes\s*Current$/ })).toHaveAttribute("aria-current", "page");
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)("does not expose My Classes to %s", async (role) => {
    renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, { user: MOCK_USERS[role] });
    expect(screen.queryByRole("link", { name: "My Classes" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Open navigation menu/ }));
    expect(screen.queryByRole("menuitem", { name: /My Classes/ })).not.toBeInTheDocument();
  });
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
  it("renders one consolidated Admin dashboard without legacy tool cards", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.ADMIN,
    });

    expect(
      container.querySelectorAll("[data-admin-operational-dashboard]"),
    ).toHaveLength(1);
    expect(container.querySelector("[data-dashboard-capabilities]")).toBeNull();
    expect(screen.queryByText("Administration tools")).not.toBeInTheDocument();
  });

  it("uses the wider operational-dashboard content layout", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.ADMIN,
    });

    expect(container.querySelector("[data-workspace-content]")).toHaveClass(
      "max-w-[101rem]",
    );
    expect(container.querySelector("main")).toHaveClass("py-6", "lg:px-7");
  });

  it.each(["TEACHER", "STUDENT", "PARENT"] as const)(
    "does not render the Admin dashboard for %s",
    (role) => {
      const { container } = renderWithAuth(<WorkspaceShell />, {
        user: MOCK_USERS[role],
      });
      expect(
        container.querySelector("[data-admin-operational-dashboard]"),
      ).toBeNull();
    },
  );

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
  it("provides Admin-only Audit Logs navigation and active desktop/mobile state", () => {
    navigationMocks.pathname = "/workspace/audit-logs";
    const view = renderWithAuth(<WorkspaceShell><div>audit content</div></WorkspaceShell>, { user: MOCK_USERS.ADMIN });
    expect(screen.getByRole("link", { name: "Audit Logs" })).toHaveAttribute("href", "/workspace/audit-logs");
    expect(screen.getByRole("link", { name: "Audit Logs" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /Current page: Audit Logs/ })).toBeInTheDocument();
    view.unmount();
    for (const role of ["TEACHER", "STUDENT", "PARENT"] as const) {
      const other = renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, { user: MOCK_USERS[role] });
      expect(screen.queryByRole("link", { name: "Audit Logs" })).not.toBeInTheDocument();
      other.unmount();
    }
  });
  it("provides Admin-only System Health navigation and current-page state", () => {
    navigationMocks.pathname = "/workspace/system-health";
    const view = renderWithAuth(<WorkspaceShell><div>health content</div></WorkspaceShell>, { user: MOCK_USERS.ADMIN });
    expect(screen.getByRole("link", { name: "System Health" })).toHaveAttribute("href", "/workspace/system-health");
    expect(screen.getByRole("link", { name: "System Health" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: /Current page: System Health/ })).toBeInTheDocument();
    view.unmount();
    for (const role of ["TEACHER", "STUDENT", "PARENT"] as const) {
      const other = renderWithAuth(<WorkspaceShell><div>content</div></WorkspaceShell>, { user: MOCK_USERS[role] });
      expect(screen.queryByRole("link", { name: "System Health" })).not.toBeInTheDocument();
      other.unmount();
    }
  });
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
        level: 4,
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
      summary!.contains(workflows),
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
  it("shows the Parent operational dashboard and exactly one Report Access action", () => {
    const { container } = renderWithAuth(<WorkspaceShell />, {
      user: MOCK_USERS.PARENT,
    });

    expect(
      screen.getByRole("heading", { name: /^report access$/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^view reports$/i }),
    ).toHaveAttribute("href", "/workspace/reports");

    expect(container.querySelectorAll("[data-workspace-tool]")).toHaveLength(
      1,
    );
    expect(container.querySelector("[data-parent-operational-dashboard]")).toBeInTheDocument();
    expect(parentMocks.loadLinkedStudents).toHaveBeenCalledTimes(1);
    expect(parentMocks.loadParentDashboardSummary).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: /^view reports$/i })).toHaveLength(1);
    expect(screen.queryByRole("region", { name: "Family tools" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Welcome back, Pat." })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Account details" })).toBeInTheDocument();
  });

  it.each(["ADMIN", "TEACHER", "STUDENT"] as const)("does not mount or fetch the Parent dashboard for %s", (role) => {
    const { container } = renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS[role] });
    expect(container.querySelector("[data-parent-operational-dashboard]")).not.toBeInTheDocument();
    expect(parentMocks.loadParentDashboardSummary).not.toHaveBeenCalled();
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

  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)(
    "uses the expanded centered width and layered canvas for the %s operational dashboard",
    (role) => {
      const { container } = renderWithAuth(<WorkspaceShell />, {
        user: MOCK_USERS[role],
      });

      expect(container.querySelector("[data-workspace-content]")).toHaveClass(
        "op-layout",
        "max-w-[101rem]",
      );
      expect(container.querySelector("main")).toHaveClass("bg-canvas");
      if (role === "STUDENT") expect(container.querySelector("main")).toHaveClass("py-3", "lg:px-7");
    },
  );

  it.each(["ADMIN", "TEACHER", "STUDENT", "PARENT"] as const)("preserves the normal content width on non-dashboard %s pages", (role) => {
    const { container } = renderWithAuth(
      <WorkspaceShell>
        <div>Teacher page</div>
      </WorkspaceShell>,
      { user: MOCK_USERS[role] },
    );

    expect(container.querySelector("[data-workspace-content]")).toHaveClass(
      "op-layout-standard",
    );
    expect(
      container.querySelector("[data-workspace-content]"),
    ).not.toHaveClass("max-w-[90rem]");
    expect(container.querySelector("[data-workspace-content]")).not.toHaveClass("max-w-[101rem]");
    expect(container.querySelector("main")).not.toHaveClass("py-3");
    expect(parentMocks.loadParentDashboardSummary).not.toHaveBeenCalled();
  });

  it.each([
    "/workspace/users",
    "/workspace/school-setup",
    "/workspace/curriculum",
    "/workspace/audit-logs",
    "/workspace/system-health",
  ])("uses the wide operational layout at %s", (path) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>List</div></WorkspaceShell>, {
      user: MOCK_USERS.ADMIN,
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-wide");
  });

  it("uses the wide operational layout and gutters for the Teacher My Classes list", () => {
    navigationMocks.pathname = "/workspace/my-classes";
    const { container } = renderWithAuth(<WorkspaceShell><div>Classes</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-wide");
    expect(screen.getByRole("main")).toHaveClass("px-4", "sm:px-6", "lg:px-8");
  });

  it.each([
    ["STUDENT", "/workspace/assigned", "op-layout-wide"],
    ["STUDENT", "/workspace/assigned/51", "op-layout-standard"],
    ["PARENT", "/workspace/assigned", "op-layout-standard"],
  ] as const)("scopes the wide Student list layout to the exact route for %s at %s", (role, path, layout) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Assessment content</div></WorkspaceShell>, {
      user: MOCK_USERS[role],
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass(layout);
  });

  it.each([
    ["PARENT", "/workspace/reports", "op-layout-wide"],
    ["PARENT", "/workspace/reports/41", "op-layout-wide"],
    ["TEACHER", "/workspace/reports/not-valid", "op-layout-wide"],
    ["PARENT", "/workspace/reports-old", "op-layout-standard"],
  ] as const)("scopes Parent report spacing for %s at %s", (role, path, layout) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Report content</div></WorkspaceShell>, {
      user: MOCK_USERS[role],
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass(layout);
    expect(screen.getByRole("main")).toHaveClass(layout === "op-layout-wide" ? "lg:px-8" : "lg:px-10");
  });

  it.each([
    ["STUDENT", "/workspace/assigned/51", true],
    ["STUDENT", "/workspace/assigned", false],
    ["TEACHER", "/workspace/assigned/51", false],
  ] as const)("scopes the preparation layout selector for %s at %s", (role, path, preparationLayout) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Assessment content</div></WorkspaceShell>, {
      user: MOCK_USERS[role],
    });
    expect(container.querySelector("[data-workspace-content]")?.className.includes(":has(:is([data-assessment-pre-start],[data-assessment-active],[data-assessment-results],[data-assessment-support]))"))
      .toBe(preparationLayout);
  });

  it.each([
    "/workspace/assessments/new/other",
    "/workspace/assessments/0",
    "/workspace/assessments/08",
    "/workspace/assessments/9007199254740992",
    "/workspace/assessments/0/edit",
    "/workspace/assessments/08/edit",
    "/workspace/assessments/new/edit",
    "/workspace/assessments/9007199254740992/edit",
    "/workspace/assessments/8/edit/other",
    "/workspace/assessments/assign/08",
    "/workspace/assessments/assign/9007199254740992",
    "/workspace/assessments/assign/0/results",
    "/workspace/assessments/assign/08/results",
    "/workspace/assessments/assign/new/results",
    "/workspace/assessments/assign/9007199254740992/results",
    "/workspace/assessments/assign/08/results/10",
    "/workspace/assessments/assign/8/results/010",
    "/workspace/assessments/assign/8/results/0",
    "/workspace/assessments/assign/8/results/9007199254740992",
    "/workspace/assessments/assign/8/results/10/extra",
    "/workspace/my-classes/18/other",
    "/workspace/my-classes/18/performance/history",
    "/workspace/my-classes/0/performance",
    "/workspace/my-classes/01/performance",
    "/workspace/my-classes/9007199254740992/performance",
    "/workspace/my-classes/01",
    "/workspace/my-classes/9007199254740992",
  ])("preserves the standard layout for nested route %s", (path) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Editor</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-standard");
    expect(screen.getByRole("main")).toHaveClass("lg:px-10");
  });

  it.each([
    "/workspace/assessments",
    "/workspace/assessments/new",
    "/workspace/assessments/8",
    "/workspace/assessments/9007199254740991",
    "/workspace/assessments/8/edit",
    "/workspace/assessments/9007199254740991/edit",
    "/workspace/assessments/assign",
    "/workspace/assessments/assign/8",
    "/workspace/assessments/assign/9007199254740991",
    "/workspace/assessments/assign/8/results",
    "/workspace/assessments/assign/9007199254740991/results",
    "/workspace/assessments/assign/8/results/10",
    "/workspace/assessments/assign/9007199254740991/results/9007199254740991",
    "/workspace/my-classes/18",
    "/workspace/my-classes/18/performance",
    "/workspace/my-classes/9007199254740991/performance",
  ])("uses the wide operational layout and gutters for exact Teacher detail URL %s", (path) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Class details</div></WorkspaceShell>, {
      user: MOCK_USERS.TEACHER,
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-wide");
    expect(screen.getByRole("main")).toHaveClass("px-4", "sm:px-6", "lg:px-8");
  });

  it.each([
    "/workspace/assessments",
    "/workspace/assessments/new",
    "/workspace/assessments/8",
    "/workspace/assessments/8/edit",
    "/workspace/assessments/assign/8/results",
    "/workspace/my-classes",
    "/workspace/my-classes/18",
    "/workspace/my-classes/18/performance",
  ])("preserves the standard layout when another role visits %s", (path) => {
    navigationMocks.pathname = path;
    const { container } = renderWithAuth(<WorkspaceShell><div>Unavailable</div></WorkspaceShell>, {
      user: MOCK_USERS.STUDENT,
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-standard");
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)("keeps the individual result standard for %s", (role) => {
    navigationMocks.pathname = "/workspace/assessments/assign/8/results/10";
    const { container } = renderWithAuth(<WorkspaceShell><div>Unavailable</div></WorkspaceShell>, {
      user: MOCK_USERS[role],
    });
    expect(container.querySelector("[data-workspace-content]")).toHaveClass("op-layout-standard");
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
    ).toHaveClass("text-welcome-heading", "[overflow-wrap:anywhere]");
    if (role === "STUDENT") {
      const welcome = screen.getByRole("heading", { name: `Welcome back, ${firstName}.` });
      expect(welcome).toHaveClass("mt-2", "max-lg:mt-1", "max-sm:text-xl", "sm:max-lg:text-2xl");
      expect(screen.getByText(description)).toHaveClass("text-sm", "lg:text-base", "max-lg:leading-5");
    }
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
    ["STUDENT", "Learning tools", "Assigned assessments"],
    ["PARENT", "Report Access", "View reports"],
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
      ["Dashboard", "Users", "School Setup", "Curriculum", "Audit Logs", "System Health"],
    ],
    [
      "TEACHER",
      "/workspace/parent-requests",
      "Parent requests",
      ["Dashboard", "My Classes", "Assessments", "Question Bank", "Parent requests"],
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
      /--font-sans:\s*var\(--font-geist-sans,\s*ui-sans-serif,\s*system-ui,\s*sans-serif\);/,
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

function teacherFixture(title: string) {
  return {
    assessments_total: 1, assessments_draft: 0, assessments_published: 1,
    assignments_total: 1, submissions_total: 1, recommendations_pending: 0,
    responses_needing_review: 0, parent_requests_pending: 0, grading_attention: [],
    active_assessments: [{
      assessment_id: 61, title, subject: "Math", grade_level: "Grade 8",
      assigned_students: 1, submitted_students: 1, responses_needing_review: 0,
    }],
  };
}

describe("Teacher dashboard ownership", () => {
  it("drops loaded academic data on a Teacher identity replacement", async () => {
    studentMocks.loadTeacherDashboardSummary
      .mockResolvedValueOnce({ ok: true, status: 200, data: teacherFixture("Prior Teacher-only assessment") })
      .mockResolvedValueOnce({ ok: false, status: 403 });
    const view = render(<WorkspaceIdentity user={MOCK_USERS.TEACHER} />);
    await screen.findByText("Prior Teacher-only assessment");
    const signal = studentMocks.loadTeacherDashboardSummary.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={{ ...MOCK_USERS.TEACHER, id: 98, first_name: "New Teacher" }} />);
    expect(screen.queryByText("Prior Teacher-only assessment")).not.toBeInTheDocument();
    expect(signal.aborted).toBe(true);
    expect(await screen.findByText("Dashboard summary unavailable")).toBeVisible();
  });

  it("ignores a held academic response after Teacher A to B to A", async () => {
    let respond!: (value: unknown) => void;
    studentMocks.loadTeacherDashboardSummary.mockReturnValueOnce(new Promise(done=>{respond=done;}))
      .mockResolvedValueOnce({ok:true,status:200,data:teacherFixture("Teacher B assessment")})
      .mockResolvedValueOnce({ok:true,status:200,data:teacherFixture("Current A assessment")});
    const view=render(<WorkspaceIdentity user={MOCK_USERS.TEACHER} />);
    const signal=studentMocks.loadTeacherDashboardSummary.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={{...MOCK_USERS.TEACHER,id:98}} />);
    await screen.findByText("Teacher B assessment");
    view.rerender(<WorkspaceIdentity user={MOCK_USERS.TEACHER} />);
    await screen.findByText("Current A assessment");
    await act(async()=>respond({ok:true,status:200,data:teacherFixture("Obsolete A assessment")}));
    expect(signal.aborted).toBe(true);
    expect(screen.queryByText("Obsolete A assessment")).not.toBeInTheDocument();
  });

  it.each(["ADMIN", "STUDENT", "PARENT"] as const)("excludes AI status and its network read for %s", (role) => {
    renderWithAuth(<WorkspaceShell />, { user: MOCK_USERS[role] });
    expect(screen.queryByRole("region", { name: "AI Service Status" })).not.toBeInTheDocument();
    expect(availabilityMocks.loadAiAvailability).not.toHaveBeenCalled();
  });

  it("ignores late availability responses across A to B to A while keeping the summary independent", async () => {
    let finish!: (result: unknown) => void;
    availabilityMocks.loadAiAvailability.mockReturnValueOnce(new Promise(done => { finish = done; }))
      .mockResolvedValueOnce({ status: "ONLINE", valid_for_seconds: 120 })
      .mockRejectedValueOnce(new Error("Temporary status failure"));
    studentMocks.loadTeacherDashboardSummary.mockResolvedValue({ ok: true, status: 200, data: teacherFixture("Fictional active assessment") });
    const view = render(<WorkspaceIdentity user={MOCK_USERS.TEACHER} />);
    await waitFor(() => expect(availabilityMocks.loadAiAvailability).toHaveBeenCalledTimes(1));
    const old = availabilityMocks.loadAiAvailability.mock.calls[0][0] as AbortSignal;
    view.rerender(<WorkspaceIdentity user={{...MOCK_USERS.TEACHER,id:98}} />);
    expect(await screen.findByText("Online", { exact: true })).toBeVisible();
    view.rerender(<WorkspaceIdentity user={MOCK_USERS.TEACHER} />);
    expect(await screen.findByText("Unknown", { exact: true })).toBeVisible();
    await act(async () => finish({ status: "OFFLINE", valid_for_seconds: 120 }));
    expect(old.aborted).toBe(true);
    expect(screen.queryByText("Offline", { exact: true })).not.toBeInTheDocument();
    expect(await screen.findByText("Fictional active assessment")).toBeVisible();
    expect(screen.getByRole("link", { name: "Create assessment" })).toBeVisible();
  });
});
