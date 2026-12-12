import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessments: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessments: (...args: unknown[]) => mocks.loadAssignedAssessments(...args),
}));

import { StudentAssignmentList } from "@/components/assessments/student-assignment-list";
import { StudentAssignmentListPage } from "@/components/assessments/student-assignment-list-page";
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

it.each(["PUBLISHED", "CLOSED", "ARCHIVED"] as const)("only offers overdue late work while %s permits it", async (status) => {
  mocks.loadAssignedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [{
    ...assignment(1, status, false, { available_from: null, due_at: "2026-10-01T12:00:00Z" }),
    allow_late_submissions: true,
  }] });
  render(<StudentAssignmentList />);
  if (status === "PUBLISHED") {
    expect(await screen.findByText("Late")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open assessment/i })).toBeInTheDocument();
  } else {
    // An unsubmitted archived assignment may be intentionally hidden.
    await act(async () => {});
    expect(screen.queryByRole("link", { name: /Open assessment/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Late")).not.toBeInTheDocument();
  }
});

it("does not advertise late submission after the current attempt timer expires", async () => {
  mocks.loadAssignedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [{
    ...assignment(1, "PUBLISHED", false, { available_from: null, due_at: "2026-10-01T12:00:00Z" }),
    allow_late_submissions: true, attempt_expires_at: "2026-10-02T11:00:00Z",
  }] });
  render(<StudentAssignmentList />);
  expect(await screen.findByText("Time limit reached")).toBeInTheDocument();
  expect(screen.queryByText("Late")).not.toBeInTheDocument();
  expect(screen.queryByRole("link", { name: /Open assessment/i })).not.toBeInTheDocument();
});

afterEach(() => vi.restoreAllMocks());

function recordContaining(element: HTMLElement): HTMLElement {
  const record = element.closest("tr");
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
    expect(within(record).getByText("Result not yet available")).toBeInTheDocument();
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
    expect(screen.queryByText("Assigned to you")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("of 3 assessments");

    const publishedCard = recordContaining(screen.getByText("Assessment 1"));
    expect(within(publishedCard).getByRole("rowheader")).toBeInTheDocument();
    expect(
      within(publishedCard).getByRole("group", {
        name: "Actions for Assessment 1",
      }),
    ).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /open assessment/i })).toHaveClass("bg-primary");
    expect(within(publishedCard).getByText("Not submitted")).toBeInTheDocument();
    expect(within(publishedCard).queryByText("Opens")).not.toBeInTheDocument();
    expect(within(publishedCard).queryByText("Deadline")).not.toBeInTheDocument();

    const closedCard = recordContaining(screen.getByText("Assessment 2"));
    expect(within(closedCard).getByText("Closed")).toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /view details/i })).toHaveClass("bg-control");
    expect(within(closedCard).queryByText(/open assessment/i)).not.toBeInTheDocument();
    expect(within(closedCard).getByText(/no longer accepts submissions/i)).toBeInTheDocument();

    const submittedCard = recordContaining(screen.getByText("Assessment 3"));
    expect(within(submittedCard).getByRole("link", { name: /view result/i })).toHaveClass("bg-secondary");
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
    expect(within(submittedCard).getByRole("link", { name: /view result/i })).toHaveClass("bg-secondary");
    expect(within(submittedCard).queryByRole("link", { name: /open assessment/i })).not.toBeInTheDocument();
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
      within(record).getByRole("link", { name: /open assessment/i }),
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
      within(record).getByRole("link", { name: /open assessment/i }),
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
      within(record).queryByRole("link", { name: /open assessment/i }),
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

describe("Student assignment compact table and local pagination", () => {
  it("renders semantic columns, labeled compact fields and exact schedule/assigned timestamps", async () => {
    const scheduled = assignment(1, "PUBLISHED", false, {
      available_from: "2026-10-01T12:00:00Z", due_at: "2026-10-03T12:00:00Z",
    });
    scheduled.assessment_title = "LongUnbrokenAssessmentTitle".repeat(20);
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data: [scheduled] });
    render(<StudentAssignmentList />);
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Assessment", "Status", "Schedule", "Assigned", "Action"]);
    within(table).getAllByRole("columnheader").forEach((header) => expect(header).toHaveAttribute("scope", "col"));
    expect(table.querySelector("caption")).toHaveTextContent("Ten assessments per page");
    expect(table).toHaveClass("table-fixed");
    const region = screen.getByRole("region", { name: "Assigned assessments table" });
    expect(region).toHaveClass("max-w-full", "adaptive-records");
    expect(region).not.toHaveAttribute("tabindex");
    const row = within(table).getByRole("rowheader");
    expect(row).toHaveAttribute("scope", "row");
    expect(row).toHaveClass("[overflow-wrap:anywhere]");
    const record = row.closest("tr")!;
    for (const value of [scheduled.available_from, scheduled.due_at, scheduled.assigned_at]) {
      expect(record.querySelector(`time[datetime="${value}"]`)).toHaveTextContent(new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value!)));
    }
    expect(within(record).getByText("Schedule")).toHaveClass("record-field-label");
    const link = within(record).getByRole("link", { name: `Open assessment for ${scheduled.assessment_title}` });
    link.focus();
    expect(link).toHaveFocus();
    expect(link).toHaveAttribute("id", "assignment-1-open");
    expect(link).toHaveAttribute("href", "/workspace/assigned/1");
    expect(link).toHaveClass("min-h-touch", "max-w-full", "focus-visible:ring-2", "rounded-control");
  });

  it("paginates 21 visible assessments in backend order after filtering, preserving actions without refetching or mutation", async () => {
    const visible = Array.from({ length: 21 }, (_, index) => assignment(21 - index, "PUBLISHED", false));
    visible[1] = assignment(20, "CLOSED", false);
    visible[2] = assignment(19, "CLOSED", true);
    visible[20] = { ...assignment(1, "ARCHIVED", true), result_available: false };
    const data = [assignment(100, "ARCHIVED", false), ...visible.slice(0, 10), assignment(101, "ARCHIVED", false), ...visible.slice(10)];
    const original = JSON.stringify(data);
    data.forEach(Object.freeze);
    Object.freeze(data);
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data });
    const user = userEvent.setup();
    render(<StudentAssignmentListPage />);
    await screen.findByRole("table");
    const titles = () => screen.getAllByRole("rowheader").map((header) => header.textContent);
    expect(titles()).toEqual(visible.slice(0, 10).map((item) => item.assessment_title));
    expect(screen.getByText("21 assessments")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Showing 1–10 of 21 assessments · Page 1 of 3");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Open assessment for Assessment 21" })).toHaveAttribute("href", "/workspace/assigned/21");
    expect(screen.getByRole("link", { name: "View details for Assessment 20" })).toHaveAttribute("href", "/workspace/assigned/20");
    expect(screen.getByRole("link", { name: "View result for Assessment 19" })).toHaveAttribute("href", "/workspace/assigned/19");
    const seen = [...titles()];
    const next = screen.getByRole("button", { name: "Next" });
    next.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("Showing 11–20 of 21 assessments · Page 2 of 3");
    expect(titles()).toEqual(visible.slice(10, 20).map((item) => item.assessment_title));
    seen.push(...titles());
    await user.click(next);
    expect(titles()).toEqual(["Assessment 1"]);
    seen.push(...titles());
    expect(seen).toEqual(visible.map((item) => item.assessment_title));
    expect(screen.getByRole("status")).toHaveTextContent("Showing 21–21 of 21 assessments · Page 3 of 3");
    expect(next).toBeDisabled();
    expect(screen.getByText("Archived historical record")).toBeInTheDocument();
    expect(screen.getByText("Result not yet available")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details for Assessment 1" })).toHaveAttribute("href", "/workspace/assigned/1");
    expect(screen.queryByRole("link", { name: /view result/i })).not.toBeInTheDocument();
    const previous = screen.getByRole("button", { name: "Previous" });
    previous.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("status")).toHaveTextContent("Page 2 of 3");
    await user.click(previous);
    expect(titles()).toEqual(visible.slice(0, 10).map((item) => item.assessment_title));
    expect(previous).toBeDisabled();
    expect(screen.queryByText("Assessment 100")).not.toBeInTheDocument();
    expect(screen.queryByText("Assessment 101")).not.toBeInTheDocument();
    expect(JSON.stringify(data)).toBe(original);
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it.each([0, 1, 10, 11, 20, 21])("handles %i visible assessments without invalid pages", async (count) => {
    const data = Array.from({ length: count }, (_, index) => assignment(index + 1, "PUBLISHED", false));
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data });
    render(<StudentAssignmentList />);
    if (count === 0) {
      expect(await screen.findByRole("heading", { name: "No assessments assigned yet." })).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Assigned assessment pages" })).not.toBeInTheDocument();
      return;
    }
    await screen.findByRole("table");
    expect(screen.getAllByRole("rowheader")).toHaveLength(Math.min(10, count));
    expect(screen.getByRole("status")).toHaveTextContent(`Page 1 of ${Math.ceil(count / 10)}`);
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")).toBe(count <= 10);
    while (!screen.getByRole("button", { name: "Next" }).hasAttribute("disabled")) {
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
    }
    expect(screen.getAllByRole("rowheader")).toHaveLength((count - 1) % 10 + 1);
    expect(screen.getByRole("status")).toHaveTextContent(`Page ${Math.ceil(count / 10)} of ${Math.ceil(count / 10)}`);
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it("shows the true empty state when all returned assignments are hidden archived records", async () => {
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: true, status: 200, data: Array.from({ length: 21 }, (_, i) => assignment(i + 1, "ARCHIVED", false)) });
    render(<StudentAssignmentList />);
    expect(await screen.findByRole("heading", { name: "No assessments assigned yet." })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /start assessment|view result/i })).not.toBeInTheDocument();
  });

  it("keeps a compact loading skeleton until the full response arrives", () => {
    mocks.loadAssignedAssessments.mockReturnValue(new Promise(() => {}));
    render(<StudentAssignmentList />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading assigned assessments.");
    expect(screen.getByRole("status")).toHaveClass("min-w-0", "overflow-hidden");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it.each([401, 403])("retains safe authorization error handling for HTTP %i", async (status) => {
    mocks.loadAssignedAssessments.mockResolvedValue({ ok: false, status });
    render(<StudentAssignmentList />);
    expect(await screen.findByRole("alert")).toHaveTextContent(status === 401 ? "Your session has expired. Sign in again." : "Your account does not have permission to access these assessments.");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("retries a network failure without exposing raw errors", async () => {
    mocks.loadAssignedAssessments.mockRejectedValueOnce(new Error("PRIVATE ERROR"))
      .mockResolvedValueOnce({ ok: true, status: 200, data: [assignment(1, "PUBLISHED", false)] });
    render(<StudentAssignmentList />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not load your assigned assessments. Please try again.");
    expect(screen.queryByText("PRIVATE ERROR")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("table");
    expect(screen.getByRole("status")).toHaveTextContent("Page 1 of 1");
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(2);
  });

  it("ignores an obsolete response after StrictMode replaces the first request", async () => {
    let resolveOld!: (value: unknown) => void;
    mocks.loadAssignedAssessments.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
      .mockResolvedValue({ ok: true, status: 200, data: [assignment(2, "PUBLISHED", false)] });
    render(<StrictMode><StudentAssignmentList /></StrictMode>);
    await screen.findByText("Assessment 2");
    expect(mocks.loadAssignedAssessments.mock.calls[0][0].aborted).toBe(true);
    await act(async () => resolveOld({ ok: true, status: 200, data: [assignment(1, "PUBLISHED", false)] }));
    expect(screen.queryByText("Assessment 1")).not.toBeInTheDocument();
    expect(screen.getByText("Assessment 2")).toBeInTheDocument();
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
    expect(within(record).getByRole("link", { name: startable ? /open assessment/i : /view details/i }))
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
      expect(within(record).queryByRole("link", { name: /open assessment/i })).not.toBeInTheDocument();
    }
    expect(screen.queryByText("Assessment 24")).not.toBeInTheDocument();
    expect(within(recordContaining(screen.getByText("Assessment 22"))).getByText("Result not yet available")).toBeInTheDocument();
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

  it("updates off-page schedules with the shared timer and keeps the selected page when statuses change", async () => {
    const data = Array.from({ length: 21 }, (_, index) => assignment(index + 1, "PUBLISHED", false));
    data[0] = assignment(1, "PUBLISHED", false, { available_from: null, due_at: iso(NOW + DAY + 1000) });
    data[10] = assignment(11, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: iso(NOW + 2000) });
    data[20] = assignment(21, "PUBLISHED", false, { available_from: iso(NOW + 1500), due_at: null });
    await mount(data);
    expect(screen.queryByText("Assessment 11")).not.toBeInTheDocument();
    expect(within(recordContaining(screen.getByText("Assessment 1"))).getByText("Available")).toBeInTheDocument();
    expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(within(recordContaining(screen.getByText("Assessment 1"))).getByText("Due soon")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const opening = recordContaining(screen.getByText("Assessment 11"));
    expect(within(opening).getByText("Due soon")).toBeInTheDocument();
    expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(within(opening).getByText("Deadline passed")).toBeInTheDocument();
    expect(within(opening).queryByRole("link", { name: /open assessment/i })).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Page 2 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(within(recordContaining(screen.getByText("Assessment 21"))).getByText("Available")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Page 3 of 3");
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

  it.each(["focus", "visibility"])("refreshes an off-page deadline on %s without fetching or resetting pagination", async (event) => {
    const data = Array.from({ length: 21 }, (_, index) => assignment(index + 1, "PUBLISHED", false));
    data[10] = assignment(11, "PUBLISHED", false, { available_from: iso(NOW + 1000), due_at: iso(NOW + 2000) });
    await mount(data);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Upcoming")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    vi.setSystemTime(NOW + 3000);
    if (event === "visibility") {
      vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
      fireEvent(document, new Event("visibilitychange"));
    } else fireEvent(window, new Event("focus"));
    expect(screen.getByRole("status")).toHaveTextContent("Page 3 of 3");
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(screen.getByText("Deadline passed")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View details for Assessment 11" })).toBeInTheDocument();
    expect(scheduleTimers.count()).toBe(0);
    expect(mocks.loadAssignedAssessments).toHaveBeenCalledTimes(1);
  });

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
    expect(within(deadline).getByRole("link", { name: /open assessment/i })).toBeInTheDocument(); expect(scheduleTimers.count()).toBe(1);
    await act(async () => vi.advanceTimersByTimeAsync(DAY));
    expect(within(deadline).getByText("Deadline passed")).toBeInTheDocument();
    expect(within(deadline).queryByRole("link", { name: /open assessment/i })).not.toBeInTheDocument();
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
