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
  TeacherDashboardAnalyticsSummary,
  TeacherDashboardActivitySummary,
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

function analyticsSummary(): TeacherDashboardAnalyticsSummary {
  return {
    ...populatedSummary,
    results_sampled: 2,
    performance_trend: [
      { submission_id: 101, assignment_id: 31, assessment_id: 9, assessment_title: "Algebra check",
        submitted_at: "2026-10-10T08:00:00Z", percentage: 40 },
      { submission_id: 102, assignment_id: 32, assessment_id: 10, assessment_title: "Writing response",
        submitted_at: "2026-10-11T09:00:00Z", percentage: 80 },
    ],
    skill_performance: [
      { skill_id: 1, skill_name: "Algebra", earned: 2, possible: 5, percentage: 40, level: "Needs Improvement" },
      { skill_id: 2, skill_name: "Writing", earned: 3, possible: 5, percentage: 60, level: "Developing" },
      { skill_id: 3, skill_name: "Reading", earned: 5, possible: 5, percentage: 100, level: "Proficient" },
    ],
    recent_activity: [
      { submission_id: 103, assessment_id: 11, assessment_title: "Pending response", submitted_at: "2026-10-12T08:00:00Z", status: "SUBMITTED" },
      { submission_id: 102, assessment_id: 10, assessment_title: "Writing response", submitted_at: "2026-10-11T09:00:00Z", status: "SCORED" },
      { submission_id: 101, assessment_id: 9, assessment_title: "Algebra check", submitted_at: "2026-10-10T08:00:00Z", status: "RESULT_PUBLISHED" },
    ],
  };
}

function activitySummary(): TeacherDashboardActivitySummary {
  return { ...analyticsSummary(), activity_events: [
    { event_type: "PARENT_REPORT_APPROVED", source_id: 103, assessment_id: 11, assessment_title: "Report assessment",
      occurred_at: "2026-10-15T09:00:00.123456+08:00", submission_status: null },
    { event_type: "PARENT_REPORT_REJECTED", source_id: 102, assessment_id: 10, assessment_title: "Other report assessment",
      occurred_at: "2026-10-14T09:00:00Z", submission_status: null },
    { event_type: "SUBMISSION_RECEIVED", source_id: 103, assessment_id: 11, assessment_title: "Received assessment",
      occurred_at: "2026-10-13T09:00:00Z", submission_status: "SCORED" },
  ] };
}

describe("Teacher dashboard expanded activity", () => {
  it("renders actual receipt and decision times with neutral labels and no private results", async () => {
    const data = activitySummary();
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    const activity = await screen.findByRole("region", { name: "Recent activity" });
    const rows = within(activity).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.querySelector("time")?.getAttribute("dateTime")))
      .toEqual(data.activity_events.map((event) => event.occurred_at));
    expect(rows[0]).toHaveTextContent("Parent report approved");
    expect(rows[1]).toHaveTextContent("Parent report rejected");
    expect(rows[2]).toHaveTextContent("Submission received");
    expect(rows[2]).toHaveTextContent("Current status: Scored");
    expect(rows[0]).not.toHaveTextContent("Current status");
    expect(activity).toHaveTextContent("Dates show when each event occurred");
    expect(activity).not.toHaveTextContent(/You approved|You rejected|80%|2\/5|Sam Student|parent\.user/i);
    expect(within(rows[0]).getByRole("link", { name: "View Parent request 103 for Report assessment" })).toHaveAttribute("href", "/workspace/parent-requests/103");
    expect(within(rows[1]).getByRole("link")).toHaveAttribute("href", "/workspace/parent-requests/102");
    expect(within(rows[2]).getByRole("link", { name: "View assessment results for Received assessment, submission 103" })).toHaveAttribute("href", "/workspace/assessments/assign/11/results");
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("link", { name: "Create assessment" })).toHaveLength(1);
  });

  it("keeps activity links keyboard accessible in server event order", async () => {
    resolveSummary(activitySummary());
    const user = userEvent.setup();
    render(<TeacherDashboardSummaryPanel />);
    const activity = await screen.findByRole("region", { name: "Recent activity" });
    const links = within(activity).getAllByRole("link");
    links[0].focus();
    expect(links[0]).toHaveFocus();
    await user.tab(); expect(links[1]).toHaveFocus();
    await user.tab(); expect(links[2]).toHaveFocus();
  });

  it("uses the opt-in empty state rather than substituting the legacy submission preview", async () => {
    resolveSummary({ ...activitySummary(), activity_events: [] });
    render(<TeacherDashboardSummaryPanel />);
    const activity = await screen.findByRole("region", { name: "Recent activity" });
    expect(activity).toHaveTextContent("No recent submissions or report decisions.");
    expect(within(activity).queryByRole("list")).not.toBeInTheDocument();
    expect(activity).not.toHaveTextContent("No submissions yet.");
    expect(activity).not.toHaveTextContent("Pending response");
  });

  it("preserves five server events and wraps long titles within the existing themed panel", async () => {
    const title = "LongAssessmentTitle".repeat(25);
    const data = activitySummary();
    data.activity_events = Array.from({ length: 5 }, (_, index) => ({ ...data.activity_events[0], source_id: 20 - index, assessment_title: title }));
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    const activity = await screen.findByRole("region", { name: "Recent activity" });
    expect(within(activity).getAllByRole("listitem")).toHaveLength(5);
    expect(within(activity).getAllByText(title)[0]).toHaveClass("break-words", "[overflow-wrap:anywhere]");
    expect(activity).toHaveClass("min-w-0", "dark:bg-card");
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("loads the opt-in feed through existing error and retry behavior", async () => {
    mocks.loadTeacherDashboardSummary.mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: activitySummary() });
    const user = userEvent.setup();
    render(<TeacherDashboardSummaryPanel />);
    expect(screen.queryByRole("region", { name: "Recent activity" })).not.toBeInTheDocument();
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Parent report approved")).toBeInTheDocument();
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(2);
  });
});

describe("Teacher dashboard sampled analytics", () => {
  it("renders analytics below operational work from one summary request", async () => {
    resolveSummary(analyticsSummary());
    render(<TeacherDashboardSummaryPanel />);
    const insights = await screen.findByRole("region", { name: "Recent assessment insights" });
    for (const title of ["Performance trends", "Skill performance", "Recent activity"]) {
      expect(within(insights).getByRole("region", { name: title })).toBeInTheDocument();
    }
    expect(insights).toHaveTextContent("2 official scored results sampled across your assessments");
    expect(insights).toHaveTextContent("not lifetime mastery or individual learner progress");
    const headings = screen.getAllByRole("heading").map((item) => item.textContent);
    expect(headings.indexOf("Needs attention")).toBeLessThan(headings.indexOf("Recent assessment insights"));
    expect(headings.indexOf("Operational metrics")).toBeLessThan(headings.indexOf("Recent assessment insights"));
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("link", { name: "Create assessment" })).toHaveLength(1);
  });

  it("provides chronological chart values and keyboard-accessible exact result links", async () => {
    const user = userEvent.setup();
    resolveSummary(analyticsSummary());
    render(<TeacherDashboardSummaryPanel />);
    const trend = await screen.findByRole("region", { name: "Performance trends" });
    expect(within(trend).getByRole("img")).toHaveAccessibleName("Official result percentages in chronological order: 40%, 80%.");
    const disclosure = within(trend).getByText("View sampled results (2)");
    disclosure.focus();
    expect(disclosure).toHaveFocus();
    await user.click(disclosure);
    const rows = within(trend).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Algebra check");
    expect(rows[1]).toHaveTextContent("Writing response");
    expect(rows[0].querySelector("time")).toHaveAttribute("dateTime", "2026-10-10T08:00:00Z");
    const links = within(trend).getAllByRole("link");
    expect(links[0]).toHaveAttribute("href", "/workspace/assessments/assign/9/results/31?submissionId=101");
    expect(links[1]).toHaveAttribute("href", "/workspace/assessments/assign/10/results/32?submissionId=102");
    links[0].focus();
    await user.tab();
    expect(links[1]).toHaveFocus();
  });

  it("shows server-provided skill points, percentages and all levels accessibly", async () => {
    resolveSummary(analyticsSummary());
    render(<TeacherDashboardSummaryPanel />);
    const skills = await screen.findByRole("region", { name: "Skill performance" });
    await userEvent.click(within(skills).getByText("View individual skills (3)"));
    const rows = within(skills).getAllByRole("listitem");
    for (const [index, item] of analyticsSummary().skill_performance.entries()) {
      expect(rows[index]).toHaveTextContent(item.skill_name);
      expect(rows[index]).toHaveTextContent(`${item.earned} / ${item.possible} points`);
      expect(rows[index]).toHaveTextContent(`${item.percentage}%`);
      expect(rows[index]).toHaveTextContent(item.level);
    }
  });

  it("presents actual activity statuses and truthful assessment-level routes", async () => {
    resolveSummary(analyticsSummary());
    render(<TeacherDashboardSummaryPanel />);
    const activity = await screen.findByRole("region", { name: "Recent activity" });
    for (const label of ["Submitted", "Scored", "Result published"]) expect(within(activity).getByText(label)).toBeInTheDocument();
    const rows = within(activity).getAllByRole("listitem");
    for (const [index, item] of analyticsSummary().recent_activity.entries()) {
      expect(rows[index]).toHaveTextContent(item.assessment_title);
      expect(rows[index].querySelector("time")).toHaveAttribute("dateTime", item.submitted_at);
      expect(within(rows[index]).getByRole("link")).toHaveAttribute("href", `/workspace/assessments/assign/${item.assessment_id}/results`);
    }
    expect(activity).toHaveTextContent("Dates show when each submission was made");
  });

  it("allows recent submissions with zero scored samples without inventing performance", async () => {
    const data = analyticsSummary();
    data.results_sampled = 0;
    data.performance_trend = [];
    data.skill_performance = [];
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    expect(await screen.findByText("No scored results are available for this sample yet.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText("Pending response")).toBeInTheDocument();
    expect(screen.getByText("Skill performance will appear when scored results are available for this sample.")).toBeInTheDocument();
  });

  it("keeps one result's skills visible while withholding the trend chart", async () => {
    const data = analyticsSummary();
    data.results_sampled = 1;
    data.performance_trend = [];
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    expect(await screen.findByText("At least two sampled scored results are needed to show a trend.")).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    const skills = screen.getByRole("region", { name: "Skill performance" });
    expect(within(skills).getByText("View individual skills (3)")).toBeInTheDocument();
    expect(skills.querySelectorAll("li")).toHaveLength(3);
    expect(screen.getByText(/1 official scored result sampled/)).toBeInTheDocument();
  });

  it("handles untagged results and an empty activity preview", async () => {
    const data = analyticsSummary();
    data.skill_performance = [];
    data.recent_activity = [];
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    expect(await screen.findByText("No active tagged skills in this sample.")).toBeInTheDocument();
    expect(screen.getByText("No submissions yet.")).toBeInTheDocument();
  });

  it.each([legacySummary, populatedSummary])("omits unavailable analytics for an older contract", async (data) => {
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    await screen.findByRole("region", { name: "Needs attention" });
    expect(screen.queryByRole("region", { name: "Recent assessment insights" })).not.toBeInTheDocument();
    expect(screen.queryByText(/official scored results sampled/)).not.toBeInTheDocument();
    expect(screen.queryByText("No submissions yet.")).not.toBeInTheDocument();
  });

  it("handles twenty observations and skills, five activities and long text with disclosure", async () => {
    const user = userEvent.setup();
    const data = analyticsSummary();
    const longName = "LongAssessmentAndSkillName".repeat(12);
    data.results_sampled = 20;
    data.submissions_total = 25;
    data.assignments_total = 20;
    data.performance_trend = Array.from({ length: 20 }, (_, i) => ({ ...data.performance_trend[0], assignment_id: i + 1, submission_id: i + 1, assessment_title: longName }));
    data.skill_performance = Array.from({ length: 20 }, (_, i) => ({ ...data.skill_performance[0], skill_id: i + 1, skill_name: `${longName} ${i}` }));
    data.recent_activity = Array.from({ length: 5 }, (_, i) => ({ ...data.recent_activity[0], submission_id: i + 1, assessment_title: longName }));
    resolveSummary(data);
    render(<TeacherDashboardSummaryPanel />);
    const trend = await screen.findByRole("region", { name: "Performance trends" });
    const chart = within(trend).getByRole("img");
    expect(chart).toHaveClass("w-full");
    const fill = chart.querySelector("polygon")!;
    expect(fill).toHaveAttribute("aria-hidden", "true");
    expect(fill).toHaveAttribute("points", `16,136 ${chart.querySelector("polyline")!.getAttribute("points")} 584,136`);
    expect(fill).toHaveAttribute("fill", `url(#${chart.querySelector("linearGradient")!.id})`);
    expect(chart.querySelector("linearGradient stop:last-child")).toHaveAttribute("stop-opacity", "0");
    expect(trend.querySelectorAll("circle")).toHaveLength(20);
    expect(trend).toHaveClass("min-w-0");
    const skills = screen.getByRole("region", { name: "Skill performance" });
    expect(skills).toHaveClass("min-w-0");
    expect(skills.querySelector("[data-skill-ring]")).toBeInTheDocument();
    expect(skills.querySelector("details")).not.toHaveAttribute("open");
    await user.click(within(skills).getByText("View individual skills (20)"));
    expect(skills.querySelector("details")).toHaveAttribute("open");
    expect(within(skills).getAllByRole("listitem")).toHaveLength(20);
    expect(within(skills).getByText(`${longName} 19`)).toHaveClass("[overflow-wrap:anywhere]");
    const activity = screen.getByRole("region", { name: "Recent activity" });
    expect(within(activity).getAllByRole("listitem")).toHaveLength(5);
    expect(within(activity).getAllByText(longName)[0]).toHaveClass("break-words");
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("restores analytics after an API error and retry", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherDashboardSummary.mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: analyticsSummary() });
    render(<TeacherDashboardSummaryPanel />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("region", { name: "Recent assessment insights" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Recent assessment insights" })).toBeInTheDocument();
    expect(mocks.loadTeacherDashboardSummary).toHaveBeenCalledTimes(2);
  });
});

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
      container.querySelector("[data-teacher-bento]"),
    ).toHaveClass("items-start", "xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]");
    const columns = container.querySelector("[data-teacher-bento]")!.children;
    expect(columns[0].querySelector("[data-needs-attention]")).not.toBeNull();
    expect(columns[0].querySelector("[data-active-assessments]")).not.toBeNull();
    expect(columns[1].querySelector("[data-quick-actions]")).not.toBeNull();
    expect(columns[1].querySelector("[data-operational-metrics]")).not.toBeNull();
    expect(container.querySelector("[data-needs-attention]")).toHaveClass(
      "bg-[#073452]",
      "dark:bg-sky-950",
    );
    expect(container.querySelector("[data-quick-actions]")).toHaveClass(
      "bg-[#f7fafd]",
      "border-[#bdcddd]",
      "dark:bg-sky-950/20",
    );
    expect(container.querySelector("[data-active-assessments]")).toHaveClass(
      "bg-white",
      "border-[#bdcddd]",
      "dark:bg-card",
    );
    const metrics = container.querySelector("[data-operational-metrics]");
    expect(metrics).toHaveClass(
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
    ).toHaveClass("@min-[28rem]:grid-cols-2");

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
      "@min-[38rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)_auto]",
      "@min-[38rem]:items-center",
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
