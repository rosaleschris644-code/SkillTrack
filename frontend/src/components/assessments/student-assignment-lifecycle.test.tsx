import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessments: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessments: (...args: unknown[]) => mocks.loadAssignedAssessments(...args),
}));

import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";
import type { StudentAssignmentListItem } from "@/lib/assessments/types";

const assignment = (
  id: number,
  assessment_status: StudentAssignmentListItem["assessment_status"],
  is_submitted: boolean,
  schedule: Pick<
    StudentAssignmentListItem,
    "available_from" | "due_at"
  > = { available_from: null, due_at: null },
): StudentAssignmentListItem => ({
  id,
  assessment_id: id + 100,
  assessment_title: `Assessment ${id}`,
  assessment_status,
  ...schedule,
  assigned_at: "2026-09-21T00:00:00Z",
  is_submitted,
  submitted_at: is_submitted ? "2026-09-22T00:00:00Z" : null,
  result_available: is_submitted,
});

const NOW = Date.parse("2026-10-02T12:00:00Z");

beforeEach(() => {
  mocks.loadAssignedAssessments.mockReset();
  vi.spyOn(Date, "now").mockReturnValue(NOW);
});

afterEach(() => vi.restoreAllMocks());

function recordContaining(element: HTMLElement): HTMLElement {
  const record = element.closest("li");
  if (!(record instanceof HTMLElement)) {
    throw new Error("Expected assignment record.");
  }
  return record;
}

describe("StudentAssignmentList lifecycle actions", () => {
  it("keeps an unreleased submitted assessment non-result-bearing", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{ ...assignment(9, "CLOSED", true), result_available: false }],
    });
    render(<StudentAssignmentList />);
    const record = recordContaining(await screen.findByText("Assessment 9"));
    expect(within(record).getByText("Submitted")).toBeInTheDocument();
    expect(within(record).getByText("Awaiting teacher release")).toBeInTheDocument();
    expect(within(record).getByRole("link", { name: /view details/i })).toBeInTheDocument();
    expect(within(record).queryByRole("link", { name: /view result/i })).not.toBeInTheDocument();
  });

  it("keeps closed assignments visible without offering Start", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(1, "PUBLISHED", false),
        assignment(2, "CLOSED", false),
        assignment(3, "CLOSED", true),
      ],
    });
    render(<StudentAssignmentList />);

    expect(
      await screen.findByRole("heading", {
        name: "Assigned assessment list",
        level: 2,
      }),
    ).toHaveClass("sr-only");
    expect(screen.queryByText("Your assigned assessments")).not.toBeInTheDocument();
    expect(screen.getByText("Assigned to you")).toBeInTheDocument();
    expect(screen.getByText("3 assessments")).toBeInTheDocument();

    const publishedCard = recordContaining(screen.getByText("Assessment 1"));
    expect(publishedCard.querySelector("article")).toBeInTheDocument();
    expect(
      within(publishedCard).getByRole("group", {
        name: "Actions for Assessment 1",
      }),
    ).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /start assessment/i })).toBeInTheDocument();
    expect(within(publishedCard).getByText("Not submitted")).toBeInTheDocument();
    expect(within(publishedCard).queryByText("Opens")).not.toBeInTheDocument();
    expect(within(publishedCard).queryByText("Deadline")).not.toBeInTheDocument();

    const closedCard = recordContaining(screen.getByText("Assessment 2"));
    expect(within(closedCard).getByText("Closed")).toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /view details/i })).toBeInTheDocument();
    expect(within(closedCard).queryByText(/start assessment/i)).not.toBeInTheDocument();
    expect(within(closedCard).getByText(/can no longer be started or submitted/i)).toBeInTheDocument();

    const submittedCard = recordContaining(screen.getByText("Assessment 3"));
    expect(within(submittedCard).getByRole("link", { name: /view result/i })).toBeInTheDocument();
  });

  it("keeps submitted archived work visible but omits unsubmitted archived work", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(4, "ARCHIVED", true, {
          available_from: "2026-10-01T12:00:00Z",
          due_at: "2026-10-02T12:00:00Z",
        }),
        assignment(5, "ARCHIVED", false),
      ],
    });
    render(<StudentAssignmentList />);

    const submittedCard = recordContaining(await screen.findByText("Assessment 4"));
    expect(within(submittedCard).getByText("Submitted")).toBeInTheDocument();
    expect(
      within(submittedCard).getByText("Archived historical record"),
    ).toBeInTheDocument();
    expect(within(submittedCard).getByRole("link", { name: /view result/i })).toBeInTheDocument();
    expect(within(submittedCard).queryByRole("link", { name: /start assessment/i })).not.toBeInTheDocument();
    expect(within(submittedCard).queryByText("Deadline passed")).not.toBeInTheDocument();
    expect(screen.queryByText("Assessment 5")).not.toBeInTheDocument();
  });

  it("shows an opening-only assignment as upcoming before it opens", async () => {
    const availableFrom = "2026-10-02T12:01:00Z";
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(6, "PUBLISHED", false, {
          available_from: availableFrom,
          due_at: null,
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 6"));
    expect(within(record).getByText("Upcoming")).toBeInTheDocument();
    expect(within(record).getByText(/not available yet/i)).toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /view details/i }),
    ).toHaveAttribute("href", "/workspace/assigned/6");
    expect(within(record).queryByText("Deadline")).not.toBeInTheDocument();
    expect(
      record.querySelector(`time[datetime="${availableFrom}"]`),
    ).toHaveTextContent(
      new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date(availableFrom)),
    );
  });

  it("treats the exact opening time as available", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(7, "PUBLISHED", false, {
          available_from: "2026-10-02T12:00:00Z",
          due_at: null,
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 7"));
    expect(within(record).getByText("Available")).toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /start assessment/i }),
    ).toBeInTheDocument();
  });

  it("shows a deadline-only assignment as due soon before its deadline", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(8, "PUBLISHED", false, {
          available_from: null,
          due_at: "2026-10-02T12:01:00Z",
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 8"));
    expect(within(record).getByText("Due soon")).toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /start assessment/i }),
    ).toBeInTheDocument();
    expect(within(record).queryByText("Opens")).not.toBeInTheDocument();
    expect(within(record).getByText("Deadline")).toBeInTheDocument();
  });

  it("treats the exact deadline as passed", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(9, "PUBLISHED", false, {
          available_from: null,
          due_at: "2026-10-02T12:00:00Z",
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 9"));
    expect(within(record).getByText("Deadline passed")).toBeInTheDocument();
    expect(within(record).getByText(/deadline has passed/i)).toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /view details/i }),
    ).toBeInTheDocument();
    expect(
      within(record).queryByRole("link", { name: /start assessment/i }),
    ).not.toBeInTheDocument();
  });

  it("shows both schedule values while the assignment is due soon", async () => {
    const availableFrom = "2026-10-02T11:00:00Z";
    const dueAt = "2026-10-02T13:00:00Z";
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(10, "PUBLISHED", false, {
          available_from: availableFrom,
          due_at: dueAt,
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 10"));
    expect(within(record).getByText("Due soon")).toBeInTheDocument();
    expect(within(record).getByText("Opens")).toBeInTheDocument();
    expect(within(record).getByText("Deadline")).toBeInTheDocument();
    expect(record.querySelector(`time[datetime="${availableFrom}"]`)).toBeInTheDocument();
    expect(record.querySelector(`time[datetime="${dueAt}"]`)).toBeInTheDocument();
  });

  it("gives submitted results precedence over scheduling", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(11, "PUBLISHED", true, {
          available_from: "2026-10-03T12:00:00Z",
          due_at: null,
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 11"));
    expect(within(record).getByText("Submitted")).toBeInTheDocument();
    expect(within(record).queryByText("Upcoming")).not.toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /view result/i }),
    ).toBeInTheDocument();
  });

  it("gives the closed lifecycle state precedence over scheduling", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        assignment(12, "CLOSED", false, {
          available_from: "2026-10-03T12:00:00Z",
          due_at: null,
        }),
      ],
    });

    render(<StudentAssignmentList />);

    const record = recordContaining(await screen.findByText("Assessment 12"));
    expect(within(record).getByText("Closed")).toBeInTheDocument();
    expect(within(record).queryByText("Upcoming")).not.toBeInTheDocument();
    expect(
      within(record).getByRole("link", { name: /view details/i }),
    ).toBeInTheDocument();
  });

  it("preserves loading, safe failure, and retry behavior", async () => {
    mocks.loadAssignedAssessments
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [] });

    render(<StudentAssignmentList />);

    expect(screen.getByText("Loading assigned assessments.")).toBeInTheDocument();
    expect(
      await screen.findByText(
        "SkillTrack is temporarily unavailable. Please try again.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByText("Loading assigned assessments.")).toBeInTheDocument();
    expect(
      await screen.findByRole("heading", { name: "No assessments assigned yet." }),
    ).toBeInTheDocument();
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(2);
  });
});

const DAY = 24 * 60 * 60 * 1000;
const iso = (time: number) => new Date(time).toISOString();

describe("Student assignment Due soon presentation", () => {
  it.each([
    [DAY + 1, "Available", "AVAILABLE", true],
    [DAY, "Due soon", "DUE_SOON", true],
    [1, "Due soon", "DUE_SOON", true],
    [0, "Deadline passed", "DEADLINE_PASSED", false],
    [-1, "Deadline passed", "DEADLINE_PASSED", false],
  ] as const)("handles %s milliseconds remaining as %s", async (remaining, label, status, startable) => {
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200,
      data: [assignment(20, "PUBLISHED", false, { available_from: null, due_at: iso(NOW + remaining) })] });
    render(<StudentAssignmentList />);
    const record = recordContaining(await screen.findByText("Assessment 20"));
    expect(within(record).getByText(label)).toHaveAttribute("data-assignment-status", status);
    expect(within(record).getByRole("link", { name: startable ? /start assessment/i : /view details/i }))
      .toHaveAttribute("href", "/workspace/assigned/20");
    if (label === "Due soon") expect(within(record).getByText(/Due within 24 hours.*listed deadline/)).toBeInTheDocument();
    else expect(within(record).queryByText("Due soon")).not.toBeInTheDocument();
  });

  it("preserves opening, submission and lifecycle priority over the warning", async () => {
    const soon = { available_from: null, due_at: iso(NOW + 60_000) };
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data: [
      assignment(21, "PUBLISHED", false, { ...soon, available_from: iso(NOW + 30_000) }),
      { ...assignment(22, "PUBLISHED", true, soon), result_available: false },
      assignment(23, "CLOSED", false, soon), assignment(24, "ARCHIVED", false, soon),
      assignment(25, "ARCHIVED", true, soon), assignment(26, "DRAFT", false, soon),
    ] });
    render(<StudentAssignmentList />); await screen.findByText("Assessment 21");
    for (const [id, label] of [[21, "Upcoming"], [22, "Submitted"], [23, "Closed"], [25, "Submitted"], [26, "Not submitted"]] as const) {
      const record = recordContaining(screen.getByText(`Assessment ${id}`));
      expect(within(record).getByText(label)).toBeInTheDocument();
      expect(within(record).queryByText("Due soon")).not.toBeInTheDocument();
      expect(within(record).queryByRole("link", { name: /start assessment/i })).not.toBeInTheDocument();
    }
    expect(screen.queryByText("Assessment 24")).not.toBeInTheDocument();
    expect(within(recordContaining(screen.getByText("Assessment 22"))).getByText("Awaiting teacher release")).toBeInTheDocument();
  });

  it("preserves unscheduled work and opening-only work without a Due soon state", async () => {
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data: [assignment(27, "PUBLISHED", false),
      assignment(28, "PUBLISHED", false, { available_from: iso(NOW - 1), due_at: null }),
      assignment(29, "PUBLISHED", false, { available_from: null, due_at: "invalid" }),
    ] });
    render(<StudentAssignmentList />); await screen.findByText("Assessment 27");
    expect(within(recordContaining(screen.getByText("Assessment 27"))).getByText("Not submitted")).toBeInTheDocument();
    expect(within(recordContaining(screen.getByText("Assessment 28"))).getByText("Available")).toBeInTheDocument();
    expect(screen.queryByText("Due soon")).not.toBeInTheDocument(); expect(screen.getByText("Date unavailable")).toBeInTheDocument();
  });
});

describe("mounted Student assignment schedule transitions", () => {
  function observeScheduleTimers() {
    const scheduled = vi.spyOn(globalThis, "setTimeout");
    const cleared = vi.spyOn(globalThis, "clearTimeout");
    return {
      // Count this list's scheduler, not the Badge library's 1ms timers.
      count: () => scheduled.mock.calls.filter(([callback], index) =>
        typeof callback === "function" && callback.name === "refreshTime"
        && !cleared.mock.calls.some(([handle]) => handle === scheduled.mock.results[index].value),
      ).length,
    };
  }
  let scheduleTimers: ReturnType<typeof observeScheduleTimers>;
  beforeEach(() => {
    vi.restoreAllMocks(); // Let the fake Date advance rather than the fixed snapshot spy.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    vi.setSystemTime(NOW);
    scheduleTimers = observeScheduleTimers();
  });
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  async function mount(data: StudentAssignmentListItem[]) {
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data });
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<StudentAssignmentList />); });
    return view;
  }

  it("updates opening, Due soon and deadline boundaries on the same mounted list with one shared timer", async () => {
    await mount([
      assignment(30, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: null }),
      assignment(31, "PUBLISHED", false, { available_from: null, due_at: iso(NOW + DAY + 2000) }),
    ]);
    const opening = recordContaining(screen.getByText("Assessment 30"));
    const deadline = recordContaining(screen.getByText("Assessment 31"));
    expect(within(opening).getByText("Upcoming")).toBeInTheDocument();
    expect(within(deadline).getByText("Available")).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(within(opening).getByText("Available")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(within(deadline).getByText("Due soon")).toBeInTheDocument();
    expect(within(deadline).getByRole("link", { name: /start assessment/i })).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(DAY));
    expect(within(deadline).getByText("Deadline passed")).toBeInTheDocument();
    expect(within(deadline).queryByRole("link", { name: /start assessment/i })).not.toBeInTheDocument();
    expect(within(deadline).getByRole("link", { name: /view details/i })).toBeInTheDocument();
    expect(scheduleTimers.count()).toBe(0); expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it("opens directly into Due soon if the deadline is near", async () => {
    await mount([assignment(32, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: iso(NOW + 2000) })]);
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(1000)); expect(screen.getByText("Due soon")).toBeInTheDocument();
    await act(async () => vi.advanceTimersByTimeAsync(1000)); expect(screen.getByText("Deadline passed")).toBeInTheDocument();
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it.each(["focus", "visibility"])("recovers after a throttled/background clock jump on %s", async (event) => {
    await mount([assignment(33, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: iso(NOW + 2000) })]);
    vi.setSystemTime(NOW + 3000); // Jump wall time without executing suspended timers.
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    if (event === "visibility") {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
      fireEvent(document, new Event("visibilitychange")); expect(screen.getByText("Upcoming")).toBeInTheDocument();
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      fireEvent(document, new Event("visibilitychange"));
    } else fireEvent(window, new Event("focus"));
    expect(screen.getByText("Deadline passed")).toBeInTheDocument();
    expect(scheduleTimers.count()).toBe(0); expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it("caps long-future delays without overflow or an immediate callback loop", async () => {
    const maxDelay = 2_147_483_647;
    await mount([assignment(34, "PUBLISHED", false, { available_from: iso(NOW + 60 * DAY), due_at: null })]);
    expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(maxDelay));
    expect(screen.getByText("Upcoming")).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(60 * DAY - maxDelay));
    expect(screen.getByText("Available")).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(0);
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it("does not schedule transitions for submitted, closed, archived or unscheduled records", async () => {
    const future = { available_from: iso(NOW + 1000), due_at: iso(NOW + 2000) };
    await mount([assignment(35, "PUBLISHED", true, future), assignment(36, "CLOSED", false, future),
      assignment(37, "ARCHIVED", false, future), assignment(38, "PUBLISHED", false)]);
    expect(scheduleTimers.count()).toBe(0);
    await act(async () => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByText("Submitted")).toBeInTheDocument(); expect(screen.getByText("Closed")).toBeInTheDocument();
    expect(screen.getByText("Not submitted")).toBeInTheDocument(); expect(screen.queryByText("Due soon")).not.toBeInTheDocument();
  });

  it("cleans up its timer/listeners and ignores a queued callback after unmount", async () => {
    const addWindow = vi.spyOn(window, "addEventListener"); const removeWindow = vi.spyOn(window, "removeEventListener");
    const addDocument = vi.spyOn(document, "addEventListener"); const removeDocument = vi.spyOn(document, "removeEventListener");
    const timers = vi.spyOn(globalThis, "setTimeout");
    const view = await mount([assignment(39, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: null })]);
    const focus = addWindow.mock.calls.find(([type]) => type === "focus")?.[1];
    const visible = addDocument.mock.calls.find(([type]) => type === "visibilitychange")?.[1];
    const callback = timers.mock.calls.find(([, delay]) => delay === 1000)?.[0];
    expect(typeof callback).toBe("function");
    expect(scheduleTimers.count()).toBe(1); view.unmount(); expect(scheduleTimers.count()).toBe(0);
    expect(removeWindow).toHaveBeenCalledWith("focus", focus); expect(removeDocument).toHaveBeenCalledWith("visibilitychange", visible);
    await act(async () => { if (typeof callback === "function") callback(); });
    expect(scheduleTimers.count()).toBe(0); expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it("does not insert a late response after unmount or schedule its deadlines", async () => {
    let resolve!: (value: unknown) => void;
    mocks.loadAssignedAssessments.mockReturnValue(new Promise((yes) => { resolve = yes; }));
    const view = render(<StudentAssignmentList />); const signal = mocks.loadAssignedAssessments.mock.calls[0][0];
    view.unmount(); expect(signal.aborted).toBe(true);
    await act(async () => resolve({ ok: true, status: 200, data: [assignment(40, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: null })] }));
    expect(scheduleTimers.count()).toBe(0); expect(screen.queryByText("Assessment 40")).not.toBeInTheDocument();
  });

  it("keeps error/retry states free of stale timers and schedules the replacement response", async () => {
    mocks.loadAssignedAssessments.mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [assignment(41, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: null })] });
    await act(async () => { render(<StudentAssignmentList />); });
    expect(screen.getByRole("alert")).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(0);
    fireEvent(window, new Event("focus")); expect(scheduleTimers.count()).toBe(0);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Try again" })); });
    expect(screen.getByText("Upcoming")).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000)); expect(screen.getByText("Available")).toBeInTheDocument();
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(2);
  });
});
