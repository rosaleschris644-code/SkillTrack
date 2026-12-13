import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadAssignedAssessmentResult: vi.fn(),
  loadStudentAssessmentDraft: vi.fn(),
  saveStudentAssessmentDraft: vi.fn(),
  submitAssignedAssessment: vi.fn(),
}));

vi.mock("@/lib/assessments/client", () => ({
  loadAssignedAssessmentResult: (...args: unknown[]) =>
    mocks.loadAssignedAssessmentResult(...args),
  loadStudentAssessmentDraft: (...args: unknown[]) =>
    mocks.loadStudentAssessmentDraft(...args),
  saveStudentAssessmentDraft: (...args: unknown[]) =>
    mocks.saveStudentAssessmentDraft(...args),
  submitAssignedAssessment: (...args: unknown[]) =>
    mocks.submitAssignedAssessment(...args),
}));

import { StudentAssessmentTakeForm } from "@/components/assessments/student-assessment-take-form";
import type {
  AssignmentTimerGateErrorCode,
  StudentAssessmentDetail,
  StudentDraftSnapshot,
  StudentDraftWriteInput,
  SubmissionResult,
} from "@/lib/assessments/types";

const assessment: StudentAssessmentDetail = {
  id: 8,
  title: "Science quiz",
  description: "",
  instructions: "Choose one answer per question.",
  status: "PUBLISHED",
  duration_minutes: 20,
  total_points: 2,
  questions: [
    {
      id: 11,
      question_type: "MCQ",
      position: 1,
      prompt: "Which material conducts electricity?",
      points: 1,
      response_item_count: 1,
      choices: [
        { id: 101, text: "Copper", position: 1 },
        { id: 102, text: "Wood", position: 2 },
      ],
    },
    {
      id: 12,
      question_type: "MCQ",
      position: 2,
      prompt: "Which planet is closest to the Sun?",
      points: 1,
      response_item_count: 1,
      choices: [
        { id: 103, text: "Mercury", position: 1 },
        { id: 104, text: "Mars", position: 2 },
      ],
    },
  ],
};

const submittedResult: SubmissionResult = {
  id: 6,
  assignment_id: 4,
  assessment_id: 8,
  assessment_title: "Science quiz",
  status: "SCORED",
  submitted_at: "2026-09-28T09:00:00Z",
  earned_points: 2,
  total_points: 2,
  percentage: 100,
  skill_breakdown: [],
  graded_essays: [],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function renderForm(
  onSubmitted = vi.fn(),
  onTimerGate?: (code: AssignmentTimerGateErrorCode) => void,
  onResultWithheld?: () => void,
) {
  render(
    <StudentAssessmentTakeForm
      assignmentId={4}
      assessment={assessment}
      onSubmitted={onSubmitted}
      onTimerGate={onTimerGate}
      onResultWithheld={onResultWithheld}
    />,
  );
  return onSubmitted;
}

async function settleEffects() {
  await act(async () => {
    await Promise.resolve();
  });
}

async function advanceAutosave() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(750);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadStudentAssessmentDraft.mockResolvedValue({
    ok: true,
    status: 200,
    data: { revision: 0, updated_at: null, answers: [] },
  });
  mocks.saveStudentAssessmentDraft.mockImplementation(
    (_assignmentId: number, draft: StudentDraftWriteInput) =>
      Promise.resolve({
        ok: true,
        status: 200,
        data: {
          ...draft,
          revision: draft.revision + 1,
          updated_at: "2026-09-28T09:00:00Z",
        },
      }),
  );
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

describe("student assessment draft recovery and autosave", () => {
  it("loads an empty draft without dispatching an unnecessary save", async () => {
    renderForm();
    await settleEffects();

    expect(mocks.loadStudentAssessmentDraft).toHaveBeenCalledWith(
      4,
      expect.any(AbortSignal),
    );
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Copper" })).not.toBeChecked();
    expect(mocks.saveStudentAssessmentDraft).not.toHaveBeenCalled();
  });

  it("recovers saved selections and preserves the server timestamp", async () => {
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        revision: 3,
        updated_at: "2026-09-28T08:30:00Z",
        answers: [{ question_id: 11, choice_id: 102 }],
      },
    });
    renderForm();
    await settleEffects();

    expect(screen.getByRole("radio", { name: "Wood" })).toBeChecked();
    expect(screen.getByText("Saved").closest("[data-draft-status]")).toHaveAttribute(
      "data-saved-at",
      "2026-09-28T08:30:00Z",
    );
  });

  it("does not overwrite a newer local selection while hydration is pending", async () => {
    const load = deferred<{
      ok: true;
      status: number;
      data: StudentDraftSnapshot;
    }>();
    mocks.loadStudentAssessmentDraft.mockReturnValueOnce(load.promise);
    renderForm();

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    load.resolve({
      ok: true,
      status: 200,
      data: {
        revision: 2,
        updated_at: "2026-09-28T08:30:00Z",
        answers: [{ question_id: 11, choice_id: 102 }],
      },
    });
    await settleEffects();

    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Wood" })).not.toBeChecked();
  });

  it("keeps a clearance made before draft hydration and saves an empty replacement", async () => {
    const load = deferred<{ ok: true; status: number; data: StudentDraftSnapshot }>();
    mocks.loadStudentAssessmentDraft.mockReturnValueOnce(load.promise);
    renderForm();
    const copper = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(copper);
    fireEvent.click(copper);
    expect(copper).not.toBeChecked();
    expect(mocks.saveStudentAssessmentDraft).not.toHaveBeenCalled();

    load.resolve({
      ok: true, status: 200,
      data: { revision: 2, updated_at: null, answers: [{ question_id: 11, choice_id: 102 }] },
    });
    await settleEffects();
    expect(screen.getByRole("radio", { name: "Wood" })).not.toBeChecked();
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft.mock.calls.map((call) => call[1])).toEqual([
      { revision: 2, answers: [] },
    ]);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("queues a cleared selection behind its older save and reloads the confirmed empty draft", async () => {
    const save = deferred<{ ok: true; status: number; data: StudentDraftSnapshot }>();
    mocks.saveStudentAssessmentDraft.mockReturnValueOnce(save.promise);
    renderForm();
    await settleEffects();
    const copper = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(copper);
    await advanceAutosave();
    fireEvent.click(copper);
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
    save.resolve({
      ok: true, status: 200,
      data: { revision: 1, updated_at: "2026-09-28T09:00:00Z", answers: [{ question_id: 11, choice_id: 101 }] },
    });
    await settleEffects();
    expect(copper).not.toBeChecked();
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft.mock.calls.map((call) => call[1])).toEqual([
      { revision: 0, answers: [{ question_id: 11, choice_id: 101 }] },
      { revision: 1, answers: [] },
    ]);

    const confirmed = await mocks.saveStudentAssessmentDraft.mock.results[1].value;
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce(confirmed);
    cleanup();
    renderForm();
    await settleEffects();
    expect(screen.getByRole("radio", { name: "Copper" })).not.toBeChecked();
    expect(screen.getByText("0 of 2 answered")).toBeInTheDocument();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(2);
  });

  it("retries the same empty snapshot after a failed clearance", async () => {
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true, status: 200,
      data: { revision: 3, updated_at: null, answers: [{ question_id: 11, choice_id: 101 }] },
    });
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    renderForm();
    await settleEffects();
    const copper = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(copper);
    await advanceAutosave();
    expect(copper).not.toBeChecked();
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft.mock.calls.map((call) => call[1])).toEqual([
      { revision: 3, answers: [] },
      { revision: 3, answers: [] },
    ]);
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("keeps a cleared answer on conflict cancellation and restores only on confirmed replacement", async () => {
    mocks.loadStudentAssessmentDraft.mockResolvedValue({
      ok: true, status: 200,
      data: { revision: 3, updated_at: null, answers: [{ question_id: 11, choice_id: 101 }] },
    });
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false, status: 409, error: { code: "draft.version_conflict", detail: "Draft changed" },
    });
    renderForm();
    await settleEffects();
    const copper = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(copper);
    await advanceAutosave();
    const reload = screen.getByRole("button", { name: "Reload saved draft" });
    fireEvent.click(reload);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(copper).not.toBeChecked();
    expect(mocks.loadStudentAssessmentDraft).toHaveBeenCalledTimes(1);

    fireEvent.click(reload);
    fireEvent.click(screen.getByRole("button", { name: "Replace my answers" }));
    await settleEffects();
    expect(copper).toBeChecked();
    expect(mocks.loadStudentAssessmentDraft).toHaveBeenCalledTimes(2);
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
  });

  it("debounces changes and sends one complete current snapshot", async () => {
    renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Wood" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(749);
    });
    expect(mocks.saveStudentAssessmentDraft).not.toHaveBeenCalled();
    await advanceAutosave();

    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledWith(
      4,
      {
        revision: 0,
        answers: [
          { question_id: 11, choice_id: 102 },
          { question_id: 12, choice_id: 103 },
        ],
      },
      expect.any(AbortSignal),
    );
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("autosaves an Essay response as text without exposing rubric data", async () => {
    const essayAssessment: StudentAssessmentDetail = {
      ...assessment,
      total_points: 5,
      questions: [
        {
          id: 31,
          question_type: "ESSAY",
          position: 1,
          prompt: "Explain the water cycle.",
          points: 5,
          response_item_count: 1,
          choices: [],
        },
      ],
    };
    render(
      <StudentAssessmentTakeForm
        assignmentId={4}
        assessment={essayAssessment}
        onSubmitted={vi.fn()}
      />,
    );
    await settleEffects();

    fireEvent.change(screen.getByLabelText("Your answer"), {
      target: { value: "Water evaporates and condenses." },
    });
    await advanceAutosave();

    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledWith(
      4,
      {
        revision: 0,
        answers: [
          {
            question_id: 31,
            text_response: "Water evaporates and condenses.",
          },
        ],
      },
      expect.any(AbortSignal),
    );
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("queues newer changes behind an in-flight save without losing answers", async () => {
    const firstSave = deferred<{
      ok: true;
      status: number;
      data: StudentDraftSnapshot;
    }>();
    mocks.saveStudentAssessmentDraft
      .mockReturnValueOnce(firstSave.promise)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          revision: 2,
          updated_at: "2026-09-28T09:01:00Z",
          answers: [
            { question_id: 11, choice_id: 101 },
            { question_id: 12, choice_id: 103 },
          ],
        },
      });
    renderForm();
    await settleEffects();

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);

    firstSave.resolve({
      ok: true,
      status: 200,
      data: {
        revision: 1,
        updated_at: "2026-09-28T09:00:00Z",
        answers: [{ question_id: 11, choice_id: 101 }],
      },
    });
    await settleEffects();
    await advanceAutosave();

    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(2);
    expect(mocks.saveStudentAssessmentDraft.mock.calls[1]?.[1]).toEqual({
      revision: 1,
      answers: [
        { question_id: 11, choice_id: 101 },
        { question_id: 12, choice_id: 103 },
      ],
    });
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Mercury" })).toBeChecked();
  });

  it("requires confirmation before replacing conflicted local answers", async () => {
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "draft.version_conflict",
        detail: "This draft has changed. Reload it before saving again.",
      },
    });
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { revision: 0, updated_at: null, answers: [] },
    });
    renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Draft changed elsewhere",
    );
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();

    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        revision: 4,
        updated_at: "2026-09-28T09:05:00Z",
        answers: [{ question_id: 11, choice_id: 102 }],
      },
    });
    fireEvent.click(screen.getByRole("button", { name: "Reload saved draft" }));
    const dialog = screen.getByRole("dialog", { name: "Replace your answers?" });
    expect(dialog).toHaveTextContent(
      "discard unsaved selections made on this page",
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Replace my answers" }),
    );
    await settleEffects();

    expect(screen.getByRole("radio", { name: "Wood" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Copper" })).not.toBeChecked();
  });

  it("cancels conflict recovery without changing local answers", async () => {
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "draft.version_conflict",
        detail: "This draft has changed. Reload it before saving again.",
      },
    });
    renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    fireEvent.click(screen.getByRole("button", { name: "Reload saved draft" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    expect(mocks.loadStudentAssessmentDraft).toHaveBeenCalledTimes(1);
  });

  it("does not discard edits made while confirmed recovery is pending", async () => {
    const recovery = deferred<{
      ok: true;
      status: number;
      data: StudentDraftSnapshot;
    }>();
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "draft.version_conflict",
        detail: "This draft has changed. Reload it before saving again.",
      },
    });
    renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    mocks.loadStudentAssessmentDraft.mockReturnValueOnce(recovery.promise);
    fireEvent.click(screen.getByRole("button", { name: "Reload saved draft" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Replace my answers" }),
    );
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    recovery.resolve({
      ok: true,
      status: 200,
      data: {
        revision: 5,
        updated_at: "2026-09-28T09:06:00Z",
        answers: [{ question_id: 11, choice_id: 102 }],
      },
    });
    await settleEffects();

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Draft changed elsewhere",
    );
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Mercury" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Wood" })).not.toBeChecked();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
  });

  it("keeps answers after a temporary failure and retries explicitly", async () => {
    mocks.saveStudentAssessmentDraft
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          revision: 1,
          updated_at: "2026-09-28T09:00:00Z",
          answers: [{ question_id: 11, choice_id: 101 }],
        },
      });
    renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    expect(screen.getByRole("alert")).toHaveTextContent("Not saved");
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await advanceAutosave();

    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(2);
    expect(mocks.saveStudentAssessmentDraft.mock.calls[1]?.[1]).toEqual(
      mocks.saveStudentAssessmentDraft.mock.calls[0]?.[1],
    );
    expect(screen.getByText("Saved")).toBeInTheDocument();
  });

  it("stops autosave after a server-authoritative deadline denial", async () => {
    const onTimerGate = vi.fn();
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: {
        code: "assignment.deadline_passed",
        detail: "The deadline for this assessment has passed.",
      },
    });
    renderForm(undefined, onTimerGate);
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toHaveTextContent("Submission rejected");
    expect(alerts[0]).toHaveTextContent(
      "The deadline has passed. Your answers were not submitted.",
    );
    expect(screen.getByText("Not saved")).toBeVisible();
    expect(screen.getByText("Not saved").closest("[data-draft-status]")).toHaveAttribute(
      "role",
      "status",
    );
    expect(onTimerGate).toHaveBeenCalledTimes(1);
    expect(onTimerGate).toHaveBeenCalledWith("assignment.deadline_passed");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("stops autosave and reports an authoritative expiry denial once", async () => {
    const onTimerGate = vi.fn();
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: {
        code: "assignment.expired",
        detail: "The assessment time has expired.",
      },
    });
    renderForm(undefined, onTimerGate);
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    expect(screen.getByRole("alert")).toHaveTextContent("The time limit has expired. Your answers were not submitted.");
    expect(onTimerGate).toHaveBeenCalledTimes(1);
    expect(onTimerGate).toHaveBeenCalledWith("assignment.expired");
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    await advanceAutosave();
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("recovers the final result when autosave learns it was already submitted", async () => {
    const onSubmitted = renderForm();
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: submittedResult,
    });
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();
    await settleEffects();

    expect(onSubmitted).toHaveBeenCalledWith(submittedResult);
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("resolves an already-submitted draft hydration into the withheld-result state without retrying", async () => {
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "result.not_released",
        detail: "Your result has been submitted and is awaiting teacher release.",
      },
    });
    const onResultWithheld = vi.fn();
    renderForm(undefined, undefined, onResultWithheld);

    await settleEffects();
    expect(onResultWithheld).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/could not load its result/i)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry result" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit assessment" })).toBeDisabled();

    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));

    expect(mocks.saveStudentAssessmentDraft).not.toHaveBeenCalled();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
    expect(mocks.loadAssignedAssessmentResult).toHaveBeenCalledTimes(1);
  });

  it("stops autosave and reports pending grading during already-submitted hydration recovery", async () => {
    mocks.loadStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "result.grading_pending",
        detail: "Your assessment was submitted and is awaiting teacher review.",
      },
    });
    const onResultWithheld = vi.fn();
    renderForm(undefined, undefined, onResultWithheld);

    await settleEffects();
    expect(onResultWithheld).toHaveBeenCalledWith(true);
    expect(screen.getByRole("button", { name: "Submit assessment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();

    expect(mocks.saveStudentAssessmentDraft).not.toHaveBeenCalled();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
    expect(mocks.loadAssignedAssessmentResult).toHaveBeenCalledTimes(1);
  });

  it("retries failed result recovery from initial draft hydration", async () => {
    const draft = deferred<{ ok: false; status: number; error: { code: string; detail: string } }>();
    mocks.loadStudentAssessmentDraft.mockReturnValueOnce(draft.promise);
    mocks.loadAssignedAssessmentResult
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: submittedResult,
      });
    const onSubmitted = renderForm();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    draft.resolve({
      ok: false, status: 409,
      error: { code: "submission.already_submitted", detail: "This assessment has already been submitted." },
    });
    await settleEffects();

    expect(screen.getByRole("radio", { name: "Copper" })).toBeDisabled();
    expect(
      screen
        .getByText(/already submitted, but we could not load its result/i)
        .closest('[role="alert"]'),
    ).toHaveTextContent(
      "already submitted, but we could not load its result",
    );
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Mercury" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    await settleEffects();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry result" }));
    await settleEffects();
    expect(onSubmitted).toHaveBeenCalledWith(submittedResult);
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();
  });

  it("preserves local answers when in-flight autosave result recovery fails", async () => {
    mocks.saveStudentAssessmentDraft.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "submission.already_submitted",
        detail: "This assessment has already been submitted.",
      },
    });
    mocks.loadAssignedAssessmentResult
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: submittedResult,
      });
    const onSubmitted = renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    await advanceAutosave();
    await settleEffects();

    expect(
      screen
        .getByText(/Your answers on this page have not changed\./)
        .closest('[role="alert"]'),
    ).toHaveTextContent(
      "Your answers on this page have not changed",
    );
    expect(screen.getByRole("radio", { name: "Copper" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    await settleEffects();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Retry result" }));
    await settleEffects();
    expect(onSubmitted).toHaveBeenCalledWith(submittedResult);
    expect(mocks.saveStudentAssessmentDraft).toHaveBeenCalledTimes(1);
  });

  it("freezes the submitted answers while waiting for an in-flight autosave", async () => {
    const save = deferred<{
      ok: true;
      status: number;
      data: StudentDraftSnapshot;
    }>();
    mocks.saveStudentAssessmentDraft.mockReturnValueOnce(save.promise);
    mocks.submitAssignedAssessment.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: submittedResult,
    });
    const onSubmitted = renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));
    await advanceAutosave();
    const submitButton = screen.getByRole("button", {
      name: "Submit assessment",
    });
    fireEvent.click(submitButton);
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();

    const copper = screen.getByRole("radio", { name: "Copper" });
    const wood = screen.getByRole("radio", { name: "Wood" });
    const mercury = screen.getByRole("radio", { name: "Mercury" });
    expect(copper).toBeDisabled();
    expect(wood).toBeDisabled();
    expect(mercury).toBeDisabled();
    fireEvent.click(wood);
    fireEvent.click(copper);
    fireEvent.click(submitButton);
    expect(copper).toBeChecked();
    expect(wood).not.toBeChecked();
    expect(mocks.submitAssignedAssessment).not.toHaveBeenCalled();

    save.resolve({
      ok: true,
      status: 200,
      data: {
        revision: 1,
        updated_at: "2026-09-28T09:00:00Z",
        answers: [
          { question_id: 11, choice_id: 101 },
          { question_id: 12, choice_id: 103 },
        ],
      },
    });
    await settleEffects();

    expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssignedAssessment).toHaveBeenCalledWith(
      4,
      [
        { question_id: 11, choice_id: 101 },
        { question_id: 12, choice_id: 103 },
      ],
      expect.any(AbortSignal),
    );
    expect(onSubmitted).toHaveBeenCalledWith(submittedResult);
  });

  it("restores answer editing after a recoverable submission failure", async () => {
    mocks.submitAssignedAssessment
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        data: submittedResult,
      });
    const onSubmitted = renderForm();
    await settleEffects();
    fireEvent.click(screen.getByRole("radio", { name: "Copper" }));
    fireEvent.click(screen.getByRole("radio", { name: "Mercury" }));

    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    await settleEffects();

    const wood = screen.getByRole("radio", { name: "Wood" });
    expect(wood).not.toBeDisabled();
    fireEvent.click(wood);
    expect(wood).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: "Submit assessment" }));
    await settleEffects();

    expect(mocks.submitAssignedAssessment).toHaveBeenCalledTimes(2);
    expect(mocks.submitAssignedAssessment).toHaveBeenNthCalledWith(
      2,
      4,
      [
        { question_id: 11, choice_id: 102 },
        { question_id: 12, choice_id: 103 },
      ],
      expect.any(AbortSignal),
    );
    expect(onSubmitted).toHaveBeenCalledWith(submittedResult);
  });
});
