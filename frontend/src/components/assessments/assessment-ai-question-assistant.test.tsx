import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef, type ComponentProps } from "react";
import type { AiQuestionBatchInput, QuestionRecord } from "@/lib/assessments/types";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerate = vi.fn();
const mockGenerateFromDocument = vi.fn();
const mockApprove = vi.fn();
const mockBatch = vi.fn();
const mockSaveToBank = vi.fn();

vi.mock("@/lib/assessments/client", () => ({
  generateAiQuestionDrafts: (...args: unknown[]) => mockGenerate(...args),
  generateAssessmentQuestionDraftsFromDocument: (...args: unknown[]) =>
    mockGenerateFromDocument(...args),
  approveAiQuestionDraft: (...args: unknown[]) => mockApprove(...args),
  approveAiQuestionBatch: (...args: unknown[]) => mockBatch(...args),
}));
vi.mock("@/lib/assessments/question-bank-client", () => ({
  saveQuestionToBank: (...args: unknown[]) => mockSaveToBank(...args),
}));

import { AssessmentAiQuestionAssistant, type AssessmentAiQuestionAssistantHandle } from "@/components/assessments/assessment-ai-question-assistant";
import { parseAiQuestionDraft } from "@/lib/assessments/types";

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
const persistedQuestion: QuestionRecord = {
  id: 19,
  question_type: "MCQ",
  prompt: generatedDraft.prompt,
  position: 1,
  points: 1,
  explanation: "",
  accepted_answer_groups: [],
  rubric_criteria: [],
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
  mockBatch.mockReset();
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

describe("Teacher Questions AI review and reconciliation", () => {
  it("ignores the first response after hiding and reopening with identical settings", async () => {
    const ref = createRef<AssessmentAiQuestionAssistantHandle>();
    let finishOld!: (result: unknown) => void;
    mockGenerate.mockReturnValueOnce(new Promise((resolve) => { finishOld = resolve; }))
      .mockResolvedValueOnce({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    renderAssistant({ onHide: vi.fn(), ref });
    act(() => ref.current?.openMethod("topic"));
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(screen.getByRole("button", { name: "Hide AI assistant" }));
    expect(mockGenerate.mock.calls[0][2].aborted).toBe(true);
    act(() => ref.current?.openMethod("topic"));
    expect(screen.getByLabelText("Topic")).toHaveValue("Cells");
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    const navigation = await screen.findByRole("navigation", { name: "Generated question drafts" });
    await act(async () => finishOld({ ok: true, status: 200, data: { source: "GEMINI", drafts: [
      { ...generatedDraft, prompt: "Obsolete draft" },
    ] } }));
    expect(within(navigation).getByRole("button", { name: /Which organelle contains DNA/ })).toBeVisible();
    expect(screen.queryByText("Obsolete draft")).not.toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it("keeps editing state while inspecting another unsaved draft", async () => {
    const ref = createRef<AssessmentAiQuestionAssistantHandle>();
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [
      generatedDraft, { ...generatedDraft, draft_id: "draft-2", prompt: "Which structure surrounds the cell?" },
    ] } });
    renderAssistant({ onHide: vi.fn(), ref });
    act(() => ref.current?.openMethod("topic"));
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    const navigator = await screen.findByRole("navigation", { name: "Generated question drafts" });
    expect(screen.getAllByRole("button", { name: "Add to assessment" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Edit and add" }));
    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Edited cell question" } });
    fireEvent.click(within(navigator).getByRole("button", { name: /Draft 2/ }));
    expect(screen.queryByLabelText("Prompt")).not.toBeInTheDocument();
    fireEvent.click(within(navigator).getByRole("button", { name: /Draft 1/ }));
    expect(screen.getByLabelText("Prompt")).toHaveValue("Edited cell question");
    act(() => ref.current?.openMethod("document"));
    fireEvent.click(screen.getByRole("button", { name: "Keep drafts" }));
    expect(screen.getByLabelText("Prompt")).toHaveValue("Edited cell question");
    expect(mockApprove).not.toHaveBeenCalled();
    expect(mockGenerateFromDocument).not.toHaveBeenCalled();
  });

  it("holds a contradictory single approval and only checks saved state on retry", async () => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    const lock = vi.fn();
    const refresh = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce([persistedQuestion]);
    const onQuestionAdded = vi.fn();
    renderAssistant({ readSavedQuestionIds: () => new Set([persistedQuestion.id]), onBatchLockChange: lock,
      onBatchAdded: refresh, onQuestionAdded });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    const check = await screen.findByRole("button", { name: "Check saved draft after AI addition" });
    expect(lock).toHaveBeenLastCalledWith(true);
    expect(onQuestionAdded).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save to Question Bank" })).not.toBeInTheDocument();
    fireEvent.click(check);
    await screen.findByText(/latest saved draft could not verify/);
    expect(lock).toHaveBeenLastCalledWith(true);
    fireEvent.click(check);
    await screen.findByText(/addition is still unconfirmed/);
    expect(lock).toHaveBeenLastCalledWith(false);
    expect(refresh.mock.calls).toEqual([[0, undefined], [0, undefined]]);
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Add to assessment" })).toBeEnabled();
  });

  it("waits for a confirmed new question to appear in the authoritative draft", async () => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source: "GEMINI", drafts: [generatedDraft] } });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    const newerQuestion = { ...persistedQuestion, prompt: "Newer saved wording" };
    const refresh = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([newerQuestion]);
    renderAssistant({ readSavedQuestionIds: () => new Set(), onBatchAdded: refresh });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));
    await screen.findByText(/latest saved draft could not verify/);
    expect(screen.queryByRole("button", { name: "Save to Question Bank" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Check saved draft after AI addition" }));
    expect(await screen.findByText(newerQuestion.prompt)).toBeVisible();
    expect(screen.getByRole("button", { name: "Save to Question Bank" })).toBeVisible();
    expect(refresh.mock.calls).toEqual([[1, [persistedQuestion.id]], [1, [persistedQuestion.id]]]);
    expect(mockApprove).toHaveBeenCalledTimes(1);
  });
});

describe("AssessmentAiQuestionAssistant curriculum alignment", () => {
  it.each([undefined, null, "unknown", {}, "apply"])("keeps valid draft content usable with optional Thinking Level %s", (thinking_level) => {
    const draft = parseAiQuestionDraft({ ...generatedDraft, thinking_level });
    expect(draft).not.toBeNull();
    expect(draft?.thinking_level).toBe(thinking_level === "apply" ? "apply" : undefined);
  });

  it.each(["GEMINI", "RULE_BASED"])("lets the Teacher edit and clear draft-only guidance honestly for %s", async (source) => {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source, drafts: [{ ...generatedDraft, thinking_level: "apply" }] } });
    mockApprove.mockResolvedValue({ ok: true, status: 201, data: persistedQuestion });
    renderAssistant();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText(generatedDraft.prompt);
    const summary = screen.getByText("Thinking Level (optional)");
    expect(summary.closest("details")).not.toHaveAttribute("open");
    fireEvent.click(summary);
    const select = screen.getByLabelText("Thinking Level");
    expect(select).toHaveValue(source === "GEMINI" ? "apply" : "");
    fireEvent.change(select, { target: { value: "analyze" } });
    expect(select).toHaveValue("analyze");
    expect(screen.queryByText(/AI-suggested guidance/)).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: "" } });
    expect(select).toHaveValue("");
    expect(screen.getByText(/not saved to the assessment or Question Bank/)).toBeInTheDocument();
    if (source === "RULE_BASED") fireEvent.click(screen.getByRole("button", { name: "Review and edit" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to assessment" }));
    await waitFor(() => expect(mockApprove).toHaveBeenCalledTimes(1));
    expect(mockApprove.mock.calls[0][1]).not.toHaveProperty("thinking_level");
  });
  const persistedBatch = (input: AiQuestionBatchInput): QuestionRecord[] => input.drafts.map((draft, index) => ({
    id: 100 + index, question_type: "MCQ", prompt: draft.prompt, position: index + 1, points: draft.points,
    explanation: "", accepted_answer_groups: [], rubric_criteria: [],
    skills: [{ id: draft.skill_id, name: "Cells", is_active: true }],
    choices: draft.choices.map((choice, i) => ({ id: 200 + index * 4 + i, position: i + 1, ...choice })),
  }));
  async function generateBatch(count = 2, overrides: Partial<ComponentProps<typeof AssessmentAiQuestionAssistant>> = {}, source = "GEMINI") {
    mockGenerate.mockResolvedValue({ ok: true, status: 200, data: { source, drafts: Array.from({ length: count }, (_, index) => ({
      ...generatedDraft, draft_id: `draft-${index}`, prompt: `Question ${index + 1}?`,
    })) } });
    mockBatch.mockImplementation(async (_id: number, input: AiQuestionBatchInput) => ({ ok: true, status: 201,
      data: { operation_id: input.operation_id, assessment_id: 4, questions: persistedBatch(input) } }));
    const refresh = vi.fn(async () => persistedBatch(mockBatch.mock.calls.at(-1)![1]));
    const view = renderAssistant({ onBatchAdded: refresh, ...overrides });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    await screen.findByText("Question 1?");
    return { ...view, refresh };
  }
  const reviewBoxes = () => screen.getAllByRole("checkbox", { name: /I reviewed this question for bulk addition/ });
  const bulk = () => screen.getByRole("button", { name: "Add All Reviewed to Assessment" });
  const confirm = () => screen.getByRole("button", { name: "Confirm add reviewed questions" });

  it("requires explicit review and adds only the reviewed subset in one atomic request", async () => {
    const { refresh } = await generateBatch(3);
    expect(bulk()).toBeDisabled();
    reviewBoxes().slice(0, 2).forEach((box) => fireEvent.click(box));
    expect(screen.getByText(/2 reviewed questions eligible/)).toBeInTheDocument();
    fireEvent.click(bulk());
    expect(screen.getByText(/Add 2 reviewed questions/)).toBeInTheDocument();
    expect(mockBatch).not.toHaveBeenCalled();
    fireEvent.click(confirm());
    await screen.findByText(/2 questions added in one confirmed operation/);
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockBatch.mock.calls[0][1].drafts.map((d: { draft_id: string }) => d.draft_id)).toEqual(["draft-0", "draft-1"]);
    expect(mockApprove).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledExactlyOnceWith(2);
    expect(screen.getByText("Question 3?")).toBeInTheDocument();
    expect(reviewBoxes()).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Save to Question Bank" })).toHaveLength(2);
  });
  it("invalidates review on prompt edits, choices, correct answer and cancel editing", async () => {
    await generateBatch(1);
    fireEvent.click(reviewBoxes()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Edit and add" }));
    expect(reviewBoxes()[0]).not.toBeChecked();
    fireEvent.click(reviewBoxes()[0]);
    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: "Edited?" } });
    expect(reviewBoxes()[0]).not.toBeChecked();
    fireEvent.click(reviewBoxes()[0]);
    fireEvent.change(screen.getByLabelText("Choice 2 text"), { target: { value: "Changed" } });
    expect(reviewBoxes()[0]).not.toBeChecked();
    fireEvent.click(reviewBoxes()[0]);
    fireEvent.click(screen.getByLabelText("Choice 2 is correct"));
    expect(reviewBoxes()[0]).not.toBeChecked();
    fireEvent.click(reviewBoxes()[0]);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(reviewBoxes()[0]).not.toBeChecked();
  });
  it("does not permit invalid drafts or templates before Review and edit", async () => {
    await generateBatch(1, {}, "RULE_BASED");
    expect(reviewBoxes()[0]).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Review and edit" }));
    expect(reviewBoxes()[0]).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Prompt"), { target: { value: " " } });
    expect(reviewBoxes()[0]).toBeDisabled();
    expect(bulk()).toBeDisabled();
    expect(mockBatch).not.toHaveBeenCalled();
  });
  it("cancels confirmation without losing draft edits and restores focus", async () => {
    await generateBatch(1);
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk());
    expect(confirm()).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Cancel batch" }));
    await waitFor(() => expect(bulk()).toHaveFocus());
    expect(reviewBoxes()[0]).toBeChecked();
    expect(mockBatch).not.toHaveBeenCalled();
  });
  it.each(["network", 401, 403, 404, 409, 503])("preserves a frozen exact operation after %s, including double clicks", async (failure) => {
    const { refresh } = await generateBatch(1);
    if (failure === "network") mockBatch.mockRejectedValueOnce(new TypeError("network"));
    else mockBatch.mockResolvedValueOnce({ ok: false, status: failure, error: null });
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk());
    const button = confirm(); fireEvent.click(button); fireEvent.click(button);
    await screen.findByRole("alert");
    expect(mockBatch).toHaveBeenCalledTimes(1);
    const original = JSON.stringify(mockBatch.mock.calls[0][1]);
    expect(screen.getByRole("button", { name: "Add to assessment" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Generate with AI" })).toBeDisabled();
    expect(reviewBoxes()[0]).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry same batch operation" }));
    await screen.findByText(/1 question added in one confirmed operation/);
    expect(mockBatch).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(mockBatch.mock.calls[1][1])).toBe(original);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockApprove).not.toHaveBeenCalled();
  });
  it("reconciles HTTP 200 replay from current data, never receipt snapshots", async () => {
    const currentQuestion: QuestionRecord = { ...persistedQuestion, question_type: "MCQ", accepted_answer_groups: [], rubric_criteria: [], id: 100, prompt: "Authoritative edited question" };
    const refresh = vi.fn(async () => [currentQuestion]);
    await generateBatch(1, { onBatchAdded: refresh });
    mockBatch.mockImplementation(async (_id: number, input: AiQuestionBatchInput) => ({ ok: true, status: 200,
      data: { operation_id: input.operation_id, assessment_id: 4, questions: persistedBatch(input) } }));
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    await screen.findByText(/1 question added in one confirmed operation/);
    expect(screen.queryByText("Question 1?")).not.toBeInTheDocument();
    expect(screen.getByText("Authoritative edited question")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledExactlyOnceWith(1);
  });
  it("retries only authoritative refresh after confirmed approval", async () => {
    const refresh = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    await generateBatch(1, { onBatchAdded: refresh });
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    await screen.findByText(/batch was confirmed, but/);
    expect(reviewBoxes()[0]).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry assessment refresh" }));
    await screen.findByText(/1 question added in one confirmed operation/);
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Save to Question Bank" })).not.toBeInTheDocument();
  });
  it("returns to review only after a definitive atomic rejection", async () => {
    const retrySkills = vi.fn();
    await generateBatch(1, { onRetrySkillLoad: retrySkills });
    mockBatch.mockResolvedValueOnce({ ok: false, status: 400, error: {
      code: "ai_batch.invalid_skill", detail: "Select active Skills compatible with this assessment.",
    } });
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    await screen.findByRole("alert");
    const returnToReview = screen.getByRole("button", { name: "Return to review — no questions added" });
    returnToReview.focus();
    expect(returnToReview).toHaveFocus();
    fireEvent.click(returnToReview);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Draft with AI" })).toHaveFocus());
    expect(reviewBoxes()[0]).not.toBeChecked();
    expect(screen.getByText("Question 1?")).toBeInTheDocument();
    expect(retrySkills).toHaveBeenCalledTimes(1);
    expect(mockBatch).toHaveBeenCalledTimes(1);
  });
  it("does not restore rejection-recovery focus after the assistant unmounts", async () => {
    const view = await generateBatch(1);
    mockBatch.mockResolvedValueOnce({ ok: false, status: 400, error: {
      code: "ai_batch.invalid_skill", detail: "Select active Skills compatible with this assessment.",
    } });
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    await screen.findByRole("alert");
    const focus = vi.spyOn(screen.getByRole("heading", { name: "Draft with AI" }), "focus");
    let restoreFocus!: FrameRequestCallback;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      restoreFocus = callback;
      return 1;
    });
    fireEvent.click(screen.getByRole("button", { name: "Return to review — no questions added" }));
    view.unmount();
    restoreFocus(0);
    expect(focus).not.toHaveBeenCalled();
  });
  it("does not replace a conflicting operation or report partial success", async () => {
    const { refresh } = await generateBatch(1);
    mockBatch.mockResolvedValue({ ok: false, status: 409, error: {
      code: "ai_batch.idempotency_conflict", detail: "This operation UUID was already used for different question drafts.",
    } });
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    await screen.findByRole("alert");
    const original = JSON.stringify(mockBatch.mock.calls[0][1]);
    fireEvent.click(screen.getByRole("button", { name: "Retry same batch operation" }));
    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(2));
    expect(JSON.stringify(mockBatch.mock.calls[1][1])).toBe(original);
    expect(screen.queryByRole("button", { name: /Return to review/ })).not.toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.queryByText(/questions added in one confirmed operation/)).not.toBeInTheDocument();
  });
  it("ignores stale completion for a different assessment without losing the operation", async () => {
    const view = await generateBatch(1);
    let resolve!: (result: unknown) => void;
    mockBatch.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk()); fireEvent.click(confirm());
    const input: AiQuestionBatchInput = mockBatch.mock.calls[0][1];
    view.rerender(<AssessmentAiQuestionAssistant assessmentId={5} availableSkills={compatibleSkills}
      skillLoadState="loaded" skillLoadError={null} onRetrySkillLoad={vi.fn()} curriculumContext={null}
      onQuestionAdded={vi.fn()} onBatchAdded={view.refresh} />);
    resolve({ ok: true, status: 201, data: { operation_id: input.operation_id, assessment_id: 4, questions: persistedBatch(input) } });
    await screen.findByText(/belongs to another assessment/);
    expect(view.refresh).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Retry assessment refresh" })).toBeDisabled();
    expect(mockBatch).toHaveBeenCalledTimes(1);
  });
  it("invalidates acknowledgments and prepared confirmation when context changes", async () => {
    const view = await generateBatch(1);
    fireEvent.click(reviewBoxes()[0]); fireEvent.click(bulk());
    view.rerender(<AssessmentAiQuestionAssistant assessmentId={4} availableSkills={compatibleSkills}
      skillLoadState="loaded" skillLoadError={null} onRetrySkillLoad={vi.fn()} curriculumContext={null}
      onQuestionAdded={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Confirm add reviewed questions" })).not.toBeInTheDocument();
    expect(reviewBoxes()[0]).not.toBeChecked();
    expect(bulk()).toBeDisabled();
    expect(mockBatch).not.toHaveBeenCalled();
  });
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
    expect(screen.getByRole("heading", { name: "Why this question? — draft rationale, not saved to the assessment." })).toBeInTheDocument();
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
    expect(screen.getByRole("heading", { name: "Why this question? — draft rationale, not saved to the assessment." })).toBeInTheDocument();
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
      screen.getByText(/legacy assessment is not linked to a configured Subject by grade/),
    ).toBeInTheDocument();
    expect(screen.getByText("No active skills are available yet.")).toBeInTheDocument();
  });

  it("shows the exact offering-empty state and disables generation", () => {
    renderAssistant({ availableSkills: [] });

    expect(
      screen.getByText("No active Skills are configured for this Subject by grade."),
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

  it.each(["TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION", "ESSAY"] as const)(
    "uses persisted %s eligibility rather than draft metadata for Question Bank reuse",
    async (question_type) => {
      const question: QuestionRecord = {
        ...persistedQuestion,
        question_type,
        choices: question_type === "TRUE_FALSE"
          ? ["True", "False"].map((text, index) => ({
              id: 30 + index, position: index + 1, text, is_correct: index === 0,
            }))
          : [],
        accepted_answer_groups: question_type === "SHORT_ANSWER" || question_type === "ENUMERATION"
          ? Array.from({ length: question_type === "ENUMERATION" ? 2 : 1 }, (_, index) => ({
              id: 40 + index, position: index + 1,
              alternatives: [{ id: 50 + index, text: `Expected answer ${index + 1}` }],
            }))
          : [],
        rubric_criteria: question_type === "ESSAY"
          ? [{ id: 60, position: 1, title: "Accuracy", description: "Explains the concept correctly.", max_points: 1 }]
          : [],
      };
      mockGenerate.mockResolvedValue({
        ok: true, status: 200,
        data: { source: "GEMINI", fallback_reason: null, drafts: [generatedDraft] },
      });
      mockApprove.mockResolvedValue({ ok: true, status: 201, data: question });
      const onQuestionAdded = vi.fn();
      renderAssistant({ onQuestionAdded });

      fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cell structure" } });
      fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
      fireEvent.click(await screen.findByRole("button", { name: "Add to assessment" }));

      await waitFor(() => expect(onQuestionAdded).toHaveBeenCalledWith(question));
      expect(await screen.findByText(/Question Bank reuse currently supports Multiple Choice only/))
        .toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save to Question Bank" })).not.toBeInTheDocument();
      expect(mockSaveToBank).not.toHaveBeenCalled();
    },
  );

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
