import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadStudentPicker: vi.fn(),
  loadAssignableAssessments: vi.fn(),
  loadTeacherAssignments: vi.fn(),
}));

vi.mock("@/lib/accounts/client", () => ({
  loadStudentPicker: (...args: unknown[]) => mocks.loadStudentPicker(...args),
}));
vi.mock("@/lib/assessments/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/assessments/client")>();
  return {
    ...actual,
    loadAssignableAssessments: (...args: unknown[]) =>
      mocks.loadAssignableAssessments(...args),
    loadTeacherAssignments: (...args: unknown[]) =>
      mocks.loadTeacherAssignments(...args),
  };
});

import { AssessmentAssignmentDetailPage } from "@/components/assessments/assessment-assignment-detail-page";

const assignment = {
  id: 21,
  student_id: 31,
  student_username: "student-one",
  student_first_name: "Student",
  student_last_name: "One",
  assigned_at: "2026-09-21T00:00:00Z",
  is_submitted: false,
};

beforeEach(() => {
  Object.values(mocks).forEach((mock) => mock.mockReset());
  mocks.loadTeacherAssignments.mockResolvedValue({
    ok: true,
    status: 200,
    data: [assignment],
  });
  mocks.loadStudentPicker.mockResolvedValue({ ok: true, status: 200, data: [] });
});

describe("AssessmentAssignmentDetailPage lifecycle controls", () => {
  it("keeps Unassign available for a published assessment", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [
        {
          id: 7,
          title: "Published quiz",
          subject: "Science",
          assigned_student_count: 1,
        },
      ],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    expect(
      await screen.findByRole("button", { name: "Unassign Student One" }),
    ).toBeEnabled();
  });

  it("preserves closed assignments without exposing Unassign", async () => {
    mocks.loadAssignableAssessments.mockResolvedValue({
      ok: true,
      status: 200,
      data: [],
    });

    render(<AssessmentAssignmentDetailPage assessmentId="7" />);

    expect(await screen.findByText("Student One")).toBeInTheDocument();
    expect(
      screen.getByText(/assignment management is read-only for this assessment/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /unassign/i })).not.toBeInTheDocument();
    expect(
      screen.getByText(/preserved while assignment management is read-only/i),
    ).toBeInTheDocument();
  });
});
