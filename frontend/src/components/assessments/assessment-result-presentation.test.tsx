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
          graded_essays: [],
        }}
      />,
    );

    expect(screen.getByText("Score")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("Percentage")).toBeInTheDocument();
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("Evidence")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Essay grading" })).not.toBeInTheDocument();
  });

  it("shows finalized Essay rubric points and Teacher feedback", () => {
    render(
      <StudentAssessmentResult
        result={{
          id: 4,
          assignment_id: 5,
          assessment_id: 6,
          assessment_title: "Writing assessment",
          status: "SCORED",
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 4,
          total_points: 5,
          percentage: 80,
          skill_breakdown: [],
          graded_essays: [
            {
              id: 20,
              question_id: 30,
              question_prompt: "Explain your conclusion.",
              question_points: 5,
              text_response: "My conclusion.",
              points_awarded: 4,
              teacher_feedback: "Strong reasoning. Add a final example.",
              reviewed_at: "2026-01-02T00:00:00Z",
              rubric_scores: [
                {
                  criterion_id: 40,
                  position: 1,
                  title: "Reasoning",
                  description: "Uses sound reasoning.",
                  max_points: 3,
                  points_awarded: 3,
                },
                {
                  criterion_id: 41,
                  position: 2,
                  title: "Evidence",
                  description: "Supports the conclusion.",
                  max_points: 2,
                  points_awarded: 1,
                },
              ],
            },
          ],
        }}
      />,
    );

    expect(screen.getByRole("heading", { name: "Essay grading" })).toBeInTheDocument();
    expect(screen.getByText("Explain your conclusion.")).toBeInTheDocument();
    expect(screen.getByText("Score 4 / 5")).toBeInTheDocument();
    expect(screen.getByText("Reasoning")).toBeInTheDocument();
    expect(screen.getByText("3 / 3")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Teacher feedback" })).toBeInTheDocument();
    expect(screen.getByText("Strong reasoning. Add a final example.")).toBeInTheDocument();
    expect(screen.queryByText("My conclusion.")).not.toBeInTheDocument();
  });

  it("handles finalized Essay grading without written feedback", () => {
    render(
      <StudentAssessmentResult
        result={{
          id: 4,
          assignment_id: 5,
          assessment_id: 6,
          assessment_title: "Writing assessment",
          status: "SCORED",
          submitted_at: "2026-01-01T00:00:00Z",
          earned_points: 5,
          total_points: 5,
          percentage: 100,
          skill_breakdown: [],
          graded_essays: [
            {
              id: 20,
              question_id: 30,
              question_prompt: "Explain your conclusion.",
              question_points: 5,
              text_response: "My conclusion.",
              points_awarded: 5,
              teacher_feedback: "",
              reviewed_at: "2026-01-02T00:00:00Z",
              rubric_scores: [
                {
                  criterion_id: 40,
                  position: 1,
                  title: "Reasoning",
                  description: "Uses sound reasoning.",
                  max_points: 5,
                  points_awarded: 5,
                },
              ],
            },
          ],
        }}
      />,
    );

    expect(screen.getByText("No written feedback was provided.")).toBeInTheDocument();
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
          attempt_number: 1,
          is_official: true,
          grading_pending: false,
          pending_answers: [],
          graded_essays: [],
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
            attempt_number: 1,
            is_official: true,
            grading_pending: false,
          },
          {
            assignment_id: 5,
            submission_id: 9,
            assessment_id: 6,
            assessment_title: "Science quiz",
            student_id: 7,
            student_username: "student-one",
            student_first_name: "Student",
            student_last_name: "One",
            status: "SCORED",
            submitted_at: "2026-01-02T00:00:00Z",
            ...score,
            attempt_number: 2,
            is_official: false,
            grading_pending: false,
          },
        ]}
      />,
    );

    expect(screen.getAllByText("Score 2 / 3")).toHaveLength(2);
    expect(screen.getAllByText("Percentage 67%")).toHaveLength(2);
    expect(screen.getByText("Attempt 1")).toBeInTheDocument();
    expect(screen.getByText("Official result")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View Attempt 1 result for Student One" }),
    ).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/6/results/5?submissionId=4",
    );
    expect(
      screen.getByRole("link", { name: "View Attempt 2 result for Student One" }),
    ).toHaveAttribute(
      "href",
      "/workspace/assessments/assign/6/results/5?submissionId=9",
    );
  });
});
