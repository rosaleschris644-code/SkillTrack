import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StudentAssessmentResult } from "@/components/assessments/student-assessment-result";
import { TeacherResultDetailView } from "@/components/assessments/teacher-result-detail-view";
import { TeacherResultList } from "@/components/assessments/teacher-result-list";

const score = {
  earned_points: 2,
  total_points: 3,
  percentage: 67,
};

const skillBreakdown = [
  {
    skill_id: 8,
    skill_name: "Evidence",
    earned: 2,
    possible: 3,
    percentage: 67,
    level: "Developing" as const,
  },
];

describe("assessment result presentation", () => {
  it("presents a student score, percentage, and existing skill breakdown clearly", () => {
    render(
      <StudentAssessmentResult
        result={{
          id: 4,
          assignment_id: 5,
          assessment_id: 6,
          assessment_title: "Science quiz",
          status: "SCORED",
          submitted_at: "2026-01-01T00:00:00Z",
          ...score,
          skill_breakdown: skillBreakdown,
        }}
      />,
    );

    expect(screen.getByText("Score")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("Percentage")).toBeInTheDocument();
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("Evidence")).toBeInTheDocument();
  });

  it("keeps teacher results readable with the assessment title and score", () => {
    render(
      <TeacherResultDetailView
        result={{
          id: 4,
          assignment_id: 5,
          assessment_id: 6,
          assessment_title: "Science quiz",
          student_id: 7,
          student_username: "student-one",
          student_first_name: "Student",
          student_last_name: "One",
          status: "SCORED",
          submitted_at: "2026-01-01T00:00:00Z",
          ...score,
          skill_breakdown: skillBreakdown,
        }}
      />,
    );

    expect(screen.getByText("Science quiz")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("Evidence")).toBeInTheDocument();
  });

  it("uses clear score and percentage wording in the teacher result list", () => {
    render(
      <TeacherResultList
        assessmentId={6}
        results={[
          {
            assignment_id: 5,
            submission_id: 4,
            assessment_id: 6,
            assessment_title: "Science quiz",
            student_id: 7,
            student_username: "student-one",
            student_first_name: "Student",
            student_last_name: "One",
            status: "SCORED",
            submitted_at: "2026-01-01T00:00:00Z",
            ...score,
          },
        ]}
      />,
    );

    expect(screen.getByText("Score 2 / 3")).toBeInTheDocument();
    expect(screen.getByText("Percentage 67%")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /View result.*Student One/i }),
    ).toBeInTheDocument();
  });
});
