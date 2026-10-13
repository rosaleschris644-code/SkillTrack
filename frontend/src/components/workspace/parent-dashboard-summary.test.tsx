import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: { id: 4, role: "PARENT" } as { id: number; role: string } | null,
  loadParentDashboardSummary: vi.fn(), loadParentReportRequestDetail: vi.fn(),
  loadLinkedStudents: vi.fn(), loadReportableResults: vi.fn(), downloadParentReportPdf: vi.fn(),
  loadParentPerformanceTrend: vi.fn(),
  createParentReportRequest: vi.fn(),
}));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/parent-portal/client", () => mocks);

import { ParentDashboardSummaryPanel } from "@/components/workspace/parent-dashboard-summary";
import type { ParentDashboardSummary } from "@/lib/parent-portal/types";

function valid(): ParentDashboardSummary {
  const learner = { id: 7, username: "learner.one", first_name: "Sam", last_name: "Learner" };
  return {
    verified_learners_total: 8, pending_requests_total: 12, approved_reports_total: 20,
    verified_learners: [learner],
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

type Success = { ok: true; status: number; data: ParentDashboardSummary };

beforeEach(() => {
  mocks.user = { id: 4, role: "PARENT" };
  Object.values(mocks).forEach((mock) => { if (vi.isMockFunction(mock)) mock.mockReset(); });
  mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data: valid() });
  mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
});

describe("Parent operational dashboard", () => {
  it.each([1, 5])("keeps %s long pending rows shrinkable with exact metadata and logical keyboard order", async (count) => {
    const data = valid();
    data.pending_requests = Array.from({ length: count }, (_, index) => ({
      ...data.pending_requests[0], request_id: 70 + index,
      assessment_title: `${index + 1} ${"LongAssessmentTitle".repeat(15)}`,
      learner: { ...data.verified_learners[0], first_name: "LongLearnerName".repeat(15), last_name: "Learner" },
    }));
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    const pending = screen.getByRole("region", { name: "Pending Requests" });
    const rows = within(pending).getAllByRole("listitem");
    expect(rows).toHaveLength(count);
    for (const [index, row] of rows.entries()) {
      const item = data.pending_requests[index];
      expect(row).toHaveClass("grid", "min-w-0", "sm:grid-cols-[minmax(0,1fr)_auto]");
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
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(1);
  });
  it("gives overview metrics clear hierarchy and selective pending emphasis", async () => {
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    const overview = screen.getByRole("region", { name: "Report Overview" });
    expect(overview.querySelector("dl")).toHaveClass("sm:grid-cols-3", "overflow-hidden", "dark:shadow-none");
    for (const term of within(overview).getAllByRole("term")) {
      expect(term).toHaveClass("font-medium");
      expect(term.nextElementSibling).toHaveClass("text-4xl", "tabular-nums", "break-words", "dark:text-sky-100");
    }
    expect(screen.getByText("Pending requests").closest("div")).toHaveClass("bg-sky-50/80", "dark:bg-sky-950/40");
    expect(screen.getByRole("region", { name: "Report Access" })).toHaveClass("self-start", "bg-linear-to-br", "dark:from-sky-950/60");
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
  });

  it("balances an empty pending preview without stretching it or changing reading order", async () => {
    const data = valid();
    data.pending_requests = [];
    data.pending_requests_total = 0;
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByText("No pending report requests.");
    const pending = screen.getByRole("region", { name: "Pending Requests" });
    expect(pending).not.toHaveTextContent("Report requests awaiting teacher review.");
    expect(pending).not.toHaveClass("h-full", "min-h-48");
    expect(screen.getByRole("region", { name: "Report Access" })).toHaveClass("self-start");
    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    expect(screen.getByRole("region", { name: "Verified Learners" })).toHaveClass("lg:col-span-5");
    expect(screen.getByRole("region", { name: "Recent Approved Reports" })).toHaveClass("lg:col-span-7");
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveFocus();
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("keeps populated report rows readable with restrained separators and focusable links", async () => {
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(screen.getByRole("region", { name: "Report Access" })).not.toHaveClass("lg:row-span-2");
    const reports = screen.getByRole("region", { name: "Recent Approved Reports" });
    expect(reports).toHaveClass("lg:col-span-7");
    expect(reports.querySelector("ul")).toHaveClass("divide-slate-200", "dark:divide-sky-900/60");
    expect(within(reports).getByRole("heading", { name: "Historical reading" })).toHaveClass("text-base", "break-words");
    expect(within(reports).getByRole("link")).toHaveClass("min-h-11", "focus-visible:ring-3", "dark:text-sky-200");
    expect(screen.getByRole("region", { name: "Verified Learners" })).toHaveClass("bg-slate-50/70", "dark:bg-card");
  });

  it("loads once with a signal, skeletons, and one accessible static action", () => {
    mocks.loadParentDashboardSummary.mockReturnValue(new Promise(() => {}));
    const { container, unmount } = render(<ParentDashboardSummaryPanel />);
    expect(screen.getByText("Loading your Parent dashboard.").closest('[role="status"]')).toBeInTheDocument();
    expect(container.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(5);
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(1);
    const signal = mocks.loadParentDashboardSummary.mock.calls[0][0] as AbortSignal;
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
    expect(mocks.loadParentDashboardSummary).not.toHaveBeenCalled();
  });

  it("renders authoritative counts, identity-only metadata and exact historical request links", async () => {
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    for (const [label, count] of [["Verified learners", "8"], ["Pending requests", "12"], ["Approved reports", "20"]]) {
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
    expect(screen.getByRole("region", { name: "Verified Learners" })).toHaveTextContent("@learner.one");
    expect(container.querySelectorAll('[data-primary-action="true"]')).toHaveLength(1);
    expect(mocks.loadLinkedStudents).toHaveBeenCalledTimes(1);
    for (const mock of [mocks.loadParentReportRequestDetail, mocks.loadReportableResults,
      mocks.downloadParentReportPdf, mocks.createParentReportRequest]) expect(mock).not.toHaveBeenCalled();
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+%|grade|skill breakdown|recommendation/i)).not.toBeInTheDocument();
  });

  it("renders bounded previews without replacing totals or leaking extra academic fields", async () => {
    const data = valid();
    data.verified_learners = Array.from({ length: 5 }, (_, i) => ({ ...data.verified_learners[0], id: i + 1 }));
    data.pending_requests = Array.from({ length: 5 }, (_, i) => ({ ...data.pending_requests[0], request_id: i + 10 }));
    data.recent_approved_reports = Array.from({ length: 5 }, (_, i) => ({ ...data.recent_approved_reports[0], request_id: i + 20 }));
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data: { ...data, report: "PRIVATE academic content", percentage: 80 } });
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    for (const section of ["Verified Learners", "Pending Requests"]) {
      expect(within(screen.getByRole("region", { name: section })).getAllByRole("listitem")).toHaveLength(5);
    }
    expect(within(screen.getByRole("region", { name: "Recent Approved Reports" })).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Showing 5 of 8 verified learners.")).toBeInTheDocument();
    expect(screen.getByText("Showing the latest 5 of 12 pending requests.")).toBeInTheDocument();
    expect(screen.getByText("Showing the latest 3 of 20 approved reports.")).toBeInTheDocument();
    expect(screen.queryByText(/PRIVATE|80%/)).not.toBeInTheDocument();
  });

  it("shows truthful independent empty states and no academic assumptions", async () => {
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data: {
      verified_learners_total: 0, pending_requests_total: 0, approved_reports_total: 0,
      verified_learners: [], pending_requests: [], recent_approved_reports: [],
    } });
    render(<ParentDashboardSummaryPanel />);
    await screen.findByText(/No verified linked learner/);
    expect(screen.getByText("No pending report requests.")).toBeInTheDocument();
    expect(screen.getByText("No approved reports are available yet.")).toBeInTheDocument();
    expect(screen.queryByText(/caught up|completed all|0%/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View reports" })).toBeInTheDocument();
  });

  it("expands only the available report preview and preserves keyboard focus when collapsing", async () => {
    const data = valid();
    data.recent_approved_reports = Array.from({ length: 5 }, (_, index) => ({
      ...data.recent_approved_reports[0], request_id: 20 + index, assessment_title: `Report ${index + 1}`,
    }));
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup(); render(<ParentDashboardSummaryPanel />);
    const button = await screen.findByRole("button", { name: "Show more reports" });
    const reports = screen.getByRole("region", { name: "Recent Approved Reports" });
    expect(within(reports).getAllByRole("link")).toHaveLength(3);
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "parent-approved-reports");
    for (let index = 0; index < 6; index++) await user.tab();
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
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(1);
  });

  it("falls back to username for empty names and keeps long text wrap-safe", async () => {
    const data = valid();
    data.verified_learners[0] = { ...data.verified_learners[0], first_name: "", last_name: "" };
    data.pending_requests[0].learner = data.verified_learners[0];
    data.pending_requests[0].assessment_title = "LongAssessmentTitle".repeat(30);
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: true, status: 200, data });
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(within(screen.getByRole("region", { name: "Verified Learners" })).getByRole("heading", { name: "learner.one" })).toHaveClass("break-words");
    expect(screen.getByRole("heading", { name: data.pending_requests[0].assessment_title })).toHaveClass("break-words");
    expect(container.querySelector("[data-parent-operational-dashboard]")).toHaveClass("grid", "items-start", "lg:grid-cols-12");
    expect(screen.getByRole("region", { name: "Pending Requests" })).toHaveClass("min-w-0");
    expect(screen.getByRole("region", { name: "Report Access" })).toHaveClass("min-w-0");
    expect(container.querySelector('[data-parent-attention-column]')).toHaveClass("lg:col-span-5", "min-w-0");
    expect(screen.getByRole("region", { name: "Performance Trend" })).toHaveClass("lg:col-span-7", "min-w-0");
    expect(container.querySelector('[data-parent-main-row]')).toHaveClass("grid", "items-start", "lg:grid-cols-12");
    expect(container.querySelector('[data-parent-lower-row]')).toHaveClass("grid", "items-start", "lg:grid-cols-12");
  });

  it("maintains semantic ordering and keyboard-accessible navigation", async () => {
    const user = userEvent.setup();
    const { container } = render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    expect(Array.from(container.querySelectorAll("[data-parent-operational-dashboard] h2")).map((heading) => heading.textContent)).toEqual([
      "Report Overview", "Performance Trend", "Pending Requests", "Report Access", "Recent Approved Reports", "Verified Learners",
    ]);
    await user.tab();
    expect(screen.getByRole("link", { name: "View request for Sam Learner: Fractions" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("link", { name: "View report for Sam Learner: Historical reading" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "View reports" })).toHaveClass("min-h-11", "focus-visible:ring-3");
  });

  it.each([[401, "Your session has expired. Sign in again."], [403, "This dashboard is available only to parents."],
    [503, "SkillTrack is temporarily unavailable. Please try again."], [502, "We could not load your dashboard summary. Please try again."]])("shows safe HTTP %s feedback and report navigation", async (status, message) => {
    mocks.loadParentDashboardSummary.mockResolvedValue({ ok: false, status, error: { detail: "PRIVATE" } });
    render(<ParentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Report Overview" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View reports" })).toHaveLength(1);
  });

  it("handles network failure without displaying its message", async () => {
    mocks.loadParentDashboardSummary.mockRejectedValue(new Error("PRIVATE network information"));
    render(<ParentDashboardSummaryPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your dashboard summary");
    expect(screen.queryByText(/PRIVATE/)).not.toBeInTheDocument();
  });

  it("retries once with a fresh signal and clears failure state", async () => {
    const retry = deferred<Success>();
    mocks.loadParentDashboardSummary.mockResolvedValueOnce({ ok: false, status: 503 }).mockReturnValueOnce(retry.promise);
    const user = userEvent.setup();
    render(<ParentDashboardSummaryPanel />);
    await screen.findByRole("alert");
    const previous = mocks.loadParentDashboardSummary.mock.calls[0][0] as AbortSignal;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(previous.aborted).toBe(true);
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(2);
    expect(mocks.loadParentDashboardSummary.mock.calls[1][0]).not.toBe(previous);
    await act(async () => retry.resolve({ ok: true, status: 200, data: valid() }));
    expect(screen.getByRole("heading", { name: "Report Overview" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it.each(["resolve", "reject"] as const)("ignores an old %s after Strict Mode effect cleanup", async (outcome) => {
    const old = deferred<Success>();
    mocks.loadParentDashboardSummary.mockReturnValueOnce(old.promise);
    render(<StrictMode><ParentDashboardSummaryPanel /></StrictMode>);
    await screen.findByRole("heading", { name: "Report Overview" });
    const oldData = valid();
    oldData.pending_requests[0].assessment_title = "Stale private request";
    await act(async () => {
      if (outcome === "resolve") old.resolve({ ok: true, status: 200, data: oldData });
      else old.reject(new Error("Old failure"));
    });
    expect(mocks.loadParentDashboardSummary.mock.calls[0][0].aborted).toBe(true);
    expect(screen.queryByText("Stale private request")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("removes old Parent data on identity change and ignores an outstanding response", async () => {
    const old = deferred<Success>();
    mocks.loadParentDashboardSummary.mockReturnValueOnce(old.promise);
    const { rerender } = render(<ParentDashboardSummaryPanel />);
    mocks.user = { id: 99, role: "PARENT" };
    rerender(<ParentDashboardSummaryPanel />);
    await screen.findByRole("heading", { name: "Report Overview" });
    const oldData = valid();
    oldData.pending_requests[0].assessment_title = "Previous Parent request";
    await act(async () => old.resolve({ ok: true, status: 200, data: oldData }));
    expect(mocks.loadParentDashboardSummary.mock.calls[0][0].aborted).toBe(true);
    expect(screen.queryByText("Previous Parent request")).not.toBeInTheDocument();
    mocks.user = { id: 99, role: "STUDENT" };
    rerender(<ParentDashboardSummaryPanel />);
    expect(screen.queryByRole("region", { name: "Parent operational dashboard" })).not.toBeInTheDocument();
    expect(mocks.loadParentDashboardSummary).toHaveBeenCalledTimes(2);
  });

  it("cleans up an unmounted request and tolerates its later rejection", async () => {
    const request = deferred<Success>();
    mocks.loadParentDashboardSummary.mockReturnValue(request.promise);
    const { unmount } = render(<ParentDashboardSummaryPanel />);
    unmount();
    await act(async () => request.reject(new Error("Late failure")));
    expect(mocks.loadParentDashboardSummary.mock.calls[0][0].aborted).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
