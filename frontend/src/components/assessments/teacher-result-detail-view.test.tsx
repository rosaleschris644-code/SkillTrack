import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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
  it("opens rubric scores, the response and feedback without adding grading controls", async () => {
    render(<TeacherResultDetailView result={result} />);
    expect(screen.getByRole("heading", { name: "Reviewed essay grading" })).toBeInTheDocument();
    const disclosure = screen.getByText("View 1 reviewed essay");
    expect(disclosure.closest("details")).not.toHaveAttribute("open");
    const user = userEvent.setup();
    await user.tab();
    expect(disclosure).toHaveFocus();
    await user.click(disclosure);
    expect(disclosure.closest("details")).toHaveAttribute("open");
    expect(screen.getByRole("heading", { name: "Explain the water cycle." })).toBeVisible();
    expect(screen.getByText("Water evaporates and condenses.")).toBeInTheDocument();
    expect(screen.getByText("Score 3 / 5")).toBeInTheDocument();
    expect(screen.getByText("Accuracy")).toBeInTheDocument();
    expect(screen.getByText("Accuracy").closest("[data-criterion-id]")).toHaveAttribute("data-criterion-id", "91");
    expect(screen.getByText("Clarity")).toBeInTheDocument();
    expect(screen.getByText("2 / 3")).toBeInTheDocument();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("Add more detail.")).toBeInTheDocument();
    expect(screen.getByText(/Finalized, read-only/)).toBeVisible();
    expect(screen.queryByRole("button", { name: /grade|save|confirm|regrade/i })).not.toBeInTheDocument();
  });

  it("keeps ordinary results free of essay-only sections", () => {
    render(<TeacherResultDetailView result={{ ...result, graded_essays: [] }} />);
    expect(screen.queryByRole("heading", { name: "Reviewed essay grading" })).not.toBeInTheDocument();
  });

  it("uses the snapshot score and displays legitimate zero separately from an unavailable percentage", () => {
    const { rerender } = render(<TeacherResultDetailView result={{
      ...result, earned_points: 8, total_points: 8, percentage: 100,
    }} />);
    expect(screen.getByText("8 / 8")).toBeVisible();
    expect(screen.getByText("100%")).toBeVisible();
    expect(screen.getByText("Attempt 1")).toBeVisible();
    expect(screen.getByText("Submission #88")).toBeVisible();
    expect(screen.getByText("Official result")).toBeVisible();
    rerender(<TeacherResultDetailView result={{ ...result, earned_points: 0, percentage: 0, is_official: false }} />);
    expect(screen.getByText("0 / 5")).toBeVisible();
    expect(screen.getByText("0%")).toBeVisible();
    expect(screen.queryByText("Official result")).not.toBeInTheDocument();
    rerender(<TeacherResultDetailView result={{ ...result, percentage: null }} />);
    expect(screen.getByText("Unavailable")).toBeVisible();
    expect(screen.queryByText(/(?:null|NaN|^0)%/)).not.toBeInTheDocument();
  });

  it("uses saved skill evidence and labels without interpreting invalid percentages as zero", () => {
    const longName = "Multistep".repeat(20);
    const { rerender } = render(<TeacherResultDetailView result={{
      ...result, skill_breakdown: [
        { skill_id: 1, skill_name: longName, earned: 0, possible: 12345, percentage: 0, level: "Needs Improvement" },
        { skill_id: 2, skill_name: "Full skill", earned: 17, possible: 17, percentage: 100, level: "Proficient" },
        { skill_id: 3, skill_name: "Invalid evidence", earned: 1, possible: 2, percentage: Number.NaN, level: "Developing" },
      ],
    }} />);
    const rows = within(screen.getByRole("region", { name: "Skill breakdown" })).getAllByRole("listitem");
    expect(within(rows[0]).getByRole("heading", { name: longName })).toBeVisible();
    expect(rows[0]).toHaveTextContent("Needs Improvement");
    expect(rows[0]).toHaveTextContent("0 of 12345 points (0%)");
    expect(rows[0].querySelector("[style]")).toHaveStyle({ width: "0%" });
    expect(rows[1]).toHaveTextContent("Proficient");
    expect(rows[1].querySelector("[style]")).toHaveStyle({ width: "100%" });
    expect(rows[2]).toHaveTextContent("percentage unavailable");
    expect(rows[2].querySelector("[style]")).toBeNull();
    rerender(<TeacherResultDetailView result={result} />);
    expect(screen.getByText("No skill evidence is available for this result.")).toBeVisible();
    expect(screen.queryByText("How skill levels are assigned")).not.toBeInTheDocument();
  });

  it("retains finalized essay evidence while other answers are pending and omits provisional performance", async () => {
    render(<TeacherResultDetailView result={{
      ...result, status: "SUBMITTED", grading_pending: true, percentage: null,
      attempt_number: 2, is_official: false, student_first_name: "", student_last_name: "",
    }} />);
    expect(screen.getByRole("heading", { name: "learner" })).toBeVisible();
    expect(screen.getByText("Attempt 2")).toBeVisible();
    expect(screen.getByText("Awaiting teacher review")).toBeVisible();
    expect(screen.queryByText("Percentage")).not.toBeInTheDocument();
    expect(screen.queryByText("3 / 5")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skill breakdown" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("View 1 reviewed essay"));
    expect(screen.getByText("Add more detail.")).toBeVisible();
  });
});
