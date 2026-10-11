import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadTeacherDashboardSummary: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadTeacherDashboardSummary: (...args: unknown[]) =>
    mocks.loadTeacherDashboardSummary(...args),
}));

import { TeacherDashboardSummaryPanel } from "@/components/workspace/teacher-dashboard-summary";
import type {
  TeacherDashboardExpandedSummary,
  TeacherDashboardSummary,
} from "@/lib/assessments/types";

const populatedSummary: TeacherDashboardExpandedSummary = {
  assessments_total: 3,
  assessments_draft: 1,
  assessments_published: 2,
  assignments_total: 8,
  submissions_total: 5,
  recommendations_pending: 4,
  responses_needing_review: 3,
  parent_requests_pending: 1,
  grading_attention: [
    {
      assessment_id: 9,
      assessment_title:
        "A deliberately long Algebra assessment title that remains readable",
      assessment_status: "PUBLISHED",
      responses_needing_review: 2,
    },
    {
      assessment_id: 10,
      assessment_title: "Closed writing response",
      assessment_status: "CLOSED",
      responses_needing_review: 1,
    },
  ],
  active_assessments: [
    {
      assessment_id: 9,
      title: "A deliberately long Algebra assessment title that remains readable",
      subject: "Mathematics",
      grade_level: "Grade 8",
      assigned_students: 10,
      submitted_students: 8,
      responses_needing_review: 2,
    },
    {
      assessment_id: 11,
      title: "Practice check",
      subject: "Science",
      grade_level: "",
      assigned_students: 0,
      submitted_students: 0,
      responses_needing_review: 0,
    },
  ],
};

const emptySummary: TeacherDashboardExpandedSummary = {
  assessments_total: 0,
  assessments_draft: 0,
  assessments_published: 0,
  assignments_total: 0,
  submissions_total: 0,
  recommendations_pending: 0,
  responses_needing_review: 0,
  parent_requests_pending: 0,
  grading_attention: [],
  active_assessments: [],
};

const legacySummary: TeacherDashboardSummary = {
  assessments_total: 3,
  assessments_draft: 1,
  assessments_published: 2,
  assignments_total: 8,
  submissions_total: 5,
  recommendations_pending: 4,
};

function resolveSummary(summary: TeacherDashboardSummary = populatedSummary) {
  mocks.loadTeacherDashboardSummary.mockResolvedValue({
    ok: true,
    status: 200,
    data: summary,
  });
}

beforeEach(() => mocks.loadTeacherDashboardSummary.mockReset());

describe("TeacherDashboardSummaryPanel operational dashboard", () => {
  it("renders legacy values truthfully while expanded activity is unavailable", async () => {
    resolveSummary(legacySummary);
    render(<TeacherDashboardSummaryPanel />);

    const attention = await screen.findByRole("region", {
      name: "Needs attention",
    });
    expect(
      within(attention).getByText("Recommendations awaiting review"),
    ).toBeInTheDocument();
    expect(within(attention).getByText("4")).toBeInTheDocument();
    expect(
      within(attention).getByText(/expanded operational activity is temporarily unavailable/i),
    ).toHaveAttribute("role", "status");
    expect(
      screen.getByText("Active assessment previews are temporarily unavailable."),
    ).toHaveAttribute("role", "status");
    expect(screen.getByText("Assessments").closest("div")).toHaveTextContent("3");
    expect(screen.getByText("Published").closest("div")).toHaveTextContent("2");
    expect(screen.getByText("Drafts").closest("div")).toHaveTextContent("1");
    expect(screen.getByText("Learner assignments").closest("div")).toHaveTextContent("8");
    expect(screen.getByText("Submitted results").closest("div")).toHaveTextContent("5");
    expect(
      screen.getByRole("link", { name: "Review responses" }),
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(
      screen.getByRole("link", { name: "Create assessment" }),
    ).toHaveAttribute("href", "/workspace/assessments/new");
    expect(
      screen.getByRole("link", { name: "Assign assessment" }),
    ).toHaveAttribute("href", "/workspace/assessments/assign");
    expect(
      screen.getByRole("link", { name: "Review Parent requests" }),
    ).toHaveAttribute("href", "/workspace/parent-requests");
    expect(
      screen.getByRole("link", { name: "View all assessments" }),
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(screen.queryByText("You're all caught up.")).not.toBeInTheDocument();
    expect(screen.queryByText("No active assessments")).not.toBeInTheDocument();
    expect(screen.queryByText("Responses needing review")).not.toBeInTheDocument();
    expect(screen.queryByText("Parent requests pending review")).not.toBeInTheDocument();
  });

  it("renders the populated operational sections and all verified actions", async () => {
    resolveSummary();

    const { container } = render(<TeacherDashboardSummaryPanel />);

    expect(
      await screen.findByRole("region", { name: "Needs attention" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Quick actions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Active assessments" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("region", { name: "Operational metrics" }),
    ).toBeInTheDocument();
    expect(
      container.querySelectorAll('[data-primary-action="true"]'),
    ).toHaveLength(1);
    expect(
      container.querySelector("[data-teacher-operational-dashboard]"),
    ).toHaveClass("items-start", "lg:grid-cols-12");
    expect(container.querySelector("[data-needs-attention]")).toHaveClass(
      "lg:col-span-7",
      "bg-[#073452]",
      "dark:bg-sky-950",
    );
    expect(container.querySelector("[data-quick-actions]")).toHaveClass(
      "lg:col-span-5",
      "bg-[#f7fafd]",
      "border-[#bdcddd]",
      "dark:bg-sky-950/20",
    );
    expect(container.querySelector("[data-active-assessments]")).toHaveClass(
      "lg:col-span-12",
      "xl:col-span-9",
      "bg-white",
      "border-[#bdcddd]",
      "dark:bg-card",
    );
    const metrics = container.querySelector("[data-operational-metrics]");
    expect(metrics).toHaveClass(
      "lg:col-span-12",
      "xl:col-span-3",
      "self-start",
      "bg-white",
      "border-[#bdcddd]",
      "dark:bg-card",
    );
    expect(metrics?.querySelector("dl")).toHaveClass(
      "divide-y",
      "divide-[#d1deea]",
    );
    expect(metrics?.querySelector("dl")).not.toHaveClass(
      "sm:grid-cols-2",
      "xl:grid-cols-5",
    );
    expect(
      screen.getByRole("navigation", {
        name: "Teacher dashboard quick actions",
      }),
    ).toHaveClass("lg:grid-cols-1", "2xl:grid-cols-2");

    expect(
      screen.getByRole("link", { name: /^create assessment$/i }),
    ).toHaveAttribute("href", "/workspace/assessments/new");
    expect(
      screen.getByRole("link", { name: /^assign assessment$/i }),
    ).toHaveAttribute("href", "/workspace/assessments/assign");
    expect(
      screen.getByRole("link", { name: /^review parent requests$/i }),
    ).toHaveAttribute("href", "/workspace/parent-requests");

    const reviewActions = screen.getAllByRole("link", {
      name: /^review responses$/i,
    });
    expect(reviewActions).toHaveLength(1);
    for (const action of reviewActions) {
      expect(action).toHaveAttribute(
        "href",
        "/workspace/assessments/assign/9/results",
      );
    }
  });

  it("shows all attention counts and truthful assessment context", async () => {
    resolveSummary();
    render(<TeacherDashboardSummaryPanel />);

    const attention = await screen.findByRole("region", {
      name: "Needs attention",
    });
    expect(
      within(attention).getByText("Responses needing review"),
    ).toBeInTheDocument();
    expect(
      within(attention).getByText("Parent requests pending review"),
    ).toBeInTheDocument();
    expect(
      within(attention).getByText("Recommendations awaiting review"),
    ).toBeInTheDocument();
    expect(within(attention).getByText("4")).toBeInTheDocument();
    expect(within(attention).getByText("Review priorities")).toBeInTheDocument();
    expect(within(attention).queryByText("Today's priorities")).not.toBeInTheDocument();
    expect(
      within(attention).getByRole("link", {
        name: "Find recommendation reviews in assessments",
      }),
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(within(attention).getByText("Published")).toBeInTheDocument();
    expect(within(attention).getByText("Closed")).toBeInTheDocument();
    expect(
      within(attention).getByRole("link", {
        name: /review a deliberately long algebra assessment title/i,
      }),
    ).toHaveAttribute("href", "/workspace/assessments/assign/9/results");
    expect(
      screen.getByRole("link", { name: "Review Parent requests" }),
    ).toHaveAttribute("href", "/workspace/parent-requests");
  });

  it("renders accurate submission coverage and avoids a zero-denominator percentage", async () => {
    resolveSummary();
    render(<TeacherDashboardSummaryPanel />);

    expect(
      await screen.findByText("8 of 10 learners submitted at least once"),
    ).toBeInTheDocument();
    const progress = screen.getByRole("progressbar", {
      name: /submission coverage for a deliberately long algebra/i,
    });
    expect(progress).toHaveAttribute("aria-valuenow", "8");
    expect(progress).toHaveAttribute("aria-valuemax", "10");
    expect(screen.getByText("80%")).toBeInTheDocument();

    expect(screen.getByText("No learners assigned yet")).toBeInTheDocument();
    expect(
      screen.queryByRole("progressbar", {
        name: "Submission coverage for Practice check",
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("NaN%")).not.toBeInTheDocument();
  });

  it("keeps long titles readable and omits an empty grade-level separator", async () => {
    resolveSummary();
    render(<TeacherDashboardSummaryPanel />);

    const longTitle = await screen.findByRole("heading", {
      name: populatedSummary.active_assessments[0].title,
    });
    expect(longTitle).toHaveClass("break-words");
    expect(longTitle.closest("article")).toHaveClass(
      "min-w-0",
      "2xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto]",
      "2xl:items-center",
    );
    expect(longTitle.closest("article")).not.toHaveClass(
      "lg:grid-cols-[minmax(14rem,1.15fr)_minmax(18rem,1fr)_auto]",
    );
    expect(screen.getByText("Science")).toBeInTheDocument();
    expect(screen.queryByText("Science ·")).not.toBeInTheDocument();
  });

  it("shows meaningful no-attention and no-active-assessment states", async () => {
    resolveSummary({
      ...emptySummary,
      assessments_total: 1,
      assessments_draft: 1,
    });
    render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByText("You're all caught up.")).toBeInTheDocument();
    expect(screen.getByText("No active assessments")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^review responses$/i }),
    ).toHaveAttribute("href", "/workspace/assessments");
  });

  it("keeps useful actions and zero metrics when there are no assessments", async () => {
    resolveSummary(emptySummary);
    const { container } = render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByText("No active assessments")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /^create assessment$/i }),
    ).toHaveAttribute("href", "/workspace/assessments/new");
    expect(screen.getByText("Learner assignments")).toBeInTheDocument();
    expect(
      container.querySelectorAll('[data-primary-action="true"]'),
    ).toHaveLength(1);
  });

  it("keeps one complete Quick Actions set beside data skeletons while loading", async () => {
    let resolveRequest:
      | ((value: { ok: true; status: number; data: TeacherDashboardSummary }) => void)
      | undefined;
    mocks.loadTeacherDashboardSummary.mockReturnValue(
      new Promise((resolve) => {
        resolveRequest = resolve;
      }),
    );

    const { container } = render(<TeacherDashboardSummaryPanel />);

    expect(
      screen.getByRole("status"),
    ).toHaveTextContent("Loading your operational dashboard.");
    expect(
      container.querySelectorAll("[data-dashboard-loading-skeleton]"),
    ).toHaveLength(3);
    expect(
      screen.getByRole("link", { name: "Create assessment" }),
    ).toHaveAttribute("href", "/workspace/assessments/new");
    expect(
      screen.getByRole("link", { name: "Assign assessment" }),
    ).toHaveAttribute("href", "/workspace/assessments/assign");
    expect(
      screen.getByRole("link", { name: "Review responses" }),
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(
      screen.getByRole("link", { name: "Review Parent requests" }),
    ).toHaveAttribute("href", "/workspace/parent-requests");
    expect(
      container.querySelectorAll('[data-primary-action="true"]'),
    ).toHaveLength(1);

    resolveRequest?.({ ok: true, status: 200, data: emptySummary });
    expect(await screen.findByText("No active assessments")).toBeInTheDocument();
  });

  it("retries a failed summary request and restores the dashboard", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherDashboardSummary
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: emptySummary });

    render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "SkillTrack is temporarily unavailable",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("No active assessments")).toBeInTheDocument();
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it("keeps every interactive dashboard control keyboard focusable", async () => {
    resolveSummary();
    render(<TeacherDashboardSummaryPanel />);

    await screen.findByRole("region", { name: "Needs attention" });
    const createAction = screen.getByRole("link", {
      name: /^create assessment$/i,
    });
    createAction.focus();
    expect(createAction).toHaveFocus();

    const resultsAction = screen.getByRole("link", {
      name: /view results for a deliberately long algebra/i,
    });
    resultsAction.focus();
    expect(resultsAction).toHaveFocus();
  });

  it("ignores a stale request completion after a successful retry generation", async () => {
    let resolveFirst: ((value: unknown) => void) | undefined;
    mocks.loadTeacherDashboardSummary
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ ok: true, status: 200, data: emptySummary });

    const view = render(<TeacherDashboardSummaryPanel />);
    view.unmount();
    render(<TeacherDashboardSummaryPanel />);

    expect(await screen.findByText("No active assessments")).toBeInTheDocument();
    resolveFirst?.({ ok: true, status: 200, data: populatedSummary });
    await waitFor(() => {
      expect(screen.queryByText("80%")).not.toBeInTheDocument();
    });
  });
});
