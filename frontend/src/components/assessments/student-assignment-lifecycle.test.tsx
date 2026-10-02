import { fireEvent, render, screen, within } from "@testing-library/react";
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

  it("shows a deadline-only assignment as available before its deadline", async () => {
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
    expect(within(record).getByText("Available")).toBeInTheDocument();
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

  it("shows both schedule values while the assignment is available", async () => {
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
    expect(within(record).getByText("Available")).toBeInTheDocument();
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
