import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentSubmissionResponse, SubmissionResult } from "@/lib/assessments/types";

const mocks = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  loadResult: vi.fn(),
  loadTiming: vi.fn(),
  loadAssignments: vi.fn(),
  recommendationPanelRendered: vi.fn(),
  resultRendered: vi.fn(),
  startAssessment: vi.fn(),
  submitAssessment: vi.fn(),
  finalizeExpired: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssignedAssessmentDetail: (...args: unknown[]) => mocks.loadDetail(...args),
    loadAssignedAssessmentResult: (...args: unknown[]) => mocks.loadResult(...args),
    loadStudentAssessmentTiming: (...args: unknown[]) => mocks.loadTiming(...args),
    loadAssignedAssessments: (...args: unknown[]) => mocks.loadAssignments(...args),
    startStudentAssessment: (...args: unknown[]) => mocks.startAssessment(...args),
    submitAssignedAssessment: (...args: unknown[]) => mocks.submitAssessment(...args),
    finalizeExpiredStudentAssessment: (...args: unknown[]) => mocks.finalizeExpired(...args),
  };
});
vi.mock("@/components/assessments/student-assessment-take-form", () => ({
  StudentAssessmentTakeForm: ({ onSubmitted, onResultWithheld, onTimerGate, countdown }: { countdown?: React.ReactNode; onSubmitted?: (result: StudentSubmissionResponse) => void; onResultWithheld?: (gradingPending?: boolean) => void; onTimerGate?: (code: "assignment.expired") => void }) => <div>{countdown}Take form rendered<label>Local answer<input /></label><button type="button" onClick={() => onSubmitted?.({ assignment_id: 4, submitted_at: "2026-10-02T10:00:00Z", result_available: false, grading_pending: false })}>Report withheld receipt</button><button type="button" onClick={() => onResultWithheld?.()}>Report already-submitted recovery</button><button type="button" onClick={() => onResultWithheld?.(true)}>Report grading-pending recovery</button><button type="button" onClick={() => onTimerGate?.("assignment.expired")}>Report expired timer gate</button></div>,
}));
vi.mock("@/components/assessments/student-assessment-result", () => ({
  StudentAssessmentResult: ({ result, recommendation }: { result: SubmissionResult; recommendation?: React.ReactNode }) => {
    mocks.resultRendered(result);
    return <div>Result rendered{recommendation}</div>;
  },
}));
vi.mock("@/components/assessments/student-recommendation-panel", () => ({
  StudentRecommendationPanel: () => {
    mocks.recommendationPanelRendered();
    return <div>Recommendation rendered</div>;
  },
}));

import { StudentAssignmentDetailPage } from "@/components/assessments/student-assignment-detail-page";

const detail = (status: "PUBLISHED" | "CLOSED" | "ARCHIVED") => ({
  id: 9,
  title: "Lifecycle quiz",
  description: "",
  instructions: "",
  status,
  duration_minutes: null,
  total_points: 0,
  questions: [],
});

const notSubmittedResult = {
  ok: false as const,
  status: 404,
  error: {
    code: "submission.not_found",
    detail: "This assessment has not been submitted yet.",
  },
};

const scoredResult: SubmissionResult = {
  id: 1,
  assignment_id: 4,
  assessment_id: 9,
  assessment_title: "Lifecycle quiz",
  status: "SCORED",
  submitted_at: "2026-09-21T00:00:00Z",
  earned_points: 1,
  total_points: 1,
  percentage: 100,
  skill_breakdown: [],
  graded_essays: [],
};

const expiredAttemptTiming = {
  status: "EXPIRED" as const,
  availability_code: "assignment.deadline_passed",
  available_from: null,
  due_at: "2026-10-01T08:00:00Z",
  started_at: "2026-10-01T07:30:00Z",
  expires_at: "2026-10-01T08:15:00Z",
  effective_cutoff: "2026-10-01T08:00:00Z",
  server_now: "2026-10-01T08:00:00Z",
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadResult.mockResolvedValue(notSubmittedResult);
  mocks.loadTiming.mockResolvedValue({
    ok: true,
    status: 200,
    data: {
      status: "UNTIMED",
      availability_code: null,
      available_from: null,
      due_at: null,
      started_at: null,
      expires_at: null,
      effective_cutoff: null,
      server_now: "2026-10-01T08:00:00Z",
    },
  });
  mocks.loadAssignments.mockResolvedValue({ ok: true, status: 200, data: [] });
  mocks.finalizeExpired.mockResolvedValue({ ok: true, status: 201, data: scoredResult });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("StudentAssignmentDetailPage lifecycle gate", () => {
  it("renders the normal awaiting-release state without result or recommendation content", async () => {
    mocks.loadResult.mockResolvedValueOnce({ ok: false, status: 409, error: { code: "result.not_released", detail: "Your result has been submitted and is awaiting teacher release." } });
    mocks.loadAssignments.mockResolvedValueOnce({ ok: true, status: 200, data: [{ id: 4, assessment_id: 9, assessment_title: "Lifecycle quiz", assessment_status: "CLOSED", available_from: null, due_at: null, assigned_at: "2026-10-01T00:00:00Z", is_submitted: true, submitted_at: "2026-10-01T00:30:00Z", result_available: false }] });
    render(<StudentAssignmentDetailPage assignmentId="4" />);
    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Back to assigned assessments" })).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Your result will be available after your teacher releases it.");
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to assigned assessments/i })).toHaveAttribute("href", "/workspace/assigned");
  });

  it("renders pending grading as a distinct withheld result without recommendation content", async () => {
    mocks.loadResult.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "result.grading_pending",
        detail: "Your assessment was submitted and is awaiting teacher review.",
      },
    });
    mocks.loadAssignments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{
        id: 4,
        assessment_id: 9,
        assessment_title: "Lifecycle quiz",
        assessment_status: "PUBLISHED",
        available_from: null,
        due_at: null,
        assigned_at: "2026-10-01T00:00:00Z",
        is_submitted: true,
        submitted_at: "2026-10-01T00:30:00Z",
        result_available: false,
      }],
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(/submitted.*awaiting teacher review/i)).toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
  });

  it("transitions a direct withheld receipt from the take form into the awaiting-release state", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    fireEvent.click(await screen.findByRole("button", { name: "Report withheld receipt" }));

    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("100")).not.toBeInTheDocument();
    expect(screen.queryByText(/skill breakdown|percentage|earned points/i)).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.recommendationPanelRendered).not.toHaveBeenCalled();
  });

  it("keeps duplicate-recovery withheld callbacks on the awaiting-release state", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    fireEvent.click(await screen.findByRole("button", { name: "Report already-submitted recovery" }));

    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.recommendationPanelRendered).not.toHaveBeenCalled();
  });

  it("transitions duplicate recovery awaiting grading without exposing a result or recommendation", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    fireEvent.click(await screen.findByRole("button", { name: "Report grading-pending recovery" }));

    expect(await screen.findByText(/submitted.*awaiting teacher review/i)).toBeInTheDocument();
    expect(screen.getByText(/result will be available after your teacher reviews/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.recommendationPanelRendered).not.toHaveBeenCalled();
  });

  it.each([true, false])("keeps timed questions behind explicit Start with visibility recording set to %s", async (recordVisibility) => {
    const notStarted = {
      pre_start: { title: "Lifecycle quiz", question_count: 7, total_points: 21, duration_minutes: 20,
        attempts_allowed: 2, attempt_limit_override: 2, instructions: "Read the supplied instructions.\nCheck each answer.", track_focus_changes: recordVisibility },
      status: "NOT_STARTED" as const,
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: null,
      expires_at: null,
      effective_cutoff: "2026-10-01T09:00:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    const active = {
      ...notStarted,
      status: "ACTIVE" as const,
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:20:00Z",
      effective_cutoff: "2026-10-01T08:20:00Z",
    };
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: notStarted });
    mocks.loadAssignments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{ id: 4, assessment_title: "Lifecycle quiz" }],
    });
    mocks.startAssessment.mockResolvedValueOnce({ ok: true, status: 200, data: active });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Ready to start?" })).toBeInTheDocument();
    expect(screen.getByText("Lifecycle quiz")).toBeInTheDocument();
    const introduction = screen.getByRole("region", { name: "Before you start" });
    expect(introduction).toHaveTextContent("21");
    expect(introduction).toHaveTextContent("20 minutes");
    expect(introduction).toHaveTextContent("Attempts currently allowed");
    expect(introduction).toHaveTextContent("A second attempt requires an explicit Teacher grant.");
    expect(within(introduction).getByText(/Read the supplied instructions/).textContent)
      .toBe("Read the supplied instructions.\nCheck each answer.");
    if (recordVisibility) expect(introduction).toHaveTextContent("not proof of cheating");
    else expect(within(introduction).queryByRole("heading", { name: "Page-visibility recording" })).not.toBeInTheDocument();
    expect(introduction.querySelector("time")).toHaveAttribute("datetime", notStarted.due_at);
    expect(within(introduction).queryByText("Opens:")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to assigned assessments" })).toHaveAttribute("href", "/workspace/assigned");
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(mocks.startAssessment).not.toHaveBeenCalled();
    const start = screen.getByRole("button", { name: "Start assessment" });
    fireEvent.click(start);
    fireEvent.click(start);

    expect(mocks.startAssessment).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("Time remaining");
    expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
  });

  it("does not reload a pre-start assessment while Start is pending", async () => {
    const notStarted = {
      status: "NOT_STARTED" as const,
      availability_code: null,
      available_from: null,
      due_at: "2026-10-01T09:00:00Z",
      started_at: null,
      expires_at: null,
      effective_cutoff: "2026-10-01T09:00:00Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    const active = {
      ...notStarted,
      status: "ACTIVE" as const,
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:20:00Z",
      effective_cutoff: "2026-10-01T08:20:00Z",
    };
    let resolveStart: (value: { ok: true; status: number; data: typeof active }) => void;
    const pendingStart = new Promise<{ ok: true; status: number; data: typeof active }>((resolve) => {
      resolveStart = resolve;
    });
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: notStarted });
    mocks.loadAssignments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{ id: 4, assessment_title: "Lifecycle quiz" }],
    });
    mocks.startAssessment.mockReturnValueOnce(pendingStart);
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    fireEvent.click(await screen.findByRole("button", { name: "Start assessment" }));
    expect(screen.getByRole("button", { name: "Starting assessment" })).toBeDisabled();

    act(() => window.dispatchEvent(new Event("focus")));

    expect(mocks.loadTiming).toHaveBeenCalledTimes(1);
    expect(mocks.loadDetail).not.toHaveBeenCalled();

    await act(async () => resolveStart!({ ok: true, status: 200, data: active }));

    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(mocks.loadTiming).toHaveBeenCalledTimes(1);
    expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
  });

  it("finalizes an authoritative expired timing state and renders only the confirmed result", async () => {
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "EXPIRED",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T07:00:00Z",
        expires_at: "2026-10-01T08:00:00Z",
        effective_cutoff: "2026-10-01T08:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.finalizeExpired).toHaveBeenCalledWith(4, expect.any(AbortSignal));
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start assessment" })).not.toBeInTheDocument();
    expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
    expect(mocks.loadDetail).not.toHaveBeenCalled();
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("reconciles an expired current retake before rendering an existing Attempt 1 result", async () => {
    const attemptTwoResult = {
      ...scoredResult,
      id: 2,
      submitted_at: "2026-10-01T08:00:00Z",
      earned_points: 2,
      total_points: 2,
    };
    type FinalizationSuccess = {
      ok: true;
      status: 201;
      data: SubmissionResult;
    };
    let resolveFinalization: (outcome: FinalizationSuccess) => void = () => undefined;
    mocks.loadResult.mockResolvedValueOnce({ ok: true, status: 200, data: scoredResult });
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: expiredAttemptTiming });
    mocks.finalizeExpired.mockReturnValueOnce(
      new Promise<FinalizationSuccess>((resolve) => {
        resolveFinalization = resolve;
      }),
    );

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Time has ended" })).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).not.toHaveBeenCalled();

    await act(async () => {
      resolveFinalization({ ok: true, status: 201, data: attemptTwoResult });
    });

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.resultRendered).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).toHaveBeenCalledWith(attemptTwoResult);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("renders the higher Attempt 2 result returned by expired-retake reconciliation", async () => {
    const attemptTwoHigherResult = {
      ...scoredResult,
      id: 2,
      submitted_at: "2026-10-01T08:00:00Z",
      earned_points: 2,
      total_points: 2,
    };
    mocks.loadResult.mockResolvedValueOnce({ ok: true, status: 200, data: scoredResult });
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: expiredAttemptTiming });
    mocks.finalizeExpired.mockResolvedValueOnce({ ok: true, status: 201, data: attemptTwoHigherResult });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).toHaveBeenCalledWith(attemptTwoHigherResult);
  });

  it("keeps the higher Attempt 1 result returned after a lower Attempt 2 is finalized", async () => {
    mocks.loadResult.mockResolvedValueOnce({ ok: true, status: 200, data: scoredResult });
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: expiredAttemptTiming });
    mocks.finalizeExpired.mockResolvedValueOnce({ ok: true, status: 201, data: scoredResult });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).toHaveBeenCalledWith(scoredResult);
  });

  it("reconciles an expired retake before preserving manual result-release privacy", async () => {
    mocks.loadResult.mockResolvedValueOnce({
      ok: false,
      status: 409,
      error: {
        code: "result.not_released",
        detail: "Your result has been submitted and is awaiting teacher release.",
      },
    });
    mocks.loadTiming.mockResolvedValueOnce({ ok: true, status: 200, data: expiredAttemptTiming });
    mocks.finalizeExpired.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-01T08:00:00Z",
        result_available: false,
        grading_pending: false,
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.resultRendered).not.toHaveBeenCalled();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("does not reconcile an already-finalized current Attempt 2", async () => {
    const finalizedAttemptTwoResult = {
      ...scoredResult,
      id: 2,
      submitted_at: "2026-10-01T08:00:00Z",
    };
    mocks.loadResult.mockResolvedValueOnce({ ok: true, status: 200, data: finalizedAttemptTwoResult });
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        ...expiredAttemptTiming,
        status: "SUBMITTED",
        availability_code: null,
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.finalizeExpired).not.toHaveBeenCalled();
    expect(mocks.resultRendered).toHaveBeenCalledWith(finalizedAttemptTwoResult);
  });

  it("prioritizes finalization for a started expiry at the assignment deadline", async () => {
    mocks.finalizeExpired.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-01T08:00:00Z",
        result_available: false,
        grading_pending: false,
      },
    });
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "EXPIRED",
        availability_code: "assignment.deadline_passed",
        available_from: null,
        due_at: "2026-10-01T08:00:00Z",
        started_at: "2026-10-01T07:50:00Z",
        expires_at: "2026-10-01T08:10:00Z",
        effective_cutoff: "2026-10-01T08:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "Deadline passed" })).not.toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it.each(["NOT_STARTED", "UNTIMED"] as const)(
    "keeps %s deadline denial out of timeout finalization",
    async (timingStatus) => {
      mocks.loadTiming.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: timingStatus,
          availability_code: "assignment.deadline_passed",
          available_from: null,
          due_at: "2026-10-01T08:00:00Z",
          started_at: null,
          expires_at: null,
          effective_cutoff: "2026-10-01T08:00:00Z",
          server_now: "2026-10-01T08:00:00Z",
        },
      });

      render(<StudentAssignmentDetailPage assignmentId="4" />);

      expect(await screen.findByRole("heading", { name: "Deadline passed" })).toBeInTheDocument();
      expect(mocks.finalizeExpired).not.toHaveBeenCalled();
      expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
      expect(mocks.submitAssessment).not.toHaveBeenCalled();
    },
  );

  it("moves a confirmed withheld timeout submission into the awaiting-release state", async () => {
    mocks.finalizeExpired.mockResolvedValueOnce({
      ok: true,
      status: 201,
      data: {
        assignment_id: 4,
        submitted_at: "2026-10-01T08:00:00Z",
        result_available: false,
        grading_pending: false,
      },
    });
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "EXPIRED",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T07:00:00Z",
        expires_at: "2026-10-01T08:00:00Z",
        effective_cutoff: "2026-10-01T08:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(/submitted.*awaiting teacher release/i)).toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("shows a bounded safe failure and retries timeout finalization explicitly", async () => {
    mocks.finalizeExpired
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({ ok: true, status: 201, data: scoredResult });
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "EXPIRED",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T07:00:00Z",
        expires_at: "2026-10-01T08:00:00Z",
        effective_cutoff: "2026-10-01T08:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Finalization needs another try" })).toBeInTheDocument();
    expect(screen.getByText("SkillTrack is temporarily unavailable. Your saved answers have not been lost.")).toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Try finalization again" }));

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(2);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("reloads authoritative state when a concurrent retake replaces the expired attempt", async () => {
    mocks.finalizeExpired.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: {
        code: "assignment.not_started",
        detail: "Start this assessment before answering.",
      },
    });
    mocks.loadTiming
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: "EXPIRED",
          availability_code: null,
          available_from: null,
          due_at: null,
          started_at: "2026-10-01T07:00:00Z",
          expires_at: "2026-10-01T08:00:00Z",
          effective_cutoff: "2026-10-01T08:00:00Z",
          server_now: "2026-10-01T08:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: "NOT_STARTED",
          availability_code: null,
          available_from: null,
          due_at: null,
          started_at: null,
          expires_at: null,
          effective_cutoff: null,
          server_now: "2026-10-01T08:00:01Z",
        },
      });
    mocks.loadAssignments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [{ id: 4, assessment_title: "Lifecycle quiz" }],
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Ready to start?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start assessment" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Before you start" })).not.toBeInTheDocument();
    expect(screen.queryByText("Time limit")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Finalization needs another try" })).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.loadTiming).toHaveBeenCalledTimes(2);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("ends delayed finalization feedback after the bounded client timeout", async () => {
    vi.useFakeTimers();
    mocks.finalizeExpired.mockImplementationOnce(
      (_assignmentId: number, signal: AbortSignal) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        }),
    );
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "EXPIRED",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T07:00:00Z",
        expires_at: "2026-10-01T08:00:00Z",
        effective_cutoff: "2026-10-01T08:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("status")).toHaveTextContent("Finalizing the answers saved before the cutoff.");
    await act(async () => {
      vi.advanceTimersByTime(15_000);
      await Promise.resolve();
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Finalization is taking longer than expected.");
    expect(screen.getByRole("button", { name: "Try finalization again" })).toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("uses the authoritative snapshot and transitions to a non-answerable state exactly at zero", async () => {
    let monotonicNow = 0;
    vi.spyOn(performance, "now").mockImplementation(() => monotonicNow);
    let intervalCallback: (() => void) | null = null;
    const intervalHandle = setTimeout(() => undefined, 60_000);
    vi.spyOn(window, "setInterval").mockImplementation((handler) => {
      if (typeof handler !== "function") throw new Error("The countdown must use a callback.");
      intervalCallback = () => handler();
      return intervalHandle;
    });
    let resolveFinalization: (value: { ok: true; status: number; data: typeof scoredResult }) => void;
    mocks.finalizeExpired.mockReturnValueOnce(new Promise((resolve) => {
      resolveFinalization = resolve;
    }));
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "ACTIVE",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T08:00:00Z",
        expires_at: "2026-10-01T08:00:02Z",
        effective_cutoff: "2026-10-01T08:00:02Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText("Take form rendered")).toBeInTheDocument();
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("00:02");

    monotonicNow = 1_000;
    act(() => intervalCallback?.());
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("00:01");

    monotonicNow = 2_000;
    act(() => intervalCallback?.());

    expect(await screen.findByRole("heading", { name: "Time has ended" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Finalizing the answers saved before the cutoff.");
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();

    await act(async () => resolveFinalization!({ ok: true, status: 201, data: scoredResult }));
    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
  });

  it("uses the same finalization path when the take form reports an authoritative expiry", async () => {
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "ACTIVE",
        availability_code: null,
        available_from: null,
        due_at: null,
        started_at: "2026-10-01T08:00:00Z",
        expires_at: "2026-10-01T08:20:00Z",
        effective_cutoff: "2026-10-01T08:20:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    fireEvent.click(await screen.findByRole("button", { name: "Report expired timer gate" }));

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("keeps active local answers and resynchronizes the countdown from an authoritative focus snapshot", async () => {
    const initial = {
      status: "ACTIVE" as const,
      availability_code: null,
      available_from: null,
      due_at: null,
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:00:30Z",
      effective_cutoff: "2026-10-01T08:00:30Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    mocks.loadTiming
      .mockResolvedValueOnce({ ok: true, status: 200, data: initial })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          ...initial,
          expires_at: "2026-10-01T08:00:45Z",
          effective_cutoff: "2026-10-01T08:00:45Z",
        },
      });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    const answer = await screen.findByRole("textbox", { name: "Local answer" });
    fireEvent.change(answer, { target: { value: "selected locally" } });
    expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("00:30");

    act(() => window.dispatchEvent(new Event("focus")));

    await waitFor(() => {
      expect(mocks.loadTiming).toHaveBeenCalledTimes(2);
      expect(screen.getByLabelText("Assessment timer")).toHaveTextContent("00:45");
    });
    expect(screen.getByRole("textbox", { name: "Local answer" })).toHaveValue("selected locally");
    expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
  });

  it("finalizes an active tab when focus revalidation says it expired", async () => {
    const active = {
      status: "ACTIVE" as const,
      availability_code: null,
      available_from: null,
      due_at: null,
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:00:30Z",
      effective_cutoff: "2026-10-01T08:00:30Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    mocks.loadTiming
      .mockResolvedValueOnce({ ok: true, status: 200, data: active })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: { ...active, status: "EXPIRED" as const },
      });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    act(() => window.dispatchEvent(new Event("focus")));

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(mocks.finalizeExpired).toHaveBeenCalledTimes(1);
  });

  it("reconciles an active tab to the submitted result after focus revalidation", async () => {
    const active = {
      status: "ACTIVE" as const,
      availability_code: null,
      available_from: null,
      due_at: null,
      started_at: "2026-10-01T08:00:00Z",
      expires_at: "2026-10-01T08:00:30Z",
      effective_cutoff: "2026-10-01T08:00:30Z",
      server_now: "2026-10-01T08:00:00Z",
    };
    mocks.loadResult
      .mockResolvedValueOnce(notSubmittedResult)
      .mockResolvedValueOnce({ ok: true, status: 200, data: scoredResult });
    mocks.loadTiming
      .mockResolvedValueOnce({ ok: true, status: 200, data: active })
      .mockResolvedValueOnce({ ok: true, status: 200, data: { ...active, status: "SUBMITTED" as const } });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    act(() => window.dispatchEvent(new Event("focus")));

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Time has ended" })).not.toBeInTheDocument();
  });

  it("keeps an untimed assignment with a deadline in the normal assessment flow", async () => {
    mocks.loadTiming.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        status: "UNTIMED",
        availability_code: null,
        available_from: null,
        due_at: "2026-10-01T09:00:00Z",
        started_at: null,
        expires_at: null,
        effective_cutoff: "2026-10-01T09:00:00Z",
        server_now: "2026-10-01T08:00:00Z",
      },
    });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start assessment" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Assessment timer")).not.toBeInTheDocument();
  });

  it("renders the take form only while the assessment is published", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
  });

  it("shows a stable closed state without take form or retry", async () => {
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 404, error: null });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("CLOSED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment closed" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to assigned assessments" })).toHaveAttribute("href", "/workspace/assigned");
    expect(screen.getByText(/closed and no longer accepts submissions/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
  });

  it("keeps an existing result visible despite scheduling denial", async () => {
    mocks.loadResult.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: scoredResult,
    });
    mocks.loadDetail.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: {
        code: "assignment.deadline_passed",
        detail: "The deadline for this assessment has passed.",
      },
    });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Assessment closed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Deadline passed" })).not.toBeInTheDocument();
  });

  it.each(["CLOSED", "ARCHIVED"] as const)(
    "keeps a submitted %s assessment available as a historical result",
    async (status) => {
      mocks.loadResult.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: scoredResult,
      });
      mocks.loadDetail.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: detail(status),
      });

      render(<StudentAssignmentDetailPage assignmentId="4" />);

      expect(await screen.findByText("Result rendered")).toBeInTheDocument();
      expect(screen.getByText("Recommendation rendered")).toBeInTheDocument();
      expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("heading", {
          name: status === "CLOSED" ? "Assessment closed" : "Assessment archived",
        }),
      ).not.toBeInTheDocument();
    },
  );

  it("shows a safe archived state for an unsubmitted direct detail URL", async () => {
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status: 404, error: null });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("ARCHIVED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment archived" })).toBeInTheDocument();
    expect(screen.getByText(/archived and can no longer be started or submitted/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to assigned assessments/i })).toHaveAttribute("href", "/workspace/assigned");
  });

  it.each([
    [
      "assignment.not_open",
      "Not available yet",
      "This assessment is not available yet. Try again after it opens.",
    ],
    [
      "assignment.deadline_passed",
      "Deadline passed",
      "The deadline for this assessment has passed. You can no longer submit answers.",
    ],
  ])(
    "shows the safe scheduling state for %s",
    async (code, heading, message) => {
      mocks.loadTiming.mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: code === "assignment.not_open" ? "NOT_STARTED" : "EXPIRED",
          availability_code: code,
          available_from: null,
          due_at: null,
          started_at: null,
          expires_at: null,
          effective_cutoff: null,
          server_now: "2026-10-01T08:00:00Z",
        },
      });

      render(<StudentAssignmentDetailPage assignmentId="4" />);

      expect(
        await screen.findByRole("heading", { name: heading }),
      ).toBeInTheDocument();
      expect(screen.getByText(message)).toBeInTheDocument();
      expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
      screen
        .getAllByRole("link", { name: /back to assigned assessments/i })
        .forEach((link) =>
          expect(link).toHaveAttribute("href", "/workspace/assigned"),
        );
      expect(
        screen.getByRole("button", { name: "Refresh status" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Assignment schedule" })).not.toBeInTheDocument();
    },
  );

  it.each([true, false])("preserves expired assignment metadata with timing available: %s", async (hasTiming) => {
    const metadata = { id: 16, assessment_title: "Grade 9 Science – Matter and Its Properties",
      available_from: "2026-10-01T08:00:00Z", due_at: "2026-10-02T08:00:00Z" };
    mocks.loadAssignments.mockResolvedValueOnce({ ok: true, status: 200, data: [
      { ...metadata, id: 15, assessment_title: "Another assessment" }, metadata,
    ] });
    mocks.loadTiming.mockResolvedValueOnce(hasTiming ? { ok: true, status: 200, data: {
      status: "EXPIRED", availability_code: "assignment.deadline_passed",
      available_from: metadata.available_from, due_at: metadata.due_at,
      started_at: null, expires_at: null, effective_cutoff: metadata.due_at, server_now: "2026-10-03T08:00:00Z",
    } } : { ok: false, status: 404 });
    mocks.loadDetail.mockResolvedValueOnce({ ok: false, status: 403,
      error: { code: "assignment.deadline_passed", detail: "Deadline passed." } });
    const view = render(<StudentAssignmentDetailPage assignmentId="16" />);
    expect(await screen.findByRole("heading", { name: "Deadline passed" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: metadata.assessment_title })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Assignment schedule" })).toBeInTheDocument();
    expect(screen.getByText("Refreshing checks availability. The deadline still applies.")).toBeInTheDocument();
    const times = Array.from(view.container.querySelectorAll("[aria-label=\"Assignment schedule\"] time")).map((time) => time.getAttribute("datetime"));
    expect(times).toContain(metadata.available_from);
    expect(times).toContain(metadata.due_at);
    expect(screen.queryByText("Another assessment")).not.toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start assessment" })).not.toBeInTheDocument();
    expect(mocks.startAssessment).not.toHaveBeenCalled();
    expect(mocks.finalizeExpired).not.toHaveBeenCalled();
  });

  it("keeps an unrelated 403 on the generic authorization path", async () => {
    mocks.loadTiming.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: { code: "permission.denied", detail: "Private backend policy." },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Assessment unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Your account does not have permission to access this assessment."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Private backend policy.")).not.toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to assigned assessments" })).toHaveClass("border-input");
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
  });

  it("does not treat a scheduling code on the wrong HTTP status as scheduling denial", async () => {
    mocks.loadTiming.mockResolvedValueOnce({
      ok: false,
      status: 400,
      error: {
        code: "assignment.not_open",
        detail: "This assessment is not available yet.",
      },
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Assessment unavailable" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("We could not load this assessment. Please try again."),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Not available yet" }),
    ).not.toBeInTheDocument();
  });

  it.each([
    [401, "Your session has expired. Sign in again."],
    [
      503,
      "SkillTrack is temporarily unavailable. Please try again.",
    ],
    [502, "We could not load this assessment. Please try again."],
  ])("preserves safe detail failure handling for HTTP %s", async (status, message) => {
    mocks.loadTiming.mockResolvedValueOnce({ ok: false, status, error: null });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
  });

  it("preserves generic network failure handling", async () => {
    mocks.loadTiming.mockRejectedValueOnce(new Error("Private network detail"));

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByText("We could not load this assessment. Please try again."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Private network detail")).not.toBeInTheDocument();
  });

  it("preserves loading feedback while parallel requests are pending", () => {
    mocks.loadTiming.mockReturnValueOnce(new Promise(() => undefined));
    mocks.loadResult.mockReturnValueOnce(new Promise(() => undefined));

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment.");
  });

  it("can retry successfully after the assignment opens", async () => {
    mocks.loadTiming
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: "NOT_STARTED",
          availability_code: "assignment.not_open",
          available_from: null,
          due_at: null,
          started_at: null,
          expires_at: null,
          effective_cutoff: null,
          server_now: "2026-10-01T08:00:00Z",
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        data: {
          status: "UNTIMED",
          availability_code: null,
          available_from: null,
          due_at: null,
          started_at: null,
          expires_at: null,
          effective_cutoff: null,
          server_now: "2026-10-01T08:00:00Z",
        },
      });
    mocks.loadDetail.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: detail("PUBLISHED"),
    });

    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(
      await screen.findByRole("heading", { name: "Not available yet" }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh status" }));

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment.");
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(mocks.loadTiming).toHaveBeenCalledTimes(2);
    expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
    expect(mocks.loadResult).toHaveBeenCalledTimes(2);
  });
});
