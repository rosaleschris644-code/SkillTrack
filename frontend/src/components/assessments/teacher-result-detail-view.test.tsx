import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { TeacherResultDetailView } from "@/components/assessments/teacher-result-detail-view";
import type { TeacherResultDetail } from "@/lib/assessments/types";

const result: TeacherResultDetail = {
  id: 88,
  assignment_id: 42,
  assessment_id: 7,
  assessment_title: "Writing",
  student_id: 3,
  student_username: "learner",
  student_first_name: "Student",
  student_last_name: "One",
  status: "SCORED",
  submitted_at: "2026-10-10T08:00:00Z",
  earned_points: 3,
  total_points: 5,
  percentage: 60,
  skill_breakdown: [],
  attempt_number: 1,
  is_official: true,
  grading_pending: false,
  pending_answers: [],
  graded_essays: [{
    id: 31,
    question_id: 40,
    question_prompt: "Explain the water cycle.",
    question_points: 5,
    text_response: "Water evaporates and condenses.",
    points_awarded: 3,
    teacher_feedback: "Add more detail.",
    reviewed_at: "2026-10-10T10:00:00Z",
    rubric_scores: [
      { criterion_id: 91, position: 1, title: "Accuracy", description: "Correct science", max_points: 3, points_awarded: 2 },
      { criterion_id: 92, position: 2, title: "Clarity", description: "Clear writing", max_points: 2, points_awarded: 1 },
    ],
  }],
};

describe("TeacherResultDetailView finalized Essay readback", () => {
  it("shows criterion scores, response and feedback without grading controls", () => {
    render(<TeacherResultDetailView result={result} />);
    expect(screen.getByRole("heading", { name: "Reviewed essay grading" })).toBeInTheDocument();
    expect(screen.getByText("Explain the water cycle.")).toBeInTheDocument();
    expect(screen.getByText("Water evaporates and condenses.")).toBeInTheDocument();
    expect(screen.getByText("Score 3 / 5")).toBeInTheDocument();
    expect(screen.getByText("Accuracy")).toBeInTheDocument();
    expect(screen.getByText("Clarity")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("Add more detail.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /grade|save|confirm|regrade/i })).not.toBeInTheDocument();
  });

  it("keeps ordinary results free of essay-only sections", () => {
    render(<TeacherResultDetailView result={{ ...result, graded_essays: [] }} />);
    expect(screen.queryByRole("heading", { name: "Reviewed essay grading" })).not.toBeInTheDocument();
  });
});
