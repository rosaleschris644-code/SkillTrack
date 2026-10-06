import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  archiveAssessment: vi.fn(),
  closeAssessment: vi.fn(),
  deleteAssessment: vi.fn(),
  duplicateAssessment: vi.fn(),
  loadManagedAssessments: vi.fn(),
  push: vi.fn(),
  releaseAssessmentResults: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  archiveAssessment: (...args: unknown[]) => mocks.archiveAssessment(...args),
  closeAssessment: (...args: unknown[]) => mocks.closeAssessment(...args),
  deleteAssessment: (...args: unknown[]) => mocks.deleteAssessment(...args),
  duplicateAssessment: (...args: unknown[]) => mocks.duplicateAssessment(...args),
  loadManagedAssessments: (...args: unknown[]) => mocks.loadManagedAssessments(...args),
  releaseAssessmentResults: (...args: unknown[]) => mocks.releaseAssessmentResults(...args),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

import { AssessmentList } from "@/components/assessments/assessment-list";
import type { AssessmentListItem } from "@/lib/assessments/types";

const base: Omit<AssessmentListItem, "id" | "title" | "status"> = {
  subject: "Science",
  grade_level: "Grade 8",
  duration_minutes: 30,
  randomize_delivery_order: false,
  result_release_mode: "IMMEDIATE",
  results_released_at: null,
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
const archived: AssessmentListItem = { ...base, id: 14, title: "Archived quiz", status: "ARCHIVED" };

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadManagedAssessments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [published, draft, closed, archived],
  });
});

function rowContaining(element: HTMLElement): HTMLElement {
  const row = element.closest("article");
  if (!(row instanceof HTMLElement)) {
    throw new Error("Expected assessment row.");
  }
  return row;
}

describe("AssessmentList lifecycle management", () => {
  it("renders the intended action hierarchy for every visible lifecycle status", async () => {
    render(<AssessmentList />);

    const publishedCard = rowContaining(await screen.findByText("Published quiz"));
    expect(within(publishedCard).getByText("Published")).toBeInTheDocument();
    expect(
      within(publishedCard).getByRole("group", {
        name: "Actions for Published quiz",
      }),
    ).toBeInTheDocument();
    expect(within(publishedCard).getByRole("button", { name: /close assessment/i })).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /manage assignments/i })).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /review results/i })).toBeInTheDocument();
    expect(within(publishedCard).getByRole("button", { name: /duplicate assessment published quiz/i })).toBeInTheDocument();
    expect(within(publishedCard).queryByRole("button", { name: /archive assessment/i })).not.toBeInTheDocument();

    const draftCard = rowContaining(screen.getByText("Draft quiz"));
    expect(within(draftCard).getByRole("link", { name: /edit assessment/i })).toBeInTheDocument();
    expect(within(draftCard).getByRole("button", { name: /remove assessment/i })).toBeInTheDocument();
    expect(within(draftCard).getByRole("button", { name: /duplicate assessment draft quiz/i })).toBeInTheDocument();
    expect(within(draftCard).queryByRole("link", { name: /manage assignments|view assignments|review results/i })).not.toBeInTheDocument();
    expect(within(draftCard).queryByRole("button", { name: /close assessment|archive assessment/i })).not.toBeInTheDocument();

    const closedCard = rowContaining(screen.getByText("Closed quiz"));
    expect(within(closedCard).getByText("Closed")).toBeInTheDocument();
    expect(within(closedCard).queryByRole("button", { name: /close assessment/i })).not.toBeInTheDocument();
    expect(within(closedCard).queryByRole("link", { name: /edit assessment/i })).not.toBeInTheDocument();
    expect(within(closedCard).queryByRole("button", { name: /remove assessment/i })).not.toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /review results/i })).toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /view assignments/i })).toBeInTheDocument();
    expect(within(closedCard).getByRole("button", { name: /archive assessment/i })).toBeInTheDocument();
    expect(within(closedCard).getByRole("button", { name: /duplicate assessment closed quiz/i })).toBeInTheDocument();

    const archivedCard = rowContaining(screen.getByText("Archived quiz"));
    expect(within(archivedCard).getByRole("link", { name: /review results/i })).toBeInTheDocument();
    expect(within(archivedCard).getByRole("button", { name: /duplicate assessment archived quiz/i })).toBeInTheDocument();
    expect(within(archivedCard).queryByRole("link", { name: /manage assignments|view assignments|edit assessment/i })).not.toBeInTheDocument();
    expect(within(archivedCard).queryByRole("button", { name: /remove assessment|close assessment|archive assessment/i })).not.toBeInTheDocument();
  });

  it("suppresses duplicate dispatch and opens the new draft rather than the source", async () => {
    const user = userEvent.setup();
    let resolveDuplicate:
      | ((value: {
          ok: true;
          status: 201;
          data: {
            id: number;
            status: "DRAFT";
          };
        }) => void)
      | undefined;
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [archived],
    });
    mocks.duplicateAssessment.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveDuplicate = resolve;
      }),
    );
    render(<AssessmentList />);

    const duplicateButton = await screen.findByRole("button", {
      name: /duplicate assessment archived quiz/i,
    });
    await user.click(duplicateButton);
    await user.click(duplicateButton);

    expect(mocks.duplicateAssessment).toHaveBeenCalledTimes(1);
    expect(mocks.duplicateAssessment).toHaveBeenCalledWith(
      archived.id,
      expect.any(AbortSignal),
    );
    expect(screen.getByRole("button", { name: /duplicate assessment archived quiz/i })).toBeDisabled();

    resolveDuplicate?.({
      ok: true,
      status: 201,
      data: { id: 91, status: "DRAFT" },
    });
    await waitFor(() =>
      expect(mocks.push).toHaveBeenCalledWith(
        "/workspace/assessments/91/edit",
      ),
    );
    expect(mocks.push).not.toHaveBeenCalledWith(
      `/workspace/assessments/${archived.id}/edit`,
    );
    await user.click(duplicateButton);
    expect(mocks.duplicateAssessment).toHaveBeenCalledTimes(1);
    expect(mocks.closeAssessment).not.toHaveBeenCalled();
    expect(mocks.archiveAssessment).not.toHaveBeenCalled();
    expect(mocks.releaseAssessmentResults).not.toHaveBeenCalled();
  });

  it("shows a bounded duplicate-source failure without changing lifecycle state", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [published],
    });
    mocks.duplicateAssessment.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "assessment.invalid_source",
        detail:
          "This assessment cannot be duplicated because its reusable content is no longer valid.",
      },
    });
    render(<AssessmentList />);

    await user.click(
      await screen.findByRole("button", {
        name: /duplicate assessment published quiz/i,
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This assessment cannot be duplicated because its reusable content is no longer valid.",
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /close assessment published quiz/i }),
    ).toBeInTheDocument();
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

  it("archives a closed assessment into the historical section after authoritative reload", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments.mockResolvedValue({ ok: true, status: 200, data: [closed] });
    let resolveArchive: ((value: { ok: true; status: number; data: { id: number; status: "ARCHIVED" } }) => void) | undefined;
    mocks.archiveAssessment.mockReturnValueOnce(new Promise((resolve) => { resolveArchive = resolve; }));
    render(<AssessmentList />);
    await user.click(await screen.findByRole("button", { name: /archive assessment closed quiz/i }));
    expect(screen.getByText(/finalizes the assessment as a historical record/i)).toBeInTheDocument();
    expect(screen.getByText(/submitted students keep their results/i)).toBeInTheDocument();
    expect(screen.getByText(/approved recommendations remain available/i)).toBeInTheDocument();
    expect(screen.getByText(/no new assignments, submissions, or recommendation review/i)).toBeInTheDocument();
    expect(screen.getByText(/cannot be reopened/i)).toBeInTheDocument();
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [archived] });
    const confirmArchive = screen.getByRole("button", { name: "Confirm archive" });
    await user.click(confirmArchive);
    await user.click(confirmArchive);
    expect(mocks.archiveAssessment).toHaveBeenCalledTimes(1);
    resolveArchive?.({ ok: true, status: 200, data: { id: closed.id, status: "ARCHIVED" } });
    expect(await screen.findByRole("heading", { name: "Archived assessments" })).toBeInTheDocument();
    const archivedCard = rowContaining(screen.getByText("Archived quiz"));
    expect(within(archivedCard).getByRole("link", { name: /review results/i })).toBeInTheDocument();
    expect(within(archivedCard).queryByRole("link", { name: /manage assignments/i })).not.toBeInTheDocument();
  });

  it("shows manual release states, confirms one release, and reloads authoritatively", async () => {
    const user = userEvent.setup();
    const manualPublished = { ...published, id: 21, title: "Manual published", result_release_mode: "MANUAL" as const };
    const manualClosed = { ...closed, id: 22, title: "Manual closed", result_release_mode: "MANUAL" as const };
    const released = { ...manualClosed, results_released_at: "2026-10-02T10:00:00Z" };
    mocks.loadManagedAssessments
      .mockResolvedValueOnce({ ok: true, status: 200, data: [manualPublished, manualClosed] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [released] });
    mocks.releaseAssessmentResults.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { id: manualClosed.id, status: "CLOSED", result_release_mode: "MANUAL", results_released_at: released.results_released_at },
    });
    render(<AssessmentList />);
    const publishedCard = rowContaining(await screen.findByText("Manual published"));
    expect(within(publishedCard).getByText("Results release after closing")).toBeInTheDocument();
    expect(within(publishedCard).queryByRole("button", { name: /release results/i })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /release results for manual closed/i }));
    expect(screen.getByText(/students and parents will be able to view submitted results/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Release results" });
    await user.click(confirm);
    await user.click(confirm);
    expect(mocks.releaseAssessmentResults).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Results released.")).toBeInTheDocument();
    const releasedCard = rowContaining(screen.getByText("Manual closed"));
    expect(within(releasedCard).getByText("Results released")).toBeInTheDocument();
    expect(within(releasedCard).queryByRole("button", { name: /release results/i })).not.toBeInTheDocument();
  });

  it("shows the exact unreleased-results archive guard", async () => {
    const user = userEvent.setup();
    const manualClosed = { ...closed, result_release_mode: "MANUAL" as const };
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [manualClosed] });
    mocks.archiveAssessment.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: { code: "assessment.results_unreleased", detail: "Release results before archiving this assessment." },
    });
    render(<AssessmentList />);
    await user.click(await screen.findByRole("button", { name: /archive assessment closed quiz/i }));
    await user.click(screen.getByRole("button", { name: "Confirm archive" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Release results before archiving this assessment.");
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

  it("uses semantic rows with concise metadata and omits absent duration", async () => {
    const singularDraft: AssessmentListItem = {
      ...draft,
      id: 15,
      title: "Single-question draft",
      duration_minutes: null,
      question_count: 1,
      total_points: 1,
    };
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [published, singularDraft],
    });
    render(<AssessmentList />);

    expect(await screen.findByRole("heading", { name: "Your assessments" })).toBeInTheDocument();
    expect(screen.getAllByRole("list")[0]).toBeInTheDocument();
    const publishedRow = rowContaining(screen.getByText("Published quiz"));
    expect(publishedRow).toHaveTextContent("Science · Grade 8 · 30 min · 2 questions · 10 points");
    expect(publishedRow).toHaveTextContent(/Last updated/i);

    const singularRow = rowContaining(screen.getByText("Single-question draft"));
    expect(singularRow).toHaveTextContent("Science · Grade 8 · 1 question · 1 point");
    expect(singularRow).not.toHaveTextContent("min");
  });
});
