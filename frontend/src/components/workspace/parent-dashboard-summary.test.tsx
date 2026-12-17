import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: { id: 4, role: "PARENT" } as { id: number; role: string } | null,
  loadParentLearnerDashboard: vi.fn(), loadParentReportRequestDetail: vi.fn(),
  loadLinkedStudents: vi.fn(), loadReportableResults: vi.fn(), downloadParentReportPdf: vi.fn(),
  loadParentPerformanceTrend: vi.fn(),
  createParentReportRequest: vi.fn(),
}));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/parent-portal/client", () => mocks);

import { ParentDashboardSummaryPanel } from "@/components/workspace/parent-dashboard-summary";
import type { ParentLearnerDashboard } from "@/lib/parent-portal/types";

const learner = { id: 7, username: "learner.one", first_name: "Sam", last_name: "Learner" };

function valid(): ParentLearnerDashboard {
  return {
    student_id: learner.id, results: [], skill_progress: [], recommendation: null, pending_requests_total: 12, approved_reports_total: 20,
    pending_requests: [{ request_id: 41, learner, assessment_title: "Fractions", created_at: "2026-10-12T08:00:00Z" }],
    recent_approved_reports: [{ request_id: 19, learner, assessment_title: "Historical reading", reviewed_at: "2026-10-11T08:00:00Z" }],
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

type Success = { ok: true; status: number; data: ParentLearnerDashboard };

beforeEach(() => {
  mocks.user = { id: 4, role: "PARENT" };
  Object.values(mocks).forEach((mock) => { if (vi.isMockFunction(mock)) mock.mockReset(); });
  mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data: valid() });
  mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [learner] });
});

describe("Parent operational dashboard", () => {
  it.each([1, 5])("keeps %s long pending rows shrinkable with exact metadata and logical keyboard order", async (count) => {
    const data = valid();
    data.pending_requests = Array.from({ length: count }, (_, index) => ({
      ...data.pending_requests[0], request_id: 70 + index,
      assessment_title: `${index + 1} ${"LongAssessmentTitle".repeat(15)}`,
      learner: { ...learner, first_name: "LongLearnerName".repeat(15), last_name: "Learner" },
    }));
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    const pending = screen.getByRole("region", { name: "Pending Requests" });
    const rows = within(pending).getAllByRole("listitem");
    expect(rows).toHaveLength(count);
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveFocus();
    for (const [index, row] of rows.entries()) {
      const item = data.pending_requests[index];
      expect(row).toHaveClass("grid", "min-w-0", "@min-[22rem]:grid-cols-[minmax(0,1fr)_auto]");
      expect(row).not.toHaveClass("h-full", "min-h-48");
      expect(within(row).getByRole("heading", { name: item.assessment_title })).toHaveClass("break-words");
      expect(within(row).getByText(`${item.learner.first_name} ${item.learner.last_name}`)).toHaveClass("min-w-0", "max-w-full", "break-words");
      expect(row.querySelector("time")).toHaveAttribute("datetime", item.created_at);
      const link = within(row).getByRole("link", { name: `View request for ${item.learner.first_name} ${item.learner.last_name}: ${item.assessment_title}` });
      expect(link).toHaveAttribute("href", `/workspace/reports/${item.request_id}`);
      expect(link).toHaveClass("w-fit", "self-start", "min-h-11", "focus-visible:ring-3");
      await user.tab();
      expect(link).toHaveFocus();
    }

    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(1);
  });
  it("features the authoritative latest score and preserves both totals", async () => {
    const data = valid();
    data.results = [
      { request_id: 18, assessment_title: "Earlier result", submitted_at: "2026-10-10T08:00:00Z", earned_points: 4, total_points: 5, percentage: 80 },
      { request_id: 19, assessment_title: "Latest result", submitted_at: "2026-10-11T08:00:00Z", earned_points: 0, total_points: 5, percentage: 0 },
    ];
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data });
    render(<ParentDashboardSummaryPanel />);
    const overview = await screen.findByRole("region", { name: "Report Overview" });
    expect(overview.querySelector("dl")).toHaveClass("sm:grid-cols-3");
    const score = within(overview).getByText("Latest approved score").closest("div");
    expect(score).toHaveClass("bg-sky-900");
    expect(score).toHaveTextContent("0%");
    expect(score).toHaveTextContent("0 / 5 points");
    expect(within(overview).getByRole("link", { name: "Latest result" })).toHaveAttribute("href", "/workspace/reports/19");
    expect(within(overview).getByText("Approved reports").nextElementSibling).toHaveTextContent("20");
    expect(within(overview).getByText("Pending requests").nextElementSibling).toHaveTextContent("12");
  });

  it("balances an empty pending preview without stretching it or changing reading order", async () => {
    const data = valid();
    data.pending_requests = [];
    data.pending_requests_total = 0;
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByText("No pending report requests.");
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveFocus();
    const pending = screen.getByRole("region", { name: "Pending Requests" });
    expect(pending).not.toHaveTextContent("Report requests awaiting teacher review.");
    expect(pending).not.toHaveClass("h-full", "min-h-48");
    expect(screen.getByRole("region", { name: "Report Access" })).toHaveClass("flex-wrap");
    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    expect(screen.getByRole("region", { name: "Skill Progress" }).closest("[data-parent-support-column]")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Recent Approved Reports" }).closest("[data-parent-primary-column]")).toBeInTheDocument();

    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(1);
  });

  it("keeps populated report rows readable with restrained separators and focusable links", async () => {
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    const reports = screen.getByRole("region", { name: "Recent Approved Reports" });
    expect(reports.closest("[data-parent-primary-column]")).toBeInTheDocument();
    expect(reports.querySelector("ul")).toHaveClass("divide-slate-200", "dark:divide-sky-900/60");
    expect(within(reports).getByRole("heading", { name: "Historical reading" })).toHaveClass("text-base", "break-words");
    expect(within(reports).getByRole("link")).toHaveClass("min-h-11", "focus-visible:ring-3", "dark:text-sky-200");
    expect(screen.getByRole("region", { name: "Skill Progress" })).toHaveClass("bg-card", "dark:border-sky-900/50");
  });

  it("loads once with a signal, a skeleton, and one accessible static action", async () => {
    mocks.loadParentLearnerDashboard.mockReturnValue(new Promise(() => {}));
    const { container, unmount } = render(<ParentDashboardSummaryPanel />);
    expect((await screen.findByText("Loading dashboard for Sam Learner.")).closest('[role="status"]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(1);
    const signal = mocks.loadParentLearnerDashboard.mock.calls[0][1] as AbortSignal;
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal.aborted).toBe(false);
    expect(screen.queryByRole("heading", { name: "Fractions" })).not.toBeInTheDocument();
    unmount();
    expect(signal.aborted).toBe(true);
  });

  it.each(["ADMIN", "TEACHER", "STUDENT", null])("does not render or request Parent data for %s", (role) => {
    mocks.user = role ? { id: 8, role } : null;
    const { container } = render(<ParentDashboardSummaryPanel />);
    expect(container).toBeEmptyDOMElement();
    expect(mocks.loadParentLearnerDashboard).not.toHaveBeenCalled();
  });

  it("renders authoritative counts, identity-only metadata and exact historical request links", async () => {
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    for (const [label, count] of [["Pending requests", "12"], ["Approved reports", "20"]]) {
      expect(screen.getByText(label).closest("div")).toHaveTextContent(count);
    }
    const pending = screen.getByRole("region", { name: "Pending Requests" });
    const approved = screen.getByRole("region", { name: "Recent Approved Reports" });
    expect(pending).toHaveTextContent("Sam Learner");
    expect(pending).toHaveTextContent("Fractions");
    expect(pending.querySelector("time")).toHaveAttribute("datetime", "2026-10-12T08:00:00Z");
    expect(within(pending).getByRole("link", { name: "View request for Sam Learner: Fractions" })).toHaveAttribute("href", "/workspace/reports/41");
    expect(approved).toHaveTextContent("Sam Learner");
    expect(approved.querySelector("time")).toHaveAttribute("datetime", "2026-10-11T08:00:00Z");
    expect(within(approved).getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveAttribute("href", "/workspace/reports/19");
    expect(screen.getByRole("link", { name: "View reports" })).toHaveAttribute("href", "/workspace/reports");
    expect(screen.getByText("Learner: Sam Learner")).toBeInTheDocument();
    expect(container.querySelectorAll('[data-primary-action="true"]')).toHaveLength(1);
    expect(mocks.loadLinkedStudents).toHaveBeenCalledTimes(1);
    for (const mock of [mocks.loadParentReportRequestDetail, mocks.loadReportableResults,
      mocks.downloadParentReportPdf, mocks.createParentReportRequest]) expect(mock).not.toHaveBeenCalled();
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
    expect(screen.queryByText(/\d+%|grade|skill breakdown/i)).not.toBeInTheDocument();
  });

  it("renders bounded previews without replacing totals or leaking extra academic fields", async () => {
    const data = valid();
    data.pending_requests = Array.from({ length: 5 }, (_, i) => ({ ...data.pending_requests[0], request_id: i + 10 }));
    data.recent_approved_reports = Array.from({ length: 5 }, (_, i) => ({ ...data.recent_approved_reports[0], request_id: i + 20 }));
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data: { ...data, report: "PRIVATE academic content", percentage: 80 } });
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    for (const section of ["Pending Requests"]) {
      expect(within(screen.getByRole("region", { name: section })).getAllByRole("listitem")).toHaveLength(5);
    }
    expect(within(screen.getByRole("region", { name: "Recent Approved Reports" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Showing the latest 5 of 12 pending requests.")).toBeInTheDocument();
    expect(screen.getByText("Showing the latest 3 of 20 approved reports.")).toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE|80%/)).not.toBeInTheDocument();
  });

  it("shows truthful independent empty states and no academic assumptions", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<ParentDashboardSummaryPanel />);
    await screen.findByText(/No verified learners/);
    expect(mocks.loadParentLearnerDashboard).not.toHaveBeenCalled();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByText(/caught up|completed all|0%/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View reports" })).toBeInTheDocument();
  });

  it("expands only the available report preview and preserves keyboard focus when collapsing", async () => {
    const data = valid();
    data.recent_approved_reports = Array.from({ length: 5 }, (_, index) => ({
      ...data.recent_approved_reports[0], request_id: 20 + index, assessment_title: `Report ${index + 1}`,
    }));
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup(); render(<ParentDashboardSummaryPanel />);
    const button = await screen.findByRole("button", { name: "Show more reports" });
    const reports = screen.getByRole("region", { name: "Recent Approved Reports" });
    expect(within(reports).getAllByRole("link")).toHaveLength(3);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "parent-approved-reports");
    for (let index = 0; index < 5; index++) await user.tab();
    expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(within(reports).getAllByRole("link")).toHaveLength(5);
    expect(within(reports).getByRole("link", { name: "View report for Sam Learner: Report 5" })).toHaveAttribute("href", "/workspace/reports/24");
    expect(screen.getByText("Showing the latest 5 of 20 approved reports.")).toBeInTheDocument();
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
    expect(within(reports).getAllByRole("link")).toHaveLength(3);
    expect(within(reports).queryByText("Report 4")).not.toBeInTheDocument();
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(1);
  });

  it("falls back to username for empty names and keeps long text wrap-safe", async () => {
    const data = valid();
    const unnamed = { ...learner, first_name: "", last_name: "" };
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [unnamed] });
    data.pending_requests[0].learner = unnamed;
    data.pending_requests[0].assessment_title = "LongAssessmentTitle".repeat(30);
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: true, status: 200, data });
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(screen.getByText("Learner: learner.one")).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByRole("heading", { name: data.pending_requests[0].assessment_title })).toHaveClass("break-words");
    expect(container.querySelector("[data-parent-operational-dashboard]")).toHaveClass("grid", "min-w-0");
    expect(screen.getByRole("region", { name: "Pending Requests" })).toHaveClass("min-w-0");
    expect(screen.getByRole("region", { name: "Report Access" })).toHaveClass("min-w-0");
    expect(container.querySelector("[data-parent-support-column]")).toHaveClass("min-w-0");
    expect(screen.getByRole("region", { name: "Performance Trend" })).toHaveClass("min-w-0");
    expect(container.querySelector("[data-parent-bento]")).toHaveClass("grid", "items-start");
  });

  it("maintains semantic ordering and keyboard-accessible navigation", async () => {
    const user = userEvent.setup();
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(Array.from(container.querySelectorAll("[data-parent-operational-dashboard] h2")).map((heading) => heading.textContent)).toEqual([
      "Report Access", "Report Overview", "Performance Trend", "Recent Approved Reports", "Pending Requests", "Teacher-Approved Recommendation", "Skill Progress",
    ]);
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View request for Sam Learner: Fractions" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveClass("min-h-11");
  });

  it.each([[401, "Your session has expired. Sign in again."], [403, "Your account does not have permission to access this dashboard."],
    [503, "SkillTrack is temporarily unavailable. Please try again."], [502, "We could not load your dashboard summary. Please try again."]])("shows safe HTTP %s feedback and report navigation", async (status, message) => {
    mocks.loadParentLearnerDashboard.mockResolvedValue({ ok: false, status, error: { detail: "PRIVATE" } });
    render(<ParentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Report Overview" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
  });

  it("handles network failure without displaying its message", async () => {
    mocks.loadParentLearnerDashboard.mockRejectedValue(new Error("PRIVATE network information"));
    render(<ParentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your dashboard summary");
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
  });

  it("retries once with a fresh signal and clears failure state", async () => {
    const retry = deferred<Success>();
    mocks.loadParentLearnerDashboard.mockResolvedValueOnce({ ok: false, status: 503 }).mockReturnValueOnce(retry.promise);
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("alert");
    const previous = mocks.loadParentLearnerDashboard.mock.calls[0][1] as AbortSignal;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(previous.aborted).toBe(true);
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(2);
    expect(mocks.loadParentLearnerDashboard.mock.calls[1][1]).not.toBe(previous);
    await act(async () => retry.resolve({ ok: true, status: 200, data: valid() }));
    expect(screen.getByRole("heading", { name: "Report Overview" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["resolve", "reject"] as const)("ignores an old %s after Strict Mode effect cleanup", async (outcome) => {
    const old = deferred<Success>();
    mocks.loadParentLearnerDashboard.mockReturnValueOnce(old.promise);
    render(<StrictMode><ParentDashboardSummaryPanel /></StrictMode>);
    await screen.findByRole("heading", { name: "Report Overview" });
    const oldData = valid();
    oldData.pending_requests[0].assessment_title = "Stale private request";
    await act(async () => {
      if (outcome === "resolve") old.resolve({ ok: true, status: 200, data: oldData });
      else old.reject(new Error("Old failure"));
    });
    expect(mocks.loadParentLearnerDashboard.mock.calls[0][1].aborted).toBe(true);
    expect(screen.queryByText("Stale private request")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("removes old Parent data on identity change and ignores an outstanding response", async () => {
    const old = deferred<Success>();
    mocks.loadParentLearnerDashboard.mockReturnValueOnce(old.promise);
    const { rerender } = render(<ParentDashboardSummaryPanel />);
    await screen.findByText("Loading dashboard for Sam Learner.");
    mocks.user = { id: 99, role: "PARENT" };
    rerender(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    const oldData = valid();
    oldData.pending_requests[0].assessment_title = "Previous Parent request";
    await act(async () => old.resolve({ ok: true, status: 200, data: oldData }));
    expect(mocks.loadParentLearnerDashboard.mock.calls[0][1].aborted).toBe(true);
    expect(screen.queryByText("Previous Parent request")).not.toBeInTheDocument();
    mocks.user = { id: 99, role: "STUDENT" };
    rerender(<ParentDashboardSummaryPanel />);
    expect(screen.queryByRole("region", { name: "Parent operational dashboard" })).not.toBeInTheDocument();
    expect(mocks.loadParentLearnerDashboard).toHaveBeenCalledTimes(2);
  });

  it("cleans up an unmounted request and tolerates its later rejection", async () => {
    const request = deferred<Success>();
    mocks.loadParentLearnerDashboard.mockReturnValue(request.promise);
    const { unmount } = render(<ParentDashboardSummaryPanel />);
    await screen.findByText("Loading dashboard for Sam Learner.");
    unmount();
    await act(async () => request.reject(new Error("Late failure")));
    expect(mocks.loadParentLearnerDashboard.mock.calls[0][1].aborted).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("clears all panels on a learner switch and ignores a late response", async () => {
    const second = { ...learner, id: 8, first_name: "Alex", username: "learner.two" };
    const late = deferred<Success>();
    const first = valid();
    first.results = [{ request_id: 19, assessment_title: "Historical reading", submitted_at: "2026-10-11T08:00:00Z", earned_points: 1, total_points: 2, percentage: 50 }];
    first.skill_progress = [{ skill_id: 3, skill_name: "Reading", earned: 1, possible: 2, percentage: 50, level: "Needs Improvement" }];
    first.recommendation = { request_id: 19, assessment_title: "Historical reading", summary: "Teacher-approved reading practice." };
    const other = { ...valid(), student_id: 8, pending_requests: [], recent_approved_reports: [], pending_requests_total: 0, approved_reports_total: 0 };
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [learner, second] });
    mocks.loadParentLearnerDashboard.mockResolvedValueOnce({ ok: true, status: 200, data: first })
      .mockReturnValueOnce(late.promise).mockResolvedValueOnce({ ok: true, status: 200, data: first });
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    expect(await screen.findByText("Teacher-approved reading practice.")).toBeInTheDocument();
    expect(screen.getByText("Latest approved score")).toBeInTheDocument();
    expect(screen.getByText("scored skill")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View full report" })).toHaveAttribute("href", "/workspace/reports/19");
    const picker = screen.getByRole("combobox", { name: "Learner" });
    expect(screen.getAllByRole("combobox")).toHaveLength(1);
    await user.selectOptions(picker, "8");
    expect(screen.getByRole("status")).toHaveTextContent("Loading dashboard for Alex Learner.");
    expect(screen.queryByText("Teacher-approved reading practice.")).not.toBeInTheDocument();
    expect(screen.queryByText("Latest approved score")).not.toBeInTheDocument();
    expect(screen.queryByText("scored skill")).not.toBeInTheDocument();
    expect(screen.queryByText("Fractions")).not.toBeInTheDocument();
    expect(screen.queryByText("Historical reading")).not.toBeInTheDocument();
    await user.selectOptions(picker, "7");
    expect(await screen.findByText("Teacher-approved reading practice.")).toBeInTheDocument();
    expect(mocks.loadParentLearnerDashboard.mock.calls[1][1].aborted).toBe(true);
    await act(async () => late.resolve({ ok: true, status: 200, data: other }));
    expect(screen.getByText("Teacher-approved reading practice.")).toBeInTheDocument();
    mocks.loadParentLearnerDashboard.mockResolvedValueOnce({ ok: true, status: 200, data: other });
    await user.selectOptions(picker, "8");
    expect(await screen.findByText("No pending report requests.")).toBeInTheDocument();
    expect(screen.getByText("Not enough scored skill evidence to show progress yet.")).toBeInTheDocument();
    expect(screen.getByText("No approved reports are available yet.")).toBeInTheDocument();
    expect(screen.queryByText("Teacher-approved reading practice.")).not.toBeInTheDocument();
  });
});
