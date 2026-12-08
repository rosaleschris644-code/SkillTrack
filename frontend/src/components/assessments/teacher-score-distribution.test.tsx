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
    earned_points: Number.isInteger(percentage) && percentage !== null && percentage >= 0 ? percentage : 0,
    total_points: 100,
    percentage,
    attempt_number: 1,
    is_official: true,
    grading_pending: false,
    ...overrides,
  };
}

describe("TeacherScoreDistribution", () => {
  it("shows an accurate empty state without drawing an empty chart", () => {
    render(<TeacherScoreDistribution results={[]} />);

    expect(screen.getByText("0 results")).toBeInTheDocument();
    expect(
      screen.getByText("No official scored results are available for this distribution yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Official results by score range" })).not.toBeInTheDocument();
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
          result(8, 0, { total_points: 0 }),
          result(9, 100, { total_points: 5, earned_points: 6 }),
          result(10, 0, { status: "IN_PROGRESS" }),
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
    expect(screen.getByText(/including scores awaiting release/)).toBeInTheDocument();
  });

  it.each([1, 3])("distinguishes %i genuine zero scores from missing scores", (size) => {
    render(<TeacherScoreDistribution results={Array.from({ length: size }, (_, index) => result(index + 1, 0, {
      total_points: 6, status: "RESULT_PUBLISHED",
    }))} />);

    expect(screen.getByText(size + (size === 1 ? " result" : " results"))).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      "0–19%" + size, "20–39%0", "40–59%0", "60–79%0", "80–100%0",
    ]);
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
