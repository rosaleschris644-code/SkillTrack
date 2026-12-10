import type { PendingStudentAnswer } from "@/lib/assessments/types";

const PREFIX = "skilltrack:teacher-grading:v1:";
export const GRADING_DRAFT_TTL_MS = 30 * 60 * 1000;

export interface GradingDraftScope {
  teacherId: number;
  assessmentId: number;
  submissionId: number;
}

export interface TeacherGradingDraft {
  scores: Record<number, string>;
  feedback: string;
}

function submissionPrefix(scope: GradingDraftScope) {
  return `${PREFIX}${scope.teacherId}:${scope.assessmentId}:${scope.submissionId}:`;
}

function fresh(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) &&
    value <= Date.now() && Date.now() - value < GRADING_DRAFT_TTL_MS;
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function draftRubricShape(answer: PendingStudentAnswer): string {
  return JSON.stringify([answer.question_id, answer.question_points,
    answer.rubric_criteria.map(({ id, position, max_points }) => [id, position, max_points])]);
}

export function readGradingDraft(scope: GradingDraftScope, answer: PendingStudentAnswer): TeacherGradingDraft | null {
  try {
    const key = submissionPrefix(scope) + answer.id;
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!record(value) || !["feedback,savedAt,scores", "feedback,rubric,savedAt,scores"].includes(Object.keys(value).sort().join()) ||
      ("rubric" in value && value.rubric !== draftRubricShape(answer)) ||
      !fresh(value.savedAt) || !record(value.scores) ||
      typeof value.feedback !== "string" || value.feedback.length > 5000 ||
      Object.entries(value.scores).some(([id, score]) => {
        const criterion = answer.rubric_criteria.find((item) => String(item.id) === id);
        return !criterion || typeof score !== "string" || score.length > 10 ||
          (score !== "" && (!/^-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(score) ||
            !Number.isFinite(Number(score))));
      })) {
      sessionStorage.removeItem(key);
      return null;
    }
    return { scores: value.scores as Record<number, string>, feedback: value.feedback };
  } catch {
    // Malformed or inaccessible browser storage never affects grading APIs.
    clearGradingDraft(scope, answer.id);
    return null;
  }
}

export function writeGradingDraft(scope: GradingDraftScope, answerId: number, draft: TeacherGradingDraft, answer?: PendingStudentAnswer): boolean {
  try {
    const key = submissionPrefix(scope) + answerId;
    if (!Object.values(draft.scores).some((score) => score !== "") && !draft.feedback) {
      sessionStorage.removeItem(key);
    } else {
      const rubric = answer ? draftRubricShape(answer) : undefined;
      sessionStorage.setItem(key, JSON.stringify({ ...draft, rubric, savedAt: Date.now() }));
    }
    return true;
  } catch {
    return false;
  }
}

export function clearGradingDraft(scope: GradingDraftScope, answerId: number) {
  try { sessionStorage.removeItem(submissionPrefix(scope) + answerId); } catch { /* Storage may be disabled. */ }
}

export function pruneGradingDrafts(scope: GradingDraftScope, pendingAnswerIds: number[]) {
  try {
    const prefix = submissionPrefix(scope);
    const keys = Array.from({ length: sessionStorage.length }, (_, index) => sessionStorage.key(index));
    for (const key of keys) {
      if (key?.startsWith(prefix) && !pendingAnswerIds.some((id) => key === prefix + id)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch { /* Storage may be disabled. */ }
}

function selectionKey(teacherId: number, assessmentId: number) {
  return `${PREFIX}${teacherId}:${assessmentId}:selected`;
}

export function rememberGradingSubmission(scope: GradingDraftScope) {
  try {
    sessionStorage.setItem(selectionKey(scope.teacherId, scope.assessmentId), JSON.stringify({
      submissionId: scope.submissionId, savedAt: Date.now(),
    }));
  } catch { /* The queue also works without storage. */ }
}

export function readGradingSubmission(teacherId: number, assessmentId: number): number | undefined {
  try {
    const key = selectionKey(teacherId, assessmentId);
    const raw = sessionStorage.getItem(key);
    if (!raw) return undefined;
    const value: unknown = JSON.parse(raw);
    if (record(value) && Object.keys(value).sort().join() === "savedAt,submissionId" &&
      fresh(value.savedAt) && typeof value.submissionId === "number" &&
      Number.isSafeInteger(value.submissionId) && value.submissionId > 0) return value.submissionId;
    sessionStorage.removeItem(key);
  } catch { /* Ignore malformed or inaccessible storage. */ }
  return undefined;
}
