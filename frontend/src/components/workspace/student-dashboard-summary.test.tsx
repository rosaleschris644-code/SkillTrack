import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Link from "next/link";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadStudentDashboardSummary: vi.fn(),
  loadAssignedAssessments: vi.fn(),
  loadAssignedAssessmentResult: vi.fn(),
  loadStudentRecommendation: vi.fn(),
  startStudentAssessment: vi.fn(),
  finalizeExpiredStudentAssessment: vi.fn(),
}));
vi.mock("@/lib/assessments/client", () => mocks);

import { StudentDashboardSummaryPanel } from "@/components/workspace/student-dashboard-summary";
import {
  boundedStudentDashboardSummary,
  emptyStudentDashboardSummary,
  validStudentDashboardSummary,
} from "@/lib/assessments/student-dashboard-summary.test-fixtures";
import type { StudentDashboardSummary } from "@/lib/assessments/types";

function resolveSummary(data = validStudentDashboardSummary()) {
  mocks.loadStudentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  resolveSummary();
});

describe("Student Operational Dashboard", () => {
  it.each([0, 1, 5, 6, 20])("progressively discloses %s trend and skill entries without refetching", async (count) => {
    const data = boundedStudentDashboardSummary();
    data.performance_trend = data.performance_trend.slice(0, count);
    data.skill_progress = data.skill_progress.slice(0, count);
    data.results_sampled = count;
    resolveSummary(data);
    const user = userEvent.setup();
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Performance Trend" });
    const trend = screen.getByRole("region", { name: "Performance Trend" });
    const skills = screen.getByRole("region", { name: "Skill Progress" });
    expect(within(trend).queryAllByRole("listitem")).toHaveLength(count < 2 ? 0 : Math.min(count, 5));
    expect(skills.querySelector("[data-skill-ring]") !== null).toBe(count > 0);
    if (count >= 2) {
      const rows = within(trend).getAllByRole("listitem");
      data.performance_trend.slice(-5).forEach((result, index) => {
        expect(rows[index]).toHaveTextContent(result.assessment_title);
        expect(rows[index]).toHaveTextContent(`${result.percentage}%`);
        expect(rows[index].querySelector("time")).toHaveAttribute("datetime", result.submitted_at);
      });
    }
    if (count > 0) {
      const toggle = within(skills).getByText(`View individual skills (${count})`);
      expect(toggle.closest("details")).not.toHaveAttribute("open");
      await user.click(toggle);
      expect(toggle.closest("details")).toHaveAttribute("open");
      const rows = within(skills).getAllByRole("listitem");
      expect(rows).toHaveLength(count);
      data.skill_progress.forEach((skill, index) => expect(rows[index]).toHaveTextContent(skill.skill_name));
      await user.click(toggle);
      expect(toggle.closest("details")).not.toHaveAttribute("open");
    }
    for (const section of [trend]) {
      if (count <= 5) {
        expect(within(section).queryByRole("button")).not.toBeInTheDocument();
      } else {
        const toggle = within(section).getByRole("button", { name: "Show more" });
        expect(toggle).toHaveAttribute("aria-expanded", "false");
        expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toBeInTheDocument();
        toggle.focus();
        await user.keyboard("{Enter}");
        expect(within(section).getAllByRole("listitem")).toHaveLength(count);
        if (section === trend) expect(section.querySelectorAll("circle")).toHaveLength(count);
        expect(toggle).toHaveAttribute("aria-expanded", "true");
        expect(toggle).toHaveAccessibleName("Show less");
        await user.click(toggle);
        expect(within(section).getAllByRole("listitem")).toHaveLength(5);
        expect(toggle).toHaveAttribute("aria-expanded", "false");
      }
    }
    expect(skills).toHaveTextContent("not lifetime mastery");
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("places Learning tools beside Next Assessment before upcoming, results, and analytics", async () => {
    const { container } = render(<StudentDashboardSummaryPanel learningTools={<section aria-label="Learning tools"><Link href="/workspace/assigned">View assigned assessments</Link></section>} />);
    await screen.findByRole("heading", { name: "Assignment Overview" });
    const dashboard = container.querySelector("[data-student-operational-dashboard]")!;
    expect(Array.from(dashboard.querySelectorAll('h3, section[aria-label="Learning tools"]')).map((element) => element.getAttribute("aria-label") ?? element.textContent)).toEqual([
      "Next Assessment", "Assignment Overview", "Learning tools", "Upcoming Assessments", "Recent Results", "Performance Trend", "Skill Progress",
    ]);
    expect(screen.getAllByRole("region", { name: "Learning tools" })).toHaveLength(1);
    const user = userEvent.setup();
    await user.tab();
    expect(screen.getByRole("link", { name: "Start assessment for Next quiz" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View assigned assessments" })).toHaveFocus();
    const next = screen.getByRole("region", { name: "Next Assessment" });
    const overview = screen.getByRole("region", { name: "Assignment Overview" });
    const tools = screen.getByRole("region", { name: "Learning tools" });
    expect(overview.parentElement).toContainElement(tools);
    expect(next.parentElement).toContainElement(overview);
  });

  it("keeps Learning tools available while summary data is loading or unavailable", async () => {
    mocks.loadStudentDashboardSummary.mockResolvedValue({ ok: false, status: 503 });
    render(<StudentDashboardSummaryPanel learningTools={<Link href="/workspace/assigned">View assigned assessments</Link>} />);
    expect(screen.getByRole("link", { name: "View assigned assessments" })).toHaveAttribute("href", "/workspace/assigned");
    await screen.findByRole("alert");
    expect(screen.getAllByRole("link", { name: "View assigned assessments" })).toHaveLength(1);
  });

  it("explains unsubmitted counts without inferring why no assessment is actionable", async () => {
    const data = validStudentDashboardSummary();
    data.next_assessment = null;
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    expect(await screen.findByText("Some assessments remain unsubmitted, but nothing currently needs action.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /start assessment|continue assessment|finish expired/i })).not.toBeInTheDocument();
  });
  it("loads one summary with an AbortSignal and data-section skeletons", () => {
    mocks.loadStudentDashboardSummary.mockReturnValue(new Promise(() => {}));
    const { container, unmount } = render(<StudentDashboardSummaryPanel />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading your dashboard summary.");
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(4);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
    const signal = mocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    expect(signal.aborted).toBe(false);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it("renders all six semantic sections using authoritative counts", async () => {
    const data = validStudentDashboardSummary();
    data.assignments_total = 42;
    data.submitted_total = 11;
    data.not_submitted_total = 31;
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Assignment Overview" });
    for (const name of ["Assignment Overview", "Next Assessment", "Upcoming Assessments", "Performance Trend", "Skill Progress", "Recent Results"]) {
      expect(screen.getByRole("heading", { name, level: 3 })).toBeInTheDocument();
    }
    for (const [label, value] of [["Assigned to you", "42"], ["Submitted", "11"], ["Not submitted", "31"]]) {
      expect(screen.getByText(label).closest("div")).toHaveTextContent(value);
    }
    expect(screen.getByText("Not submitted").closest("div")).toHaveAttribute("data-attention-metric", "true");
    expect(screen.queryByRole("link", { name: "View assigned assessments" })).not.toBeInTheDocument();
  });

  it.each([
    ["START", "Start assessment"],
    ["CONTINUE", "Continue assessment"],
    ["FINALIZE_EXPIRED", "Finish expired attempt"],
  ] as const)("uses backend %s to navigate to delivery without mutations", async (action, label) => {
    const data = validStudentDashboardSummary();
    data.next_assessment = {
      ...data.next_assessment!, action, attempt_number: 2, duration_minutes: 10,
      due_at: "2026-10-01T08:00:00Z", effective_cutoff: "2026-10-01T08:00:00Z",
    };
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    expect(await screen.findByRole("link", { name: label + " for Next quiz" })).toHaveAttribute("href", "/workspace/assigned/3");
    const next = screen.getByRole("region", { name: "Next Assessment" });
    expect(next).toHaveTextContent("Attempt 2");
    expect(next).toHaveTextContent("10 minute time limit");
    expect(next).toHaveTextContent("Deadline");
    if (action === "FINALIZE_EXPIRED") expect(next).toHaveTextContent("finish submitting your saved answers");
    expect(mocks.startStudentAssessment).not.toHaveBeenCalled();
    expect(mocks.finalizeExpiredStudentAssessment).not.toHaveBeenCalled();
  });

  it("shows a separate attempt cutoff and tolerates nullable schedules", async () => {
    const data = validStudentDashboardSummary();
    data.next_assessment = { ...data.next_assessment!, action: "CONTINUE", effective_cutoff: "2026-10-12T09:00:00Z" };
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Next Assessment" });
    const next = screen.getByRole("region", { name: "Next Assessment" });
    expect(next).toHaveTextContent("Attempt cutoff");
    expect(next.querySelector('time[datetime="2026-10-12T09:00:00Z"]')).toBeInTheDocument();
    expect(within(next).queryByText("Deadline")).not.toBeInTheDocument();
  });

  it("shows upcoming opening/deadline metadata without actionable controls", async () => {
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Upcoming Assessments" });
    const upcoming = screen.getByRole("region", { name: "Upcoming Assessments" });
    expect(upcoming).toHaveTextContent("Not available yet");
    expect(upcoming).toHaveTextContent("Attempt 2");
    expect(upcoming).toHaveTextContent("Opens");
    expect(upcoming).toHaveTextContent("Deadline");
    expect(within(upcoming).getByRole("heading", { name: "Upcoming quiz" })).toBeInTheDocument();
    expect(within(upcoming).queryByRole("link")).not.toBeInTheDocument();
    expect(within(upcoming).queryByRole("button")).not.toBeInTheDocument();
    expect(upcoming.querySelector('time[datetime="2026-10-13T08:00:00Z"]')).toBeInTheDocument();
  });

  it("renders released scores with assignment-keyed result links and no additional requests", async () => {
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Recent Results" });
    const recent = screen.getByRole("region", { name: "Recent Results" });
    expect(recent).toHaveTextContent("2/2 (100%)");
    expect(recent).toHaveTextContent("1/2 (50%)");
    expect(within(recent).getByRole("link", { name: "View result for Addition" })).toHaveAttribute("href", "/workspace/assigned/2");
    expect(within(recent).getByRole("link", { name: "View result for Fractions" })).toHaveAttribute("href", "/workspace/assigned/1");
    expect(recent.querySelector('time[datetime="2026-10-11T08:00:00Z"]')).toBeInTheDocument();
    expect(mocks.loadAssignedAssessmentResult).not.toHaveBeenCalled();
    expect(mocks.loadStudentRecommendation).not.toHaveBeenCalled();
    expect(mocks.loadAssignedAssessments).not.toHaveBeenCalled();
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("visualizes actual trend percentages in supplied chronological order", async () => {
    const data = validStudentDashboardSummary();
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Performance Trend" });
    const trend = screen.getByRole("region", { name: "Performance Trend" });
    const rows = within(trend).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Fractions");
    expect(rows[1]).toHaveTextContent("Addition");
    const chart = within(trend).getByRole("img", { name: "Released assessment score line chart, 0 to 100 percent" });
    expect(chart).toHaveAccessibleDescription(/oldest to newest/);
    expect(chart.querySelector("polyline")).toHaveAttribute("points", "10,75 590,12");
    expect(chart.querySelector("polygon")).toHaveAttribute("points", "10,138 10,75 590,12 590,138");
    expect(Array.from(chart.querySelectorAll("line"), (tick) => tick.getAttribute("y1"))).toEqual(["8%", "50%", "92%"]);
    expect(Array.from(chart.querySelectorAll("circle"), (marker) => marker.getAttribute("data-submission-id"))).toEqual(data.performance_trend.map((result) => String(result.submission_id)));
    expect(rows[0]).toHaveTextContent("50%");
    expect(rows[1]).toHaveTextContent("100%");
    expect(rows[0].querySelector("time")).toHaveAttribute("datetime", data.performance_trend[0].submitted_at);
  });

  it("plots zero, full, repeated and descending scores on the same scale when expanded", async () => {
    const data = boundedStudentDashboardSummary();
    const scores = [0, 100, 100, 25, 75, 0];
    const longTitle = "Assessment".repeat(12);
    data.performance_trend = data.performance_trend.slice(0, scores.length).map((result, index) => ({
      ...result,
      percentage: scores[index],
      assessment_title: index === 0 ? longTitle : result.assessment_title,
    }));
    data.results_sampled = scores.length;
    resolveSummary(data);
    const user = userEvent.setup();
    render(<StudentDashboardSummaryPanel />);
    const trend = await screen.findByRole("region", { name: "Performance Trend" });
    const chart = within(trend).getByRole("img");
    expect(within(trend).queryByText(longTitle)).not.toBeInTheDocument();
    await user.click(within(trend).getByRole("button", { name: "Show more" }));
    expect(within(trend).getByText(longTitle)).toBeVisible();
    expect(Array.from(chart.querySelectorAll("circle"), (point) => point.getAttribute("cy"))).toEqual(["92%", "8%", "8%", "71%", "29%", "92%"]);
    expect(chart.querySelector("polygon")).toHaveAttribute("points", `10,138 ${chart.querySelector("polyline")?.getAttribute("points")} 590,138`);
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it.each([0, 1])("shows an honest empty trend for %s released observations", async (count) => {
    const data = validStudentDashboardSummary();
    data.results_sampled = count;
    data.performance_trend = [];
    data.recent_results = data.recent_results.slice(0, count);
    if (count === 0) data.skill_progress = [];
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Performance Trend" });
    const trend = screen.getByRole("region", { name: "Performance Trend" });
    expect(trend).toHaveTextContent("At least two released assessment results");
    expect(within(trend).queryByRole("img")).not.toBeInTheDocument();
  });

  it("shows sampled skill performance without claiming lifetime mastery", async () => {
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Skill Progress" });
    const skills = screen.getByRole("region", { name: "Skill Progress" });
    expect(skills).toHaveTextContent("2 most recent released assessments (up to 20), not lifetime mastery");
    expect(skills).toHaveTextContent("Number sense");
    expect(skills).toHaveTextContent("3 / 4 points");
    expect(skills).toHaveTextContent("Developing");
    expect(within(skills).getByText("75%")).toBeInTheDocument();
  });

  it("handles no assignments with empty sections and zero counts only", async () => {
    resolveSummary(emptyStudentDashboardSummary());
    render(<StudentDashboardSummaryPanel />);
    await screen.findByText("No assessments assigned yet.");
    expect(screen.getByText("Assigned to you").closest("div")).toHaveTextContent("0");
    expect(screen.getByText("No upcoming assessments scheduled.")).toBeInTheDocument();
    expect(screen.getByText(/No released results are available yet/)).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryByText("0%")).not.toBeInTheDocument();
  });

  it("keeps an expired retake actionable while submitted scores remain withheld", async () => {
    const data = validStudentDashboardSummary();
    data.submitted_total = data.assignments_total;
    data.not_submitted_total = 0;
    data.next_assessment = { ...data.next_assessment!, action: "FINALIZE_EXPIRED", attempt_number: 2 };
    data.results_sampled = 0;
    data.recent_results = data.performance_trend = [];
    data.skill_progress = [];
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    expect(await screen.findByRole("link", { name: "Finish expired attempt for Next quiz" })).toHaveAttribute("href", "/workspace/assigned/3");
    expect(screen.queryByRole("link", { name: /view result/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+%/)).not.toBeInTheDocument();
    expect(mocks.loadAssignedAssessmentResult).not.toHaveBeenCalled();
    expect(mocks.loadStudentRecommendation).not.toHaveBeenCalled();
  });

  it("renders partial data with one released result and no work or skill breakdown", async () => {
    const data = validStudentDashboardSummary();
    data.next_assessment = null;
    data.upcoming_assessments = [];
    data.results_sampled = 1;
    data.recent_results = data.recent_results.slice(0, 1);
    data.performance_trend = [];
    data.skill_progress = [];
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByText("No assessment needs action right now.");
    expect(screen.getByRole("link", { name: "View result for Addition" })).toBeInTheDocument();
    expect(screen.getByText(/No skill breakdown is available/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("handles the bounded sample with long titles in one request", async () => {
    const data = boundedStudentDashboardSummary();
    data.upcoming_assessments[0].assessment_title = "A long assessment title ".repeat(12);
    resolveSummary(data);
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Performance Trend" });
    expect(within(screen.getByRole("region", { name: "Upcoming Assessments" })).getAllByRole("listitem")).toHaveLength(5);
    expect(within(screen.getByRole("region", { name: "Recent Results" })).getAllByRole("listitem")).toHaveLength(5);
    expect(within(screen.getByRole("region", { name: "Performance Trend" })).getAllByRole("listitem")).toHaveLength(5);
    const skills = screen.getByRole("region", { name: "Skill Progress" });
    expect(within(skills).getByText("View individual skills (20)")).toBeInTheDocument();
    expect(skills.querySelectorAll("li")).toHaveLength(20);
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [403, "Your account does not have permission to access this dashboard."],
    [503, "SkillTrack is temporarily unavailable. Please try again."],
    [502, "We could not load your dashboard summary. Please try again."],
  ])("shows safe HTTP %s feedback without scores", async (status, message) => {
    mocks.loadStudentDashboardSummary.mockResolvedValue({ ok: false, status });
    render(<StudentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
  });

  it("handles a network rejection without leaking its message", async () => {
    mocks.loadStudentDashboardSummary.mockRejectedValue(new Error("PRIVATE upstream error"));
    render(<StudentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your dashboard summary");
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
  });

  it("retries with a new request/signal and replaces the error with data", async () => {
    const retry = deferred<{ ok: true; status: number; data: StudentDashboardSummary }>();
    mocks.loadStudentDashboardSummary
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockReturnValueOnce(retry.promise);
    const user = userEvent.setup();
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("alert");
    const oldSignal = mocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading your dashboard summary.");
    expect(mocks.loadStudentDashboardSummary).toHaveBeenCalledTimes(2);
    expect(oldSignal.aborted).toBe(true);
    expect(mocks.loadStudentDashboardSummary.mock.calls[1][0]).not.toBe(oldSignal);
    await act(async () => retry.resolve({ ok: true, status: 200, data: validStudentDashboardSummary() }));
    expect(screen.getByRole("link", { name: "Start assessment for Next quiz" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["resolve", "reject"] as const)("ignores a late %s after unmount/remount", async (outcome) => {
    const old = deferred<{ ok: true; status: number; data: StudentDashboardSummary }>();
    mocks.loadStudentDashboardSummary.mockReturnValueOnce(old.promise);
    const first = render(<StudentDashboardSummaryPanel />);
    const oldSignal = mocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    first.unmount();
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Next Assessment" });
    const oldData = validStudentDashboardSummary();
    oldData.next_assessment!.assessment_title = "Stale assessment";
    await act(async () => {
      if (outcome === "resolve") old.resolve({ ok: true, status: 200, data: oldData });
      else old.reject(new Error("Old request failed"));
    });
    expect(oldSignal.aborted).toBe(true);
    expect(screen.getByRole("link", { name: "Start assessment for Next quiz" })).toBeInTheDocument();
    expect(screen.queryByText("Stale assessment")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["resolve", "reject"] as const)("ignores a late %s from an aborted Strict Mode effect", async (outcome) => {
    const old = deferred<{ ok: true; status: number; data: StudentDashboardSummary }>();
    mocks.loadStudentDashboardSummary.mockReturnValueOnce(old.promise);
    render(<StrictMode><StudentDashboardSummaryPanel /></StrictMode>);
    await screen.findByRole("link", { name: "Start assessment for Next quiz" });
    const oldSignal = mocks.loadStudentDashboardSummary.mock.calls[0][0] as AbortSignal;
    expect(oldSignal.aborted).toBe(true);
    const oldData = validStudentDashboardSummary();
    oldData.next_assessment!.assessment_title = "Stale assessment";
    await act(async () => {
      if (outcome === "resolve") old.resolve({ ok: true, status: 200, data: oldData });
      else old.reject(new Error("Old request failed"));
    });
    expect(screen.getByRole("link", { name: "Start assessment for Next quiz" })).toBeInTheDocument();
    expect(screen.queryByText("Stale assessment")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps the primary action first in keyboard navigation", async () => {
    const user = userEvent.setup();
    render(<StudentDashboardSummaryPanel />);
    await screen.findByRole("link", { name: "Start assessment for Next quiz" });
    await user.tab();
    expect(screen.getByRole("link", { name: "Start assessment for Next quiz" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View result for Addition" })).toHaveFocus();
  });
});
