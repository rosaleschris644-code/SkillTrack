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

async function openMoreActions(
  user: ReturnType<typeof userEvent.setup>,
  title: string,
) {
  await user.click(
    screen.getByRole("button", { name: `More actions for ${title}` }),
  );
  await screen.findByRole("menu");
}

async function closeMoreActions(user: ReturnType<typeof userEvent.setup>) {
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
}

describe("AssessmentList lifecycle management", () => {
  it("keeps loading, retryable error, and empty-list states", async () => {
    mocks.loadManagedAssessments.mockReturnValueOnce(new Promise(() => {}));
    const loading = render(<AssessmentList />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading assessments.");
    loading.unmount();

    mocks.loadManagedAssessments.mockReset();
    mocks.loadManagedAssessments
      .mockResolvedValueOnce({ ok: false, status: 503 })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    const user = userEvent.setup();
    render(<AssessmentList />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "SkillTrack is temporarily unavailable. Please try again.",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "Create your first assessment." }),
    ).toBeInTheDocument();
  });

  it("renders the intended action hierarchy for every visible lifecycle status", async () => {
    const user = userEvent.setup();
    render(<AssessmentList />);

    const publishedCard = rowContaining(await screen.findByText("Published quiz"));
    expect(within(publishedCard).getByText("Published")).toBeInTheDocument();
    expect(
      within(publishedCard).getByRole("group", {
        name: "Actions for Published quiz",
      }),
    ).toBeInTheDocument();
    expect(within(publishedCard).getByRole("link", { name: /^Manage assignments for / })).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/11",
    );
    await openMoreActions(user, "Published quiz");
    expect(screen.getByRole("menuitem", { name: /^View assessment / })).toHaveAttribute(
      "href",
      "/workspace/assessments/11",
    );
    expect(screen.getByRole("menuitem", { name: /^Review results for / })).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/11/results",
    );
    expect(screen.getByRole("menuitem", { name: /close assessment/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /duplicate assessment published quiz/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /archive assessment/i })).not.toBeInTheDocument();
    await closeMoreActions(user);

    const draftCard = rowContaining(screen.getByText("Draft quiz"));
    expect(within(draftCard).getByRole("link", { name: "Edit Draft quiz" })).toHaveAttribute(
      "href",
      "/workspace/assessments/12/edit",
    );
    await openMoreActions(user, "Draft quiz");
    expect(screen.queryByRole("menuitem", { name: /^View assessment / })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /remove draft draft quiz/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /duplicate assessment draft quiz/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /close assessment|archive assessment|review results/i })).not.toBeInTheDocument();
    await closeMoreActions(user);

    const closedCard = rowContaining(screen.getByText("Closed quiz"));
    expect(within(closedCard).getByText("Closed")).toBeInTheDocument();
    expect(within(closedCard).getByRole("link", { name: /^Review results for / })).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/13/results",
    );
    await openMoreActions(user, "Closed quiz");
    expect(screen.getByRole("menuitem", { name: /^View assessment / })).toHaveAttribute(
      "href",
      "/workspace/assessments/13",
    );
    expect(screen.getByRole("menuitem", { name: "View assignments for Closed quiz" })).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/13",
    );
    expect(screen.getByRole("menuitem", { name: /archive assessment/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /duplicate assessment closed quiz/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /remove draft|close assessment/i })).not.toBeInTheDocument();
    await closeMoreActions(user);

    await user.click(screen.getByRole("button", { name: /Archived\s*1/i }));
    const archivedCard = rowContaining(screen.getByText("Archived quiz"));
    expect(within(archivedCard).getByRole("link", { name: /^Review results for / })).toBeInTheDocument();
    await openMoreActions(user, "Archived quiz");
    expect(screen.getByRole("menuitem", { name: /^View assessment / })).toHaveAttribute(
      "href",
      "/workspace/assessments/14",
    );
    expect(screen.getByRole("menuitem", { name: /duplicate assessment archived quiz/i })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /remove draft|close assessment|archive assessment|view assignments/i })).not.toBeInTheDocument();
  });

  it("opens the secondary action menu accessibly and restores trigger focus", async () => {
    const user = userEvent.setup();
    render(<AssessmentList />);

    const trigger = await screen.findByRole("button", {
      name: "More actions for Published quiz",
    });
    await user.click(trigger);
    expect(await screen.findByRole("menu")).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /^Review results for / })).toBeInTheDocument();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
  });

  it("keeps an active confirmation visible and restores menu-trigger focus", async () => {
    const user = userEvent.setup();
    render(<AssessmentList />);

    const trigger = await screen.findByRole("button", {
      name: "More actions for Published quiz",
    });
    await openMoreActions(user, "Published quiz");
    await user.click(
      screen.getByRole("menuitem", {
        name: /close assessment published quiz/i,
      }),
    );

    const confirm = screen.getByRole("button", { name: "Confirm close" });
    await waitFor(() => expect(confirm).toHaveFocus());
    const search = screen.getByRole("searchbox", { name: "Search assessments" });
    const draftFilter = screen.getByRole("button", { name: /Draft\s*1/i });
    expect(search).toBeDisabled();
    expect(draftFilter).toBeDisabled();

    await user.type(search, "missing");
    await user.click(draftFilter);
    expect(search).toHaveValue("");
    expect(screen.getByText("Published quiz")).toBeInTheDocument();
    expect(confirm).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(search).toBeEnabled();
    expect(draftFilter).toBeEnabled();
  });

  it("navigates to a created nonempty draft through the real duplicate client without false failure or retry", async () => {
    const actual = await vi.importActual<typeof import("@/lib/assessments/client")>("@/lib/assessments/client");
    mocks.duplicateAssessment.mockImplementationOnce(actual.duplicateAssessment);
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [published] });
    const payload = { id: 230, created_by: 3, title: "Copy", description: "", instructions: "", subject: "Science", grade_level: "Grade 7",
      curriculum_subject: { id: 8, is_active: true, framework: { id: 2, code: "SCI", name: "Science" },
        grade_level: { id: 7, name: "Grade 7", position: 7 }, subject: { id: 4, name: "Science" }, course_type: null, track: null, cluster: "" },
      status: "DRAFT", duration_minutes: null, randomize_delivery_order: false, result_release_mode: "IMMEDIATE", results_released_at: null,
      answer_review_policy: "IMMEDIATE", total_points: 1, created_at: "2026-11-14T00:00:00Z", updated_at: "2026-11-14T00:00:00Z",
      questions: [{ id: 41, question_type: "MCQ", prompt: "Which?", position: 1, points: 1, explanation: "",
        choices: [{ id: 51, text: "Yes", position: 1, is_correct: true }, { id: 52, text: "No", position: 2, is_correct: false }],
        accepted_answer_groups: [], rubric_criteria: [], skills: [] }],
    };
    const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(payload, { status: 201 }));
    try {
      const user = userEvent.setup();
      render(<AssessmentList />);
      await screen.findByText("Published quiz");
      await openMoreActions(user, "Published quiz");
      await user.click(screen.getByRole("menuitem", { name: /duplicate assessment published quiz/i }));
      await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/workspace/assessments/230/edit"));
      expect(screen.queryByText("We could not duplicate this assessment. Please try again.")).not.toBeInTheDocument();
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mocks.duplicateAssessment).toHaveBeenCalledTimes(1);
      expect(await mocks.duplicateAssessment.mock.results[0].value).toEqual({ ok: true, status: 201, data: payload });
    } finally { fetch.mockRestore(); }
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

    await user.click(await screen.findByRole("button", { name: /Archived\s*1/i }));
    await openMoreActions(user, "Archived quiz");
    const duplicateButton = screen.getByRole("menuitem", {
      name: /duplicate assessment archived quiz/i,
    });
    await user.click(duplicateButton);

    expect(mocks.duplicateAssessment).toHaveBeenCalledTimes(1);
    expect(mocks.duplicateAssessment).toHaveBeenCalledWith(
      archived.id,
      expect.any(AbortSignal),
    );
    expect(
      screen.getByRole("button", { name: /more actions for archived quiz/i }),
    ).toBeDisabled();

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

    await screen.findByText("Published quiz");
    await openMoreActions(user, "Published quiz");
    await user.click(
      screen.getByRole("menuitem", {
        name: /duplicate assessment published quiz/i,
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This assessment cannot be duplicated because its reusable content is no longer valid.",
    );
    expect(mocks.push).not.toHaveBeenCalled();
    expect(
      screen.getByRole("button", { name: /more actions for published quiz/i }),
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

    await screen.findByText("Published quiz");
    await openMoreActions(user, "Published quiz");
    await user.click(screen.getByRole("menuitem", { name: /close assessment published quiz/i }));
    expect(screen.getByText(/students who have not submitted/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Confirm close" });
    await user.click(confirm);
    expect(confirm).toBeDisabled();
    expect(mocks.closeAssessment).toHaveBeenCalledTimes(1);

    resolveClose?.({ ok: true, status: 200, data: { id: 11, status: "CLOSED" } });
    expect(await screen.findByText("Assessment closed.")).toBeInTheDocument();
    await waitFor(() => expect(mocks.loadManagedAssessments).toHaveBeenCalledTimes(2));
    const reviewResults = screen.getByRole("link", { name: /^Review results for / });
    expect(reviewResults).toBeInTheDocument();
    await waitFor(() => expect(reviewResults).toHaveFocus());
  });

  it("focuses lifecycle feedback when closing removes the row from the active filter", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments
      .mockResolvedValueOnce({ ok: true, status: 200, data: [published] })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: [{ ...published, status: "CLOSED" }],
      });
    mocks.closeAssessment.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { id: published.id, status: "CLOSED" },
    });
    render(<AssessmentList />);

    await user.click(await screen.findByRole("button", { name: /Published\s*1/i }));
    await openMoreActions(user, "Published quiz");
    await user.click(
      screen.getByRole("menuitem", {
        name: /close assessment published quiz/i,
      }),
    );
    await user.click(screen.getByRole("button", { name: "Confirm close" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Assessment closed.");
    await waitFor(() => expect(status).toHaveFocus());
    expect(screen.queryByText("Published quiz")).not.toBeInTheDocument();
    expect(screen.getByText("No published assessments")).toBeInTheDocument();
  });

  it("archives a closed assessment into the historical section after authoritative reload", async () => {
    const user = userEvent.setup();
    const archivedClosed: AssessmentListItem = {
      ...closed,
      status: "ARCHIVED",
    };
    mocks.loadManagedAssessments.mockResolvedValue({ ok: true, status: 200, data: [closed] });
    let resolveArchive: ((value: { ok: true; status: number; data: { id: number; status: "ARCHIVED" } }) => void) | undefined;
    mocks.archiveAssessment.mockReturnValueOnce(new Promise((resolve) => { resolveArchive = resolve; }));
    render(<AssessmentList />);
    await screen.findByText("Closed quiz");
    await openMoreActions(user, "Closed quiz");
    await user.click(screen.getByRole("menuitem", { name: /archive assessment closed quiz/i }));
    expect(screen.getByText(/finalizes the assessment as a historical record/i)).toBeInTheDocument();
    expect(screen.getByText(/submitted students keep their results/i)).toBeInTheDocument();
    expect(screen.getByText(/approved recommendations remain available/i)).toBeInTheDocument();
    expect(screen.getByText(/no new assignments, submissions, or recommendation review/i)).toBeInTheDocument();
    expect(screen.getByText(/cannot be reopened/i)).toBeInTheDocument();
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [archivedClosed] });
    const confirmArchive = screen.getByRole("button", { name: "Confirm archive" });
    await user.click(confirmArchive);
    await user.click(confirmArchive);
    expect(mocks.archiveAssessment).toHaveBeenCalledTimes(1);
    resolveArchive?.({ ok: true, status: 200, data: { id: closed.id, status: "ARCHIVED" } });
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Assessment archived.");
    await waitFor(() => expect(status).toHaveFocus());
    await user.click(await screen.findByRole("button", { name: /Archived\s*1/i }));
    const archivedCard = rowContaining(screen.getByText("Closed quiz"));
    expect(within(archivedCard).getByRole("link", { name: /^Review results for / })).toBeInTheDocument();
    expect(within(archivedCard).queryByRole("link", { name: /assignments/i })).not.toBeInTheDocument();
  });

  it("focuses removal feedback instead of a row hidden by the active filter", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments
      .mockResolvedValueOnce({ ok: true, status: 200, data: [draft, published] })
      .mockResolvedValueOnce({ ok: true, status: 200, data: [published] });
    mocks.deleteAssessment.mockResolvedValueOnce({
      ok: true,
      status: 204,
      data: undefined,
    });
    render(<AssessmentList />);

    await user.click(await screen.findByRole("button", { name: /Draft\s*1/i }));
    await openMoreActions(user, "Draft quiz");
    await user.click(
      screen.getByRole("menuitem", { name: /remove draft draft quiz/i }),
    );
    await user.click(
      screen.getByRole("button", {
        name: /confirm removal of assessment draft quiz/i,
      }),
    );

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Assessment removed.");
    await waitFor(() => expect(status).toHaveFocus());
    expect(screen.queryByText("Published quiz")).not.toBeInTheDocument();
    expect(screen.getByText("No draft assessments")).toBeInTheDocument();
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
    await openMoreActions(user, "Manual published");
    expect(screen.queryByRole("menuitem", { name: /release results/i })).not.toBeInTheDocument();
    await closeMoreActions(user);
    await openMoreActions(user, "Manual closed");
    await user.click(screen.getByRole("menuitem", { name: /release results for manual closed/i }));
    expect(screen.getByText(/students and parents will be able to view submitted results/i)).toBeInTheDocument();
    const confirm = screen.getByRole("button", { name: "Release results" });
    await user.click(confirm);
    await user.click(confirm);
    expect(mocks.releaseAssessmentResults).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Results released.")).toBeInTheDocument();
    const releasedCard = rowContaining(screen.getByText("Manual closed"));
    expect(within(releasedCard).getByText("Results released")).toBeInTheDocument();
    await openMoreActions(user, "Manual closed");
    expect(screen.queryByRole("menuitem", { name: /release results/i })).not.toBeInTheDocument();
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
    await screen.findByText("Closed quiz");
    await openMoreActions(user, "Closed quiz");
    await user.click(screen.getByRole("menuitem", { name: /archive assessment closed quiz/i }));
    await user.click(screen.getByRole("button", { name: "Confirm archive" }));
    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent("Release results before archiving this assessment.");
    await waitFor(() => expect(error).toHaveFocus());
    expect(screen.queryByText("Assessment archived.")).not.toBeInTheDocument();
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

    await screen.findByText("Published quiz");
    await openMoreActions(user, "Published quiz");
    await user.click(screen.getByRole("menuitem", { name: /close assessment published quiz/i }));
    await user.click(screen.getByRole("button", { name: "Confirm close" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This assessment cannot be closed from its current status.",
    );
    expect(screen.queryByText("Assessment closed.")).not.toBeInTheDocument();
  });

  it("uses a responsive semantic table with concise row metadata", async () => {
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

    expect(await screen.findByRole("heading", { name: "Current assessments" })).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Current assessments" })).toBeInTheDocument();
    expect(screen.getAllByRole("columnheader")).toHaveLength(6);
    const publishedRow = rowContaining(screen.getByText("Published quiz"));
    expect(publishedRow).toHaveTextContent("2 questions · 10 points · 30 min");
    expect(publishedRow).toHaveTextContent("Science");
    expect(publishedRow).toHaveTextContent("Grade 8");
    expect(publishedRow.querySelector("time")).toHaveAttribute(
      "datetime",
      published.updated_at,
    );

    const singularRow = rowContaining(screen.getByText("Single-question draft"));
    expect(singularRow).toHaveTextContent("1 question · 1 point");
    expect(singularRow).not.toHaveTextContent("min");
  });

  it("uses compact two-column records and a matching wide header and row grid", async () => {
    const title = "LongAssessmentTitle".repeat(12);
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{ ...published, title }],
    });
    render(<AssessmentList />);

    const heading = await screen.findByRole("heading", { name: title });
    const table = screen.getByRole("table", { name: "Current assessments" });
    const row = rowContaining(heading);
    const headers = within(table).getAllByRole("columnheader");
    expect(headers.map((header) => header.textContent?.trim())).toEqual([
      "Assessment", "Subject", "Grade", "Status", "Updated", "Actions",
    ]);
    expect(within(row).getAllByRole("cell")).toHaveLength(6);
    // jsdom cannot measure layout: enforce the shared breakpoint/column contract.
    expect(row).toHaveClass("grid-cols-[minmax(0,1fr)_minmax(0,1fr)]", "@min-[34rem]/assessment-records:grid-cols-4");
    expect(table).toHaveClass("@container/assessment-records");
    const widePrefix = "@min-[57rem]/assessment-records:";
    const columns = Array.from(row.classList).filter((value) => value.startsWith(`${widePrefix}grid-cols-[`));
    expect(columns).toHaveLength(1);
    expect(columns[0].slice(widePrefix.length).match(/minmax\((?:0|6rem),[.\d]+fr\)/g)).toHaveLength(5);
    expect(columns[0]).toContain("_16rem]");
    expect(headers[0].parentElement).toHaveClass(columns[0]);
    expect(headers[0].parentElement?.parentElement).toHaveClass("sr-only", `${widePrefix}not-sr-only`);
    expect(heading).toHaveClass("[overflow-wrap:anywhere]");
    expect(within(row).getByRole("group", { name: `Actions for ${title}` })).toHaveClass("op-actions");
    expect(within(row).getByRole("link", { name: /^Manage assignments for / })).toHaveAttribute(
      "href", `/workspace/assessments/assign/${published.id}`,
    );
  });

  it("distinguishes archived-only and no-archive collections", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [archived] });
    const first = render(<AssessmentList />);
    expect(await screen.findByRole("heading", { name: "No current assessments" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Archived\s*1/ }));
    expect(screen.getByRole("heading", { name: "Archived assessments" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review results for Archived quiz" }))
      .toHaveAttribute("href", "/workspace/assessments/assign/14/results");
    first.unmount();

    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: true, status: 200, data: [draft] });
    render(<AssessmentList />);
    await user.click(await screen.findByRole("button", { name: /Archived\s*0/ }));
    expect(screen.getByRole("heading", { name: "No archived assessments" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit Draft quiz" })).not.toBeInTheDocument();
  });

  it("keeps permission denial distinct from an empty assessment collection", async () => {
    mocks.loadManagedAssessments.mockResolvedValueOnce({ ok: false, status: 403 });
    render(<AssessmentList />);
    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have permission to view these assessments.");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByText("Create your first assessment.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });

  it("searches key fields and exposes archived records from the top filters", async () => {
    const user = userEvent.setup();
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [
        published,
        { ...draft, subject: "Mathematics", grade_level: "Grade 7" },
        closed,
        archived,
      ],
    });
    render(<AssessmentList />);

    const search = await screen.findByRole("searchbox", {
      name: "Search assessments",
    });
    const controls = within(
      screen.getByRole("group", { name: "Assessment list controls" }),
    );
    const statuses = within(
      controls.getByRole("group", { name: "Filter assessments by status" }),
    );
    expect(controls.getByRole("searchbox")).toBe(search);
    expect(search).toHaveAttribute("placeholder", "Title, subject, or grade");
    for (const [label, count] of [
      ["Current", 3],
      ["Draft", 1],
      ["Published", 1],
      ["Closed", 1],
      ["Archived", 1],
    ] as const) {
      expect(statuses.getByRole("button", { name: new RegExp(`^${label}\\s*${count}$`) }))
        .toHaveAttribute("aria-pressed", String(label === "Current"));
    }
    await user.tab();
    expect(search).toHaveFocus();
    await user.tab();
    expect(statuses.getByRole("button", { name: /Current\s*3/i })).toHaveFocus();
    expect(controls.getByText("3 of 4 assessments shown")).toBeInTheDocument();
    expect(screen.queryByText("Archived quiz")).not.toBeInTheDocument();

    await user.type(search, "draft quiz");
    expect(controls.getByText("1 of 4 assessments shown")).toBeInTheDocument();
    expect(screen.getByText("Draft quiz")).toBeInTheDocument();
    expect(screen.queryByText("Published quiz")).not.toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "mathematics");
    expect(screen.getByText("Draft quiz")).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "grade 7");
    expect(screen.getByText("Draft quiz")).toBeInTheDocument();

    await user.clear(search);
    const archivedFilter = statuses.getByRole("button", { name: /Archived\s*1/i });
    await user.click(archivedFilter);
    expect(archivedFilter).toHaveAttribute("aria-pressed", "true");
    expect(controls.getByText("1 of 4 assessments shown")).toBeInTheDocument();
    expect(screen.getByText("Archived quiz")).toBeInTheDocument();
    expect(screen.queryByText("Published quiz")).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "missing title");
    expect(controls.getByText("0 of 4 assessments shown")).toBeInTheDocument();
    expect(screen.getByText("No matching assessments")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(controls.getByText("3 of 4 assessments shown")).toBeInTheDocument();
    expect(screen.getByText("Published quiz")).toBeInTheDocument();
  });
});
