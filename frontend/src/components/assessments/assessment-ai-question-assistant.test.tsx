import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";

const mockGenerate = vi.fn();
const mockApprove = vi.fn();

vi.mock("@/lib/assessments/client", () => ({
  generateAiQuestionDrafts: (...args: unknown[]) => mockGenerate(...args),
  approveAiQuestionDraft: (...args: unknown[]) => mockApprove(...args),
}));

import { AssessmentAiQuestionAssistant } from "@/components/assessments/assessment-ai-question-assistant";

const compatibleSkills = [{ id: 7, name: "Cells" }];

function renderAssistant(
  overrides: Partial<ComponentProps<typeof AssessmentAiQuestionAssistant>> = {},
) {
  return render(
    <AssessmentAiQuestionAssistant
      assessmentId={4}
      availableSkills={compatibleSkills}
      skillLoadState="loaded"
      skillLoadError={null}
      onRetrySkillLoad={vi.fn()}
      curriculumContext={{
        frameworkCode: "QA-FW-02",
        frameworkName: "QA Framework",
        subjectName: "Science",
        gradeLevelName: "Grade 7",
        isActive: true,
      }}
      onQuestionAdded={vi.fn()}
      {...overrides}
    />,
  );
}

describe("AssessmentAiQuestionAssistant curriculum alignment", () => {
  it("keeps AI drafting secondary and reviewable before persistence", () => {
    renderAssistant();

    expect(
      screen.getByRole("heading", { name: "Draft with AI" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Nothing is added until you review a draft/i),
    ).toBeInTheDocument();
  });

  it("shows canonical offering context and only compatible options", () => {
    renderAssistant();

    expect(
      screen.getByText(/AI drafts will align with QA-FW-02/),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Cells" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Unrelated" })).not.toBeInTheDocument();
  });

  it("preserves neutral legacy context wording", () => {
    renderAssistant({ curriculumContext: null, availableSkills: [] });

    expect(
      screen.getByText(/legacy assessment is not linked to a configured Curriculum Offering/),
    ).toBeInTheDocument();
    expect(screen.getByText("No active skills are available yet.")).toBeInTheDocument();
  });

  it("shows the exact offering-empty state and disables generation", () => {
    renderAssistant({ availableSkills: [] });

    expect(
      screen.getByText("No active Skills are configured for this Curriculum Offering."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate drafts" })).toBeDisabled();
  });

  it("shows Retry for failed loading and retains the entered topic", () => {
    const retry = vi.fn();
    renderAssistant({
      availableSkills: [],
      skillLoadState: "error",
      skillLoadError: "Compatible Skills failed.",
      onRetrySkillLoad: retry,
    });
    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell division" },
    });

    expect(screen.getByRole("alert")).toHaveTextContent("Compatible Skills failed.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Topic")).toHaveValue("Cell division");
  });

  it("submits the selected numeric Skill ID", async () => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [] } });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell division" },
    });
    fireEvent.submit(screen.getByRole("button", { name: "Generate drafts" }).closest("form")!);

    await waitFor(() => expect(mockGenerate).toHaveBeenCalled());
    expect(mockGenerate.mock.calls[0][1]).toMatchObject({
      topic: "Cell division",
      skill_id: 7,
    });
  });
});
