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
  prompt: "Which fraction is larger?",
  position: 1,
  points: 2,
  explanation: "",
  choices: [],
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
