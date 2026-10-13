import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TeacherScoreDistribution } from "@/components/assessments/teacher-score-distribution";
import type { TeacherResultListItem } from "@/lib/assessments/types";

function result(
  assignmentId: number,
  percentage: number | null,
  overrides: Partial<TeacherResultListItem> = {},
): TeacherResultListItem {
  return {
    assignment_id: assignmentId,
    submission_id: assignmentId + 100,
    assessment_id: 9,
    assessment_title: "Assessment",
    student_id: assignmentId + 200,
    student_username: `student-${assignmentId}`,
    student_first_name: "Student",
    student_last_name: String(assignmentId),
    status: "SCORED",
    submitted_at: "2026-10-01T09:00:00Z",
    earned_points: 1,
    total_points: 1,
    percentage,
    attempt_number: 1,
    is_official: true,
    grading_pending: false,
    ...overrides,
  };
}

describe("TeacherScoreDistribution", () => {
  it("shows an accurate empty state and zero for each range when no results exist", () => {
    render(<TeacherScoreDistribution results={[]} />);

    expect(screen.getByText("0 results")).toBeInTheDocument();
    expect(
      screen.getByText("No official scored results are available for this distribution yet."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "0–19%0", "20–39%0", "40–59%0", "60–79%0", "80–100%0",
    ]);
  });

  it("excludes pending, nonofficial, null, noninteger, and out-of-range scores", () => {
    render(
      <TeacherScoreDistribution
        results={[
          result(1, 45, { grading_pending: true }),
          result(2, 55, { is_official: false }),
          result(3, null),
          result(4, Number.NaN),
          result(5, 101),
          result(6, -1),
          result(7, 50.5),
        ]}
      />,
    );

    expect(screen.getByText("0 results")).toBeInTheDocument();
    expect(screen.getByText(/No official scored results/)).toBeInTheDocument();
  });

  it("counts every score boundary in the correct labeled range", () => {
    const scores = [0, 19, 20, 39, 40, 59, 60, 79, 80, 100];
    render(
      <TeacherScoreDistribution
        results={scores.map((score, index) => result(index + 1, score))}
      />,
    );

    expect(screen.getByText("10 results")).toBeInTheDocument();
    const ranges = screen.getAllByRole("listitem");
    expect(ranges.map((item) => item.textContent)).toEqual([
      "0–19%2", "20–39%2", "40–59%2", "60–79%2", "80–100%2",
    ]);
    expect(screen.getByRole("region", { name: "Official score distribution" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Official results by score range" })).toBeInTheDocument();
    expect(screen.getByText(/not a class-wide mastery measure/)).toBeInTheDocument();
  });

  it("counts at most one eligible official result per assignment", () => {
    render(
      <TeacherScoreDistribution
        results={[
          result(1, 85),
          result(1, 35, { submission_id: 202, attempt_number: 2 }),
          result(2, 65),
          result(3, 95, { is_official: false }),
        ]}
      />,
    );

    expect(screen.getByText("2 results")).toBeInTheDocument();
    const rows = screen.getAllByRole("listitem");
    expect(rows.map((row) => within(row).getByText(/\d$/).textContent)).toEqual([
      "0", "0", "0", "1", "1",
    ]);
  });
});
