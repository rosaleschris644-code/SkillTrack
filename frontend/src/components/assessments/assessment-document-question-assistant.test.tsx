import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockGenerateTopic = vi.fn();
const mockGenerateDocument = vi.fn();
const mockApprove = vi.fn();
const mockBatch = vi.fn();
const mockSaveToBank = vi.fn();

vi.mock("@/lib/assessments/client", () => ({
  generateAiQuestionDrafts: (...args: unknown[]) => mockGenerateTopic(...args),
  generateAssessmentQuestionDraftsFromDocument: (...args: unknown[]) =>
    mockGenerateDocument(...args),
  approveAiQuestionDraft: (...args: unknown[]) => mockApprove(...args),
  approveAiQuestionBatch: (...args: unknown[]) => mockBatch(...args),
}));

vi.mock("@/lib/assessments/question-bank-client", () => ({
  saveQuestionToBank: (...args: unknown[]) => mockSaveToBank(...args),
}));

import { AssessmentAiQuestionAssistant } from "@/components/assessments/assessment-ai-question-assistant";

const skills = [
  { id: 7, name: "Cells" },
  { id: 8, name: "Matter" },
];

function draft(
  id: string,
  prompt: string,
  skillId = 7,
  difficulty: "easy" | "medium" | "hard" = "medium",
) {
  return {
    draft_id: id,
    prompt,
    points: 1,
    explanation: `Rationale for ${prompt}`,
    difficulty,
    skill: { id: skillId, code: `SK-${skillId}`, name: skillId === 7 ? "Cells" : "Matter" },
    choices: [
      { text: "Correct", is_correct: true },
      { text: "Option B", is_correct: false },
      { text: "Option C", is_correct: false },
      { text: "Option D", is_correct: false },
    ],
  };
}

function success(...drafts: ReturnType<typeof draft>[]) {
  return {
    ok: true as const,
    status: 200,
    data: { source: "GEMINI" as const, fallback_reason: null, drafts },
  };
}

function renderAssistant(
  overrides: Partial<ComponentProps<typeof AssessmentAiQuestionAssistant>> = {},
) {
  return render(
    <AssessmentAiQuestionAssistant
      assessmentId={4}
      availableSkills={skills}
      skillLoadState="loaded"
      skillLoadError={null}
      onRetrySkillLoad={vi.fn()}
      curriculumContext={{
        frameworkCode: "SCI",
        frameworkName: "Science",
        subjectName: "Science",
        gradeLevelName: "Grade 7",
        isActive: true,
      }}
      onQuestionAdded={vi.fn()}
      {...overrides}
    />,
  );
}

function openDocumentMode() {
  fireEvent.click(
    screen.getByRole("button", { name: "Upload learning material" }),
  );
}

function upload(file: File) {
  fireEvent.change(screen.getByLabelText("Learning material"), {
    target: { files: [file] },
  });
}

function pdf(name = "lesson.pdf", contents = "lesson content") {
  return new File([contents], name, { type: "application/pdf" });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolver, rejecter) => {
    resolve = resolver;
    reject = rejecter;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  mockGenerateTopic.mockReset();
  mockGenerateDocument.mockReset();
  mockApprove.mockReset();
  mockBatch.mockReset();
  mockSaveToBank.mockReset();
});

describe("AssessmentAiQuestionAssistant document workflow", () => {
  it("requires explicit review and confirms an Essay batch with its rubric", async () => {
    const questionData = { question_type: "ESSAY" as const, rubric_criteria: [{ title: "Accuracy", description: "Uses source evidence.", max_points: 1 }] };
    const typedDraft = { ...draft("essay-1", "Explain the source."), choices: [], question_data: questionData, source_quote: "Cells form tissue." };
    const question = { id: 19, question_type: "ESSAY" as const, prompt: typedDraft.prompt, points: 1, position: 1,
      explanation: "", choices: [], skills: [{ id: 7, name: "Cells", is_active: true }], accepted_answer_groups: [],
      rubric_criteria: questionData.rubric_criteria.map((criterion) => ({ ...criterion, id: 1, position: 1 })) };
    mockGenerateDocument.mockResolvedValue(success(typedDraft));
    mockBatch.mockImplementation(async (_id, input) => ({ ok: true, status: 201, data: { operation_id: input.operation_id, assessment_id: 4, questions: [question] } }));
    renderAssistant({ onBatchAdded: vi.fn(async () => [question]) }); openDocumentMode(); upload(pdf());
    fireEvent.change(screen.getByLabelText("Document question type"), { target: { value: "ESSAY" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Explain the source.");
    expect(screen.getByRole("button", { name: "Add All Reviewed to Assessment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed this question/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add All Reviewed to Assessment" }));
    expect(mockBatch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm add reviewed questions" }));
    await waitFor(() => expect(mockBatch).toHaveBeenCalledTimes(1));
    expect(mockBatch.mock.calls[0][1].drafts[0]).toMatchObject({ question_data: questionData, choices: [] });
    expect(mockApprove).not.toHaveBeenCalled();
  });
  it.each(["TRUE_FALSE", "SHORT_ANSWER", "ENUMERATION", "ESSAY"] as const)(
    "selects, previews, edits and inserts a %s document draft without automatic approval",
    async (questionType) => {
      const questionData = questionType === "TRUE_FALSE" ? { question_type: questionType, correct_answer: true }
        : questionType === "ESSAY" ? { question_type: questionType, rubric_criteria: [{ title: "Accuracy", description: "Uses source evidence.", max_points: 1 }] }
        : { question_type: questionType, accepted_answer_groups: [{ alternatives: ["cells"] }] };
      const typedDraft = { ...draft("typed-1", "Source-grounded question"), choices: [],
        question_data: questionData, source_quote: "Cells form tissue." };
      mockGenerateDocument.mockResolvedValue(success(typedDraft));
      mockApprove.mockResolvedValue({ ok: true, status: 201, data: {
        id: 9, question_type: questionType, prompt: typedDraft.prompt, points: 1, position: 1,
        explanation: "", choices: [], skills: [{ id: 7, name: "Cells", is_active: true }],
        accepted_answer_groups: [], rubric_criteria: [],
      } });
      renderAssistant(); openDocumentMode(); upload(pdf());
      fireEvent.change(screen.getByLabelText("Document question type"), { target: { value: questionType } });
      fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
      await screen.findByText("Source-grounded question");
      expect(mockGenerateDocument.mock.calls[0][1]).toMatchObject({ questionType });
      expect(screen.getByText(/Source evidence: Cells form tissue/)).toBeInTheDocument();
      expect(mockApprove).not.toHaveBeenCalled();
      expect(mockBatch).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Edit and add" }));
      const details = screen.getByLabelText(questionType === "TRUE_FALSE" ? "Correct answer" : questionType === "ESSAY" ? "Rubric title 1" : "Accepted answers 1");
      expect(details).toBeEnabled();
      fireEvent.change(details, { target: { value: questionType === "TRUE_FALSE" ? "true" : questionType === "ESSAY" ? "Accuracy" : "cells" } });
      fireEvent.click(screen.getByRole("button", { name: /Add to Assessment/i }));
      await waitFor(() => expect(mockApprove).toHaveBeenCalledTimes(1));
      expect(mockApprove.mock.calls[0][1]).toMatchObject({ choices: [], question_data: questionData });
    },
  );
  it("adds reviewed document drafts in one batch and refreshes once", async () => {
    mockGenerateDocument.mockResolvedValue(success(draft("draft-a", "Question A"), draft("draft-b", "Question B")));
    const questions = [1, 2].map((id) => ({ id, question_type: "MCQ" as const, prompt: `Persisted ${id}`,
      position: id, points: 1, explanation: "", accepted_answer_groups: [], rubric_criteria: [],
      skills: [{ id: 7, name: "Cells", is_active: true }],
      choices: draft("example", "Example").choices.map((choice, i) => ({ id: 20 + id * 4 + i, position: i + 1, ...choice })) }));
    mockBatch.mockImplementation(async (_id, input) => ({ ok: true, status: 201,
      data: { operation_id: input.operation_id, assessment_id: 4, questions } }));
    const refresh = vi.fn(async () => questions);
    renderAssistant({ onBatchAdded: refresh }); openDocumentMode(); upload(pdf());
    fireEvent.change(screen.getByLabelText("Number of questions"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Question A");
    screen.getAllByRole("checkbox", { name: /I reviewed this question/ }).forEach((box) => fireEvent.click(box));
    fireEvent.click(screen.getByRole("button", { name: "Add All Reviewed to Assessment" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm add reviewed questions" }));
    await screen.findByText(/2 questions added in one confirmed operation/);
    expect(mockBatch).toHaveBeenCalledTimes(1);
    expect(mockBatch.mock.calls[0][1].drafts.map((item: { draft_id: string }) => item.draft_id)).toEqual(["draft-a", "draft-b"]);
    expect(mockBatch.mock.calls[0][1]).not.toHaveProperty("file");
    expect(mockApprove).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledExactlyOnceWith(2);
    expect(screen.queryByText("Question A")).not.toBeInTheDocument();
    expect(screen.queryByText("Question B")).not.toBeInTheDocument();
  });
  it("invalidates document review after regeneration and file replacement", async () => {
    mockGenerateDocument.mockResolvedValueOnce(success(draft("draft-a", "Question A")))
      .mockResolvedValueOnce(success(draft("draft-new", "Replacement")));
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Question A");
    fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed this question/ }));
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    await screen.findByText("Replacement");
    expect(screen.getByRole("checkbox", { name: /I reviewed this question/ })).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Add All Reviewed to Assessment" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: /I reviewed this question/ }));
    upload(pdf("replacement.pdf"));
    expect(screen.queryByRole("checkbox", { name: /I reviewed this question/ })).not.toBeInTheDocument();
    expect(mockBatch).not.toHaveBeenCalled();
  });
  it.each([true, false])("uses the latest eligible completion for concurrent document regeneration (success first: %s)", async (successFirst) => {
    const first = deferred<ReturnType<typeof success>>();
    const second = deferred<ReturnType<typeof success>>();
    mockGenerateDocument.mockResolvedValueOnce(success(draft("a", "Question A"), draft("b", "Question B")))
      .mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.change(screen.getByLabelText("Number of questions"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Question A");
    const buttons = screen.getAllByRole("button", { name: "Regenerate" });
    fireEvent.click(buttons[0]); fireEvent.click(buttons[1]);
    expect(mockGenerateDocument).toHaveBeenCalledTimes(3);

    const succeed = () => act(async () => first.resolve(success(draft("replacement-a", "Replacement A"))));
    const fail = () => act(async () => second.reject(new TypeError("synthetic network failure")));
    if (successFirst) {
      await succeed();
      expect(screen.getByText("Replacement A")).toBeInTheDocument();
      expect(screen.getByText("AI Assistant — Available")).toBeInTheDocument();
      await fail();
    } else {
      await fail();
      expect(screen.getByText("AI Assistant — Not checked")).toBeInTheDocument();
      await succeed();
    }
    expect(screen.getByRole("alert")).toHaveTextContent("We could not generate questions from this document. Try again.");
    expect(screen.getByText(`AI Assistant — ${successFirst ? "Not checked" : "Available"}`)).toBeInTheDocument();
    expect(screen.getByText("Replacement A")).toBeInTheDocument();
    expect(screen.getByText("Question B")).toBeInTheDocument();
    expect(screen.queryByText("AI Assistant — Unavailable")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Blank question" })).not.toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it.each(["switch mode", "replace document", "discard draft"])("ignores a cancelled stale rejection after %s", async (action) => {
    const old = deferred<ReturnType<typeof success>>();
    mockGenerateDocument.mockResolvedValueOnce(success(draft("a", "Old question")))
      .mockReturnValueOnce(old.promise).mockResolvedValueOnce(success(draft("new", "Current question")));
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Old question");
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    const oldSignal = mockGenerateDocument.mock.calls[1][2] as AbortSignal;
    if (action === "switch mode") {
      fireEvent.click(screen.getByRole("button", { name: "Generate with AI" }));
      mockGenerateTopic.mockResolvedValue(success(draft("topic", "Current question")));
      fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Cells" } });
      fireEvent.click(screen.getByRole("button", { name: "Generate drafts" }));
    } else {
      if (action === "replace document") upload(pdf("new.pdf"));
      else fireEvent.click(screen.getByRole("button", { name: "Remove" }));
      fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    }
    expect(oldSignal.aborted).toBe(true);
    await screen.findByText("Current question");
    expect(screen.getByText("AI Assistant — Available")).toBeInTheDocument();
    await act(async () => old.reject(new TypeError("stale synthetic network failure")));
    expect(screen.getByText("AI Assistant — Available")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("Current question")).toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it.each(["ai_draft.generation_unavailable", "document_generation.invalid_response"])("shows a real document-provider failure as unavailable: %s", async (code) => {
    mockGenerateDocument.mockResolvedValue({ ok: false, status: code.startsWith("document") ? 502 : 503,
      error: { code, detail: "Question generation is temporarily unavailable." } });
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByRole("alert");
    expect(screen.getByText("AI Assistant — Unavailable")).toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it("uses unknown for uncertain document network failure, not a global AI outage", async () => {
    mockGenerateDocument.mockRejectedValue(new TypeError("network"));
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByRole("alert");
    expect(screen.getByText("AI Assistant — Not checked")).toBeInTheDocument();
  });
  it.each([
    [429, { code: "ai_draft.rate_limited", detail: "Too many question generation requests.", retry_after: 42 }, "Try again in 42 seconds."],
    [409, { code: "ai_draft.generation_in_progress", detail: "Question generation is already in progress for this assessment. Please wait." }, "already in progress"],
  ])("shows safe document generation feedback for HTTP %s", async (status, error, message) => {
    mockGenerateDocument.mockResolvedValue({ ok: false, status, error });
    renderAssistant(); openDocumentMode(); upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(String(message));
    expect(screen.getByRole("button", { name: "Generate questions" })).toBeEnabled();
    expect(mockGenerateDocument).toHaveBeenCalledTimes(1);
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it.each([["GROQ", "Groq"], ["CEREBRAS", "Cerebras"]])("labels %s document drafts and shows confidential-upload guidance", async (source, label) => {
    mockGenerateDocument.mockResolvedValue({
      ...success(draft("draft-backup", "Backup question")),
      data: { source, fallback_reason: null, drafts: [draft("draft-backup", "Backup question")] },
    });
    renderAssistant();
    openDocumentMode();
    expect(screen.getByText(/unnecessary confidential Student or Parent information/)).toBeInTheDocument();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    expect(await screen.findByText(label, { exact: true })).toBeInTheDocument();
    expect(screen.getByText("AI Assistant — Limited")).toBeInTheDocument();
    expect(screen.queryByText("Gemini", { exact: true })).not.toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it("retains truthful mixed sources when only one document question is regenerated", async () => {
    mockGenerateDocument
      .mockResolvedValueOnce(success(draft("draft-a", "Question A"), draft("draft-b", "Question B")))
      .mockResolvedValueOnce({ ok: true, status: 200, data: { source: "CEREBRAS", fallback_reason: null, drafts: [draft("draft-c", "Replacement A")] } });
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.change(screen.getByLabelText("Number of questions"), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Question A");
    fireEvent.click(screen.getAllByRole("button", { name: "Regenerate" })[0]);
    await screen.findByText("Replacement A");
    expect(screen.getByText("Question B")).toBeInTheDocument();
    expect(screen.getByText("Gemini", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Cerebras", { exact: true })).toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });
  it("offers topic AI and document creation with unchanged question-count limits", () => {
    renderAssistant();

    expect(screen.queryByRole("link", { name: "Blank question" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate with AI" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("Topic")).toBeInTheDocument();
    expect(Array.from(
      (screen.getByLabelText("Number of drafts") as HTMLSelectElement).options,
      (option) => option.value,
    )).toEqual(["1", "2", "3"]);

    openDocumentMode();
    expect(screen.queryByLabelText("Topic")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Blank question" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Learning material")).toHaveAttribute(
      "accept",
      expect.stringContaining(".docx"),
    );
    expect(screen.getByLabelText("Number of questions")).toHaveValue("1");
    expect(
      Array.from(
        (screen.getByLabelText("Number of questions") as HTMLSelectElement)
          .options,
        (option) => option.value,
      ),
    ).toEqual(["1", "2", "3"]);
    expect(screen.queryByLabelText("Grade level")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Subject")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Generate questions" })).toBeDisabled();
  });

  it.each([
    [new File([], "empty.pdf", { type: "application/pdf" }), "empty"],
    [new File(["text"], "lesson.txt", { type: "text/plain" }), "DOCX or PDF"],
    [new File(["text"], "lesson.pdf", { type: "text/plain" }), "does not match"],
    [
      new File([new Uint8Array(4 * 1024 * 1024 + 1)], "large.PDF", {
        type: "application/pdf",
      }),
      "up to 4 MB",
    ],
  ])("rejects an invalid local document before upload", (file, message) => {
    renderAssistant();
    openDocumentMode();
    upload(file);

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Generate questions" })).toBeDisabled();
    expect(mockGenerateDocument).not.toHaveBeenCalled();
  });

  it("accepts case-insensitive DOCX/PDF extensions and submits the exact document settings once", async () => {
    const request = deferred<ReturnType<typeof success>>();
    const file = new File(["docx bytes"], "LESSON.DOCX", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    mockGenerateDocument.mockReturnValue(request.promise);
    renderAssistant();
    openDocumentMode();
    upload(file);
    fireEvent.change(screen.getByLabelText("Skill"), { target: { value: "8" } });
    fireEvent.change(screen.getByLabelText("Difficulty"), {
      target: { value: "hard" },
    });
    fireEvent.change(screen.getByLabelText("Number of questions"), {
      target: { value: "2" },
    });

    const generate = screen.getByRole("button", { name: "Generate questions" });
    fireEvent.click(generate);
    fireEvent.click(generate);

    expect(mockGenerateDocument).toHaveBeenCalledTimes(1);
    expect(mockGenerateDocument.mock.calls[0][0]).toBe(4);
    expect(mockGenerateDocument.mock.calls[0][1]).toEqual({
      file,
      skillId: 8,
      difficulty: "hard",
      count: 2,
    });
    expect(screen.getByRole("button", { name: "Generating questions..." })).toBeDisabled();

    request.resolve(
      success(
        draft("draft-a", "Question A", 8, "hard"),
        draft("draft-b", "Question B", 8, "hard"),
      ),
    );
    expect(await screen.findByText("Question A")).toBeInTheDocument();
    expect(screen.getByText("Question B")).toBeInTheDocument();
    expect(mockApprove).not.toHaveBeenCalled();
  });

  it("reuses the established editable approval path without forwarding document data", async () => {
    const file = pdf();
    const onQuestionAdded = vi.fn();
    mockGenerateDocument.mockResolvedValue(success(draft("draft-a", "Original prompt")));
    mockApprove.mockResolvedValue({
      ok: true,
      status: 201,
      data: {
        id: 91,
        prompt: "Edited prompt",
        position: 1,
        points: 1,
        explanation: "",
        choices: draft("x", "x").choices.map((choice, index) => ({
          id: index + 1,
          position: index + 1,
          text: choice.text,
          is_correct: choice.is_correct,
        })),
        skills: [{ id: 7, name: "Cells", is_active: true }],
      },
    });
    renderAssistant({ onQuestionAdded });
    openDocumentMode();
    upload(file);
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit and add" }));
    fireEvent.change(screen.getByLabelText("Prompt"), {
      target: { value: "Edited prompt" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add to assessment" }));

    await waitFor(() => expect(mockApprove).toHaveBeenCalledTimes(1));
    expect(mockApprove.mock.calls[0][1]).toEqual({
      draft_id: "draft-a",
      prompt: "Edited prompt",
      points: 1,
      skill_id: 7,
      choices: draft("x", "x").choices.map(({ text, is_correct }) => ({
        text,
        is_correct,
      })),
    });
    expect(mockApprove.mock.calls[0][1]).not.toHaveProperty("file");
    expect(mockApprove.mock.calls[0][1]).not.toHaveProperty("source");
    expect(onQuestionAdded).toHaveBeenCalledTimes(1);
  });

  it("aborts and ignores an old generation when the document source changes", async () => {
    const first = deferred<ReturnType<typeof success>>();
    let firstSignal!: AbortSignal;
    mockGenerateDocument
      .mockImplementationOnce((_id, _input, signal: AbortSignal) => {
        firstSignal = signal;
        return first.promise;
      })
      .mockResolvedValueOnce(success(draft("new", "New document question")));
    renderAssistant();
    openDocumentMode();
    upload(pdf("first.pdf", "first"));
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));

    upload(pdf("second.pdf", "second"));
    expect(firstSignal.aborted).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    expect(await screen.findByText("New document question")).toBeInTheDocument();

    first.resolve(success(draft("old", "Old stale question")));
    await waitFor(() => expect(screen.queryByText("Old stale question")).not.toBeInTheDocument());
    expect(mockGenerateDocument).toHaveBeenCalledTimes(2);
  });

  it("clears stale review drafts when generation settings change", async () => {
    mockGenerateDocument.mockResolvedValue(success(draft("draft-a", "Old question")));
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    expect(await screen.findByText("Old question")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Difficulty"), {
      target: { value: "hard" },
    });
    expect(screen.queryByText("Old question")).not.toBeInTheDocument();
    expect(screen.getByText(/cleared because the difficulty changed/)).toHaveAttribute("role", "status");
  });

  it("clears existing document drafts when a replacement file is selected", async () => {
    mockGenerateDocument.mockResolvedValue(success(draft("draft-a", "Old file question")));
    renderAssistant();
    openDocumentMode();
    upload(pdf("first.pdf", "first"));
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    expect(await screen.findByText("Old file question")).toBeInTheDocument();

    upload(pdf("replacement.pdf", "replacement"));
    expect(screen.queryByText("Old file question")).not.toBeInTheDocument();
    expect(screen.getByText("Selected: replacement.pdf")).toBeInTheDocument();
    expect(screen.getByText(/cleared for the new file/)).toHaveAttribute("role", "status");
  });

  it.each([
    ["Skill", "8"],
    ["Difficulty", "hard"],
    ["Number of questions", "2"],
  ])("aborts an in-flight generation when %s changes", async (label, value) => {
    const request = deferred<ReturnType<typeof success>>();
    let signal!: AbortSignal;
    mockGenerateDocument.mockImplementation(
      (_id, _input, requestSignal: AbortSignal) => {
        signal = requestSignal;
        return request.promise;
      },
    );
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await waitFor(() => expect(mockGenerateDocument).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(signal.aborted).toBe(true);
    request.resolve(success(draft("stale", "Stale question")));
    await waitFor(() =>
      expect(screen.queryByText("Stale question")).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("regenerates only the selected draft with the same file and target settings", async () => {
    const file = pdf();
    mockGenerateDocument
      .mockResolvedValueOnce(
        success(draft("draft-a", "Question A"), draft("draft-b", "Question B")),
      )
      .mockResolvedValueOnce(success(draft("draft-c", "Replacement A")));
    renderAssistant();
    openDocumentMode();
    upload(file);
    fireEvent.change(screen.getByLabelText("Number of questions"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Question A");

    fireEvent.click(screen.getAllByRole("button", { name: "Regenerate" })[0]);
    expect(await screen.findByText("Replacement A")).toBeInTheDocument();
    expect(screen.getByText("Question B")).toBeInTheDocument();
    expect(screen.queryByText("Question A")).not.toBeInTheDocument();
    expect(mockGenerateDocument.mock.calls[1][1]).toEqual({
      file,
      skillId: 7,
      difficulty: "medium",
      count: 1,
    });
  });

  it("keeps the original draft and exposes a targeted retry after regeneration fails", async () => {
    mockGenerateDocument
      .mockResolvedValueOnce(success(draft("draft-a", "Keep this question")))
      .mockResolvedValueOnce({
        ok: false,
        status: 503,
        error: {
          code: "ai_draft.generation_unavailable",
          detail: "private provider error",
        },
      });
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Keep this question");

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "temporarily unavailable",
    );
    expect(screen.getByRole("alert")).not.toHaveTextContent(
      "private provider error",
    );
    expect(screen.getByText("Keep this question")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Regenerate" })).toBeEnabled();
  });

  it("preserves a draft after regeneration failure and allows removal during regeneration", async () => {
    const regeneration = deferred<ReturnType<typeof success>>();
    mockGenerateDocument
      .mockResolvedValueOnce(success(draft("draft-a", "Keep this question")))
      .mockReturnValueOnce(regeneration.promise);
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Keep this question");

    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    expect(screen.getByRole("button", { name: "Regenerating..." })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    expect(screen.queryByText("Keep this question")).not.toBeInTheDocument();
    expect(screen.getByText(/No generated questions remain/)).toBeInTheDocument();

    regeneration.resolve(success(draft("late", "Late replacement")));
    await waitFor(() => expect(screen.queryByText("Late replacement")).not.toBeInTheDocument());
  });

  it("does not apply a regeneration response after the document configuration changes", async () => {
    const regeneration = deferred<ReturnType<typeof success>>();
    let regenerationSignal!: AbortSignal;
    mockGenerateDocument
      .mockResolvedValueOnce(success(draft("draft-a", "Original question")))
      .mockImplementationOnce((_id, _input, signal: AbortSignal) => {
        regenerationSignal = signal;
        return regeneration.promise;
      });
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await screen.findByText("Original question");
    fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));

    fireEvent.change(screen.getByLabelText("Difficulty"), {
      target: { value: "hard" },
    });
    expect(regenerationSignal.aborted).toBe(true);
    regeneration.resolve(success(draft("late", "Late replacement")));
    await waitFor(() =>
      expect(screen.queryByText("Late replacement")).not.toBeInTheDocument(),
    );
    expect(screen.queryByText("Original question")).not.toBeInTheDocument();
  });

  it.each([
    ["document.no_extractable_text", 400, "doesn't contain readable text"],
    ["document.encrypted", 400, "Password-protected"],
    ["document.malformed", 400, "could not be read"],
    ["document.unsafe_container", 400, "unsupported content"],
    ["document_generation.invalid_response", 502, "could not be validated"],
    ["ai_draft.generation_unavailable", 503, "temporarily unavailable"],
    ["auth.unauthenticated", 401, "session has expired"],
    ["auth.forbidden", 403, "only to the teacher who owns this draft"],
    ["assessment.not_found", 404, "unavailable or no longer editable"],
  ])("shows safe document failure guidance for %s", async (code, status, message) => {
    mockGenerateDocument.mockResolvedValue({
      ok: false,
      status,
      error: { code, detail: "private upstream detail" },
    });
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("alert")).not.toHaveTextContent("private upstream detail");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("aborts document generation when the assistant unmounts", async () => {
    const request = deferred<ReturnType<typeof success>>();
    let signal!: AbortSignal;
    mockGenerateDocument.mockImplementation(
      (_id, _input, requestSignal: AbortSignal) => {
        signal = requestSignal;
        return request.promise;
      },
    );
    const view = renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));
    await waitFor(() => expect(mockGenerateDocument).toHaveBeenCalledTimes(1));

    view.unmount();
    expect(signal.aborted).toBe(true);
  });

  it("treats AbortError as quiet cancellation", async () => {
    mockGenerateDocument.mockRejectedValue(
      new DOMException("The operation was aborted.", "AbortError"),
    );
    renderAssistant();
    openDocumentMode();
    upload(pdf());
    fireEvent.click(screen.getByRole("button", { name: "Generate questions" }));

    await waitFor(() => expect(mockGenerateDocument).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Generating questions..." }),
      ).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
