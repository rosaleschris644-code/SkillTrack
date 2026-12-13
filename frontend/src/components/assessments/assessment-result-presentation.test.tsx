import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { StudentAssessmentResult } from "@/components/assessments/student-assessment-result";
import { TeacherResultDetailView } from "@/components/assessments/teacher-result-detail-view";
import { TeacherResultList } from "@/components/assessments/teacher-result-list";
import type { SubmissionResult, TeacherResultDetail } from "@/lib/assessments/types";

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

function studentResult(): SubmissionResult {
  return { id: 4, assignment_id: 5, assessment_id: 6, assessment_title: "Science quiz", status: "SCORED",
    submitted_at: "2026-01-01T00:00:00Z", ...score, skill_breakdown: skillBreakdown, graded_essays: [] };
}

function teacherResult(): TeacherResultDetail {
  return { ...studentResult(), student_id: 7, student_username: "student-one", student_first_name: "Student", student_last_name: "One",
    attempt_number: 1, is_official: true, grading_pending: false, pending_answers: [] };
}

describe("assessment result presentation", () => {
  it("puts the Student guide in a keyboard-focusable disclosure without recalculating percentages or labels", async () => {
    const longName = "LongUnbrokenSkillName".repeat(20);
    render(<StudentAssessmentResult result={{ ...studentResult(), skill_breakdown: [
      { ...skillBreakdown[0], earned: 1, possible: 8, percentage: 12, level: "Needs Improvement" },
      { ...skillBreakdown[0], skill_id: 9, skill_name: longName, earned: 8, possible: 10, percentage: 80, level: "Developing" },
    ] }} />);
    const summary = screen.getByText("How skill levels are assigned");
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(details.previousElementSibling).toContainElement(screen.getByRole("rowheader", { name: longName }));
    summary.focus();
    expect(summary).toHaveFocus();
    await userEvent.setup().click(summary);
    expect(details).toHaveAttribute("open");
    expect(screen.getAllByRole("region", { name: "Skill level guide" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Skill level guide" })).toBeVisible();
    const table = screen.getByRole("table", { name: "Individual skill performance" });
    const header = within(table).getByRole("rowheader", { name: longName });
    const row = within(header.closest("tr")!);
    expect(header).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(row.getByText("8 / 10")).toBeInTheDocument();
    expect(row.getByText("80%")).toBeInTheDocument();
    // Deliberately preserve the supplied label rather than deriving it from 80%.
    expect(row.getByText("Developing")).toBeInTheDocument();
    const other = within(screen.getByRole("rowheader", { name: "Evidence" }).closest("tr")!);
    expect(other.getByText("1 / 8")).toBeInTheDocument();
    expect(other.getByText("12%")).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
  });

  it("omits the Student guide when no skill results exist", () => {
    render(<StudentAssessmentResult result={{ ...studentResult(), skill_breakdown: [] }} />);
    expect(screen.queryByRole("region", { name: "Skill level guide" })).not.toBeInTheDocument();
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Skill distribution" })).not.toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Individual skill performance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Back to assigned assessments" })).not.toBeInTheDocument();
  });

  it("keeps the Teacher guide in a default-collapsed native disclosure below finalized skills", async () => {
    const user = userEvent.setup();
    render(<TeacherResultDetailView result={teacherResult()} />);
    const summary = screen.getByText("How skill levels are assigned");
    const details = summary.closest("details")!;
    expect(summary.tagName).toBe("SUMMARY");
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByRole("region", { name: "Skill level guide" })).not.toBeVisible();
    expect(details.previousElementSibling).toContainElement(screen.getByRole("heading", { name: "Evidence" }));
    summary.focus();
    expect(summary).toHaveFocus();
    // Native summary Enter/Space activation requires browser QA, not JSDOM.
    await user.click(summary);
    expect(details).toHaveAttribute("open");
    expect(screen.getByRole("region", { name: "Skill level guide" })).toBeVisible();
    expect(screen.getByText("2 of 3 points (67%)")).toBeInTheDocument();
    await user.click(summary);
    expect(details).not.toHaveAttribute("open");
    expect(screen.getByRole("region", { name: "Skill level guide" })).not.toBeVisible();
    expect(summary).toHaveFocus();
  });

  it.each([true, false])("omits the Teacher guide for grading pending=%s when no finalized skills are available", (gradingPending) => {
    render(<TeacherResultDetailView result={{ ...teacherResult(), grading_pending: gradingPending,
      status: gradingPending ? "SUBMITTED" : "SCORED", percentage: gradingPending ? null : 67,
      skill_breakdown: gradingPending ? skillBreakdown : [] }} />);
    expect(screen.queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.queryByText("How skill levels are assigned")).not.toBeInTheDocument();
    if (gradingPending) expect(screen.getByText("Awaiting teacher review")).toBeInTheDocument();
  });

  it.each(["Student", "Teacher"])("keeps %s essay rubrics and feedback distinct from the shared guide across multiple long-named skills", async (role) => {
    const longName = "LongUnbrokenSkillName".repeat(20);
    const result: SubmissionResult = { ...studentResult(), earned_points: 4, total_points: 5, percentage: 80,
      skill_breakdown: [
        { skill_id: 8, skill_name: "Evidence", earned: 4, possible: 5, percentage: 80, level: "Proficient" },
        { skill_id: 9, skill_name: longName, earned: 4, possible: 5, percentage: 80, level: "Proficient" },
      ],
      graded_essays: [{ id: 20, question_id: 30, question_prompt: "Explain your conclusion.", question_points: 5,
        text_response: "My conclusion.", points_awarded: 4, teacher_feedback: "Support your conclusion with an example.",
        reviewed_at: "2026-01-02T00:00:00Z", rubric_scores: [{ criterion_id: 40, position: 1,
          title: "Reasoning", description: "Explains clearly.", max_points: 5, points_awarded: 4 }] }],
    };
    render(role === "Student" ? <StudentAssessmentResult result={result} /> : <TeacherResultDetailView result={{ ...teacherResult(), ...result }} />);
    const essaySection = screen.getByRole("heading", { name: role === "Student" ? "Essay grading" : "Reviewed essay grading" }).closest("section")!;
    expect(within(essaySection).getByText("Reasoning")).toBeInTheDocument();
    expect(within(essaySection).getByText("4 / 5")).toBeInTheDocument();
    expect(within(essaySection).getByText("Support your conclusion with an example.")).toBeInTheDocument();
    expect(within(essaySection).queryByText("Skill level guide")).not.toBeInTheDocument();
    expect(screen.getByRole(role === "Student" ? "rowheader" : "heading", { name: longName })).toHaveClass("[overflow-wrap:anywhere]");
    await userEvent.setup().click(screen.getByText("How skill levels are assigned"));
    expect(screen.getAllByRole("region", { name: "Skill level guide" })).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Skill level guide" })).toBeVisible();
  });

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

    const summary = within(screen.getByRole("region", { name: "Overall score" }));
    expect(summary.getByText("2 / 3")).toBeInTheDocument();
    expect(summary.getByText("Points earned")).toBeInTheDocument();
    expect(summary.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("Submitted").nextElementSibling).toHaveAttribute("datetime", "2026-01-01T00:00:00Z");
    expect(screen.getByText("Evidence")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Essay grading" })).not.toBeInTheDocument();
  });

  it.each([
    [0, 0],
    [3, 100],
    [2, 66.67],
  ])("displays supplied points and exact overall percentage (%s points, %s percent)", (points, percentage) => {
    render(<StudentAssessmentResult result={{ ...studentResult(), earned_points: points, percentage }} />);
    const overall = within(screen.getByRole("region", { name: "Overall score" }));
    expect(overall.getByText(points + " / 3")).toBeInTheDocument();
    expect(overall.getByText(percentage + "%")).toBeInTheDocument();
  });

  it.each([true, false])("counts only authoritative levels and preserves all rows (mixed=%s)", (mixed) => {
    const skills = Array.from({ length: 24 }, (_, i) => ({
      ...skillBreakdown[0], skill_id: i + 20, skill_name: "Fictional skill " + i,
      percentage: 80,
      level: mixed && i % 3 !== 0 ? (i % 3 === 1 ? "Developing" as const : "Needs Improvement" as const) : "Proficient" as const,
    }));
    render(<StudentAssessmentResult result={{ ...studentResult(), skill_breakdown: skills }}
      recommendation={mixed ? <section aria-label="Teacher recommendation">Approved feedback</section> : null} />);
    const distribution = within(screen.getByRole("region", { name: "Skill distribution" }));
    for (const [level, count] of [["Proficient", mixed ? 8 : 24], ["Developing", mixed ? 8 : 0], ["Needs Improvement", mixed ? 8 : 0]]) {
      expect(distribution.getByText(level).parentElement).toHaveTextContent(count + " / 24");
    }
    const table = within(screen.getByRole("table", { name: "Individual skill performance" }));
    expect(table.getAllByRole("rowheader").map(node => node.textContent)).toEqual(skills.map(skill => skill.skill_name));
    expect(Boolean(screen.queryByRole("region", { name: "Teacher recommendation" }))).toBe(mixed);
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
    expect(screen.queryByRole("region", { name: "Skill level guide" })).not.toBeInTheDocument();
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
