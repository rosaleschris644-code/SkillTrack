import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAdminDashboardSummary: vi.fn(),
  loadAuditLogs: vi.fn(),
}));

vi.mock("@/lib/audit-logs/client", () => ({ loadAuditLogs: mocks.loadAuditLogs }));
vi.mock("@/lib/academics/client", () => ({
  loadAdminDashboardSummary: (...args: unknown[]) =>
    mocks.loadAdminDashboardSummary(...args),
}));

import { AdminDashboardSummaryPanel } from "@/components/workspace/admin-dashboard-summary";
import { AdminRecentActivity } from "@/components/workspace/admin-recent-activity";
import type { AdminDashboardSummary } from "@/lib/academics/types";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

const currentSummary: AdminDashboardSummary = {
  active_academic_year: {
    id: 8,
    name: "A deliberately long Academic Year 2026-2027 name",
    starts_on: "2026-06-01",
    ends_on: "2027-03-31",
    state: "CURRENT",
  },
  operational_reference_date: "2026-10-12",
  school_setup: {
    sections_total: 8,
    sections_without_active_classes: 2,
    active_teaching_classes_total: 7,
    active_teaching_classes_without_primary_teacher: 1,
    active_students_total: 90,
    active_students_without_relevant_enrollment: 3,
  },
  curriculum: {
    effective_active_offerings_total: 18,
    effective_active_offerings_without_active_skills: 2,
    active_year_grade_levels_without_offerings: 1,
  },
  accounts: { managed_accounts_awaiting_setup: 4 },
};

function healthySummary(): AdminDashboardSummary {
  return {
    ...structuredClone(currentSummary),
    school_setup: {
      sections_total: 8,
      sections_without_active_classes: 0,
      active_teaching_classes_total: 7,
      active_teaching_classes_without_primary_teacher: 0,
      active_students_total: 90,
      active_students_without_relevant_enrollment: 0,
    },
    curriculum: {
      effective_active_offerings_total: 18,
      effective_active_offerings_without_active_skills: 0,
      active_year_grade_levels_without_offerings: 0,
    },
    accounts: { managed_accounts_awaiting_setup: 0 },
  };
}

function unavailableYearSummary(
  state: "ENDED" | null,
): AdminDashboardSummary {
  const summary = healthySummary();
  return {
    ...summary,
    active_academic_year:
      state === null
        ? null
        : { ...summary.active_academic_year!, state: "ENDED" },
    operational_reference_date: null,
    school_setup: {
      ...summary.school_setup,
      sections_total: null,
      sections_without_active_classes: null,
      active_teaching_classes_total: null,
      active_teaching_classes_without_primary_teacher: null,
      active_students_without_relevant_enrollment: null,
    },
    curriculum: {
      ...summary.curriculum,
      active_year_grade_levels_without_offerings: null,
    },
  };
}

function resolveSummary(summary: AdminDashboardSummary = currentSummary) {
  mocks.loadAdminDashboardSummary.mockResolvedValue({
    ok: true,
    status: 200,
    data: summary,
  });
}

function expectAttentionLink(title: string, href: string) {
  const item = screen.getByRole("heading", { name: title }).closest("li");
  expect(item).not.toBeNull();
  expect(within(item!).getByRole("link")).toHaveAttribute("href", href);
}

beforeEach(() => {
  mocks.loadAdminDashboardSummary.mockReset();
});

describe("AdminDashboardSummaryPanel", () => {
  it("shows accessible partial coverage with authoritative numeric values", async () => {
    resolveSummary();
    render(<AdminDashboardSummaryPanel />);
    const sections = await screen.findByRole("progressbar", { name: "Sections with operational classes" });
    expect(sections).toHaveAttribute("aria-valuenow", "75");
    expect(sections).toHaveAttribute("aria-valuetext", "6 of 8; 75% coverage");
    expect(sections).toHaveAttribute("aria-valuemin", "0");
    expect(sections).toHaveAttribute("aria-valuemax", "100");
    expect(screen.getByText("6 / 8 — 75%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar", { name: "Operational classes with Primary Teachers" })).toHaveAttribute("aria-valuetext", "6 of 7; 85% coverage");
    expect(screen.getByRole("progressbar", { name: "Active students with relevant enrollment" })).toHaveAttribute("aria-valuetext", "87 of 90; 96% coverage");
    expect(screen.getByRole("progressbar", { name: "Active subjects by grade with Skill coverage" })).toHaveAttribute("aria-valuetext", "16 of 18; 88% coverage");
  });

  it.each(["CURRENT", "UPCOMING"] as const)("shows full coverage for a populated %s year", async (state) => {
    const summary = healthySummary();
    summary.active_academic_year!.state = state;
    resolveSummary(summary);
    render(<AdminDashboardSummaryPanel />);
    await screen.findByRole("progressbar", { name: "Sections with operational classes" });
    expect(screen.getAllByRole("progressbar")).toHaveLength(4);
    for (const bar of screen.getAllByRole("progressbar")) expect(bar).toHaveAttribute("aria-valuenow", "100");
  });

  it("does not equate zero denominators with complete coverage", async () => {
    const summary = healthySummary();
    summary.school_setup.sections_total = 0;
    summary.school_setup.active_teaching_classes_total = 0;
    summary.school_setup.active_students_total = 0;
    summary.curriculum.effective_active_offerings_total = 0;
    resolveSummary(summary);
    render(<AdminDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Academic setup" });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getAllByText("0 / 0 — No items to evaluate")).toHaveLength(4);
  });

  it.each(["ENDED" as const, null])("keeps global curriculum coverage with unavailable %s year data", async (state) => {
    resolveSummary(unavailableYearSummary(state));
    render(<AdminDashboardSummaryPanel />);
    const bar = await screen.findByRole("progressbar", { name: "Active subjects by grade with Skill coverage" });
    expect(bar).toHaveAttribute("aria-valuetext", "18 of 18; 100% coverage");
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
    expect(screen.queryByText(/90 \/ 90/)).not.toBeInTheDocument();
  });

  it("never rounds incomplete coverage up to 100 percent", async () => {
    const summary = healthySummary();
    summary.school_setup.sections_total = 1000;
    summary.school_setup.sections_without_active_classes = 1;
    resolveSummary(summary);
    render(<AdminDashboardSummaryPanel />);
    expect(await screen.findByRole("progressbar", { name: "Sections with operational classes" })).toHaveAttribute("aria-valuenow", "99");
    expect(screen.getByText("999 / 1000 — 99%")).toBeInTheDocument();
  });

  it("renders a current-year operational dashboard from one request", async () => {
    resolveSummary();
    render(<AdminDashboardSummaryPanel />);

    const priority = await screen.findByRole("region", { name: "Needs attention" });
    expect(priority).toHaveClass("sm:p-6");
    const dashboard = screen.getByRole("region", { name: "Admin operational dashboard" });
    expect(dashboard).toHaveClass("mt-6", "items-start");
    const actions = within(dashboard).getByRole("region", { name: "Quick actions" });
    expect(within(actions).getByRole("navigation")).toHaveClass("mt-4");
    expect(actions.parentElement).toContainElement(
      within(dashboard).getByRole("region", { name: "Curriculum & account readiness" }),
    );
    expect(mocks.loadAdminDashboardSummary).toHaveBeenCalledOnce();
    expect(
      screen.getByRole("heading", { name: "Sections without operational classes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: "Classes without Primary Teacher coverage",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Students without relevant enrollment" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Grade levels without subjects by grade")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Subjects by Grade without active Skills" })).toBeInTheDocument();
    expect(screen.getByText("Accounts awaiting password setup")).toBeInTheDocument();
    expect(screen.getByText(/readiness reference date: 2026-10-12/i)).toBeInTheDocument();
  });

  it("explains an upcoming-year snapshot against its start date", async () => {
    const summary = healthySummary();
    summary.active_academic_year = {
      ...summary.active_academic_year!,
      state: "UPCOMING",
    };
    summary.operational_reference_date = summary.active_academic_year.starts_on;
    resolveSummary(summary);

    render(<AdminDashboardSummaryPanel />);

    expect(
      await screen.findByText(/evaluated for the upcoming start date, 2026-06-01/i),
    ).toBeInTheDocument();
    expect(screen.getByText("No tracked setup exceptions.")).toBeInTheDocument();
  });

  it.each([
    ["ENDED" as const, "Active academic year has ended"],
    [null, "No active academic year"],
  ])("handles %s year readiness truthfully", async (state, message) => {
    resolveSummary(unavailableYearSummary(state));
    render(<AdminDashboardSummaryPanel />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(
      screen.getByText(/academic-year-dependent readiness counts are unavailable/i),
    ).toBeInTheDocument();
    expect(screen.getAllByText("Unavailable").length).toBeGreaterThan(1);
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(
      screen.getByText("Managed accounts awaiting password setup"),
    ).toBeInTheDocument();
  });

  it("uses a restrained healthy state without claiming total configuration", async () => {
    resolveSummary(healthySummary());
    render(<AdminDashboardSummaryPanel />);

    expect(
      await screen.findByText("No tracked setup exceptions."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/fully configured/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/all caught up/i)).not.toBeInTheDocument();
  });

  it.each(["CURRENT", "UPCOMING"] as const)(
    "shows all foundational setup gaps for an empty %s year",
    async (state) => {
      const summary = healthySummary();
      summary.active_academic_year = {
        ...summary.active_academic_year!,
        state,
      };
      summary.operational_reference_date =
        state === "UPCOMING"
          ? summary.active_academic_year.starts_on
          : "2026-10-12";
      summary.school_setup.sections_total = 0;
      summary.school_setup.active_teaching_classes_total = 0;
      summary.school_setup.active_students_total = 0;
      summary.curriculum.effective_active_offerings_total = 0;
      resolveSummary(summary);

      render(<AdminDashboardSummaryPanel />);

      expect(
        await screen.findByRole("heading", { name: "No sections configured" }),
      ).toBeInTheDocument();
      expectAttentionLink("No sections configured", "/workspace/school-setup");
      expectAttentionLink("No active Student accounts", "/workspace/users");
      expectAttentionLink(
        "No active subjects by grade",
        "/workspace/curriculum",
      );
      expect(
        screen.queryByText("No tracked setup exceptions."),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", {
          name: "Sections without operational classes",
        }),
      ).not.toBeInTheDocument();
    },
  );

  it.each([
    [
      "sections",
      "No sections configured",
      "/workspace/school-setup",
    ],
    [
      "students",
      "No active Student accounts",
      "/workspace/users",
    ],
    [
      "offerings",
      "No active subjects by grade",
      "/workspace/curriculum",
    ],
  ] as const)(
    "shows the isolated foundational %s gap with its correct action",
    async (gap, title, href) => {
      const summary = healthySummary();
      if (gap === "sections") {
        summary.school_setup.sections_total = 0;
        summary.school_setup.active_teaching_classes_total = 0;
      } else if (gap === "students") {
        summary.school_setup.active_students_total = 0;
      } else {
        summary.curriculum.effective_active_offerings_total = 0;
      }
      resolveSummary(summary);

      render(<AdminDashboardSummaryPanel />);

      await screen.findByRole("heading", { name: title });
      expectAttentionLink(title, href);
      expect(
        screen.queryByText("No tracked setup exceptions."),
      ).not.toBeInTheDocument();
    },
  );

  it.each(["ENDED" as const, null])(
    "does not invent year-scoped empty warnings for %s readiness",
    async (state) => {
      const summary = unavailableYearSummary(state);
      summary.school_setup.active_students_total = 0;
      summary.curriculum.effective_active_offerings_total = 0;
      resolveSummary(summary);
      render(<AdminDashboardSummaryPanel />);

      await screen.findByRole("heading", { name: "Needs attention" });
      expect(
        screen.queryByRole("heading", { name: "No sections configured" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", { name: "No active Student accounts" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", {
          name: "No active subjects by grade",
        }),
      ).not.toBeInTheDocument();
      expect(
        screen.getByText(/academic-year-dependent readiness counts are unavailable/i),
      ).toBeInTheDocument();
    },
  );

  it("keeps exactly three Quick Actions accessible while loading", () => {
    mocks.loadAdminDashboardSummary.mockReturnValue(new Promise(() => {}));
    const { container } = render(<AdminDashboardSummaryPanel />);
    expect(screen.getByRole("region", { name: "Admin operational dashboard" })).toHaveClass("mt-6", "items-start");

    const actions = screen.getByRole("navigation", {
      name: "Admin dashboard quick actions",
    });
    expect(within(actions).getAllByRole("link")).toHaveLength(3);
    expect(within(actions).getByRole("link", { name: /school setup/i })).toHaveAttribute(
      "href",
      "/workspace/school-setup",
    );
    expect(within(actions).getByRole("link", { name: /user administration/i })).toHaveAttribute(
      "href",
      "/workspace/users",
    );
    expect(within(actions).getByRole("link", { name: /curriculum configuration/i })).toHaveAttribute(
      "href",
      "/workspace/curriculum",
    );
    expect(container.querySelectorAll("[data-primary-action='true']")).toHaveLength(1);
    expect(container.querySelector("[data-admin-dashboard-loading]")).not.toBeNull();
  });

  it.each([
    [401, /session has expired/i],
    [403, /available only to administrators/i],
  ])("shows a safe %s failure while preserving Quick Actions", async (status, message) => {
    mocks.loadAdminDashboardSummary.mockResolvedValue({ ok: false, status });
    render(<AdminDashboardSummaryPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(
      screen.getByRole("navigation", { name: "Admin dashboard quick actions" }),
    ).toBeInTheDocument();
  });

  it("retries an unavailable request without duplicating actions", async () => {
    mocks.loadAdminDashboardSummary
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: healthySummary() });
    const user = userEvent.setup();
    const { container } = render(<AdminDashboardSummaryPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /temporarily unavailable/i,
    );
    expect(screen.getByRole("region", { name: "Admin operational dashboard" })).toHaveClass("mt-6", "items-start");
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(
      await screen.findByText("No tracked setup exceptions."),
    ).toBeInTheDocument();
    expect(mocks.loadAdminDashboardSummary).toHaveBeenCalledTimes(2);
    expect(container.querySelectorAll("[data-admin-quick-actions]")).toHaveLength(1);
  });

  it("keeps one Recent Activity request and instance through summary loading, failure and recovery", async () => {
    mocks.loadAdminDashboardSummary
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: currentSummary });
    mocks.loadAuditLogs.mockReset().mockResolvedValue({ ok: true, status: 200, data: { results: [], next_cursor: null } });
    const user = userEvent.setup();
    renderWithAuth(<AdminDashboardSummaryPanel recentActivity={<AdminRecentActivity />} />, { user: MOCK_USERS.ADMIN });

    const activity = screen.getByRole("region", { name: "Recent Activity" });
    await screen.findByRole("alert");
    expect(screen.getByRole("region", { name: "Recent Activity" })).toBe(activity);
    await user.click(screen.getByRole("button", { name: "Try again" }));
    const readiness = await screen.findByRole("region", { name: "Curriculum & account readiness" });
    expect(screen.getAllByRole("region", { name: "Recent Activity" })).toEqual([activity]);
    expect(readiness.nextElementSibling).toBe(activity);
    expect(mocks.loadAuditLogs).toHaveBeenCalledTimes(1);
  });

  it("aborts its request when the dashboard unmounts", async () => {
    let signal: AbortSignal | undefined;
    mocks.loadAdminDashboardSummary.mockImplementation((nextSignal: AbortSignal) => {
      signal = nextSignal;
      return new Promise(() => {});
    });

    const { unmount } = render(<AdminDashboardSummaryPanel />);
    await waitFor(() => expect(signal).toBeDefined());
    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
