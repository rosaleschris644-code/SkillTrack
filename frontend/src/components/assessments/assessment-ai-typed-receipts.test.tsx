import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, expect, it, vi } from "vitest";
import {
  AssessmentAiQuestionAssistant, type AssessmentAiQuestionAssistantHandle,
} from "./assessment-ai-question-assistant";
import type { QuestionRecord } from "@/lib/assessments/types";
import { trimDjangoWhitespace, type TypedDocumentQuestion } from "@/lib/assessments/typed-document-question";

const initial = {
  ESSAY: { question_type: "ESSAY", rubric_criteria: [{ title: "Accuracy", description: "Explain the evidence.", max_points: 1 }] },
  SHORT_ANSWER: { question_type: "SHORT_ANSWER", accepted_answer_groups: [{ alternatives: ["cells"] }] },
  ENUMERATION: { question_type: "ENUMERATION", accepted_answer_groups: [{ alternatives: ["cells"] }] },
} satisfies Record<string, TypedDocumentQuestion>;
type Kind = keyof typeof initial;
const prompt = "Identify the relevant evidence.";
const skill = { id: 7, name: "Cells", is_active: true };

function canonicalSaved(data: TypedDocumentQuestion, index: number): QuestionRecord {
  return {
    id: 90 + index, question_type: data.question_type, prompt, points: 1, position: index,
    explanation: "", choices: [], skills: [skill],
    accepted_answer_groups: "accepted_answer_groups" in data
      ? data.accepted_answer_groups.map(({ alternatives }, group) => ({
        id: 200 + group, position: group + 1, alternatives: alternatives.map((text, answer) => ({
          id: 300 + answer + group * 10, text: text.trim(),
        })),
      })) : [],
    rubric_criteria: "rubric_criteria" in data
      ? data.rubric_criteria.map(({ title, description, max_points }, criterion) => ({
        id: 400 + criterion, position: criterion + 1, title: title.trim(), description: description.trim(), max_points,
      })) : [],
  };
}
async function setup(kind: Kind, beforeReceipt?: Promise<void>, changeReceipt?: (question: QuestionRecord) => QuestionRecord) {
  const saved: QuestionRecord[] = [];
  const requests: { question_data: TypedDocumentQuestion }[] = [];
  const refresh = vi.fn(async () => [...saved]);
  const lock = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    if (url.endsWith("/generate-from-document")) return Response.json({
      source: "GEMINI", fallback_reason: null, drafts: [{
        draft_id: "23de6a74-cd77-4dae-81df-42f25ce54629", prompt, points: 1,
        explanation: "Fictional exercise.", difficulty: "medium", choices: [],
        skill: { id: skill.id, name: skill.name, code: "SK-7" }, source_quote: "Cells form tissue.",
        question_data: initial[kind],
      }],
    });
    expect(url).toBe("/api/assessments/4/ai-question-drafts/approve");
    const input = JSON.parse(String(init.body));
    requests.push(input);
    if (beforeReceipt) await beforeReceipt;
    const question = canonicalSaved(input.question_data, saved.length + 1);
    saved.push(question);
    return Response.json(changeReceipt ? changeReceipt(question) : question, {status: 201});
  }));
  const ref = createRef<AssessmentAiQuestionAssistantHandle>();
  render(<AssessmentAiQuestionAssistant ref={ref} assessmentId={4} availableSkills={[skill]}
    skillLoadState="loaded" skillLoadError={null} onRetrySkillLoad={() => {}} curriculumContext={null}
    onQuestionAdded={vi.fn()} onHide={vi.fn()} onBatchAdded={refresh} onBatchLockChange={lock}
    readSavedQuestionIds={() => new Set(saved.map(({id}) => id))} />);
  act(() => ref.current?.openMethod("document"));
  const modal = within(screen.getByRole("dialog"));
  fireEvent.change(modal.getByLabelText("Learning material"), {
    target: {files: [new File(["Fictional"], "lesson.pdf", {type: "application/pdf"})]},
  });
  fireEvent.change(modal.getByLabelText("Document question type"), {target: {value: kind}});
  fireEvent.click(modal.getByRole("button", {name: "Generate questions"}));
  await modal.findByRole("navigation", {name: "Generated question drafts"});
  fireEvent.click(modal.getByRole("button", {name: "Edit and add"}));
  return {modal, requests, saved, refresh, lock};
}

afterEach(() => vi.unstubAllGlobals());

it("uses Django boundary whitespace without removing a byte-order mark or internal spaces", () => {
  expect(trimDjangoWhitespace("\u0085 \ufeffCells  and tissue\u001c")).toBe("\ufeffCells  and tissue");
});

it("accepts a canonical Essay receipt, confirms saved ID, and forbids Bank reuse", async () => {
  const {modal, saved, requests, refresh} = await setup("ESSAY");
  fireEvent.change(modal.getByLabelText("Rubric title 1"), {target: {value: "Factual precision"}});
  fireEvent.click(modal.getByRole("button", {name: "Add to assessment"}));
  await modal.findByText("Question added. Assessment refreshed.");
  expect(requests).toHaveLength(1);
  expect(saved.map(({id}) => id)).toEqual([91]);
  expect(refresh).toHaveBeenCalledWith(1,[91]);
  expect(modal.queryByRole("button", {name: "Save to Question Bank"})).toBeNull();
});

it.each(["ESSAY", "SHORT_ANSWER", "ENUMERATION"] as const)(
  "confirms an individual %s insertion after normalizing edited text",
  async (kind) => {
    const {modal, requests, saved, refresh, lock} = await setup(kind);
    const field = kind === "ESSAY" ? "Rubric title 1" : "Accepted answers 1";
    fireEvent.change(modal.getByLabelText(field), {
      target: {value: kind === "ESSAY" ? " Factual  precision " : " cells  and tissue \n organs "},
    });
    if (kind === "ESSAY") {
      fireEvent.change(modal.getByLabelText("Grading guidance 1"), {target: {value: " Use the evidence. "}});
    }
    fireEvent.click(modal.getByRole("checkbox", {name: /I reviewed this question/}));
    const add = modal.getByRole("button", {name: "Add to assessment"});
    fireEvent.click(add);
    await modal.findByText("Question added. Assessment refreshed.");
    const expected = kind === "ESSAY"
      ? {question_type: kind, rubric_criteria: [{title: "Factual  precision", description: "Use the evidence.", max_points: 1}]}
      : {question_type: kind, accepted_answer_groups: [{alternatives: ["cells  and tissue", "organs"]}]};
    expect(requests).toHaveLength(1);
    expect(requests[0].question_data).toEqual(expected);
    expect(saved).toEqual([canonicalSaved(expected as TypedDocumentQuestion, 1)]);
    expect(saved.reduce((points, question) => points + question.points, 0)).toBe(1);
    expect(refresh).toHaveBeenCalledExactlyOnceWith(1, [91]);
    expect(lock).toHaveBeenLastCalledWith(false);
    expect(modal.queryByRole("navigation", {name: "Generated question drafts"})).toBeNull();
    expect(modal.queryByRole("button", {name: "Add to assessment"})).toBeNull();
    expect(modal.queryByRole("button", {name: "Check saved draft after AI addition"})).toBeNull();
    expect(modal.queryByRole("button", {name: "Save to Question Bank"})).toBeNull();
  },
);

it.each(["ESSAY", "SHORT_ANSWER", "ENUMERATION"] as const)(
  "keeps a contradictory %s receipt in read-only recovery",
  async (kind) => {
    const changeReceipt = (question: QuestionRecord): QuestionRecord => kind === "ESSAY"
      ? {...question, rubric_criteria: question.rubric_criteria.map((item) => ({...item, title: "Different criterion"}))}
      : {...question, accepted_answer_groups: question.accepted_answer_groups.map((group) => ({
        ...group, alternatives: group.alternatives.map((answer) => ({...answer, text: "Different answer"})),
      }))};
    const {modal, requests, refresh, lock} = await setup(kind, undefined, changeReceipt);
    fireEvent.click(modal.getByRole("button", {name: "Add to assessment"}));
    const check = await modal.findByRole("button", {name: "Check saved draft after AI addition"});
    expect(lock).toHaveBeenLastCalledWith(true);
    expect(refresh).not.toHaveBeenCalled();
    fireEvent.click(check);
    await modal.findByText(/The addition is still unconfirmed/);
    expect(refresh).toHaveBeenCalledExactlyOnceWith(0, undefined);
    expect(requests).toHaveLength(1);
    expect(modal.queryByText("Question added. Assessment refreshed.")).toBeNull();
  },
);

it("guards duplicate dispatch in one React batch and holds a pending single through dismissal", async () => {
  let release!: () => void;
  const pendingReceipt = new Promise<void>((resolve) => { release = resolve; });
  const {modal, requests, saved, refresh, lock} = await setup("ESSAY", pendingReceipt);
  const review = modal.getByRole("checkbox", {name: /I reviewed this question/});
  fireEvent.click(review);
  expect(review).toBeChecked();
  fireEvent.change(modal.getByLabelText("Rubric title 1"), {target: {value: "Independent review criterion"}});
  expect(review).not.toBeChecked();
  const add = modal.getByRole("button", {name: "Add to assessment"});
  act(() => {
    fireEvent.click(add);
    fireEvent.click(add);
  });
  expect(requests).toHaveLength(1);
  expect(lock).toHaveBeenLastCalledWith(true);
  expect(modal.getByLabelText("Rubric title 1")).toBeDisabled();
  fireEvent.click(modal.getByRole("button", {name: "Hide AI assistant"}));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(lock).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole("button", {name: "Resume AI assistant"})).toBeVisible();
  await act(async () => release());
  expect(requests).toHaveLength(1);
  expect(saved.map(({id})=>id)).toEqual([91]);
  expect(refresh).toHaveBeenCalledExactlyOnceWith(1,[91]);
  expect(lock).toHaveBeenLastCalledWith(false);
});
