import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

import {
  AssessmentQuestionEditor,
  type EditorSubmitResult,
  NewQuestionEditor,
} from "@/components/assessments/assessment-question-editor";
import type { QuestionInputField, QuestionRecord } from "@/lib/assessments/types";

const question: QuestionRecord = {
  id: 11,
  question_type: "MCQ",
  prompt: "Which fraction is larger?",
  position: 1,
  points: 2,
  explanation: "",
  choices: [],
  accepted_answer_groups: [],
  skills: [
    { id: 7, name: "Fractions", is_active: true },
    { id: 8, name: "Historical skill", is_active: false },
  ],
};

function renderEditor(
  overrides: Partial<ComponentProps<typeof AssessmentQuestionEditor>> = {},
) {
  const onSaveQuestion = vi.fn<
    (values: {
      prompt: string;
      points: number;
      skillIds: number[];
    }) => Promise<EditorSubmitResult<QuestionInputField>>
  >().mockResolvedValue({ ok: true, fieldErrors: {}, message: null });

  render(
    <AssessmentQuestionEditor
      question={question}
      availableSkills={[{ id: 7, name: "Fractions" }]}
      skillLoadState="loaded"
      activeEditor={{ kind: "question", questionId: 11 }}
      isPending={false}
      isContentDisabled={false}
      isRemovalDisabled={false}
      structureIssues={[]}
      onStartEditQuestion={() => undefined}
      onStartRemoveQuestion={() => undefined}
      onStartAddChoice={() => undefined}
      onStartEditChoice={() => undefined}
      onStartRemoveChoice={() => undefined}
      onCancelEditor={() => undefined}
      onConfirmRemoveQuestion={() => undefined}
      onConfirmRemoveChoice={() => undefined}
      onSaveQuestion={onSaveQuestion}
      onAddChoice={async () => ({ ok: true, fieldErrors: {}, message: null })}
      onSaveChoice={async () => ({ ok: true, fieldErrors: {}, message: null })}
      onSetCorrect={() => undefined}
      {...overrides}
    />,
  );

  return { onSaveQuestion };
}

describe("AssessmentQuestionEditor manual Skill alignment", () => {
  it("creates a True / False question through the accessible type selector", () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: true,
      fieldErrors: {},
      message: null,
    });
    render(
      <NewQuestionEditor
        availableSkills={[{ id: 7, name: "Fractions" }]}
        isPending={false}
        onCancel={() => undefined}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText("Question type"), {
      target: { value: "TRUE_FALSE" },
    });
    fireEvent.change(screen.getByLabelText("Question prompt"), {
      target: { value: "One half equals 0.5." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Fractions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save question" }));

    expect(onSave).toHaveBeenCalledWith({
      questionType: "TRUE_FALSE",
      prompt: "One half equals 0.5.",
      points: 1,
      skillIds: [7],
    });
  });

  it("keeps True / False choices fixed while allowing a correct answer selection", () => {
    const onSetCorrect = vi.fn();
    renderEditor({
      activeEditor: null,
      question: {
        ...question,
        question_type: "TRUE_FALSE",
        choices: [
          { id: 21, text: "True", position: 1, is_correct: false },
          { id: 22, text: "False", position: 2, is_correct: true },
        ],
      },
      onSetCorrect,
    });

    expect(screen.getByText("True / False")).toBeInTheDocument();
    expect(
      screen.getByText("True and False are fixed. Select the correct answer."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add choice" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit choice" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove choice" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Set as correct" }));
    expect(onSetCorrect).toHaveBeenCalledWith(
      expect.objectContaining({ id: 21, text: "True" }),
    );
  });

  it("creates Short Answer accepted alternatives without choice controls", () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: true,
      fieldErrors: {},
      message: null,
    });
    render(
      <NewQuestionEditor
        availableSkills={[{ id: 7, name: "Fractions" }]}
        isPending={false}
        onCancel={() => undefined}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText("Question type"), {
      target: { value: "SHORT_ANSWER" },
    });
    fireEvent.change(screen.getByLabelText("Question prompt"), {
      target: { value: "Name an equivalent fraction." },
    });
    fireEvent.change(screen.getByLabelText("Accepted answers"), {
      target: { value: "1/2\none half" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Fractions/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save question" }));

    expect(onSave).toHaveBeenCalledWith({
      questionType: "SHORT_ANSWER",
      prompt: "Name an equivalent fraction.",
      points: 1,
      skillIds: [7],
      acceptedAnswerGroups: [{ alternatives: ["1/2", "one half"] }],
    });
  });

  it("builds ordered Enumeration groups with accepted alternatives", () => {
    const onSave = vi.fn().mockResolvedValue({
      ok: true,
      fieldErrors: {},
      message: null,
    });
    render(
      <NewQuestionEditor
        availableSkills={[]}
        isPending={false}
        onCancel={() => undefined}
        onSave={onSave}
      />,
    );

    fireEvent.change(screen.getByLabelText("Question type"), {
      target: { value: "ENUMERATION" },
    });
    fireEvent.change(screen.getByLabelText("Question prompt"), {
      target: { value: "Name two states." },
    });
    fireEvent.change(screen.getByLabelText("Expected items and alternatives"), {
      target: { value: "Solid\nLiquid | Fluid" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save question" }));

    expect(onSave).toHaveBeenCalledWith({
      questionType: "ENUMERATION",
      prompt: "Name two states.",
      points: 1,
      skillIds: [],
      acceptedAnswerGroups: [
        { alternatives: ["Solid"] },
        { alternatives: ["Liquid", "Fluid"] },
      ],
    });
  });

  it("keeps the established global empty wording for legacy forms", () => {
    render(
      <NewQuestionEditor
        availableSkills={[]}
        isPending={false}
        onCancel={() => undefined}
        onSave={async () => ({ ok: true, fieldErrors: {}, message: null })}
      />,
    );

    expect(
      screen.getByText(/An administrator adds skills in the Django admin/),
    ).toBeInTheDocument();
  });

  it("retains inactive and unlinked selected Skills with distinct labels", () => {
    renderEditor();

    expect(screen.getByRole("button", { name: /Fractions/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("button", { name: /Historical skill.*Inactive.*retained/ }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getAllByRole("button", { name: /Fractions/ })).toHaveLength(1);
  });

  it("uses neutral retained wording when the filtered Skill request fails", () => {
    renderEditor({
      skillLoadState: "error",
      question: {
        ...question,
        skills: [{ id: 9, name: "Previously selected", is_active: true }],
      },
    });

    expect(
      screen.getByRole("button", {
        name: /Previously selected.*Unavailable.*retained/,
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Not linked to this offering/)).not.toBeInTheDocument();
  });

  it("preserves numeric retained IDs and submits an empty list when all are removed", async () => {
    const { onSaveQuestion } = renderEditor();

    fireEvent.click(screen.getByRole("button", { name: /Fractions/ }));
    fireEvent.click(screen.getByRole("button", { name: /Historical skill/ }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSaveQuestion).toHaveBeenCalledWith({
      prompt: "Which fraction is larger?",
      points: 2,
      skillIds: [],
    });
  });
});
