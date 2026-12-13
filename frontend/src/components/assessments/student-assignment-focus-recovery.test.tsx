import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  loadResult: vi.fn(),
  loadTiming: vi.fn(),
  loadAssignments: vi.fn(),
  loadDraft: vi.fn(),
  saveDraft: vi.fn(),
  submit: vi.fn(),
  finalize: vi.fn(),
}));

// Keep both assessment components and their UI real; stub only API requests.
vi.mock("@/lib/assessments/client", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/assessments/client")>(),
  loadAssignedAssessmentDetail: (...args: unknown[]) => mocks.loadDetail(...args),
  loadAssignedAssessmentResult: (...args: unknown[]) => mocks.loadResult(...args),
  loadStudentAssessmentTiming: (...args: unknown[]) => mocks.loadTiming(...args),
  loadAssignedAssessments: (...args: unknown[]) => mocks.loadAssignments(...args),
  loadStudentAssessmentDraft: (...args: unknown[]) => mocks.loadDraft(...args),
  saveStudentAssessmentDraft: (...args: unknown[]) => mocks.saveDraft(...args),
  submitAssignedAssessment: (...args: unknown[]) => mocks.submit(...args),
  finalizeExpiredStudentAssessment: (...args: unknown[]) => mocks.finalize(...args),
}));

import { StudentAssignmentDetailPage } from "@/components/assessments/student-assignment-detail-page";
import type { StudentDeliveryResult } from "@/lib/assessments/client";
import type {
  StudentAssessmentDetail,
  StudentAssessmentTiming,
  StudentDraftWriteInput,
} from "@/lib/assessments/types";

type TimingResult = StudentDeliveryResult<StudentAssessmentTiming>;
const NOW = Date.parse("2026-10-15T08:00:00Z");
const iso = (milliseconds: number) => new Date(milliseconds).toISOString();
const timing: StudentAssessmentTiming = {
  status: "ACTIVE",
  availability_code: null,
  available_from: null,
  due_at: null,
  started_at: iso(NOW),
  expires_at: iso(NOW + 600_000),
  effective_cutoff: iso(NOW + 600_000),
  server_now: iso(NOW),
};
const assessment: StudentAssessmentDetail = {
  id: 9,
  title: "Focus recovery quiz",
  description: "",
  instructions: "Choose an answer.",
  status: "PUBLISHED",
  duration_minutes: 10,
  total_points: 1,
  questions: [{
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
  }],
};
const receipt = {
  assignment_id: 4,
  submitted_at: iso(NOW + 600_000),
  result_available: false,
  grading_pending: false,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function mount(strict = false) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    const page = <StudentAssignmentDetailPage assignmentId="4" />;
    view = render(strict ? <StrictMode>{page}</StrictMode> : page);
  });
  return view;
}

async function focus() {
  await act(async () => { fireEvent(window, new Event("focus")); });
}

async function advance(milliseconds: number) {
  await act(async () => { await vi.advanceTimersByTimeAsync(milliseconds); });
}

function expectNoReload() {
  expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
  expect(mocks.loadResult).toHaveBeenCalledTimes(1);
  expect(mocks.loadAssignments).toHaveBeenCalledTimes(1);
  expect(mocks.loadDraft).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTiming.mockResolvedValue({ ok: true, status: 200, data: timing });
  mocks.loadDetail.mockResolvedValue({ ok: true, status: 200, data: assessment });
  mocks.loadResult.mockResolvedValue({ ok: false, status: 404,
    error: { code: "submission.not_found", detail: "This assessment has not been submitted yet." } });
  mocks.loadAssignments.mockResolvedValue({ ok: true, status: 200,
    data: [{ id: 4, assessment_title: assessment.title }] });
  mocks.loadDraft.mockResolvedValue({ ok: true, status: 200,
    data: { revision: 0, updated_at: null, answers: [] } });
  mocks.saveDraft.mockImplementation((_id: number, draft: StudentDraftWriteInput) =>
    Promise.resolve({ ok: true, status: 200,
      data: { ...draft, revision: draft.revision + 1, updated_at: iso(Date.now()) } }));
  mocks.submit.mockResolvedValue({ ok: true, status: 200, data: receipt });
  mocks.finalize.mockResolvedValue({ ok: true, status: 200, data: receipt });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Student focus recovery with the real take form", () => {
  it.each([true, false])("finalizes only the confirmed draft when clearance was saved: %s", async (confirmSave) => {
    const originalAnswers = [{ question_id: 11, choice_id: 101 }];
    const cutoff = iso(NOW + 1_000);
    let serverAnswers: StudentDraftWriteInput["answers"] = originalAnswers;
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, expires_at: cutoff, effective_cutoff: cutoff } });
    mocks.loadDraft.mockResolvedValueOnce({ ok: true, status: 200,
      data: { revision: 3, updated_at: iso(NOW), answers: originalAnswers } });
    const pendingSave = deferred<unknown>();
    mocks.saveDraft.mockImplementationOnce((_id: number, draft: StudentDraftWriteInput) => {
      if (!confirmSave) return pendingSave.promise;
      serverAnswers = draft.answers;
      return Promise.resolve({ ok: true, status: 200,
        data: { revision: 4, updated_at: iso(Date.now()), answers: serverAnswers } });
    });
    const atFinalization = vi.fn();
    mocks.finalize.mockImplementationOnce(() => {
      atFinalization(serverAnswers);
      return Promise.resolve({ ok: true, status: 200, data: receipt });
    });

    const { container } = await mount();
    expect(container.querySelector("[data-assessment-active]")).toBeInTheDocument();
    const copper = screen.getByRole("radio", { name: "Copper" });
    expect(copper).toBeChecked();
    fireEvent.click(copper);
    expect(copper).not.toBeChecked();
    await advance(750);
    expect(mocks.saveDraft).toHaveBeenCalledWith(4, { revision: 3, answers: [] }, expect.any(AbortSignal));
    expect(screen.getByText(confirmSave ? "Saved" : "Saving...")).toBeInTheDocument();
    await advance(250);

    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(4, expect.any(AbortSignal));
    expect(atFinalization).toHaveBeenCalledExactlyOnceWith(confirmSave ? [] : originalAnswers);
    expect(mocks.submit).not.toHaveBeenCalled();
    expect(container.querySelector("[data-assessment-active]")).not.toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Copper" })).not.toBeInTheDocument();
    if (!confirmSave) {
      expect(mocks.saveDraft.mock.calls[0][2].aborted).toBe(true);
      await act(async () => pendingSave.resolve({ ok: true, status: 200,
        data: { revision: 4, updated_at: cutoff, answers: [] } }));
      expect(mocks.finalize).toHaveBeenCalledTimes(1);
    }
  });

  it.each(["HTTP 503", "network exception"])("preserves the form and its pending autosave after %s", async (failure) => {
    await mount();
    const answer = screen.getByRole("radio", { name: "Copper" });
    const form = answer.closest("form");
    const countdown = screen.getByLabelText("Assessment timer");
    fireEvent.click(answer);
    await advance(300);
    if (failure === "HTTP 503") mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    else mocks.loadTiming.mockRejectedValueOnce(new TypeError("private network detail"));

    await focus();

    expect(screen.getByRole("radio", { name: "Copper" })).toBe(answer);
    expect(answer).toBeChecked();
    expect(answer.closest("form")).toBe(form);
    expect(screen.getByLabelText("Assessment timer")).toBe(countdown);
    expect(screen.getByRole("alert")).toHaveTextContent("We could not verify the assessment timing.");
    expect(screen.getByRole("alert")).not.toHaveTextContent(/private|saved/i);
    expect(screen.getByRole("button", { name: "Check timing again" })).toBeEnabled();
    expect(screen.getByText("Saving...")).toBeInTheDocument();
    expectNoReload();
    await advance(449);
    expect(mocks.saveDraft).not.toHaveBeenCalled();
    await advance(1);
    expect(mocks.saveDraft).toHaveBeenCalledExactlyOnceWith(4,
      { revision: 0, answers: [{ question_id: 11, choice_id: 101 }] }, expect.any(AbortSignal));
    expect(screen.getByText("Saved")).toBeInTheDocument();
    await advance(250);
    expect(countdown).toHaveTextContent("09:59");
    expectNoReload();
  });

  it("rechecks timing successfully without resetting answers or an existing save retry", async () => {
    await mount();
    const answer = screen.getByRole("radio", { name: "Copper" });
    fireEvent.click(answer);
    mocks.saveDraft.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    await advance(750);
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    await focus();
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, server_now: iso(NOW + 10_000) } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Check timing again" })); });

    expect(screen.queryByRole("button", { name: "Check timing again" })).not.toBeInTheDocument();
    expect(screen.queryByText(/We could not verify/)).not.toBeInTheDocument();
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("09:50");
    expect(screen.getByRole("radio", { name: "Copper" })).toBe(answer);
    expect(answer).toBeChecked();
    expect(screen.getByText("Not saved")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await advance(750);
    expect(mocks.saveDraft).toHaveBeenCalledTimes(2);
    expect(mocks.saveDraft.mock.calls[1][1]).toEqual(mocks.saveDraft.mock.calls[0][1]);
    expect(screen.getByText("Saved")).toBeInTheDocument();
    expectNoReload();
  });

  it.each([408, 429, 500, 502, 504])("keeps HTTP %s timing failures recoverable", async (status) => {
    await mount();
    const answer = screen.getByRole("radio", { name: "Copper" });
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status, error: null });
    await focus();
    expect(screen.getByRole("radio", { name: "Copper" })).toBe(answer);
    expect(screen.getByRole("button", { name: "Check timing again" })).toBeEnabled();
    expectNoReload();
  });

  it.each([401, 403, 404, 400, 409])("removes the editable form for non-transient HTTP %s", async (status) => {
    await mount();
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status,
      error: { code: "permission.denied", detail: "private access detail" } });
    await focus();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Assessment timer")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Check timing again" })).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).not.toHaveTextContent(/private|temporarily failed/i);
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("finalizes an authoritative EXPIRED response after a transient failure", async () => {
    await mount();
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    await focus();
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, status: "EXPIRED", server_now: timing.expires_at } });
    await focus();
    expect(mocks.finalize).toHaveBeenCalledExactlyOnceWith(4, expect.any(AbortSignal));
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText("Submitted — awaiting teacher release")).toBeInTheDocument();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("reloads the confirmed SUBMITTED state and preserves result-release gating", async () => {
    await mount();
    mocks.loadTiming.mockResolvedValue({ ok: true, status: 200, data: { ...timing, status: "SUBMITTED" } });
    mocks.loadResult.mockResolvedValue({ ok: false, status: 409,
      error: { code: "result.not_released", detail: "Your result has been submitted and is awaiting teacher release." } });
    await focus();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByText("Submitted — awaiting teacher release")).toBeInTheDocument();
    expect(mocks.loadResult).toHaveBeenCalledTimes(2);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it.each(["NOT_STARTED", "UNTIMED"] as const)("honours a valid %s timing transition", async (status) => {
    await mount();
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, status, started_at: null, expires_at: null, effective_cutoff: null } });
    await focus();
    expect(screen.queryByLabelText("Assessment timer")).not.toBeInTheDocument();
    if (status === "NOT_STARTED") {
      expect(screen.queryByRole("radio")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start assessment" })).toBeInTheDocument();
    } else expect(screen.getByRole("radio", { name: "Copper" })).toBeInTheDocument();
  });

  it.each(["late denial", "late exception"])("ignores a superseded request's %s after a newer success", async (failure) => {
    await mount();
    const pending = deferred<TimingResult>();
    mocks.loadTiming.mockReturnValueOnce(pending.promise);
    await focus();
    const signal = mocks.loadTiming.mock.calls[1][1] as AbortSignal;
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, server_now: iso(NOW + 10_000) } });
    await focus();
    expect(signal.aborted).toBe(true);
    await act(async () => {
      if (failure === "late denial") pending.resolve({ ok: false, status: 403, error: null });
      else pending.reject(new TypeError("late network error"));
    });
    expect(screen.getByRole("radio", { name: "Copper" })).toBeInTheDocument();
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("09:50");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expectNoReload();
  });

  it("does not let an older ACTIVE response undo a newer access denial", async () => {
    await mount();
    const pending = deferred<TimingResult>();
    mocks.loadTiming.mockReturnValueOnce(pending.promise);
    await focus();
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 403, error: null });
    await focus();
    await act(async () => { pending.resolve({ ok: true, status: 200, data: timing }); });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Your account does not have permission to access this assessment.");
  });

  it("keeps countdown finalization active during a warning and aborts pending timing checks on departure", async () => {
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200,
      data: { ...timing, expires_at: iso(NOW + 2000), effective_cutoff: iso(NOW + 2000) } });
    await mount();
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 503, error: null });
    await focus();
    const pending = deferred<TimingResult>();
    mocks.loadTiming.mockReturnValueOnce(pending.promise);
    await focus();
    const signal = mocks.loadTiming.mock.calls[2][1] as AbortSignal;
    await advance(2000);
    expect(mocks.finalize).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
    await act(async () => { pending.resolve({ ok: true, status: 200, data: timing }); });
    expect(screen.getByText("Submitted — awaiting teacher release")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("cleans up focus listeners and controllers under Strict Mode and ignores late unmounted responses", async () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const view = await mount(true);
    const callsBeforeFocus = mocks.loadTiming.mock.calls.length;
    const pending = deferred<TimingResult>();
    mocks.loadTiming.mockReturnValueOnce(pending.promise);
    await focus();
    expect(mocks.loadTiming).toHaveBeenCalledTimes(callsBeforeFocus + 1);
    const signal = mocks.loadTiming.mock.lastCall?.[1] as AbortSignal;
    view.unmount();
    expect(signal.aborted).toBe(true);
    for (const [type, listener] of add.mock.calls) {
      if (type === "focus") expect(remove).toHaveBeenCalledWith(type, listener);
    }
    await act(async () => { pending.resolve({ ok: true, status: 200, data: { ...timing, status: "EXPIRED" } }); });
    await focus();
    expect(mocks.loadTiming).toHaveBeenCalledTimes(callsBeforeFocus + 1);
    expect(mocks.finalize).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
});
