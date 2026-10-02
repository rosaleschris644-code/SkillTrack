import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StudentSubmissionResponse } from "@/lib/assessments/types";

const mocks = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  loadResult: vi.fn(),
  loadTiming: vi.fn(),
  loadAssignments: vi.fn(),
  recommendationPanelRendered: vi.fn(),
  startAssessment: vi.fn(),
  submitAssessment: vi.fn(),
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
  };
});
vi.mock("@/components/assessments/student-assessment-take-form", () => ({
  StudentAssessmentTakeForm: ({ onSubmitted, onResultWithheld, onTimerGate }: { onSubmitted?: (result: StudentSubmissionResponse) => void; onResultWithheld?: () => void; onTimerGate?: (code: "assignment.expired") => void }) => <div>Take form rendered<label>Local answer<input /></label><button type="button" onClick={() => onSubmitted?.({ assignment_id: 4, submitted_at: "2026-10-02T10:00:00Z", result_available: false })}>Report withheld receipt</button><button type="button" onClick={onResultWithheld}>Report already-submitted recovery</button><button type="button" onClick={() => onTimerGate?.("assignment.expired")}>Report expired timer gate</button></div>,
}));
vi.mock("@/components/assessments/student-assessment-result", () => ({
  StudentAssessmentResult: () => <div>Result rendered</div>,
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

const scoredResult = {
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
    expect(screen.getByText(/your result is not available yet/i)).toBeInTheDocument();
    expect(screen.queryByText("Result rendered")).not.toBeInTheDocument();
    expect(screen.queryByText("Recommendation rendered")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /back to assigned assessments/i })).toHaveLength(2);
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

  it("keeps timed questions behind an explicit Start action and uses its authoritative result", async () => {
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
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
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

  it("renders a non-retryable hard-stop state for an authoritative expired timing state", async () => {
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

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Time has ended");
    expect(alert).toHaveTextContent("This assessment can no longer be edited or submitted.");
    expect(alert).toHaveTextContent("answers that were successfully saved before time ended");
    expect(alert).toHaveTextContent("No final submission or result was created automatically.");
    expect(screen.getByText("The time limit has ended. This assessment can no longer be edited or submitted.")).toBeInTheDocument();
    expect(screen.queryByText("Complete the assessment your teacher assigned to you.")).not.toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start assessment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    const assignmentLinks = screen.getAllByRole("link", { name: "Back to assigned assessments" });
    expect(assignmentLinks.at(-1)).toHaveAttribute("href", "/workspace/assigned");
    expect(mocks.loadDetail).not.toHaveBeenCalled();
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
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(mocks.submitAssessment).not.toHaveBeenCalled();
  });

  it("uses the same hard-stop state when the take form reports an authoritative expiry", async () => {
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

    expect(await screen.findByRole("heading", { name: "Time has ended" })).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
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

  it("moves an active tab to the expired state when focus revalidation says it expired", async () => {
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

    expect(await screen.findByRole("heading", { name: "Time has ended" })).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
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
    expect(screen.getByText(/can no longer be started or submitted/i)).toBeInTheDocument();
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
    screen
      .getAllByRole("link", { name: /back to assigned assessments/i })
      .forEach((link) => expect(link).toHaveAttribute("href", "/workspace/assigned"));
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
        screen.getByRole("button", { name: "Try again" }),
      ).toBeInTheDocument();
    },
  );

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
      screen.getByText("Assigned assessments are available only to students."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Private backend policy.")).not.toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(screen.getByRole("status")).toHaveTextContent("Loading assessment.");
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
    expect(mocks.loadTiming).toHaveBeenCalledTimes(2);
    expect(mocks.loadDetail).toHaveBeenCalledTimes(1);
    expect(mocks.loadResult).toHaveBeenCalledTimes(2);
  });
});
