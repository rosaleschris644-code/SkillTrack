import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("@/components/assessments/assessment-page-shell", () => ({
  AssessmentPageShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock("@/components/assessments/teacher-result-detail-view", () => ({
  TeacherResultDetailView: ({ result }: { result: { id: number } }) => (
    <p>Result {result.id}</p>
  ),
}));

vi.mock("@/components/assessments/teacher-recommendation-panel", () => ({
  TeacherRecommendationPanel: ({
    assignmentId,
    submissionId,
    mutationsAllowed,
  }: {
    assignmentId?: number;
    submissionId?: number;
    mutationsAllowed: boolean;
  }) => (
    <section data-testid="recommendation-panel">
      <p>assignment={assignmentId ?? "none"}; submission={submissionId ?? "none"}</p>
      {mutationsAllowed ? <button type="button">
        Approve recommendation for submission {submissionId ?? "official"}
      </button> : null}
    </section>
  ),
}));

vi.mock("@/components/assessments/teacher-pending-grading-panel", () => ({
  TeacherPendingGradingPanel: ({
    result,
    onResultChange,
  }: {
    result: { id: number; grading_pending: boolean };
    onResultChange: (result: { id: number; grading_pending: boolean }) => void;
  }) => (
    <section data-testid="pending-grading-panel">
      Pending grading for {result.id}
      <button
        type="button"
        onClick={() => onResultChange({ ...result, grading_pending: false })}
      >
        Finish grading
      </button>
    </section>
  ),
}));

import { AssessmentResultDetailPage } from "@/components/assessments/assessment-result-detail-page";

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
  it("keeps a legacy assignment URL on the official assignment-keyed path", async () => {
    render(<AssessmentResultDetailPage assessmentId="7" assignmentId="42" />);

    expect(await screen.findByText("Result 88")).toBeInTheDocument();
    expect(mocks.loadTeacherResultDetail).toHaveBeenCalledWith(
      7,
      42,
      expect.any(AbortSignal),
    );
    expect(mocks.loadTeacherSubmissionResultDetail).not.toHaveBeenCalled();
    expect(screen.getByTestId("recommendation-panel")).toHaveTextContent(
      "assignment=42; submission=none",
    );
    expect(
      screen.getByRole("button", {
        name: "Approve recommendation for submission official",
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
      "assignment=none; submission=99",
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
});
