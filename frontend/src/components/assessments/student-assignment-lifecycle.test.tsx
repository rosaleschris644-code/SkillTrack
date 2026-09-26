import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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
): StudentAssignmentListItem => ({
  id,
  assessment_id: id + 100,
  assessment_title: `Assessment ${id}`,
  assessment_status,
  available_from: null,
  due_at: null,
  assigned_at: "2026-09-21T00:00:00Z",
  is_submitted,
});

beforeEach(() => mocks.loadAssignedAssessments.mockReset());

function recordContaining(element: HTMLElement): HTMLElement {
  const record = element.closest("li");
  if (!(record instanceof HTMLElement)) {
    throw new Error("Expected assignment record.");
  }
  return record;
}

describe("StudentAssignmentList lifecycle actions", () => {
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
        assignment(4, "ARCHIVED", true),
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
    expect(screen.queryByText("Assessment 5")).not.toBeInTheDocument();
  });
});
