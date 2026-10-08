import { render, screen } from "@testing-library/react";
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
  TeacherResultList: () => <div>Results rendered</div>,
}));

import { AssessmentResultsListPage } from "@/components/assessments/assessment-results-list-page";

beforeEach(() => {
  mocks.loadManagedAssessments.mockReset();
  mocks.loadTeacherResults.mockReset();
});

describe("AssessmentResultsListPage lifecycle metadata", () => {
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
