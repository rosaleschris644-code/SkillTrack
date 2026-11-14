export interface AnswerReview {
  assignment_id: number; submission_id: number | null; available: boolean;
  questions: { question_id: number; prompt: string; submitted: string[]; correct: string[][] }[];
}
const object = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const exact = (v: unknown, keys: string[]): v is Record<string, unknown> => object(v)
  && Object.keys(v).length === keys.length && keys.every((key) => Object.hasOwn(v, key));
const id = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((item) => typeof item === "string");
export function parseAnswerReview(value: unknown, assignmentId: number): AnswerReview | null {
  if (!exact(value, ["assignment_id", "submission_id", "available", "questions"]) || value.assignment_id !== assignmentId
    || typeof value.available !== "boolean" || !Array.isArray(value.questions)) return null;
  if (!value.available) return value.submission_id === null && value.questions.length === 0
    ? { assignment_id: assignmentId, submission_id: null, available: false, questions: [] } : null;
  if (!id(value.submission_id)) return null;
  const seen = new Set<number>();
  for (const q of value.questions) {
    if (!exact(q, ["question_id", "prompt", "submitted", "correct"]) || !id(q.question_id) || seen.has(q.question_id)
      || typeof q.prompt !== "string" || !strings(q.submitted) || !Array.isArray(q.correct) || !q.correct.every(strings)) return null;
    seen.add(q.question_id);
  }
  return value as unknown as AnswerReview;
}
