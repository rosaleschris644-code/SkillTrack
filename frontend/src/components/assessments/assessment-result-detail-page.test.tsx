import { act, render as renderWithoutAuth, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement, ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthContext, type AuthContextValue } from "@/components/auth/auth-provider";
import type { TeacherResultDetail } from "@/lib/assessments/types";
import { MOCK_USERS, renderWithAuth } from "@/test/test-utils";

const mocks = vi.hoisted(() => ({
  loadAssessment: vi.fn(),
  loadTeacherResultDetail: vi.fn(),
  loadTeacherSubmissionResultDetail: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssessment: (...args: unknown[]) => mocks.loadAssessment(...args),
    loadTeacherResultDetail: (...args: unknown[]) =>
      mocks.loadTeacherResultDetail(...args),
    loadTeacherSubmissionResultDetail: (...args: unknown[]) =>
      mocks.loadTeacherSubmissionResultDetail(...args),
  };
});

vi.mock("@/components/assessments/teacher-result-detail-view", () => ({
  TeacherResultDetailView: ({ result, beforeEvidence }: {
    result: { id: number; student_first_name: string };
    beforeEvidence?: ReactNode;
  }) => (
    <><p>Result {result.id}</p><p>{result.student_first_name}</p>{beforeEvidence}</>
  ),
}));

vi.mock("@/components/assessments/assessment-integrity", () => ({
  TeacherIntegrityPanel: ({ submissionId }: { submissionId: number }) => <p>Integrity for {submissionId}</p>,
}));

vi.mock("@/components/assessments/teacher-recommendation-panel", () => ({
  TeacherRecommendationPanel: ({
    result,
    mutationsAllowed,
  }: {
    result: TeacherResultDetail;
    mutationsAllowed: boolean;
  }) => (
    <section data-testid="recommendation-panel">
      <p>assignment={result.assignment_id}; submission={result.id}</p>
      {mutationsAllowed ? <button type="button">
        Approve recommendation for submission {result.id}
      </button> : null}
    </section>
  ),
}));

vi.mock("@/components/assessments/teacher-pending-grading-panel", () => ({
  TeacherPendingGradingPanel: ({
    result,
    onResultChange,
  }: {
    result: TeacherResultDetail;
    onResultChange: (result: TeacherResultDetail) => void;
  }) => (
    <section data-testid="pending-grading-panel">
      Pending grading for {result.id}
      <button
        type="button"
        onClick={() => onResultChange({ ...result, status: "SCORED", grading_pending: false })}
      >
        Finish grading
      </button>
    </section>
  ),
}));

import { AssessmentResultDetailPage } from "@/components/assessments/assessment-result-detail-page";

function render(ui: ReactElement) {
  return renderWithAuth(ui, { user: MOCK_USERS.TEACHER });
}

const result = {
  id: 88,
  assignment_id: 42,
  assessment_id: 7,
  assessment_title: "Fractions",
  student_id: 3,
  student_username: "student-one",
  student_first_name: "Student",
  student_last_name: "One",
  status: "SCORED" as const,
  submitted_at: "2026-10-04T08:00:00Z",
  earned_points: 8,
  total_points: 10,
  percentage: 80,
  skill_breakdown: [],
  attempt_number: 1 as const,
  is_official: true,
  grading_pending: false,
  pending_answers: [],
  graded_essays: [],
};

function ResultRouteSelection({ submissionId }: { submissionId: string }) {
  return (
    <AssessmentResultDetailPage
      key={`7-42-${submissionId}`}
      assessmentId="7"
      assignmentId="42"
      submissionId={submissionId}
    />
  );
}

beforeEach(() => {
  mocks.loadAssessment.mockReset();
  mocks.loadAssessment.mockResolvedValue({ ok: true, status: 200, data: { id: 7, status: "PUBLISHED" } });
  mocks.loadTeacherResultDetail.mockReset();
  mocks.loadTeacherSubmissionResultDetail.mockReset();
  mocks.loadTeacherResultDetail.mockResolvedValue({ ok: true, status: 200, data: result });
  mocks.loadTeacherSubmissionResultDetail.mockResolvedValue({
    ok: true,
    status: 200,
    data: { ...result, id: 99, attempt_number: 2, is_official: false },
  });
});

describe("AssessmentResultDetailPage result identity", () => {
  it("resolves a legacy result on the assignment path and binds recommendations to its accepted attempt", async () => {
    render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" />);

    expect(await screen.findByText("Result 88")).toBeInTheDocument();
    expect(mocks.loadTeacherResultDetail).toHaveBeenCalledWith(
      7,
      42,
      expect.any(AbortSignal),
    );
    expect(mocks.loadTeacherSubmissionResultDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("recommendation-panel")).toHaveTextContent(
      "assignment=42; submission=88",
    );
    expect(
      screen.getByRole("button", {
        name: "Approve recommendation for submission 88",
      }),
    ).toBeInTheDocument();
  });

  it("uses a separate submissionId query value for an exact attempt", async () => {
    render(
      <AssessmentResultDetailPage
        assessmentId="7"
        assignmentId="42"
        submissionId="99"
      />,
    );

    expect(await screen.findByText("Result 99")).toBeInTheDocument();
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledWith(
      7,
      99,
      expect.any(AbortSignal),
    );
    expect(mocks.loadTeacherResultDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("recommendation-panel")).toHaveTextContent(
      "assignment=42; submission=99",
    );
    expect(
      screen.getByRole("button", {
        name: "Approve recommendation for submission 99",
      }),
    ).toBeInTheDocument();
  });

  it("does not retain a previous attempt or recommendation controls while a query-only selection loads", async () => {
    const attemptOne = {
      ...result,
      id: 99,
      attempt_number: 1 as const,
      is_official: true,
    };
    const attemptTwo = {
      ...result,
      id: 100,
      attempt_number: 2 as const,
      is_official: false,
    };
    let resolveAttemptTwo: (value: unknown) => void;
    const pendingAttemptTwo = new Promise((resolve) => {
      resolveAttemptTwo = resolve;
    });
    mocks.loadTeacherSubmissionResultDetail
      .mockResolvedValueOnce({ ok: true, status: 200, data: attemptOne })
      .mockReturnValueOnce(pendingAttemptTwo);

    const view = render(<ResultRouteSelection submissionId="99" />);
    expect(await screen.findByText("Result 99")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Approve recommendation for submission 99",
      }),
    ).toBeInTheDocument();

    view.rerender(<ResultRouteSelection submissionId="100" />);

    expect(screen.queryByText("Result 99")).not.toBeInTheDocument();
    expect(screen.queryByTestId("recommendation-panel")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", {
        name: "Approve recommendation for submission 99",
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading result.");

    resolveAttemptTwo!({ ok: true, status: 200, data: attemptTwo });

    expect(await screen.findByText("Result 100")).toBeInTheDocument();
    expect(
      screen.getByRole("button", {
        name: "Approve recommendation for submission 100",
      }),
    ).toBeInTheDocument();
  });

  it("does not render a submission result under a different assignment path", async () => {
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { ...result, id: 99, assignment_id: 77 },
    });

    render(
      <AssessmentResultDetailPage
        assessmentId="7"
        assignmentId="42"
        submissionId="99"
      />,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Result unavailable");
    expect(screen.queryByText("Result 99")).not.toBeInTheDocument();
    expect(screen.queryByTestId("recommendation-panel")).not.toBeInTheDocument();
  });

  it.each([{ assessment_id: 8, id: 99 }, { assessment_id: 7, id: 100 }])(
    "rejects a response for a different assessment or attempt: %j",
    async (identity) => {
      mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce({
        ok: true, status: 200, data: { ...result, ...identity },
      });
      render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" submissionId="99" />);
      expect(await screen.findByRole("alert")).toHaveTextContent("Result unavailable");
      expect(screen.queryByTestId("recommendation-panel")).not.toBeInTheDocument();
    },
  );

  it("does not treat a legacy assignment id as another learner's submission id", async () => {
    render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" />);

    await waitFor(() => expect(mocks.loadTeacherResultDetail).toHaveBeenCalled());
    expect(mocks.loadTeacherSubmissionResultDetail).not.toHaveBeenCalled();
  });

  it("shows grading instead of recommendations until a pending result is finalized", async () => {
    mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
        ...result,
        id: 99,
        status: "SUBMITTED",
        percentage: null,
        is_official: false,
        grading_pending: true,
        pending_answers: [],
      },
    });

    const user = userEvent.setup();
    render(
      <AssessmentResultDetailPage
        assessmentId="7"
        assignmentId="42"
        submissionId="99"
      />,
    );

    expect(await screen.findByTestId("pending-grading-panel")).toHaveTextContent(
      "Pending grading for 99",
    );
    expect(screen.queryByTestId("recommendation-panel")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Finish grading" }));
    expect(screen.queryByTestId("pending-grading-panel")).not.toBeInTheDocument();
    expect(screen.getByTestId("recommendation-panel")).toBeInTheDocument();
  });

  it.each(["0", "-1", "not-a-number"])(
    "rejects an invalid submissionId %s without loading another result",
    (submissionId) => {
      render(
        <AssessmentResultDetailPage
          assessmentId="7"
          assignmentId="42"
          submissionId={submissionId}
        />,
      );

      expect(screen.getByRole("alert")).toHaveTextContent("Result unavailable");
      expect(mocks.loadTeacherResultDetail).not.toHaveBeenCalled();
      expect(mocks.loadTeacherSubmissionResultDetail).not.toHaveBeenCalled();
    },
  );

  it.each([
    ["07", "42", "/workspace/assessments/assign"],
    ["7", "9007199254740992", "/workspace/assessments/assign/7/results"],
  ])("keeps safe navigation for invalid path %s/%s", (assessmentId, assignmentId, href) => {
    render(<AssessmentResultDetailPage assessmentId={assessmentId} assignmentId={assignmentId} />);
    expect(screen.getByRole("heading", { level: 1, name: "Individual result" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Back to results" })).toHaveAttribute("href", href);
    expect(screen.getByRole("alert")).toHaveTextContent("This result link is invalid");
    expect(mocks.loadAssessment).not.toHaveBeenCalled();
    expect(mocks.loadTeacherResultDetail).not.toHaveBeenCalled();
  });

  it.each([
    [401, "session has expired"],
    [403, "This result is unavailable or you do not have access to it."],
    [404, "unavailable or you do not have access"],
    [502, "could not verify the result response"],
    [503, "temporarily unavailable"],
    [0, "could not load this result"],
  ])("keeps ancillary success from overriding primary failure %s", async (status, message) => {
    if (status === 0) mocks.loadTeacherSubmissionResultDetail.mockRejectedValueOnce(new Error("offline"));
    else mocks.loadTeacherSubmissionResultDetail.mockResolvedValueOnce({ ok: false, status });
    const user = userEvent.setup();
    render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" submissionId="99" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByText("Integrity for 99")).not.toBeInTheDocument();
    expect(screen.queryByTestId("recommendation-panel")).not.toBeInTheDocument();
    if (status === 0 || status === 502 || status === 503) {
      await user.click(screen.getByRole("button", { name: "Try again" }));
      expect(await screen.findByText("Integrity for 99")).toBeVisible();
    } else {
      expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    }
    expect(mocks.loadTeacherResultDetail).not.toHaveBeenCalled();
  });

  it("ignores superseded exact reads across A → B → A and a Teacher identity change", async () => {
    let finishA!: (value: unknown) => void;
    let finishB!: (value: unknown) => void;
    let finishNewTeacher!: (value: unknown) => void;
    mocks.loadTeacherSubmissionResultDetail
      .mockImplementationOnce(() => new Promise((resolve) => { finishA = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { finishB = resolve; }))
      .mockResolvedValueOnce({ ok: true, data: { ...result, id: 99, student_first_name: "Current learner" } })
      .mockImplementationOnce(() => new Promise((resolve) => { finishNewTeacher = resolve; }));
    const page = (submissionId: string, user: AuthContextValue["user"]) => (
      <AuthContext.Provider value={{
        status: user ? "authenticated" : "unauthenticated", user, isLoggingOut: false, sessionError: null,
        acceptUser: vi.fn(), reloadSession: vi.fn(), logout: vi.fn(),
      }}>
        <AssessmentResultDetailPage assessmentId="7" assignmentId="42" submissionId={submissionId} />
      </AuthContext.Provider>
    );
    const teacher = MOCK_USERS.TEACHER;
    const view = renderWithoutAuth(page("99", teacher));
    view.rerender(page("88", teacher));
    view.rerender(page("99", teacher));
    expect(await screen.findByText("Current learner")).toBeVisible();
    await act(() => {
      finishA({ ok: true, data: { ...result, id: 99, student_first_name: "Old learner" } });
      finishB({ ok: true, data: { ...result, student_first_name: "Another attempt" } });
    });
    expect(screen.queryByText("Old learner")).not.toBeInTheDocument();
    expect(screen.queryByText("Another attempt")).not.toBeInTheDocument();
    view.rerender(page("99", { ...teacher, id: 22 }));
    expect(screen.queryByText("Current learner")).not.toBeInTheDocument();
    expect(screen.queryByText("Integrity for 99")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading result");
    view.rerender(page("99", null));
    await act(() => finishNewTeacher({ ok: true, data: { ...result, id: 99 } }));
    expect(screen.queryByText("Result 99")).not.toBeInTheDocument();
    expect(mocks.loadTeacherSubmissionResultDetail).toHaveBeenCalledTimes(4);
  });
});
