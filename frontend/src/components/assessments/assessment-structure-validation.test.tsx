import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AssessmentStructureValidation } from "@/components/assessments/assessment-structure-validation";

describe("AssessmentStructureValidation curriculum issues", () => {
  it("presents valid results as publish readiness and keeps the publish action available", () => {
    const onPublish = vi.fn();
    render(
      <AssessmentStructureValidation
        report={{ valid: true, errors: [] }}
        error={null}
        isPending={false}
        onCheck={() => undefined}
        onPublish={onPublish}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Publish readiness" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Ready to publish.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Publish assessment" }));
    expect(onPublish).toHaveBeenCalledTimes(1);
  });

  it("presents structural issues as actions needed before publishing", () => {
    render(
      <AssessmentStructureValidation
        report={{ valid: false, errors: [{ code: "question.missing_skill", message: "Choose a Skill." }] }}
        error={null}
        isPending={false}
        onCheck={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );

    expect(
      screen.getByText("Needs attention before publishing."),
    ).toBeInTheDocument();
    expect(screen.getByText("Choose a Skill.")).toBeInTheDocument();
  });

  it("labels curriculum mismatches and routes review to the question ID", () => {
    const onReviewQuestion = vi.fn();
    render(
      <AssessmentStructureValidation
        report={{
          valid: false,
          errors: [
            {
              code: "question_skill.incompatible_curriculum_offering",
              message: "A linked Skill is not compatible with this assessment's Curriculum Offering.",
              question_id: 12,
              question_position: 2,
            },
          ],
        }}
        error={null}
        isPending={false}
        onCheck={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
        onReviewQuestion={onReviewQuestion}
      />,
    );

    expect(screen.getByText(/Curriculum Skill mismatch/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review Question 2" }));
    expect(onReviewQuestion).toHaveBeenCalledWith(12);
  });

  it("keeps unknown issue messages displayable without a question target", () => {
    render(
      <AssessmentStructureValidation
        report={{
          valid: false,
          errors: [{ code: "future.issue", message: "Future issue." }],
        }}
        error={null}
        isPending={false}
        onCheck={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );

    expect(screen.getByText("Future issue.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Review Question/ })).not.toBeInTheDocument();
  });

  it("groups issues by saved ID, uses the saved position and keeps unassociated issues visible", () => {
    const onReviewQuestion = vi.fn();
    render(<AssessmentStructureValidation
      questions={[{ id: 12, position: 4, question_type: "ESSAY", prompt: "Explain.",
        points: 1, explanation: "", choices: [], skills: [], accepted_answer_groups: [], rubric_criteria: [] }]}
      report={{ valid: false, errors: [
        { code: "question.invalid_rubric", message: "Complete the rubric.", question_id: 12, question_position: 2 },
        { code: "question.missing_skill", message: "Choose a Skill.", question_id: 12 },
        { code: "assessment.invalid", message: "Check the draft details." },
        { code: "question.missing_skill", message: "A saved question is unavailable.", question_id: 99, question_position: 3 },
      ] }}
      error={null} isPending={false} onCheck={() => undefined} onPublish={() => undefined}
      isPublishing={false} publishReport={null} publishError={null} onReviewQuestion={onReviewQuestion}
    />);
    const issues = within(screen.getByRole("region", { name: "Needs attention before publishing." }));
    expect(issues.getByRole("heading", { name: "Question 4 · Essay" })).toBeVisible();
    expect(issues.getByText("Complete the rubric.")).toBeVisible();
    expect(issues.getByText("Choose a Skill.", { exact: false })).toBeVisible();
    expect(issues.getByText("Check the draft details.")).toBeVisible();
    expect(issues.getByText("A saved question is unavailable.")).toBeVisible();
    expect(issues.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(issues.getByRole("button", { name: "Review Question 4" }));
    expect(onReviewQuestion).toHaveBeenCalledExactlyOnceWith(12);
  });
});
