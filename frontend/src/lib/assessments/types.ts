import { parseSkillList, type SkillRecord } from "@/lib/academics/types";

export const ASSESSMENT_STATUSES = [
  "DRAFT",
  "FOR_REVIEW",
  "APPROVED",
  "PUBLISHED",
  "CLOSED",
  "ARCHIVED",
] as const;

export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export const ASSESSMENT_METADATA_LIMITS = {
  title: 200,
  subject: 100,
  grade_level: 50,
  duration_minutes: 600,
} as const;

export interface AssessmentMetadataInput {
  title: string;
  description: string;
  instructions: string;
  subject: string;
  grade_level: string;
  duration_minutes: number | null;
}

export type AssessmentMetadataField = keyof AssessmentMetadataInput;

export type AssessmentFieldErrors = Partial<
  Record<AssessmentMetadataField, string>
>;

export const QUESTION_LIMITS = {
  minimum_points: 1,
  maximum_points: 100,
} as const;

export interface QuestionInput {
  prompt: string;
  position: number;
  points: number;
  skillIds: number[];
}

export interface QuestionUpdateInput {
  prompt: string;
  points: number;
  skillIds: number[];
}

export interface QuestionPositionUpdateInput {
  position: number;
}

export type QuestionInputField = keyof QuestionInput;
export type QuestionFieldErrors = Partial<
  Record<QuestionInputField, string>
>;

export interface ChoiceInput {
  text: string;
  position: number;
  is_correct: boolean;
}

export interface ChoiceTextUpdateInput {
  text: string;
}

export interface ChoiceCorrectUpdateInput {
  is_correct: boolean;
}

export interface ChoicePositionUpdateInput {
  position: number;
}

export type ChoiceInputField = keyof ChoiceInput;
export type ChoiceFieldErrors = Partial<Record<ChoiceInputField, string>>;

export interface ChoiceRecord {
  id: number;
  text: string;
  position: number;
  is_correct: boolean;
}

export interface QuestionRecord {
  id: number;
  prompt: string;
  position: number;
  points: number;
  explanation: string;
  choices: ChoiceRecord[];
  skills: SkillRecord[];
}

export interface AssessmentListItem {
  id: number;
  title: string;
  subject: string;
  grade_level: string;
  status: AssessmentStatus;
  duration_minutes: number | null;
  question_count: number;
  total_points: number;
  created_at: string;
  updated_at: string;
}

export interface AssessmentDetail {
  id: number;
  created_by: number;
  title: string;
  description: string;
  instructions: string;
  subject: string;
  grade_level: string;
  status: AssessmentStatus;
  duration_minutes: number | null;
  total_points: number;
  created_at: string;
  updated_at: string;
  questions: QuestionRecord[];
}

export interface AssessmentValidationError {
  code: string;
  message: string;
  question_id?: number;
  question_position?: number;
  choice_id?: number;
  choice_position?: number;
}

export interface AssessmentValidationReport {
  valid: boolean;
  errors: AssessmentValidationError[];
}

export type SuccessParser<T> = (value: unknown) => T | null;

const SAFE_VALIDATION_ERROR_CODE = /^[A-Za-z0-9_.-]{1,100}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isIntegerAtLeast(value: unknown, minimum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= minimum
  );
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isAssessmentStatus(value: unknown): value is AssessmentStatus {
  return (
    typeof value === "string" &&
    ASSESSMENT_STATUSES.some((status) => status === value)
  );
}

function parseNullablePositiveInteger(value: unknown): number | null | false {
  if (value === null) {
    return null;
  }

  return isIntegerAtLeast(value, 1) ? value : false;
}

export function parseChoiceRecord(value: unknown): ChoiceRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, text, position, is_correct } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(text) ||
    !isIntegerAtLeast(position, 1) ||
    typeof is_correct !== "boolean"
  ) {
    return null;
  }

  return { id, text, position, is_correct };
}

function parseArray<T>(
  value: unknown,
  parser: SuccessParser<T>,
): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const parsed = [];
  for (const item of value) {
    const parsedItem = parser(item);
    if (!parsedItem) {
      return null;
    }
    parsed.push(parsedItem);
  }

  return parsed;
}

export function parseChoiceList(value: unknown): ChoiceRecord[] | null {
  return parseArray(value, parseChoiceRecord);
}

export function parseQuestionRecord(value: unknown): QuestionRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, prompt, position, points, explanation } = value;
  const choices = parseChoiceList(value.choices);
  const skills = parseSkillList(value.skills);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(prompt) ||
    !isIntegerAtLeast(position, 1) ||
    !isIntegerAtLeast(points, 1) ||
    points > 100 ||
    !isString(explanation) ||
    !choices ||
    !skills
  ) {
    return null;
  }

  return { id, prompt, position, points, explanation, choices, skills };
}

export function parseQuestionList(value: unknown): QuestionRecord[] | null {
  return parseArray(value, parseQuestionRecord);
}

export function parseAssessmentListItem(
  value: unknown,
): AssessmentListItem | null {
  if (!isRecord(value)) {
    return null;
  }

  const duration = parseNullablePositiveInteger(value.duration_minutes);
  const {
    id,
    title,
    subject,
    grade_level,
    status,
    question_count,
    total_points,
    created_at,
    updated_at,
  } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(title) ||
    !isString(subject) ||
    !isString(grade_level) ||
    !isAssessmentStatus(status) ||
    duration === false ||
    !isIntegerAtLeast(question_count, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !isNonEmptyString(created_at) ||
    !isNonEmptyString(updated_at)
  ) {
    return null;
  }

  return {
    id,
    title,
    subject,
    grade_level,
    status,
    duration_minutes: duration,
    question_count,
    total_points,
    created_at,
    updated_at,
  };
}

export function parseAssessmentList(
  value: unknown,
): AssessmentListItem[] | null {
  return parseArray(value, parseAssessmentListItem);
}

export function parseAssessmentDetail(
  value: unknown,
): AssessmentDetail | null {
  if (!isRecord(value)) {
    return null;
  }

  const duration = parseNullablePositiveInteger(value.duration_minutes);
  const questions = parseQuestionList(value.questions);
  const {
    id,
    created_by,
    title,
    description,
    instructions,
    subject,
    grade_level,
    status,
    total_points,
    created_at,
    updated_at,
  } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(created_by, 1) ||
    !isString(title) ||
    !isString(description) ||
    !isString(instructions) ||
    !isString(subject) ||
    !isString(grade_level) ||
    !isAssessmentStatus(status) ||
    duration === false ||
    !isIntegerAtLeast(total_points, 0) ||
    !isNonEmptyString(created_at) ||
    !isNonEmptyString(updated_at) ||
    !questions
  ) {
    return null;
  }

  return {
    id,
    created_by,
    title,
    description,
    instructions,
    subject,
    grade_level,
    status,
    duration_minutes: duration,
    total_points,
    created_at,
    updated_at,
    questions,
  };
}

function parseOptionalInteger(
  value: unknown,
): number | undefined | false {
  if (value === undefined) {
    return undefined;
  }

  return isIntegerAtLeast(value, 1) ? value : false;
}

function parseValidationError(
  value: unknown,
): AssessmentValidationError | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, message } = value;
  if (
    !isNonEmptyString(code) ||
    !SAFE_VALIDATION_ERROR_CODE.test(code) ||
    !isNonEmptyString(message)
  ) {
    return null;
  }

  const questionId = parseOptionalInteger(value.question_id);
  const questionPosition = parseOptionalInteger(value.question_position);
  const choiceId = parseOptionalInteger(value.choice_id);
  const choicePosition = parseOptionalInteger(value.choice_position);
  if (
    questionId === false ||
    questionPosition === false ||
    choiceId === false ||
    choicePosition === false
  ) {
    return null;
  }

  return {
    code,
    message,
    ...(questionId === undefined ? {} : { question_id: questionId }),
    ...(questionPosition === undefined
      ? {}
      : { question_position: questionPosition }),
    ...(choiceId === undefined ? {} : { choice_id: choiceId }),
    ...(choicePosition === undefined
      ? {}
      : { choice_position: choicePosition }),
  };
}

export function parseAssessmentValidationReport(
  value: unknown,
): AssessmentValidationReport | null {
  if (!isRecord(value) || typeof value.valid !== "boolean") {
    return null;
  }

  const errors = parseArray(value.errors, parseValidationError);
  if (!errors || (value.valid && errors.length > 0)) {
    return null;
  }

  return { valid: value.valid, errors };
}
