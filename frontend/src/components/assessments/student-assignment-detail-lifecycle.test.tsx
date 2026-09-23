import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadDetail: vi.fn(),
  loadResult: vi.fn(),
}));

vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssignedAssessmentDetail: (...args: unknown[]) => mocks.loadDetail(...args),
    loadAssignedAssessmentResult: (...args: unknown[]) => mocks.loadResult(...args),
  };
});
vi.mock("@/components/assessments/student-assessment-take-form", () => ({
  StudentAssessmentTakeForm: () => <div>Take form rendered</div>,
}));
vi.mock("@/components/assessments/student-assessment-result", () => ({
  StudentAssessmentResult: () => <div>Result rendered</div>,
}));
vi.mock("@/components/assessments/student-recommendation-panel", () => ({
  StudentRecommendationPanel: () => <div>Recommendation rendered</div>,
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

beforeEach(() => {
  mocks.loadDetail.mockReset();
  mocks.loadResult.mockReset();
  mocks.loadResult.mockResolvedValue({
    ok: false,
    status: 404,
    error: {
      code: "submission.not_found",
      detail: "This assessment has not been submitted yet.",
    },
  });
});

describe("StudentAssignmentDetailPage lifecycle gate", () => {
  it("renders the take form only while the assessment is published", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("PUBLISHED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);
    expect(await screen.findByText("Take form rendered")).toBeInTheDocument();
  });

  it("shows a stable closed state without take form or retry", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("CLOSED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment closed" })).toBeInTheDocument();
    expect(screen.getByText(/can no longer be started or submitted/i)).toBeInTheDocument();
    expect(screen.getByText(/closed and no longer accepts submissions/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /try again/i })).not.toBeInTheDocument();
  });

  it("keeps an existing result visible even after close", async () => {
    mocks.loadResult.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: {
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
      },
    });
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("CLOSED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByText("Result rendered")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Assessment closed" })).not.toBeInTheDocument();
  });

  it("shows a safe archived state for an unsubmitted direct detail URL", async () => {
    mocks.loadDetail.mockResolvedValueOnce({ ok: true, status: 200, data: detail("ARCHIVED") });
    render(<StudentAssignmentDetailPage assignmentId="4" />);

    expect(await screen.findByRole("heading", { name: "Assessment archived" })).toBeInTheDocument();
    expect(screen.getByText(/archived and can no longer be started or submitted/i)).toBeInTheDocument();
    expect(screen.queryByText("Take form rendered")).not.toBeInTheDocument();
    screen
      .getAllByRole("link", { name: /back to assigned assessments/i })
      .forEach((link) => expect(link).toHaveAttribute("href", "/workspace/assigned"));
  });
});
