import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadManagedAssessments: vi.fn(),
  loadTeacherResults: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadManagedAssessments: (...args: unknown[]) => mocks.loadManagedAssessments(...args),
    loadTeacherResults: (...args: unknown[]) => mocks.loadTeacherResults(...args),
  };
});
vi.mock("@/components/assessments/teacher-result-list", () => ({
  TeacherResultList: () => <section aria-label="Submitted results">Results rendered</section>,
}));
vi.mock("@/components/assessments/teacher-review-queue", () => ({
  TeacherReviewQueue: ({ assessmentId, onExit }: { assessmentId: number; onExit: () => void }) => (
    <div>Queue for {assessmentId}<button onClick={onExit}>Back to results</button></div>
  ),
}));

import { AssessmentResultsListPage } from "@/components/assessments/assessment-results-list-page";

beforeEach(() => {
  mocks.loadManagedAssessments.mockReset();
  mocks.loadTeacherResults.mockReset();
});

describe("AssessmentResultsListPage lifecycle metadata", () => {
  it("renders the score distribution with the existing submitted results", async () => {
    mocks.loadTeacherResults.mockResolvedValue({ ok: true, status: 200, data: [
      {
        assignment_id: 20,
        submission_id: 30,
        assessment_id: 9,
        assessment_title: "Assessment",
        student_id: 40,
        student_username: "student-one",
        student_first_name: "Student",
        student_last_name: "One",
        status: "SCORED",
        submitted_at: "2026-10-01T09:00:00Z",
        earned_points: 4,
        total_points: 5,
        percentage: 80,
        attempt_number: 1,
        is_official: true,
        grading_pending: false,
      },
    ] });
    mocks.loadManagedAssessments.mockResolvedValue({ ok: true, status: 200, data: [] });

    const { container } = render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByRole("heading", { name: "Official score distribution" })).toBeInTheDocument();
    expect(screen.getByText("1 result")).toBeInTheDocument();
    expect(screen.getByText("Results rendered")).toBeInTheDocument();

    const distribution = container.querySelector("#teacher-score-distribution-heading")!;
    const results = screen.getByRole("region", { name: "Submitted results" });
    expect(Boolean(distribution.compareDocumentPosition(results) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });

  it("offers the queue only for pending submissions and refreshes results on return", async () => {
    const user = userEvent.setup();
    mocks.loadTeacherResults.mockResolvedValue({ ok: true, status: 200, data: [
      { submission_id: 1, grading_pending: true },
      { submission_id: 2, grading_pending: true },
      { submission_id: 3, grading_pending: false },
    ] });
    mocks.loadManagedAssessments.mockResolvedValue({ ok: true, data: [] });
    render(<AssessmentResultsListPage assessmentId="9" />);
    await user.click(await screen.findByRole("button", { name: "Review queue (2)" }));
    expect(screen.getByText("Queue for 9")).toBeInTheDocument();
    expect(screen.queryByText("Results rendered")).not.toBeInTheDocument();
    mocks.loadTeacherResults.mockResolvedValue({ ok: true, status: 200, data: [] });
    await user.click(screen.getByRole("button", { name: "Back to results" }));
    expect(await screen.findByText("Results rendered")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Review queue/ })).not.toBeInTheDocument();
    expect(mocks.loadTeacherResults).toHaveBeenCalledTimes(2);
  });
  it("returns unavailable results to the Assessment management hub", () => {
    render(<AssessmentResultsListPage assessmentId="" />);

    expect(
      screen.getAllByRole("link", { name: "Back to assessments" })[0],
    ).toHaveAttribute("href", "/workspace/assessments");
    expect(
      screen.queryByRole("link", { name: "Back to assignable assessments" }),
    ).not.toBeInTheDocument();
  });

  it.each(["CLOSED", "ARCHIVED"] as const)("uses the real %s assessment title", async (status) => {
    mocks.loadTeacherResults.mockResolvedValueOnce({ ok: true, status: 200, data: [] });
    mocks.loadManagedAssessments.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: [{ id: 9, title: "Historical science quiz", subject: "Science", grade_level: "Grade 8", status, duration_minutes: null, question_count: 1, total_points: 1, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-02T00:00:00Z" }],
    });
    render(<AssessmentResultsListPage assessmentId="9" />);
    expect(await screen.findByRole("heading", { name: "Historical science quiz" })).toBeInTheDocument();
    expect(screen.queryByText("Assessment #9 results")).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Back to assessments" }),
    ).toHaveAttribute("href", "/workspace/assessments");
  });
});
