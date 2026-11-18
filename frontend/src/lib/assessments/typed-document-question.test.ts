import { describe, expect, it } from "vitest";
import { parseTypedDocumentQuestion, type TypedDocumentQuestion } from "./typed-document-question";
import { parseAiQuestionBatchInput, parseAiQuestionBatchResult, parseDocumentQuestionDraftGenerateResult } from "./types";

const variants: TypedDocumentQuestion[] = [
  { question_type: "TRUE_FALSE", correct_answer: true },
  { question_type: "SHORT_ANSWER", accepted_answer_groups: [{ alternatives: ["cells"] }] },
  { question_type: "ENUMERATION", accepted_answer_groups: [{ alternatives: ["cells"] }, { alternatives: ["tissue"] }] },
  { question_type: "ESSAY", rubric_criteria: [{ title: "Accuracy", description: "Uses the source.", max_points: 1 }] },
];
const operationId = "00000000-0000-4000-8000-000000000001";

describe("typed document draft contracts", () => {
  it.each(variants)("round-trips $question_type generation, frozen batch input and native insertion response", (questionData) => {
    expect(parseTypedDocumentQuestion(questionData, 1)).toEqual(questionData);
    const draft = { draft_id: operationId, prompt: "Explain cells.", points: 1, explanation: "Assesses cells.",
      difficulty: "medium", skill: { id: 7, code: "CELLS", name: "Cells" }, choices: [],
      question_data: questionData, source_quote: "Cells form tissue." };
    const response = { source: "CLOUDFLARE", fallback_reason: null, drafts: [draft] };
    expect(parseDocumentQuestionDraftGenerateResult(response, { skillId: 7, count: 1, difficulty: "medium", questionType: questionData.question_type })).not.toBeNull();
    expect(parseDocumentQuestionDraftGenerateResult(response, { skillId: 7, count: 1, difficulty: "medium" })).toBeNull();
    const input = parseAiQuestionBatchInput({ operation_id: operationId, drafts: [{ draft_id: operationId, prompt: draft.prompt, points: 1, skill_id: 7, choices: [], question_data: questionData }] });
    expect(input).not.toBeNull();
    const question = { id: 1, question_type: questionData.question_type, prompt: draft.prompt, points: 1, position: 1,
      explanation: "", skills: [{ id: 7, name: "Cells", is_active: true }],
      choices: questionData.question_type === "TRUE_FALSE" ? [
        { id: 1, text: "True", position: 1, is_correct: true }, { id: 2, text: "False", position: 2, is_correct: false },
      ] : [],
      accepted_answer_groups: "accepted_answer_groups" in questionData ? questionData.accepted_answer_groups.map((group, index) => ({ id: index + 1, position: index + 1, alternatives: group.alternatives.map((text, i) => ({ id: index * 10 + i + 1, text })) })) : [],
      rubric_criteria: "rubric_criteria" in questionData ? questionData.rubric_criteria.map((criterion, index) => ({ id: index + 1, position: index + 1, ...criterion })) : [],
    };
    expect(parseAiQuestionBatchResult({ operation_id: operationId, assessment_id: 4, questions: [question] }, 4, input!)).not.toBeNull();
    const snapshot = JSON.stringify(input);
    if ("rubric_criteria" in questionData) questionData.rubric_criteria[0].title = "Modified after snapshot";
    expect(JSON.stringify(input)).toBe(snapshot);
  });

  it.each([
    { question_type: "TRUE_FALSE", correct_answer: "true" },
    { question_type: "SHORT_ANSWER", accepted_answer_groups: [] },
    { question_type: "ESSAY", rubric_criteria: [] },
    { question_type: "UNKNOWN" },
  ])("rejects malformed type data %j", (value) => expect(parseTypedDocumentQuestion(value, 1)).toBeNull());
});
