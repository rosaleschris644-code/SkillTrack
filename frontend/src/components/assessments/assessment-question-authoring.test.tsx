import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const bankMocks = vi.hoisted(() => ({ list: vi.fn(), add: vi.fn() }));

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

vi.mock("@/lib/assessments/question-bank-client", () => ({
  listQuestionBankItems: (...args: unknown[]) => bankMocks.list(...args),
  addQuestionFromBank: (...args: unknown[]) => bankMocks.add(...args),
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

const bankItem = {
  id: 7,
  curriculum_subject: assessment.curriculum_subject!,
  question_type: "MCQ" as const,
  difficulty: "medium" as const,
  prompt: "Copied bank question",
  points: 2,
  skills: [{ id: 5, name: "Evidence" }],
  created_at: "2026-10-05T01:00:00Z",
  updated_at: "2026-10-05T02:00:00Z",
};
const copiedQuestion = {
  id: 11,
  question_type: "MCQ" as const,
  prompt: bankItem.prompt,
  position: 1,
  points: 2,
  explanation: "Copied explanation",
  choices: [
    { id: 21, text: "Yes", position: 1, is_correct: true },
    { id: 22, text: "No", position: 2, is_correct: false },
  ],
  skills: [{ id: 5, name: "Evidence", is_active: true }],
};

beforeEach(() => {
  vi.clearAllMocks();
  bankMocks.list.mockResolvedValue({
    ok: true,
    status: 200,
    data: { items: [bankItem], page: 1, page_size: 50, total: 1 },
  });
  bankMocks.add.mockResolvedValue({ ok: true, status: 201, data: copiedQuestion });
});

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
  it("shows Add from Question Bank only for a draft", () => {
    const { rerender } = render(
      <AssessmentQuestionAuthoring
        assessment={assessment}
        availableSkills={[]}
        skillLoadState="loaded"
        skillLoadError={null}
        onRetrySkillLoad={() => undefined}
        onAssessmentChanged={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );
    expect(screen.getByRole("button", { name: "Add from Question Bank" })).toBeInTheDocument();
    rerender(
      <AssessmentQuestionAuthoring
        assessment={{ ...assessment, curriculum_subject: null }}
        availableSkills={[]}
        skillLoadState="loaded"
        skillLoadError={null}
        onRetrySkillLoad={() => undefined}
        onAssessmentChanged={() => undefined}
        onPublish={() => undefined}
        isPublishing={false}
        publishReport={null}
        publishError={null}
      />,
    );
    expect(screen.queryByRole("button", { name: "Add from Question Bank" })).not.toBeInTheDocument();
    for (const status of ["PUBLISHED", "CLOSED", "ARCHIVED"] as const) {
      rerender(
        <AssessmentQuestionAuthoring
          assessment={{ ...assessment, status }}
          availableSkills={[]}
          skillLoadState="loaded"
          skillLoadError={null}
          onRetrySkillLoad={() => undefined}
          onAssessmentChanged={() => undefined}
          onPublish={() => undefined}
          isPublishing={false}
          publishReport={null}
          publishError={null}
        />,
      );
      expect(screen.queryByRole("button", { name: "Add from Question Bank" })).not.toBeInTheDocument();
    }
  });

  it("adds a canonical bank copy to ordinary editable question state", async () => {
    function Harness() {
      const [current, setCurrent] = useState(assessment);
      return <AssessmentQuestionAuthoring assessment={current} availableSkills={[]} skillLoadState="loaded" skillLoadError={null} onRetrySkillLoad={() => undefined} onAssessmentChanged={setCurrent} onPublish={() => undefined} isPublishing={false} publishReport={null} publishError={null} />;
    }
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("button", { name: "Add from Question Bank" }));
    await user.click(await screen.findByRole("radio", { name: /Copied bank question/ }));
    await user.click(screen.getByRole("button", { name: "Add selected question" }));
    expect(await screen.findByText("Question added from Question Bank.")).toBeInTheDocument();
    expect(screen.getByText("Copied bank question")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit question" })).toBeInTheDocument();
    expect(bankMocks.add).toHaveBeenCalledWith(4, 7, expect.any(AbortSignal));
  });

  it("closes a selector opened for an offering when the draft offering changes", async () => {
    const user = userEvent.setup();
    const props = { availableSkills: [], skillLoadState: "loaded" as const, skillLoadError: null, onRetrySkillLoad: () => undefined, onAssessmentChanged: () => undefined, onPublish: () => undefined, isPublishing: false, publishReport: null, publishError: null };
    const { rerender } = render(<AssessmentQuestionAuthoring assessment={assessment} {...props} />);
    await user.click(screen.getByRole("button", { name: "Add from Question Bank" }));
    expect(await screen.findByRole("dialog", { name: "Add from Question Bank" })).toBeInTheDocument();
    rerender(<AssessmentQuestionAuthoring assessment={{ ...assessment, curriculum_subject: { ...assessment.curriculum_subject!, id: 18 } }} {...props} />);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Add from Question Bank" })).not.toBeInTheDocument());
  });

  it("identifies questions as the primary authoring area", () => {
    renderAuthoring("loaded");

    expect(
      screen.getByRole("heading", { name: "Questions" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Multiple Choice and True \/ False questions/i),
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
    fireEvent.click(screen.getByRole("button", { name: "Add blank question" }));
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
