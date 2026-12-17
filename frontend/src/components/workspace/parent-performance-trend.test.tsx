import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ParentPerformanceTrend as Trend } from "@/lib/parent-portal/types";

const mocks = vi.hoisted(() => ({
  user: { id: 4, role: "PARENT" } as { id: number; role: string } | null,
  loadLinkedStudents: vi.fn(), loadParentPerformanceTrend: vi.fn(),
}));
vi.mock("@/components/auth/use-auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("@/lib/parent-portal/client", () => mocks);
import { ParentPerformanceTrend } from "@/components/workspace/parent-performance-trend";

const learners = [
  { id: 7, username: "sam", first_name: "Sam", last_name: "Learner" },
  { id: 8, username: "lee", first_name: "Lee", last_name: "Learner" },
];
function trend(count: number): Trend {
  return { results: Array.from({ length: count }, (_, index) => ({
    request_id: index + 1, assessment_title: `Quiz ${index + 1}`,
    submitted_at: `2026-10-0${index + 1}T00:00:00Z`,
    earned_points: index * 2, total_points: 10, percentage: index * 20,
  })) };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
beforeEach(() => {
  mocks.user = { id: 4, role: "PARENT" };
  mocks.loadLinkedStudents.mockReset().mockResolvedValue({ ok: true, status: 200, data: [learners[0]] });
  mocks.loadParentPerformanceTrend.mockReset().mockResolvedValue({ ok: true, status: 200, data: trend(2) });
});

describe("Parent performance trend", () => {
  it("shows loading and does not request a trend before learners resolve", () => {
    mocks.loadLinkedStudents.mockReturnValue(new Promise(() => {}));
    render(<ParentPerformanceTrend />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading verified learners.");
    expect(mocks.loadParentPerformanceTrend).not.toHaveBeenCalled();
  });
  it("does not request results for an empty verified learner list", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
    render(<ParentPerformanceTrend />);
    expect(await screen.findByText(/No verified learners are linked/)).toBeInTheDocument();
    expect(mocks.loadParentPerformanceTrend).not.toHaveBeenCalled();
  });
  it.each([0, 1])("does not draw a line with %i results", async (count) => {
    mocks.loadParentPerformanceTrend.mockResolvedValue({ ok: true, status: 200, data: trend(count) });
    render(<ParentPerformanceTrend />);
    expect(await screen.findByText(/At least two approved results/)).toBeInTheDocument();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    if (count === 1) {
      await userEvent.setup().click(screen.getByRole("button", { name: "View assessment scores (1)" }));
      expect(screen.getByText("0 / 10 points · 0%")).toBeVisible();
    }
  });
  it.each([2, 6])("renders exactly %i real points with chronological supporting data", async (count) => {
    mocks.loadParentPerformanceTrend.mockResolvedValue({ ok: true, status: 200, data: trend(count) });
    render(<ParentPerformanceTrend />);
    const chart = await screen.findByRole("img", { name: /Recent approved percentages for Sam Learner/ });
    expect(chart).toHaveAttribute("viewBox", "0 0 600 160");
    expect(chart).toHaveClass("w-full", "h-[144px]", "sm:h-[168px]", "dark:text-sky-400");
    expect(chart.querySelectorAll('line[stroke-linecap="round"]')).toHaveLength(count);
    expect(chart.querySelectorAll("polyline")).toHaveLength(1);
    expect(screen.queryByRole("list", { name: "Approved assessment results, oldest to newest" })).not.toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: `View assessment scores (${count})` }));
    const rows = within(screen.getByRole("list", { name: "Approved assessment results, oldest to newest" })).getAllByRole("listitem");
    expect(rows).toHaveLength(count);
    rows.forEach((row, index) => {
      expect(row).toHaveTextContent(`Quiz ${index + 1}`);
      expect(row).toHaveTextContent(`${index * 2} / 10 points · ${index * 20}%`);
      expect(row.querySelector("time")).toHaveAttribute("datetime", trend(count).results[index].submitted_at);
    });
    expect(mocks.loadParentPerformanceTrend).toHaveBeenCalledExactlyOnceWith(7, expect.any(AbortSignal));
  });
  it("plots zero and 100 on the fixed vertical scale", async () => {
    const data = trend(2); data.results[1] = { ...data.results[1], earned_points: 10, percentage: 100 };
    mocks.loadParentPerformanceTrend.mockResolvedValue({ ok: true, status: 200, data });
    render(<ParentPerformanceTrend />);
    const chart = await screen.findByRole("img");
    expect(chart.querySelector("polyline")).toHaveAttribute("points", "16.0,136.0 584.0,16.0");
  });
  it("expands exact scores with the keyboard and collapses without losing focus", async () => {
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    const button = await screen.findByRole("button", { name: "View assessment scores (2)" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "parent-performance-results");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    await user.tab(); expect(button).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Quiz 1")).toBeVisible();
    expect(screen.getByText("0 / 10 points · 0%")).toBeVisible();
    expect(screen.getByRole("list")).toBeVisible();
    await user.keyboard(" ");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByText("Quiz 1")).not.toBeVisible();
    expect(mocks.loadParentPerformanceTrend).toHaveBeenCalledTimes(1);
  });
  it("resets expanded scores when the selected learner changes", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: learners });
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await user.click(await screen.findByRole("button", { name: "View assessment scores (2)" }));
    expect(screen.getByRole("list")).toBeVisible();
    await user.selectOptions(screen.getByRole("combobox", { name: "Learner" }), "8");
    const button = await screen.findByRole("button", { name: "View assessment scores (2)" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: /Lee Learner/ })).toBeInTheDocument();
  });
  it("uses the complete linked list and supports keyboard selection beyond the five-item preview", async () => {
    const all = Array.from({ length: 6 }, (_, index) => ({ ...learners[0], id: index + 7, username: `learner${index}` }));
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: all });
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    const select = await screen.findByRole("combobox", { name: "Learner" });
    expect(within(select).getAllByRole("option")).toHaveLength(6);
    await user.tab(); expect(select).toHaveFocus();
    await user.selectOptions(select, "12");
    expect(mocks.loadParentPerformanceTrend).toHaveBeenLastCalledWith(12, expect.any(AbortSignal));
  });
  it("clears old results when switching and ignores an older learner's late response", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: learners });
    const old = deferred<{ ok: true; status: number; data: Trend }>();
    mocks.loadParentPerformanceTrend.mockReturnValueOnce(old.promise);
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Learner" }), "8");
    expect(await screen.findByRole("img", { name: /Lee Learner/ })).toBeInTheDocument();
    expect(mocks.loadParentPerformanceTrend.mock.calls[0][1].aborted).toBe(true);
    const data = trend(2); data.results[0].assessment_title = "OLD PRIVATE RESULT";
    await act(async () => old.resolve({ ok: true, status: 200, data }));
    expect(screen.queryByText("OLD PRIVATE RESULT")).not.toBeInTheDocument();
  });
  it("removes already-loaded scores immediately during learner switching", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: learners });
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await screen.findByRole("img");
    mocks.loadParentPerformanceTrend.mockReturnValue(new Promise(() => {}));
    await user.selectOptions(screen.getByRole("combobox", { name: "Learner" }), "8");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.queryByText("Quiz 1")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading performance for Lee Learner.");
  });
  it("clears results and cancels old work when Parent identity changes", async () => {
    const { rerender } = render(<ParentPerformanceTrend />);
    await screen.findByRole("img");
    mocks.user = { id: 9, role: "PARENT" };
    mocks.loadLinkedStudents.mockReturnValue(new Promise(() => {}));
    rerender(<ParentPerformanceTrend />);
    expect(screen.queryByText("Quiz 1")).not.toBeInTheDocument();
    expect(mocks.loadParentPerformanceTrend.mock.calls[0][1].aborted).toBe(true);
    expect(screen.getByRole("status")).toHaveTextContent("Loading verified learners.");
  });
  it("ignores stale learner identities from a previous Parent", async () => {
    const old = deferred<{ ok: true; status: number; data: typeof learners }>();
    mocks.loadLinkedStudents.mockReturnValueOnce(old.promise);
    const { rerender } = render(<ParentPerformanceTrend />);
    mocks.user = { id: 9, role: "PARENT" };
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
    rerender(<ParentPerformanceTrend />);
    await screen.findByText(/No verified learners are linked/);
    await act(async () => old.resolve({ ok: true, status: 200, data: learners }));
    expect(mocks.loadParentPerformanceTrend).not.toHaveBeenCalled();
  });
  it.each([401, 403, 502, 503])("handles trend error %i and retries safely", async (status) => {
    mocks.loadParentPerformanceTrend.mockResolvedValueOnce({ ok: false, status, error: null });
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await screen.findByRole("alert");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry performance" }));
    expect(await screen.findByRole("img")).toBeInTheDocument();
  });
  it("refreshes verified learners after revoked access and removes the unavailable learner", async () => {
    mocks.loadParentPerformanceTrend.mockResolvedValueOnce({ ok: false, status: 404, error: null });
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await screen.findByText(/your access has changed/);
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [] });
    await user.click(screen.getByRole("button", { name: "Refresh learners" }));
    expect(await screen.findByText(/No verified learners are linked/)).toBeInTheDocument();
    expect(screen.queryByText("For Sam Learner")).not.toBeInTheDocument();
  });
  it("handles learner-load failure and retry", async () => {
    mocks.loadLinkedStudents.mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup(); render(<ParentPerformanceTrend />);
    await screen.findByRole("alert");
    await user.click(screen.getByRole("button", { name: "Retry learners" }));
    expect(await screen.findByRole("img")).toBeInTheDocument();
  });
  it("rejects unsafe learner IDs without fetching academic data", async () => {
    mocks.loadLinkedStudents.mockResolvedValue({ ok: true, status: 200, data: [{ ...learners[0], id: Number.MAX_SAFE_INTEGER + 1 }] });
    render(<ParentPerformanceTrend />);
    await screen.findByRole("alert");
    expect(mocks.loadParentPerformanceTrend).not.toHaveBeenCalled();
  });
  it("aborts on unmount", async () => {
    const { unmount } = render(<ParentPerformanceTrend />);
    await screen.findByRole("img");
    unmount();
    expect(mocks.loadParentPerformanceTrend.mock.calls[0][1].aborted).toBe(true);
    expect(mocks.loadLinkedStudents.mock.calls[0][0].aborted).toBe(true);
  });
  it.each(["ADMIN", "TEACHER", "STUDENT"])("never loads data for %s", (role) => {
    mocks.user = { id: 4, role }; render(<ParentPerformanceTrend />);
    expect(mocks.loadLinkedStudents).not.toHaveBeenCalled();
    expect(mocks.loadParentPerformanceTrend).not.toHaveBeenCalled();
  });
});
