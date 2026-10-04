import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/assessments/client", () => ({
  createChoice: vi.fn(),
  createQuestion: vi.fn(),
  deleteChoice: vi.fn(),
  deleteQuestion: vi.fn(),
  loadAssessment: vi.fn(),
  updateChoiceCorrectness: vi.fn(),
  updateChoicePosition: vi.fn(),
  updateChoiceText: vi.fn(),
  updateQuestion: vi.fn(),
  updateQuestionPosition: vi.fn(),
  validateAssessmentStructure: vi.fn(),
}));

import { AssessmentQuestionAuthoring } from "@/components/assessments/assessment-question-authoring";
import type { AssessmentDetail } from "@/lib/assessments/types";

const assessment: AssessmentDetail = {
  id: 4,
  created_by: 2,
  title: "Offering-backed assessment",
  description: "",
  instructions: "",
  subject: "English",
  grade_level: "Grade 7",
  curriculum_subject: {
    id: 17,
    is_active: true,
    framework: { id: 1, code: "QA", name: "QA" },
    grade_level: { id: 3, name: "Grade 7" },
    subject: { id: 2, name: "English" },
    course_type: "CORE",
    track: null,
    cluster: "",
  },
  status: "DRAFT",
  duration_minutes: 30,
  randomize_delivery_order: false,
  result_release_mode: "IMMEDIATE",
  results_released_at: null,
  total_points: 0,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  questions: [],
};

function renderAuthoring(
  skillLoadState: "loading" | "loaded" | "error",
  onRetrySkillLoad = vi.fn(),
) {
  render(
    <AssessmentQuestionAuthoring
      assessment={assessment}
      availableSkills={[]}
      skillLoadState={skillLoadState}
      skillLoadError="Compatible Skills could not be loaded."
      onRetrySkillLoad={onRetrySkillLoad}
      onAssessmentChanged={() => undefined}
      onPublish={() => undefined}
      isPublishing={false}
      publishReport={null}
      publishError={null}
    />,
  );
  return onRetrySkillLoad;
}

describe("AssessmentQuestionAuthoring manual Skill loading states", () => {
  it("identifies questions as the primary authoring area", () => {
    renderAuthoring("loaded");

    expect(
      screen.getByRole("heading", { name: "Questions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Add and manage the saved multiple-choice questions/i),
    ).toBeInTheDocument();
  });

  it("announces loading and offering-scoped empty states", () => {
    const { unmount } = render(
      <AssessmentQuestionAuthoring
        assessment={assessment}
        availableSkills={[]}
        skillLoadState="loading"
        skillLoadError={null}
        onRetrySkillLoad={() => undefined}
        onAssessmentChanged={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent(/Loading compatible Skills/);
    unmount();

    renderAuthoring("loaded");
    expect(
      screen.getByText("No active Skills are configured for this Curriculum Offering."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add question" }));
    expect(
      screen.getAllByText(
        "No active Skills are configured for this Curriculum Offering.",
      ),
    ).toHaveLength(2);
    expect(
      screen.queryByText(/An administrator adds skills in the Django admin/),
    ).not.toBeInTheDocument();
  });

  it("shows a retryable error without fabricating fallback Skills", () => {
    const retry = vi.fn();
    renderAuthoring("error", retry);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Compatible Skills could not be loaded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Fractions/ })).not.toBeInTheDocument();
  });
});
