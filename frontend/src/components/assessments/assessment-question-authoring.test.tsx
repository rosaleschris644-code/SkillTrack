import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
import { createQuestion, updateQuestion, validateAssessmentStructure } from "@/lib/assessments/client";
import type { AssessmentDetail, QuestionRecord } from "@/lib/assessments/types";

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
const copiedQuestion: QuestionRecord = {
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
  accepted_answer_groups: [],
  rubric_criteria: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createQuestion).mockReset();
  vi.mocked(updateQuestion).mockReset();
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

describe("Saved draft verification", () => {
  const props = {
    availableSkills: [],
    skillLoadState: "loaded" as const,
    skillLoadError: null,
    onRetrySkillLoad: vi.fn(),
    onPublish: vi.fn(),
    isPublishing: false,
    publishReport: null,
    publishError: null,
  };
  const withBankQuestion = { ...assessment, questions: [copiedQuestion], total_points: 2 };
  const ready: Awaited<ReturnType<typeof validateAssessmentStructure>> = {
    ok: true, status: 200, data: { valid: true, errors: [] },
  };
  const reloadButton = () => screen.getByRole("button", { name: "Reload latest draft" });
  const checkButton = () => screen.getByRole("button", { name: "Check readiness" });
  const publishButton = () => screen.getByRole("button", { name: "Publish assessment" });
  const saveButton = () => screen.getByRole("button", { name: "Save question" });
  const prompt = () => screen.getByLabelText("Question prompt");

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((complete) => { resolve = complete; });
    return { promise, resolve };
  }

  async function insertFromBank() {
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Add from Question Bank" }));
    fireEvent.click(await screen.findByRole("radio", { name: /Copied bank question/ }));
    fireEvent.click(screen.getByRole("button", { name: "Add selected question" }));
  }

  function startCreate() {
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Add blank question" }));
    fireEvent.change(prompt(), { target: { value: copiedQuestion.prompt } });
    fireEvent.click(saveButton());
  }

  it("holds Review through the bank receipt and authoritative read, then uses saved totals", async () => {
    const insertion = deferred<unknown>();
    const read = deferred<AssessmentDetail>();
    const reload = vi.fn(() => read.promise);
    bankMocks.add.mockReturnValueOnce(insertion.promise);
    function Draft({ section }: { section: "questions" | "publish" }) {
      const [current, setCurrent] = useState(assessment);
      return <AssessmentQuestionAuthoring {...props} assessment={current} section={section}
        reloadAssessment={async () => { const value = await reload(); setCurrent(value); return value; }} />;
    }
    const view = render(<Draft section="questions" />);
    await insertFromBank();
    view.rerender(<Draft section="publish" />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(checkButton()).toBeDisabled();
    expect(publishButton()).toBeDisabled();
    fireEvent.click(checkButton());
    fireEvent.click(publishButton());
    await act(async () => insertion.resolve({ ok: true, status: 201, data: copiedQuestion }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(checkButton()).toBeDisabled();
    expect(publishButton()).toBeDisabled();
    fireEvent.click(checkButton());
    fireEvent.click(publishButton());
    expect(validateAssessmentStructure).not.toHaveBeenCalled();
    expect(props.onPublish).not.toHaveBeenCalled();
    await act(async () => read.resolve({ ...withBankQuestion, total_points: 7 }));
    expect(checkButton()).toBeEnabled();
    expect(publishButton()).toBeEnabled();
    expect(screen.getByText("7")).toBeVisible();
    view.rerender(<Draft section="questions" />);
    expect(screen.getByRole("button", { name: /Question 1.*Copied bank question/ })).toBeVisible();
  });

  it("keeps a missing bank receipt locked until a successful explicit reload", async () => {
    const reload = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(assessment).mockResolvedValueOnce(withBankQuestion);
    const view = render(<AssessmentQuestionAuthoring {...props} assessment={assessment} reloadAssessment={reload} />);
    await insertFromBank();
    view.rerender(<AssessmentQuestionAuthoring {...props} assessment={assessment} section="publish" reloadAssessment={reload} />);
    await waitFor(() => expect(publishButton()).toBeDisabled());
    expect(await screen.findByRole("button", { name: "Reload latest draft" })).toBeEnabled();
    await act(async () => fireEvent.click(reloadButton()));
    expect(checkButton()).toBeDisabled();
    await act(async () => fireEvent.click(reloadButton()));
    expect(checkButton()).toBeEnabled();
    expect(bankMocks.add).toHaveBeenCalledTimes(1);
  });

  it("releases definitive bank rejection and preserves dialog feedback", async () => {
    bankMocks.add.mockResolvedValueOnce({ ok: false, status: 409 });
    const reload = vi.fn();
    const view = render(<AssessmentQuestionAuthoring {...props} assessment={assessment} reloadAssessment={reload} />);
    await insertFromBank();
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(reload).not.toHaveBeenCalled();
    view.rerender(<AssessmentQuestionAuthoring {...props} assessment={assessment} section="publish" reloadAssessment={reload} />);
    expect(checkButton()).toBeEnabled();
    expect(publishButton()).toBeEnabled();
  });

  it("requires an authoritative read after an uncertain bank response and keeps a new draft isolated", async () => {
    const bank = deferred<unknown>();
    const reload = vi.fn().mockResolvedValue(assessment);
    bankMocks.add.mockResolvedValueOnce({ ok: false, status: 503 }).mockReturnValueOnce(bank.promise);
    const view = render(<AssessmentQuestionAuthoring key={4} {...props} assessment={assessment} reloadAssessment={reload} />);
    await insertFromBank();
    fireEvent.click(await screen.findByRole("button", { name: "Reload latest draft" }));
    expect(await screen.findByText(/Latest draft reloaded/)).toBeVisible();
    await insertFromBank();
    const signal = bankMocks.add.mock.calls[1][2] as AbortSignal;
    view.rerender(<AssessmentQuestionAuthoring key={14} {...props} assessment={{ ...assessment, id: 14 }} section="publish" reloadAssessment={reload} />);
    await act(async () => bank.resolve({ ok: true, status: 201, data: copiedQuestion }));
    expect(signal.aborted).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(publishButton()).toBeEnabled();
  });

  it("blocks duplicate creation through a failed reload and requires selection even for identical prompts", async () => {
    const samePrompt = { ...copiedQuestion, id: 45, position: 2 };
    const saved = { ...withBankQuestion, questions: [copiedQuestion, samePrompt], total_points: 4 };
    const reload = vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(saved);
    vi.mocked(createQuestion).mockResolvedValueOnce({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null });
    function Draft() {
      const [current, setCurrent] = useState(withBankQuestion);
      return <AssessmentQuestionAuthoring {...props} assessment={current} reloadAssessment={async () => {
        const result = await reload();
        if (result) setCurrent(result);
        return result;
      }} />;
    }
    render(<Draft />);
    startCreate();
    fireEvent.click(await screen.findByRole("button", { name: "Reload latest draft" }));
    expect(await screen.findByText(/latest saved draft could not be reloaded/i)).toBeVisible();
    expect(saveButton()).toBeDisabled();
    fireEvent.click(reloadButton());
    expect(await screen.findByRole("option", { name: /new since save started/ })).toHaveValue("45");
    const select = screen.getByLabelText("Saved question");
    expect(select).toHaveValue("");
    expect(saveButton()).toBeDisabled();
    fireEvent.click(saveButton());
    expect(createQuestion).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: /Use selected saved question/ })).toBeDisabled();
    fireEvent.change(select, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: /Use selected saved question/ }));
    expect(screen.getByRole("button", { name: /Question 2.*Copied bank question/ })).toHaveAttribute("aria-current", "true");
    expect(screen.queryByRole("button", { name: "Save question" })).not.toBeInTheDocument();
  });

  it("retains post-dispatch edits until a deliberate new attempt when no new ID appears", async () => {
    const response = deferred<Awaited<ReturnType<typeof createQuestion>>>();
    vi.mocked(createQuestion).mockReturnValueOnce(response.promise);
    render(<AssessmentQuestionAuthoring {...props} assessment={withBankQuestion} reloadAssessment={async () => withBankQuestion} />);
    startCreate();
    await act(async () => response.resolve({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null }));
    fireEvent.change(prompt(), { target: { value: "Updated local input" } });
    fireEvent.change(screen.getByLabelText("Points"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Points"), { target: { value: "1" } });
    fireEvent.click(reloadButton());
    expect(await screen.findByRole("button", { name: "Allow a new attempt" })).toBeVisible();
    expect(screen.queryByRole("option", { name: /new since save started/ })).not.toBeInTheDocument();
    expect(screen.getByText(`Submitted prompt: ${copiedQuestion.prompt}`)).toBeVisible();
    expect(prompt()).toHaveValue("Updated local input");
    expect(saveButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Allow a new attempt" }));
    expect(prompt()).toHaveValue("Updated local input");
    expect(screen.getByLabelText("Points")).toHaveValue(1);
    expect(saveButton()).toBeEnabled();
    expect(createQuestion).toHaveBeenCalledTimes(1);
  });

  it("retains the creation form for a definitive rejection without requiring a reload", async () => {
    vi.mocked(createQuestion).mockResolvedValueOnce({ ok: false, status: 400, fieldErrors: {}, nonFieldError: "Question rejected." });
    render(<AssessmentQuestionAuthoring {...props} assessment={assessment} />);
    startCreate();
    expect(await screen.findByText("Question rejected.")).toBeVisible();
    expect(prompt()).toHaveValue(copiedQuestion.prompt);
    expect(saveButton()).toBeEnabled();
    expect(screen.queryByRole("region", { name: "Question save recovery" })).not.toBeInTheDocument();
  });

  it("ignores a late creation recovery read after changing draft identity", async () => {
    const read = deferred<AssessmentDetail>();
    vi.mocked(createQuestion).mockResolvedValueOnce({ ok: false, status: 503, fieldErrors: {}, nonFieldError: null });
    const reload = vi.fn(() => read.promise);
    const view = render(<AssessmentQuestionAuthoring key={4} {...props} assessment={assessment} reloadAssessment={reload} />);
    startCreate();
    fireEvent.click(await screen.findByRole("button", { name: "Reload latest draft" }));
    view.rerender(<AssessmentQuestionAuthoring key={14} {...props} assessment={{ ...assessment, id: 14 }} section="publish" />);
    await act(async () => read.resolve(withBankQuestion));
    expect(screen.queryByText(/Latest draft reloaded/)).not.toBeInTheDocument();
    expect(publishButton()).toBeEnabled();
  });

  it.each(["ESSAY", "SHORT_ANSWER", "ENUMERATION"] as const)("rejects stale %s readiness, retains equivalent reads and accepts a fresh result", async (type) => {
    const variant = { id: 32, position: 1, text: "Mercury" };
    const question = {
      ...copiedQuestion, question_type: type, choices: [],
      rubric_criteria: type === "ESSAY" ? [{ id: 33, title: "Evidence", description: "Cite evidence", max_points: 2, position: 1 }] : [],
      accepted_answer_groups: type !== "ESSAY" ? [{ id: 31, position: 1, alternatives: [variant] }] : [],
    };
    const current = { ...withBankQuestion, questions: [question] };
    const view = render(<AssessmentQuestionAuthoring {...props} assessment={current} section="publish" />);
    vi.mocked(validateAssessmentStructure).mockResolvedValueOnce(ready);
    fireEvent.click(checkButton());
    expect(await screen.findByText("Ready to publish.")).toBeVisible();
    view.rerender(<AssessmentQuestionAuthoring {...props} assessment={{ ...current, updated_at: "2026-01-02T00:00:00Z", questions: [{ ...question, explanation: "New explanation" }] }} section="publish" />);
    expect(screen.getByText("Ready to publish.")).toBeVisible();

    const oldCheck = deferred<Awaited<ReturnType<typeof validateAssessmentStructure>>>();
    vi.mocked(validateAssessmentStructure).mockReturnValueOnce(oldCheck.promise);
    fireEvent.click(checkButton());
    const changed = { ...current, questions: [{ ...question, rubric_criteria: [], accepted_answer_groups: [] }] };
    view.rerender(<AssessmentQuestionAuthoring {...props} assessment={changed} section="publish" />);
    await act(async () => oldCheck.resolve(ready));
    expect(screen.queryByText("Ready to publish.")).not.toBeInTheDocument();
    expect(screen.getByText(/Check readiness again/)).toBeVisible();
    vi.mocked(validateAssessmentStructure).mockResolvedValueOnce(ready);
    fireEvent.click(checkButton());
    expect(await screen.findByText("Ready to publish.")).toBeVisible();
  });
});

describe("Focused question navigation", () => {
  const second = { ...copiedQuestion, id: 12, position: 2, prompt: "Second saved question" };
  const draft = { ...assessment, questions: [copiedQuestion, second], total_points: 4 };
  const props = {
    availableSkills: [{ id: 5, name: "Evidence" }],
    skillLoadState: "loaded" as const,
    skillLoadError: null,
    onRetrySkillLoad: vi.fn(),
    onPublish: vi.fn(),
    isPublishing: false,
    publishReport: null,
    publishError: null,
  };

  it("preserves the selected ID across a reordered refresh and protects local work when switching", async () => {
    const { rerender } = render(<AssessmentQuestionAuthoring assessment={draft} {...props} />);
    expect(screen.getAllByRole("article")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Jump to question"), { target: { value: "12" } });
    await waitFor(() => expect(screen.getByRole("article", { name: "Question 2 editor" })).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    const prompt = screen.getByLabelText("Question prompt");
    fireEvent.change(prompt, { target: { value: "A local edit to the second question" } });
    rerender(<AssessmentQuestionAuthoring assessment={{ ...draft, questions: [
      { ...second, position: 1, prompt: "New saved second question" }, { ...copiedQuestion, position: 2 },
    ] }} {...props} />);
    expect(screen.getByLabelText("Jump to question")).toHaveValue("12");
    expect(prompt).toHaveValue("A local edit to the second question");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(prompt).toHaveValue("A local edit to the second question");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Discard and switch" }));
    expect(screen.getByLabelText("Jump to question")).toHaveValue("11");
    expect(screen.queryByLabelText("Question prompt")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: copiedQuestion.prompt })).toBeInTheDocument();
  });

  it("keeps a later return to the original prompt through a pending PATCH and reload", async () => {
    const confirmed = { ...copiedQuestion, prompt: "Submitted prompt", points: 3 };
    let complete: (value: Awaited<ReturnType<typeof updateQuestion>>) => void = () => undefined;
    vi.mocked(updateQuestion).mockReturnValueOnce(new Promise((resolve) => { complete = resolve; }));
    function Harness() {
      const [current, setCurrent] = useState(draft);
      return <AssessmentQuestionAuthoring assessment={current} {...props} reloadAssessment={async () => {
        const next = { ...draft, questions: [confirmed, second], total_points: 5 };
        setCurrent(next);
        return next;
      }} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    const prompt = screen.getByLabelText("Question prompt");
    fireEvent.change(prompt, { target: { value: confirmed.prompt } });
    const form = prompt.closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(updateQuestion).toHaveBeenCalledTimes(1);
    expect(prompt).toBeEnabled();
    fireEvent.change(prompt, { target: { value: copiedQuestion.prompt } });
    await act(async () => complete({ ok: true, status: 200, data: confirmed }));
    expect(prompt).toHaveValue(copiedQuestion.prompt);
    expect(screen.getByLabelText("Points")).toHaveValue(3);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    vi.mocked(updateQuestion).mockResolvedValueOnce({ ok: true, status: 200, data: { ...confirmed, prompt: copiedQuestion.prompt } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(updateQuestion).toHaveBeenLastCalledWith(4, 11, expect.objectContaining({
      prompt: copiedQuestion.prompt, points: 3,
    }), expect.any(AbortSignal));
  });

  it("selects a newly created saved ID after the full reload", async () => {
    vi.mocked(createQuestion).mockResolvedValueOnce({ ok: true, status: 201, data: second });
    function Harness() {
      const [current, setCurrent] = useState({ ...draft, questions: [copiedQuestion] });
      return <AssessmentQuestionAuthoring assessment={current} {...props} reloadAssessment={async () => {
        setCurrent(draft);
        return draft;
      }} />;
    }
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Add blank question" }));
    expect(screen.queryByRole("article")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Question prompt"), { target: { value: second.prompt } });
    fireEvent.click(screen.getByRole("button", { name: "Save question" }));
    expect(await screen.findByRole("heading", { name: second.prompt })).toBeInTheDocument();
    expect(screen.getByLabelText("Jump to question")).toHaveValue("12");
    expect(screen.getAllByRole("article")).toHaveLength(1);
  });

  it("requires a deliberate reload after an uncertain receipt and retains the active input", async () => {
    vi.mocked(updateQuestion).mockResolvedValueOnce({ ok: false, status: 502, fieldErrors: {}, nonFieldError: null });
    const reloadAssessment = vi.fn().mockResolvedValue(draft);
    render(<AssessmentQuestionAuthoring assessment={draft} {...props} reloadAssessment={reloadAssessment} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit question" }));
    const prompt = screen.getByLabelText("Question prompt");
    fireEvent.change(prompt, { target: { value: "Keep this unverified prompt" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    const retry = await screen.findByRole("button", { name: /reload latest draft/i });
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(reloadAssessment).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled());
    expect(prompt).toHaveValue("Keep this unverified prompt");
    expect(updateQuestion).toHaveBeenCalledTimes(1);
  });
});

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
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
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
    await user.click(screen.getByRole("button", { name: "Add questions" }));
    await user.click(screen.getByRole("button", { name: "Add from Question Bank" }));
    await user.click(await screen.findByRole("radio", { name: /Copied bank question/ }));
    await user.click(screen.getByRole("button", { name: "Add selected question" }));
    expect(await screen.findByText("Question added from Question Bank.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Copied bank question" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit question" })).toBeInTheDocument();
    expect(bankMocks.add).toHaveBeenCalledWith(4, 7, expect.any(AbortSignal));
  });

  it("closes a selector opened for an offering when the draft offering changes", async () => {
    const user = userEvent.setup();
    const props = { availableSkills: [], skillLoadState: "loaded" as const, skillLoadError: null, onRetrySkillLoad: () => undefined, onAssessmentChanged: () => undefined, onPublish: () => undefined, isPublishing: false, publishReport: null, publishError: null };
    const { rerender } = render(<AssessmentQuestionAuthoring assessment={assessment} {...props} />);
    await user.click(screen.getByRole("button", { name: "Add questions" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
    expect(screen.getByRole("button", { name: "Add blank question" })).toBeEnabled();
    expect(screen.getByText("No questions saved yet.")).toBeInTheDocument();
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
      screen.getByText("No active Skills are configured for this Subject by grade."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add questions" }));
    fireEvent.click(screen.getByRole("button", { name: "Add blank question" }));
    expect(
      screen.getAllByText(
        "No active Skills are configured for this Subject by grade.",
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
