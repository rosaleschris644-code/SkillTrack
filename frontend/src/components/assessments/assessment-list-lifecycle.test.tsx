import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  closeAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
  loadManagedAssessments: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  closeAssessment: (...args: unknown[]) => mocks.closeAssessment(...args),
  deleteAssessment: (...args: unknown[]) => mocks.deleteAssessment(...args),
  loadManagedAssessments: (...args: unknown[]) => mocks.loadManagedAssessments(...args),
}));

import { AssessmentList } from "@/components/assessments/assessment-list";
import type { AssessmentListItem } from "@/lib/assessments/types";

const base: Omit<AssessmentListItem, "id" | "title" | "status"> = {
  subject: "Science",
  grade_level: "Grade 8",
  duration_minutes: 30,
  question_count: 2,
  total_points: 10,
  created_at: "2026-09-20T00:00:00Z",
  updated_at: "2026-09-21T00:00:00Z",
};

const published: AssessmentListItem = {
  ...base,
  id: 11,
  title: "Published quiz",
  status: "PUBLISHED",
};
const draft: AssessmentListItem = {
  ...base,
  id: 12,
  title: "Draft quiz",
  status: "DRAFT",
};
const closed: AssessmentListItem = {
  ...base,
  id: 13,
  title: "Closed quiz",
  status: "CLOSED",
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadManagedAssessments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [published, draft, closed],
  });
});

function cardContaining(element: HTMLElement): HTMLElement {
  const card = element.closest("div.rounded-2xl");
  if (!(card instanceof HTMLElement)) {
    throw new Error("Expected assessment card.");
  }
  return card;
}

describe("AssessmentList lifecycle management", () => {
  it("renders status-specific actions without weakening draft authoring", async () => {
    render(<AssessmentList />);

    const publishedCard = cardContaining(await screen.findByText("Published quiz"));
    expect(within(publishedCard).getByText("Published")).toBeInTheDocument();
    expect(within(publishedCard).getByRole("button", { name: /close assessment/i })).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /manage assignments/i })).toBeInTheDocument();

    const draftCard = cardContaining(screen.getByText("Draft quiz"));
    expect(within(draftCard).getByRole("link", { name: /edit metadata/i })).toBeInTheDocument();
    expect(within(draftCard).getByRole("button", { name: /remove assessment/i })).toBeInTheDocument();

    const closedCard = cardContaining(screen.getByText("Closed quiz"));
    expect(within(closedCard).getByText("Closed")).toBeInTheDocument();
    expect(within(closedCard).queryByRole("button", { name: /close assessment/i })).not.toBeInTheDocument();
    expect(within(closedCard).queryByRole("link", { name: /edit metadata/i })).not.toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /review results/i })).toBeInTheDocument();
  });

  it("confirms close, prevents duplicate dispatch, and reloads authoritatively", async () => {
    const user = userEvent.setup();
    let resolveClose: ((value: { ok: true; status: number; data: { id: number; status: "CLOSED" } }) => void) | undefined;
    mocks.closeAssessment.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveClose = resolve;
      }),
    );
    mocks.loadManagedAssessments
      .mockResolvedValueOnce({ ok: true, status: 200, data: [published] })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [{ ...published, status: "CLOSED" }],
      });
    render(<AssessmentList />);

    await user.click(await screen.findByRole("button", { name: /close assessment published quiz/i }));
    expect(screen.getByText(/students who have not submitted/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirm close" });
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    expect(mocks.closeAssessment).toHaveBeenCalledTimes(1);

    resolveClose?.({ ok: true, status: 200, data: { id: 11, status: "CLOSED" } });
    expect(await screen.findByText("Assessment closed.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.loadManagedAssessments).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("button", { name: /close assessment/i })).not.toBeInTheDocument();
  });

  it("shows the bounded invalid-transition conflict without claiming success", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [published],
    });
    mocks.closeAssessment.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "assessment.invalid_transition",
        detail: "This assessment cannot be closed from its current status.",
      },
    });
    render(<AssessmentList />);

    await user.click(await screen.findByRole("button", { name: /close assessment published quiz/i }));
    await user.click(screen.getByRole("button", { name: "Confirm close" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This assessment cannot be closed from its current status.",
    );
    expect(screen.queryByText("Assessment closed.")).not.toBeInTheDocument();
  });
});
