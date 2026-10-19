import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerate = vi.fn();
const mockGenerateFromDocument = vi.fn();
const mockApprove = vi.fn();
const mockSaveToBank = vi.fn();

vi.mock("@/lib/assessments/client", () => ({
  generateAiQuestionDrafts: (...args: unknown[]) => mockGenerate(...args),
  generateAssessmentQuestionDraftsFromDocument: (...args: unknown[]) =>
    mockGenerateFromDocument(...args),
  approveAiQuestionDraft: (...args: unknown[]) => mockApprove(...args),
}));
vi.mock("@/lib/assessments/question-bank-client", () => ({
  saveQuestionToBank: (...args: unknown[]) => mockSaveToBank(...args),
}));

import { AssessmentAiQuestionAssistant } from "@/components/assessments/assessment-ai-question-assistant";

const compatibleSkills = [{ id: 7, name: "Cells" }];
const generatedDraft = {
  draft_id: "draft-1",
  prompt: "Which organelle contains DNA?",
  points: 1,
  explanation: "The nucleus contains genetic material.",
  difficulty: "hard" as const,
  skill: { id: 7, code: "SK-7", name: "Cells" },
  choices: [
    { text: "Nucleus", is_correct: true },
    { text: "Ribosome", is_correct: false },
    { text: "Vacuole", is_correct: false },
    { text: "Cell wall", is_correct: false },
  ],
};
const persistedQuestion = {
  id: 19,
  prompt: generatedDraft.prompt,
  position: 1,
  points: 1,
  explanation: "",
  choices: generatedDraft.choices.map((choice, index) => ({
    id: 30 + index,
    position: index + 1,
    text: choice.text,
    is_correct: choice.is_correct,
  })),
  skills: [{ id: 7, name: "Cells", is_active: true }],
};

beforeEach(() => {
  mockGenerate.mockReset();
  mockGenerateFromDocument.mockReset();
  mockApprove.mockReset();
  mockSaveToBank.mockReset();
});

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
  it("starts with neutral availability and only the two AI creation modes", () => {
    renderAssistant();
    expect(screen.getByText("AI Assistant — Not checked")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Blank question" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate with AI" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Upload learning material" })).toBeEnabled();
    expect(mockGenerate).not.toHaveBeenCalled();
  });

  it.each([true, false])("omits learner level for an offering with isActive=%s", async (isActive) => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    renderAssistant({ curriculumContext: {
      frameworkCode: "QA-FW-02", frameworkName: "QA Framework",
      subjectName: "Science", gradeLevelName: "Grade 7", isActive,
    } });
    expect(screen.queryByLabelText("Learner level (optional)")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText(generatedDraft.prompt);
    expect(mockGenerate).toHaveBeenCalledWith(4, {
      topic: "Cells", skill_id: 7, difficulty: "medium", count: 1,
    }, expect.any(AbortSignal));
    expect(mockGenerate.mock.calls[0][1]).not.toHaveProperty("learner_level");
  });

  it.each([
    ["  Grade 5  ", "Grade 5"],
    ["   ", undefined],
  ])("preserves optional legacy learner level %j", async (entered, expected) => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    renderAssistant({ curriculumContext: null });
    const input = screen.getByLabelText("Learner level (optional)");
    expect(input).toHaveAttribute("maxlength", "80");
    fireEvent.change(input, { target: { value: entered } });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText(generatedDraft.prompt);
    const payload = mockGenerate.mock.calls[0][1];
    if (expected === undefined) expect(payload).not.toHaveProperty("learner_level");
    else expect(payload).toHaveProperty("learner_level", expected);
    expect(input).toHaveValue(entered);
  });

  it("does not submit retained legacy text after switching to an offering", async () => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    const props: ComponentProps<typeof AssessmentAiQuestionAssistant> = {
      assessmentId: 4, availableSkills: compatibleSkills, skillLoadState: "loaded",
      skillLoadError: null, onRetrySkillLoad: vi.fn(), onQuestionAdded: vi.fn(),
      curriculumContext: null,
    };
    const view = render(<AssessmentAiQuestionAssistant {...props} />);
    fireEvent.change(screen.getByLabelText("Learner level (optional)"), { target: { value: "  Grade 5  " } });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    view.rerender(<AssessmentAiQuestionAssistant {...props} curriculumContext={{
      frameworkCode: "QA-FW-02", frameworkName: "QA Framework",
      subjectName: "Science", gradeLevelName: "Grade 7", isActive: true,
    }} />);
    expect(screen.queryByLabelText("Learner level (optional)")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText(generatedDraft.prompt);
    expect(mockGenerate.mock.calls[0][1]).not.toHaveProperty("learner_level");

    view.rerender(<AssessmentAiQuestionAssistant {...props} />);
    expect(screen.getByLabelText("Learner level (optional)")).toHaveValue("  Grade 5  ");
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await waitFor(() => expect(mockGenerate).toHaveBeenCalledTimes(2));
    expect(mockGenerate.mock.calls[1][1]).toHaveProperty("learner_level", "Grade 5");
    await waitFor(() => expect(screen.getByRole("button", { name: "Generate drafts" })).toBeEnabled());
  });

  it.each([
    [401, null], [403, null], [400, { code: "ai_draft.invalid_topic", detail: "Invalid topic" }],
    [429, { code: "ai_draft.rate_limited", detail: "Too many requests" }],
    [409, { code: "ai_draft.generation_in_progress", detail: "Already in progress" }], [503, null],
  ])("does not confuse HTTP %s with a provider outage", async (status, error) => {
    mockGenerate.mockResolvedValue({ ok: false, status, error });
    renderAssistant(); fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByRole("alert");
    expect(screen.getByText("AI Assistant — Not checked")).toBeInTheDocument();
  });

  it("resets previous success to unknown on network failure", async () => {
    mockGenerate.mockResolvedValueOnce({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } })
      .mockRejectedValueOnce(new TypeError("network"));
    renderAssistant(); fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText("AI Assistant — Available");
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByRole("alert");
    expect(screen.getByText("AI Assistant — Not checked")).toBeInTheDocument();
    expect(screen.queryByText("AI Assistant — Unavailable")).not.toBeInTheDocument();
  });
  it.each([
    [429, { code: "ai_draft.rate_limited", detail: "Too many question generation requests.", retry_after: 42 }, "Try again in 42 seconds."],
    [409, { code: "ai_draft.generation_in_progress", detail: "Question generation is already in progress for this assessment. Please wait." }, "already in progress"],
  ])("shows safe topic generation feedback for HTTP %s", async (status, error, message) => {
    mockGenerate.mockResolvedValue({ ok: false, status, error });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(String(message));
    expect(screen.getByRole("button", { name: "Generate drafts" })).toBeEnabled();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it.each([["GEMINI", "Gemini"], ["GROQ", "Groq"], ["CEREBRAS", "Cerebras"]])("labels %s drafts honestly and still requires Teacher Add", async (source, label) => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source, fallback_reason: null, drafts: [generatedDraft] } });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    expect(await screen.findByText(label, { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Draft rationale — not saved to the assessment." })).toBeInTheDocument();
    expect(screen.getByText(generatedDraft.explanation)).toBeInTheDocument();
    expect(screen.getByText(`AI Assistant — ${source === "GEMINI" ? "Available" : "Limited"}`)).toBeInTheDocument();
    expect(screen.queryByText("Rule-based template fallback", { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to assessment" })).toBeEnabled();
    expect(mockApprove).not.toHaveBeenCalled();
    expect(mockSaveToBank).not.toHaveBeenCalled();
  });

  it.each([0, 3])("labels only the actual correct preview choice at index %s", async (correctIndex) => {
    const choices = generatedDraft.choices.map((choice, index) => ({
      ...choice, is_correct: index === correctIndex,
    }));
    mockGenerate.mockResolvedValue({
      ok: true, status: 200,
      data: { source: "GROQ", drafts: [{ ...generatedDraft, choices }] },
    });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));

    const list = await screen.findByRole("list", { name: "Answer choices" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(within(list).getAllByText(/Correct answer/)).toHaveLength(1);
    items.forEach((item, index) => {
      expect(item).toHaveTextContent(choices[index].text);
      if (index === correctIndex) expect(item).toHaveTextContent("Correct answer");
      else expect(item).not.toHaveTextContent("Correct answer");
    });
    expect(screen.getByText("Groq", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to assessment" })).toBeEnabled();
    expect(mockApprove).not.toHaveBeenCalled();
    expect(mockSaveToBank).not.toHaveBeenCalled();
  });

  it("retains full long preview content with explicit wrapping and unchanged actions", async () => {
    const prompt = "LongQuestionStem".repeat(20);
    const skillName = "LongSkillName".repeat(10);
    const option = "LongAnswerOption".repeat(10);
    mockGenerate.mockResolvedValue({
      ok: true, status: 200,
      data: { source: "GEMINI", drafts: [{
        ...generatedDraft, prompt, skill: { ...generatedDraft.skill, name: skillName },
        choices: [{ text: option, is_correct: true }, ...generatedDraft.choices.slice(1)],
      }] },
    });
    renderAssistant({ availableSkills: [{ id: 7, name: skillName }] });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));

    expect(await screen.findByText(prompt)).toHaveClass("[overflow-wrap:anywhere]");
    expect(screen.getByText(`1 point • ${skillName}`)).toHaveClass("[overflow-wrap:anywhere]");
    const list = screen.getByRole("list", { name: "Answer choices" });
    expect(within(list).getByText(option)).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
    expect(screen.getByRole("button", { name: "Edit and add" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
    expect(mockGenerate).toHaveBeenCalledTimes(1);
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it("keeps template fallback behind Review and edit", async () => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "RULE_BASED", fallback_reason: "provider_request_failed", drafts: [generatedDraft] } });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    expect(await screen.findByText("Rule-based template fallback", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Draft rationale — not saved to the assessment." })).toBeInTheDocument();
    expect(screen.getByText(generatedDraft.explanation)).toBeInTheDocument();
    expect(screen.getByText("AI Assistant — Unavailable")).toBeInTheDocument();
    expect(screen.getByText(/Rule-based templates are not generative AI/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add to assessment" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Review and edit" }));
    expect(screen.getByRole("button", { name: "Add to assessment" })).toBeEnabled();
    expect(mockApprove).not.toHaveBeenCalled();
  });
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

  it("saves only the approved persisted question and retains generated difficulty", async () => {
    let resolveSave!: (value: unknown) => void;
    mockGenerate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { source: "GEMINI", fallback_reason: null, drafts: [generatedDraft] },
    });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    mockSaveToBank.mockReturnValue(new Promise((resolve) => { resolveSave = resolve; }));
    const onQuestionAdded = vi.fn();
    renderAssistant({ onQuestionAdded });

    expect(screen.queryByRole("button", { name: "Save to Question Bank" }))
      .not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell structure" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    await waitFor(() => expect(onQuestionAdded).toHaveBeenCalledWith(persistedQuestion));

    const save = await screen.findByRole("button", { name: "Save to Question Bank" });
    fireEvent.click(save);
    fireEvent.click(save);
    await waitFor(() => expect(mockSaveToBank).toHaveBeenCalledTimes(1));
    expect(mockSaveToBank.mock.calls[0][0]).toEqual({
      question_id: persistedQuestion.id,
      creation_request_id: expect.stringMatching(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
      ),
      difficulty: "hard",
    });
    expect(mockSaveToBank.mock.calls[0][0]).not.toHaveProperty("draft_id");
    expect(screen.getByRole("button", { name: "Saving to Question Bank..." })).toBeDisabled();

    resolveSave({ ok: true, status: 201, data: { id: 91 } });
    expect(await screen.findByText("Saved to Question Bank")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save to Question Bank" }))
      .not.toBeInTheDocument();
  });

  it("retries a failed logical save with the same creation request id", async () => {
    mockGenerate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { source: "GEMINI", fallback_reason: null, drafts: [generatedDraft] },
    });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    mockSaveToBank
      .mockResolvedValueOnce({ ok: false, status: 503, error: null })
      .mockResolvedValueOnce({ ok: true, status: 201, data: { id: 91 } });
    renderAssistant();

    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell structure" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save to Question Bank" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("temporarily unavailable");
    const firstRequestId = mockSaveToBank.mock.calls[0][0].creation_request_id;

    fireEvent.click(screen.getByRole("button", { name: "Try saving again" }));
    await waitFor(() => expect(mockSaveToBank).toHaveBeenCalledTimes(2));
    expect(mockSaveToBank.mock.calls[1][0].creation_request_id).toBe(firstRequestId);
    expect(await screen.findByText("Saved to Question Bank")).toBeInTheDocument();
  });

  it("does not fabricate a save candidate when ephemeral approval state is absent", () => {
    renderAssistant();
    expect(screen.queryByText("Added AI questions")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save to Question Bank" }))
      .not.toBeInTheDocument();
    expect(mockSaveToBank).not.toHaveBeenCalled();
  });

  it("does not carry an approved save candidate into another assessment", async () => {
    mockGenerate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { source: "GEMINI", fallback_reason: null, drafts: [generatedDraft] },
    });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    const view = renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell structure" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    expect(await screen.findByRole("button", { name: "Save to Question Bank" }))
      .toBeInTheDocument();

    view.rerender(
      <AssessmentAiQuestionAssistant
        assessmentId={5}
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
      />,
    );
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Save to Question Bank" }))
        .not.toBeInTheDocument();
    });
    expect(mockSaveToBank).not.toHaveBeenCalled();
  });

  it("aborts an in-flight bank save without leaving a phantom saving state", async () => {
    let resolveSave!: (value: unknown) => void;
    let saveSignal!: AbortSignal;
    mockGenerate.mockResolvedValue({
      ok: true,
      status: 200,
      data: { source: "GEMINI", fallback_reason: null, drafts: [generatedDraft] },
    });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    mockSaveToBank
      .mockImplementationOnce((_input: unknown, signal: AbortSignal) => {
        saveSignal = signal;
        return new Promise((resolve) => { resolveSave = resolve; });
      })
      .mockResolvedValueOnce({ ok: true, status: 201, data: { id: 91 } });
    const view = renderAssistant();

    fireEvent.change(screen.getByLabelText("Topic"), {
      target: { value: "Cell structure" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save to Question Bank" }));
    await waitFor(() => expect(mockSaveToBank).toHaveBeenCalledTimes(1));
    const requestId = mockSaveToBank.mock.calls[0][0].creation_request_id;
    expect(saveSignal.aborted).toBe(false);

    view.rerender(
      <AssessmentAiQuestionAssistant
        assessmentId={5}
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
      />,
    );
    await waitFor(() => expect(saveSignal.aborted).toBe(true));
    resolveSave({ ok: true, status: 201, data: { id: 91 } });

    view.rerender(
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
      />,
    );
    const retry = await screen.findByRole("button", {
      name: "Save to Question Bank",
    });
    expect(screen.queryByRole("button", { name: "Saving to Question Bank..." }))
      .not.toBeInTheDocument();

    fireEvent.click(retry);
    await waitFor(() => expect(mockSaveToBank).toHaveBeenCalledTimes(2));
    expect(mockSaveToBank.mock.calls[1][0].creation_request_id).toBe(requestId);
    expect(await screen.findByText("Saved to Question Bank")).toBeInTheDocument();
  });
});
