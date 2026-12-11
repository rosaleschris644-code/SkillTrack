export type QuestionBankQuestionType = "MCQ";

// Match Django's boundary whitespace and Unicode code-point count for bank queries and writes.
export function normalizeBankText(value: string) {
  return value.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, "");
}
export type QuestionBankDifficulty = "easy" | "medium" | "hard";
export type QuestionBankDifficultyFilter =
  | QuestionBankDifficulty
  | "unspecified";

export interface QuestionBankCurriculumSubject {
  id: number;
  framework: { id: number; code: string; name: string };
  subject: { id: number; name: string };
  grade_level: { id: number; name: string; position: number };
  course_type: string | null;
  track: string | null;
  cluster: string;
  is_active: boolean;
}

export interface QuestionBankSkill {
  id: number;
  name: string;
}

export interface QuestionBankChoice {
  position: number;
  text: string;
  is_correct: boolean;
}

export interface QuestionBankListItem {
  id: number;
  curriculum_subject: QuestionBankCurriculumSubject;
  question_type: QuestionBankQuestionType;
  difficulty: QuestionBankDifficulty | null;
  prompt: string;
  points: number;
  skills: QuestionBankSkill[];
  created_at: string;
  updated_at: string;
}

export interface QuestionBankDetail extends QuestionBankListItem {
  explanation: string;
  choices: QuestionBankChoice[];
  creation_request_id: string;
}

export interface QuestionBankPage {
  items: QuestionBankListItem[];
  page: number;
  page_size: number;
  total: number;
}

export interface QuestionBankMutableInput {
  curriculum_subject_id: number;
  question_type: QuestionBankQuestionType;
  difficulty: QuestionBankDifficulty | null;
  prompt: string;
  explanation: string;
  points: number;
  choices: QuestionBankChoice[];
  skill_ids: number[];
}

export interface QuestionBankCreateInput extends QuestionBankMutableInput {
  creation_request_id: string;
}

export type QuestionBankUpdateInput = QuestionBankMutableInput;

export interface AddQuestionFromBankInput {
  bank_item_id: number;
}

export interface SaveQuestionToBankInput {
  question_id: number;
  creation_request_id: string;
  difficulty: QuestionBankDifficulty | null;
}

export type QuestionBankApiError =
  | {
      code: "question_bank.invalid_request";
      detail: "The Question Bank request is invalid.";
    }
  | {
      code: "question_bank.invalid_filter";
      detail: "The Question Bank filters are invalid.";
    }
  | {
      code: "question_bank.not_found";
      detail: "Question Bank item not found.";
    }
  | {
      code: "question_bank.idempotency_conflict";
      detail: "This creation request conflicts with an existing Question Bank item.";
    }
  | {
      code: "question_bank.assessment_not_draft";
      detail: "Questions can be added only to draft assessments.";
    }
  | {
      code: "question_bank.curriculum_mismatch";
      detail: "This Question Bank item does not match the assessment curriculum.";
    }
  | {
      code: "question_bank.invalid_source";
      detail: "This Question Bank item can no longer be added.";
    }
  | {
      code: "question_bank.add_conflict";
      detail: "The question could not be added because the assessment changed.";
    };

export interface QuestionBankListFilters {
  q?: string;
  grade_level_id?: number;
  subject_id?: number;
  curriculum_subject_id?: number;
  skill_id?: number;
  question_type?: QuestionBankQuestionType;
  difficulty?: QuestionBankDifficultyFilter;
  page?: number;
  page_size?: number;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const QUESTION_BANK_FILTER_KEYS = new Set([
  "q",
  "grade_level_id",
  "subject_id",
  "curriculum_subject_id",
  "skill_id",
  "question_type",
  "difficulty",
  "page",
  "page_size",
]);
const DIFFICULTIES = new Set<QuestionBankDifficulty>([
  "easy",
  "medium",
  "hard",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const actual = Object.keys(value);
  return actual.length === keys.length && actual.every((key) => keys.includes(key));
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTimestamp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= 64 &&
    /^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    !Number.isNaN(Date.parse(value))
  );
}

function parseReference(
  value: unknown,
  fields: readonly string[],
): Record<string, unknown> | null {
  if (!isRecord(value) || !hasExactKeys(value, fields)) return null;
  if (!isPositiveInteger(value.id) || typeof value.name !== "string") return null;
  return value;
}

function parseCurriculumSubject(
  value: unknown,
): QuestionBankCurriculumSubject | null {
  const keys = [
    "id",
    "framework",
    "subject",
    "grade_level",
    "course_type",
    "track",
    "cluster",
    "is_active",
  ] as const;
  if (!isRecord(value) || !hasExactKeys(value, keys)) return null;
  const framework = parseReference(value.framework, ["id", "code", "name"]);
  const subject = parseReference(value.subject, ["id", "name"]);
  const gradeLevel = parseReference(value.grade_level, ["id", "name", "position"]);
  if (
    !isPositiveInteger(value.id) ||
    !framework ||
    typeof framework.code !== "string" ||
    !subject ||
    !gradeLevel ||
    !isPositiveInteger(gradeLevel.position) ||
    !(value.course_type === null || typeof value.course_type === "string") ||
    !(value.track === null || typeof value.track === "string") ||
    typeof value.cluster !== "string" ||
    typeof value.is_active !== "boolean"
  ) {
    return null;
  }
  return {
    id: value.id,
    framework: framework as QuestionBankCurriculumSubject["framework"],
    subject: subject as QuestionBankCurriculumSubject["subject"],
    grade_level: gradeLevel as QuestionBankCurriculumSubject["grade_level"],
    course_type: value.course_type,
    track: value.track,
    cluster: value.cluster,
    is_active: value.is_active,
  };
}

function parseSkill(value: unknown): QuestionBankSkill | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["id", "name"]) ||
    !isPositiveInteger(value.id) ||
    typeof value.name !== "string"
  ) {
    return null;
  }
  return { id: value.id, name: value.name };
}

function parseChoice(value: unknown): QuestionBankChoice | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["position", "text", "is_correct"]) ||
    !isPositiveInteger(value.position) ||
    typeof value.text !== "string" ||
    typeof value.is_correct !== "boolean"
  ) {
    return null;
  }
  return {
    position: value.position,
    text: value.text,
    is_correct: value.is_correct,
  };
}

function parseArray<T>(value: unknown, parser: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;
  const parsed: T[] = [];
  for (const item of value) {
    const result = parser(item);
    if (!result) return null;
    parsed.push(result);
  }
  return parsed;
}

function parseListFields(value: Record<string, unknown>): QuestionBankListItem | null {
  const curriculumSubject = parseCurriculumSubject(value.curriculum_subject);
  const skills = parseArray(value.skills, parseSkill);
  if (
    !isPositiveInteger(value.id) ||
    !curriculumSubject ||
    value.question_type !== "MCQ" ||
    !(value.difficulty === null || DIFFICULTIES.has(value.difficulty as QuestionBankDifficulty)) ||
    typeof value.prompt !== "string" ||
    !isPositiveInteger(value.points) ||
    !skills ||
    !isTimestamp(value.created_at) ||
    !isTimestamp(value.updated_at)
  ) {
    return null;
  }
  return {
    id: value.id,
    curriculum_subject: curriculumSubject,
    question_type: value.question_type,
    difficulty: value.difficulty as QuestionBankDifficulty | null,
    prompt: value.prompt,
    points: value.points,
    skills,
    created_at: value.created_at,
    updated_at: value.updated_at,
  };
}

export function parseQuestionBankListItem(value: unknown): QuestionBankListItem | null {
  const keys = [
    "id",
    "curriculum_subject",
    "question_type",
    "difficulty",
    "prompt",
    "points",
    "skills",
    "created_at",
    "updated_at",
  ] as const;
  return isRecord(value) && hasExactKeys(value, keys) ? parseListFields(value) : null;
}

export function parseQuestionBankDetail(value: unknown): QuestionBankDetail | null {
  const keys = [
    "id",
    "curriculum_subject",
    "question_type",
    "difficulty",
    "prompt",
    "explanation",
    "points",
    "skills",
    "choices",
    "creation_request_id",
    "created_at",
    "updated_at",
  ] as const;
  if (!isRecord(value) || !hasExactKeys(value, keys)) return null;
  const base = parseListFields(value);
  const choices = parseArray(value.choices, parseChoice);
  if (
    !base ||
    typeof value.explanation !== "string" ||
    !choices ||
    typeof value.creation_request_id !== "string" ||
    !UUID_PATTERN.test(value.creation_request_id)
  ) {
    return null;
  }
  return {
    ...base,
    explanation: value.explanation,
    choices,
    creation_request_id: value.creation_request_id,
  };
}

export function parseQuestionBankPage(value: unknown): QuestionBankPage | null {
  if (!isRecord(value) || !hasExactKeys(value, ["items", "page", "page_size", "total"])) {
    return null;
  }
  const items = parseArray(value.items, parseQuestionBankListItem);
  if (
    !items ||
    !isPositiveInteger(value.page) ||
    !isPositiveInteger(value.page_size) ||
    value.page_size > 50 ||
    !isNonNegativeInteger(value.total)
  ) {
    return null;
  }
  return { items, page: value.page, page_size: value.page_size, total: value.total };
}

function parseMutableInput(value: unknown): QuestionBankMutableInput | null {
  const keys = [
    "curriculum_subject_id",
    "question_type",
    "difficulty",
    "prompt",
    "explanation",
    "points",
    "choices",
    "skill_ids",
  ] as const;
  if (!isRecord(value) || !hasExactKeys(value, keys)) return null;
  const choices = parseArray(value.choices, parseChoice);
  const skillIds = parseArray(value.skill_ids, (item) =>
    isPositiveInteger(item) ? item : null,
  );
  if (
    !isPositiveInteger(value.curriculum_subject_id) ||
    value.question_type !== "MCQ" ||
    !(value.difficulty === null || DIFFICULTIES.has(value.difficulty as QuestionBankDifficulty)) ||
    typeof value.prompt !== "string" ||
    typeof value.explanation !== "string" ||
    !isPositiveInteger(value.points) ||
    value.points > 100 ||
    !choices ||
    !skillIds
  ) {
    return null;
  }
  return {
    curriculum_subject_id: value.curriculum_subject_id,
    question_type: value.question_type,
    difficulty: value.difficulty as QuestionBankDifficulty | null,
    prompt: value.prompt,
    explanation: value.explanation,
    points: value.points,
    choices,
    skill_ids: skillIds,
  };
}

export function parseQuestionBankCreateInput(value: unknown): QuestionBankCreateInput | null {
  if (!isRecord(value)) return null;
  const { creation_request_id: requestId, ...mutable } = value;
  const parsed = parseMutableInput(mutable);
  return parsed && typeof requestId === "string" && UUID_PATTERN.test(requestId)
    ? { ...parsed, creation_request_id: requestId }
    : null;
}

export const parseQuestionBankUpdateInput = parseMutableInput;

export function parseAddQuestionFromBankInput(
  value: unknown,
): AddQuestionFromBankInput | null {
  return isRecord(value) &&
    hasExactKeys(value, ["bank_item_id"]) &&
    isPositiveInteger(value.bank_item_id)
    ? { bank_item_id: value.bank_item_id }
    : null;
}

export function parseSaveQuestionToBankInput(
  value: unknown,
): SaveQuestionToBankInput | null {
  const keys = isRecord(value) ? Object.keys(value) : [];
  if (
    !isRecord(value) ||
    !(
      hasExactKeys(value, ["question_id", "creation_request_id"]) ||
      hasExactKeys(value, [
        "question_id",
        "creation_request_id",
        "difficulty",
      ])
    ) ||
    !isPositiveInteger(value.question_id) ||
    typeof value.creation_request_id !== "string" ||
    !UUID_PATTERN.test(value.creation_request_id) ||
    !(
      !keys.includes("difficulty") ||
      value.difficulty === null ||
      DIFFICULTIES.has(value.difficulty as QuestionBankDifficulty)
    )
  ) {
    return null;
  }
  return {
    question_id: value.question_id,
    creation_request_id: value.creation_request_id,
    difficulty: keys.includes("difficulty")
      ? (value.difficulty as QuestionBankDifficulty | null)
      : null,
  };
}

export function parseQuestionBankApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  if (!isRecord(value) || !hasExactKeys(value, ["code", "detail"])) return null;
  const expected: Record<number, readonly [string, string][]> = {
    400: [
      ["question_bank.invalid_request", "The Question Bank request is invalid."],
      ["question_bank.invalid_filter", "The Question Bank filters are invalid."],
    ],
    404: [["question_bank.not_found", "Question Bank item not found."]],
    409: [[
      "question_bank.idempotency_conflict",
      "This creation request conflicts with an existing Question Bank item.",
    ], [
      "question_bank.assessment_not_draft",
      "Questions can be added only to draft assessments.",
    ], [
      "question_bank.curriculum_mismatch",
      "This Question Bank item does not match the assessment curriculum.",
    ], [
      "question_bank.invalid_source",
      "This Question Bank item can no longer be added.",
    ], [
      "question_bank.add_conflict",
      "The question could not be added because the assessment changed.",
    ]],
  };
  return expected[status]?.some(
    ([code, detail]) => value.code === code && value.detail === detail,
  )
    ? (value as QuestionBankApiError)
    : null;
}

function parseQuestionBankErrorCodes(
  value: unknown,
  status: number,
  codes: ReadonlySet<QuestionBankApiError["code"]>,
): QuestionBankApiError | null {
  const parsed = parseQuestionBankApiError(value, status);
  return parsed && codes.has(parsed.code) ? parsed : null;
}

export function parseQuestionBankListApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set(["question_bank.invalid_filter"]),
  );
}

export function parseQuestionBankCreateApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set([
      "question_bank.invalid_request",
      "question_bank.idempotency_conflict",
    ]),
  );
}

export function parseQuestionBankDetailApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set(["question_bank.not_found"]),
  );
}

export function parseQuestionBankUpdateApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set([
      "question_bank.invalid_request",
      "question_bank.not_found",
    ]),
  );
}

export function parseAddQuestionFromBankApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set([
      "question_bank.invalid_request",
      "question_bank.not_found",
      "question_bank.assessment_not_draft",
      "question_bank.curriculum_mismatch",
      "question_bank.invalid_source",
      "question_bank.add_conflict",
    ]),
  );
}

export function parseSaveQuestionToBankApiError(
  value: unknown,
  status: number,
): QuestionBankApiError | null {
  return parseQuestionBankErrorCodes(
    value,
    status,
    new Set([
      "question_bank.invalid_request",
      "question_bank.not_found",
      "question_bank.invalid_source",
      "question_bank.idempotency_conflict",
    ]),
  );
}

function parsePositiveQueryValue(value: string | null): number | null {
  if (!value || !/^[0-9]+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 1 ? parsed : null;
}

export function parseQuestionBankListQuery(
  searchParams: URLSearchParams,
): URLSearchParams | null {
  for (const key of searchParams.keys()) {
    if (!QUESTION_BANK_FILTER_KEYS.has(key) || searchParams.getAll(key).length !== 1) {
      return null;
    }
  }
  const output = new URLSearchParams();
  const q = searchParams.get("q");
  if (q !== null) {
    const trimmed = normalizeBankText(q);
    if ([...trimmed].length > 200) return null;
    if (trimmed) output.set("q", trimmed);
  }
  for (const key of [
    "grade_level_id",
    "subject_id",
    "curriculum_subject_id",
    "skill_id",
    "page",
    "page_size",
  ]) {
    const raw = searchParams.get(key);
    if (raw === null) continue;
    const parsed = parsePositiveQueryValue(raw);
    if (parsed === null || (key === "page_size" && parsed > 50)) return null;
    output.set(key, String(parsed));
  }
  const questionType = searchParams.get("question_type");
  if (questionType !== null) {
    if (questionType !== "MCQ") return null;
    output.set("question_type", questionType);
  }
  const difficulty = searchParams.get("difficulty");
  if (difficulty !== null) {
    if (difficulty !== "unspecified" && !DIFFICULTIES.has(difficulty as QuestionBankDifficulty)) {
      return null;
    }
    output.set("difficulty", difficulty);
  }
  return output;
}

export function buildQuestionBankListQuery(filters: QuestionBankListFilters): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}
