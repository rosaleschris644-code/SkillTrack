import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AssessmentStructureValidation } from "@/components/assessments/assessment-structure-validation";

describe("AssessmentStructureValidation curriculum issues", () => {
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
});
