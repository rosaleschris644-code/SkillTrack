import { afterEach, describe, expect, it, vi } from "vitest";
import { approveAiQuestionBatch } from "./client";
import { parseAiQuestionBatchInput, parseAiQuestionBatchResult, parseAiQuestionBatchError } from "./types";

const operation_id = "11111111-1111-4111-8111-111111111111";
const draft = { draft_id: "draft-1", prompt: "Reviewed?", points: 2, skill_id: 7,
  choices: ["A", "B", "C", "D"].map((text, index) => ({ text, is_correct: index === 0 })) };
const input = { operation_id, drafts: [draft] };
const question = { id: 12, question_type: "MCQ", prompt: draft.prompt, position: 3, points: 2,
  explanation: "", accepted_answer_groups: [], rubric_criteria: [],
  skills: [{ id: 7, name: "Cells", is_active: true }],
  choices: draft.choices.map((choice, index) => ({ id: 20 + index, position: index + 1, ...choice })) };
const output = { operation_id, assessment_id: 4, questions: [question] };
afterEach(() => vi.unstubAllGlobals());

describe("reviewed AI question batch contract", () => {
  it.each([1, 2, 3])("accepts %s ordered drafts without mutating input", (count) => {
    const value = { operation_id, drafts: Array.from({ length: count }, (_, index) => ({ ...draft, draft_id: `draft-${index}` })) };
    const before = JSON.stringify(value);
    expect(parseAiQuestionBatchInput(value)?.drafts).toHaveLength(count);
    expect(JSON.stringify(value)).toBe(before);
  });
  it.each([
    null, [], { ...input, extra: true }, { ...input, operation_id: "bad" },
    { ...input, drafts: [] }, { ...input, drafts: Array(4).fill(draft) },
    { ...input, drafts: [draft, draft] }, { ...input, drafts: [{ ...draft, points: true }] },
    { ...input, drafts: [{ ...draft, points: 101 }] },
    { ...input, drafts: [{ ...draft, skill_id: Number.MAX_SAFE_INTEGER + 1 }] },
    { ...input, drafts: [{ ...draft, prompt: " " }] },
    { ...input, drafts: [{ ...draft, extra: true }] },
    { ...input, drafts: [{ ...draft, choices: draft.choices.slice(1) }] },
    { ...input, drafts: [{ ...draft, choices: draft.choices.map((c) => ({ ...c, is_correct: false })) }] },
    { ...input, drafts: [{ ...draft, choices: draft.choices.map((c) => ({ ...c, text: "duplicate" })) }] },
    { ...input, drafts: [{ ...draft, choices: [{ ...draft.choices[0], secret: true }, ...draft.choices.slice(1)] }] },
  ])("rejects malformed request %j", (value) => expect(parseAiQuestionBatchInput(value)).toBeNull());
  it("rejects inherited fields", () => {
    expect(parseAiQuestionBatchInput(Object.assign(Object.create({ operation_id }), { drafts: [draft], extra: true }))).toBeNull();
  });
  it("validates original confirmed response, including replay", () => {
    expect(parseAiQuestionBatchResult(output, 4, input)).toEqual(output);
  });
  it.each([
    { ...output, operation_id: "22222222-2222-4222-8222-222222222222" },
    { ...output, assessment_id: 5 }, { ...output, extra: true }, { ...output, questions: [] },
    ...[{ ...question, id: 0 }, { ...question, prompt: "Different" }, { ...question, points: 3 },
      { ...question, secret: "private" }, { ...question, skills: [{ id: 8, name: "Wrong", is_active: true }] },
      { ...question, choices: [{ ...question.choices[0], is_correct: false }, ...question.choices.slice(1)] },
    ].map((q) => ({ ...output, questions: [q] })),
  ])("rejects uncorrelated/malformed response %j", (value) => expect(parseAiQuestionBatchResult(value, 4, input)).toBeNull());
  it("rejects duplicate question IDs and nonconsecutive positions", () => {
    const two = { ...input, drafts: [draft, { ...draft, draft_id: "draft-2" }] };
    expect(parseAiQuestionBatchResult({ ...output, questions: [question, question] }, 4, two)).toBeNull();
    expect(parseAiQuestionBatchResult({ ...output, questions: [question, { ...question, id: 13, position: 9 }] }, 4, two)).toBeNull();
  });
  it("only permits exact safe domain errors", () => {
    const error = { code: "ai_batch.idempotency_conflict", detail: "This operation UUID was already used for different question drafts." };
    expect(parseAiQuestionBatchError(error, 409)).toEqual(error);
    expect(parseAiQuestionBatchError(error, 400)).toBeNull();
    expect(parseAiQuestionBatchError({ ...error, detail: "private" }, 409)).toBeNull();
    expect(parseAiQuestionBatchError(JSON.parse('{"__proto__":{"code":"ai_batch.conflict"},"detail":"private","extra":true}'), 409)).toBeNull();
  });
  it.each([200, 201])("loads strict HTTP %s with same-origin, no-store and cancellation", async (status) => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(output), { status }));
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    expect(await approveAiQuestionBatch(4, input, signal)).toEqual({ ok: true, status, data: output });
    expect(fetch).toHaveBeenCalledExactlyOnceWith("/api/assessments/4/ai-question-drafts/approve-batch", expect.objectContaining({
      method: "POST", credentials: "same-origin", cache: "no-store", signal, body: JSON.stringify(input),
    }));
  });
  it.each([401, 403, 404, 409, 503])("never reports HTTP %s as success", async (status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status })));
    expect((await approveAiQuestionBatch(4, input, new AbortController().signal)).ok).toBe(false);
  });
  it("rejects malformed success and JSON without fabricating records", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("bad-json", { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...output, assessment_id: 9 }), { status: 200 })));
    for (let i = 0; i < 2; i++) expect(await approveAiQuestionBatch(4, input, new AbortController().signal)).toEqual({ ok: false, status: 502, error: null });
  });
  it("does not retry network failures or aborted calls", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("network"))
      .mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    vi.stubGlobal("fetch", fetch);
    await expect(approveAiQuestionBatch(4, input, new AbortController().signal)).rejects.toThrow("network");
    await expect(approveAiQuestionBatch(4, input, new AbortController().signal)).rejects.toThrow("aborted");
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
