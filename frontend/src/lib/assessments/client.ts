import {
  parseAiQuestionBatchInput,
  parseAiQuestionBatchResult,
  parseAiQuestionBatchError,
  type AiQuestionBatchInput,
  type AiQuestionBatchResult,
  parseAiQuestionDraftApiError,
  parseDocumentQuestionDraftApiError,
  parseDocumentQuestionDraftGenerateResult,
  parseConstructedGradingSuggestion,
  parseEssayGradingSuggestion,
  parseEssayGradingSuggestionApiError,
  parseAssessmentArchiveApiError,
  parseAssessmentArchiveResult,
  parseAssessmentResultReleaseApiError,
  parseAssessmentResultReleaseResult,
  parseAssignmentTimerGateApiError,
  parseAssessmentDetail,
  parseAssessmentDuplicateApiError,
  parseAssessmentDuplicateResult,
  parseAssessmentLifecycleApiError,
  parseAssessmentLifecycleResult,
  parseAssessmentList,
  parseManagedAssessmentList,
  parseAssessmentValidationReport,
  parseAssignableAssessmentList,
  parseAssignmentApiError,
  parseChoiceRecord,
  parseQuestionRecord,
  parseRecommendationApiError,
  parseRetakeGrantRecord,
  parseStudentAssessmentDetail,
  parseStudentAssessmentStartApiError,
  parseStudentTimeoutFinalizationApiError,
  parseStudentAssessmentTiming,
  parseStudentAssignmentList,
  parseStudentDashboardSummary,
  parseStudentDeliveryApiError,
  parseStudentDraftApiError,
  parseStudentDraftSnapshot,
  parseStudentSubmitPassthroughError,
  parseStudentResultPassthroughError,
  parseStudentSubmissionResponse,
  parseStudentRecommendation,
  parseSubmissionResult,
  parseAiQuestionDraftGenerateResult,
  parseTeacherAssignmentList,
  parseTeacherAssignmentListItem,
  parseTeacherDashboardSummary,
  parseTeacherRecommendation,
  parseTeacherResultDetail,
  parseTeacherResultList,
  type AiQuestionDraftApiError,
  type AiQuestionDraftApproveInput,
  type AiQuestionDraftGenerateInput,
  type AiQuestionDraftGenerateResult,
  type DocumentQuestionDraftGenerateInput,
  type ConstructedGradingSuggestion,
  type EssayGradingSuggestion,
  type EssayGradingSuggestionApiError,
  type AssessmentDetail,
  type AssessmentDuplicateApiError,
  type AssessmentFieldErrors,
  type AssessmentMetadataField,
  type AssessmentMetadataInput,
  type AssessmentUpdateMetadataInput,
  type AssessmentCreateMetadataInput,
  type AssessmentArchiveApiError,
  type AssessmentArchiveResult,
  type AssessmentResultReleaseApiError,
  type AssessmentResultReleaseResult,
  type AssessmentListItem,
  type AssessmentLifecycleApiError,
  type AssessmentLifecycleResult,
  type AssessmentValidationReport,
  type AssignableAssessmentListItem,
  type ManagedAssessmentListItem,
  type AssignmentApiError,
  type AssignStudentInput,
  type ChoiceCorrectUpdateInput,
  type ChoiceInput,
  type ChoiceInputField,
  type ChoicePositionUpdateInput,
  type ChoiceRecord,
  type ChoiceTextUpdateInput,
  type QuestionInput,
  type QuestionInputField,
  type QuestionPositionUpdateInput,
  type QuestionRecord,
  type QuestionUpdateInput,
  type RecommendationApiError,
  type RecommendationContent,
  type RetakeGrantRecord,
  type StudentAssessmentDetail,
  type StudentAssessmentTiming,
  type StudentAssignmentListItem,
  type StudentDashboardSummary,
  type StudentDeliveryApiError,
  type StudentDraftSnapshot,
  type StudentDraftWriteInput,
  type StudentRecommendation,
  type SubmissionAnswerInput,
  type SubmissionResult,
  type StudentSubmissionResponse,
  type SuccessParser,
  type TeacherAssignmentListItem,
  type TeacherDashboardSummary,
  type TeacherRecommendation,
  type TeacherResultDetail,
  type TeacherGradingInput,
  type TeacherResultListItem,
} from "@/lib/assessments/types";

const METADATA_FIELDS = new Set<AssessmentMetadataField>([
  "answer_review_policy",
  "title",
  "description",
  "instructions",
  "subject",
  "grade_level",
  "duration_minutes",
  "curriculum_subject",
]);
const WRITE_METADATA_FIELDS = new Set<AssessmentMetadataField>([
  ...METADATA_FIELDS,
  "result_release_mode",
  "randomize_delivery_order",
]);

export type AssessmentClientResult<T> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: AssessmentFieldErrors;
      nonFieldError: string | null;
    };

export type AuthoringClientResult<T, TField extends string> =
  | { ok: true; status: number; data: T }
  | {
      ok: false;
      status: number;
      fieldErrors: Partial<Record<TField, string>>;
      nonFieldError: string | null;
    };

function firstSafeError(value: unknown): string | null {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" && candidate.length <= 300
    ? candidate
    : null;
}

async function parseFieldErrors<TField extends string>(
  response: Response,
  allowedFields: ReadonlySet<TField>,
): Promise<{
  fieldErrors: Partial<Record<TField, string>>;
  nonFieldError: string | null;
}> {
  if (response.status !== 400) {
    return { fieldErrors: {}, nonFieldError: null };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { fieldErrors: {}, nonFieldError: null };
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return { fieldErrors: {}, nonFieldError: null };
  }

  const errors: Partial<Record<TField, string>> = {};
  let nonFieldError: string | null = null;
  for (const [field, messages] of Object.entries(value)) {
    const message = firstSafeError(messages);
    if (!message) {
      continue;
    }
    if (field === "non_field_errors") {
      nonFieldError = message;
    } else if (allowedFields.has(field as TField)) {
      errors[field as TField] = message;
    }
  }
  return { fieldErrors: errors, nonFieldError };
}

async function requestAssessment<T, TField extends string>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: object;
    signal: AbortSignal;
    errorFields: ReadonlySet<TField>;
  },
): Promise<AuthoringClientResult<T, TField>> {
  const method = options.method ?? "GET";
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    ...(options.body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }
      : {}),
  });

  if (!response.ok) {
    const errors = await parseFieldErrors(response, options.errorFields);
    return {
      ok: false,
      status: response.status,
      ...errors,
    };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: 502,
      fieldErrors: {},
      nonFieldError: null,
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: null,
      };
}

async function requestAssessmentNoContent(
  path: string,
  signal: AbortSignal,
): Promise<AuthoringClientResult<void, never>> {
  const response = await fetch(path, {
    method: "DELETE",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    const errors = await parseFieldErrors(response, NO_FIELDS);
    return {
      ok: false,
      status: response.status,
      ...errors,
    };
  }

  return response.status === 204
    ? { ok: true, status: response.status, data: undefined }
    : {
        ok: false,
        status: 502,
        fieldErrors: {},
        nonFieldError: null,
      };
}

// The backend names this field `skill_ids`; every other authoring field already
// shares its wire name, so this is the one key that needs translating.
const BACKEND_SKILL_IDS_FIELD = "skill_ids";
const BACKEND_QUESTION_TYPE_FIELD = "question_type";
const BACKEND_ACCEPTED_ANSWERS_FIELD = "accepted_answer_groups";
const BACKEND_RUBRIC_FIELD = "rubric_criteria";

type QuestionWireField =
  | Exclude<
      QuestionInputField,
      "skillIds" | "questionType" | "acceptedAnswerGroups" | "rubricCriteria"
    >
  | typeof BACKEND_SKILL_IDS_FIELD
  | typeof BACKEND_QUESTION_TYPE_FIELD
  | typeof BACKEND_ACCEPTED_ANSWERS_FIELD
  | typeof BACKEND_RUBRIC_FIELD;

const QUESTION_FIELDS = new Set<QuestionWireField>([
  "prompt",
  "explanation",
  "position",
  "points",
  BACKEND_QUESTION_TYPE_FIELD,
  BACKEND_ACCEPTED_ANSWERS_FIELD,
  BACKEND_RUBRIC_FIELD,
  BACKEND_SKILL_IDS_FIELD,
]);

function withTranslatedSkillErrors<T>(
  result: AuthoringClientResult<T, QuestionWireField>,
): AuthoringClientResult<T, QuestionInputField> {
  if (result.ok) {
    return result;
  }

  const {
    skill_ids: skillIdsError,
    question_type: questionTypeError,
    accepted_answer_groups: acceptedAnswersError,
    rubric_criteria: rubricError,
    ...rest
  } = result.fieldErrors;
  return {
    ...result,
    fieldErrors: {
      ...(rest as Partial<Record<QuestionInputField, string>>),
      ...(skillIdsError ? { skillIds: skillIdsError } : {}),
      ...(questionTypeError ? { questionType: questionTypeError } : {}),
      ...(acceptedAnswersError
        ? { acceptedAnswerGroups: acceptedAnswersError }
        : {}),
      ...(rubricError ? { rubricCriteria: rubricError } : {}),
    },
  };
}

const CHOICE_FIELDS = new Set<ChoiceInputField>([
  "text",
  "position",
  "is_correct",
]);

const NO_FIELDS = new Set<never>();
const POSITION_FIELD = new Set<"position">(["position"]);

export function parseAssessmentRouteId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function loadAssessmentList(
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentListItem[]>> {
  return requestAssessment("/api/assessments", parseAssessmentList, {
    signal,
    errorFields: METADATA_FIELDS,
  });
}

export function loadManagedAssessments(
  signal: AbortSignal,
): Promise<AssessmentClientResult<ManagedAssessmentListItem[]>> {
  return requestAssessment("/api/assessments/managed", parseManagedAssessmentList, {
    signal,
    errorFields: METADATA_FIELDS,
  });
}

export type AssessmentLifecycleClientResult =
  | { ok: true; status: number; data: AssessmentLifecycleResult }
  | {
      ok: false;
      status: number;
      error: AssessmentLifecycleApiError | null;
    };

export async function closeAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentLifecycleClientResult> {
  const response = await fetch(`/api/assessments/${assessmentId}/close`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: response.ok ? 502 : response.status, error: null };
  }

  if (!response.ok) {
    if (response.status !== 409) {
      return { ok: false, status: response.status, error: null };
    }
    const error = parseAssessmentLifecycleApiError(value);
    return error
      ? { ok: false, status: response.status, error }
      : { ok: false, status: 502, error: null };
  }

  const data = parseAssessmentLifecycleResult(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export type AssessmentArchiveClientResult =
  | { ok: true; status: number; data: AssessmentArchiveResult }
  | {
      ok: false;
      status: number;
      error: AssessmentArchiveApiError | null;
    };

export async function archiveAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentArchiveClientResult> {
  const response = await fetch(`/api/assessments/${assessmentId}/archive`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: response.ok ? 502 : response.status, error: null };
  }

  if (!response.ok) {
    if (response.status !== 409) {
      return { ok: false, status: response.status, error: null };
    }
    const error = parseAssessmentArchiveApiError(value);
    return error
      ? { ok: false, status: response.status, error }
      : { ok: false, status: 502, error: null };
  }

  const data = parseAssessmentArchiveResult(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export type AssessmentResultReleaseClientResult =
  | { ok: true; status: number; data: AssessmentResultReleaseResult }
  | {
      ok: false;
      status: number;
      error: AssessmentResultReleaseApiError | null;
    };

export async function releaseAssessmentResults(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentResultReleaseClientResult> {
  const response = await fetch(
    `/api/assessments/${assessmentId}/release-results`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
      signal,
    },
  );

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return { ok: false, status: response.ok ? 502 : response.status, error: null };
  }
  if (!response.ok) {
    if (response.status !== 409) {
      return { ok: false, status: response.status, error: null };
    }
    const error = parseAssessmentResultReleaseApiError(value);
    return error
      ? { ok: false, status: response.status, error }
      : { ok: false, status: 502, error: null };
  }
  const data = parseAssessmentResultReleaseResult(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export type AssessmentDuplicateClientResult =
  | { ok: true; status: 201; data: AssessmentDetail }
  | {
      ok: false;
      status: number;
      error: AssessmentDuplicateApiError | null;
    };

export async function duplicateAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentDuplicateClientResult> {
  const response = await fetch(`/api/assessments/${assessmentId}/duplicate`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
    signal,
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    const error = parseAssessmentDuplicateApiError(value, response.status);
    if ([400, 404, 409].includes(response.status)) {
      return error
        ? { ok: false, status: response.status, error }
        : { ok: false, status: 502, error: null };
    }
    return { ok: false, status: response.status, error: null };
  }

  if (response.status !== 201) {
    return { ok: false, status: 502, error: null };
  }
  const data = parseAssessmentDuplicateResult(value);
  return data
    ? { ok: true, status: 201, data }
    : { ok: false, status: 502, error: null };
}

export function loadAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}`,
    parseAssessmentDetail,
    { signal, errorFields: METADATA_FIELDS },
  );
}

export function createAssessment(
  metadata: AssessmentCreateMetadataInput | AssessmentMetadataInput,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment("/api/assessments", parseAssessmentDetail, {
    method: "POST",
    body: metadata,
    signal,
    errorFields: WRITE_METADATA_FIELDS,
  });
}

export function updateAssessment(
  assessmentId: number,
  metadata: AssessmentUpdateMetadataInput,
  signal: AbortSignal,
): Promise<AssessmentClientResult<AssessmentDetail>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}`,
    parseAssessmentDetail,
    {
      method: "PATCH",
      body: metadata,
      signal,
      errorFields: WRITE_METADATA_FIELDS,
    },
  );
}

export function deleteAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AuthoringClientResult<void, never>> {
  return requestAssessmentNoContent(
    `/api/assessments/${assessmentId}`,
    signal,
  );
}

export async function createQuestion(
  assessmentId: number,
  input: QuestionInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<QuestionRecord, QuestionInputField>> {
  const {
    skillIds,
    questionType,
    acceptedAnswerGroups,
    rubricCriteria,
    ...rest
  } = input;
  const result = await requestAssessment(
    `/api/assessments/${assessmentId}/questions`,
    parseQuestionRecord,
    {
      method: "POST",
      body: {
        ...rest,
        [BACKEND_QUESTION_TYPE_FIELD]: questionType,
        [BACKEND_SKILL_IDS_FIELD]: skillIds,
        ...(acceptedAnswerGroups === undefined
          ? {}
          : { [BACKEND_ACCEPTED_ANSWERS_FIELD]: acceptedAnswerGroups }),
        ...(rubricCriteria === undefined
          ? {}
          : { [BACKEND_RUBRIC_FIELD]: rubricCriteria }),
      },
      signal,
      errorFields: QUESTION_FIELDS,
    },
  );
  return withTranslatedSkillErrors(result);
}

export async function updateQuestion(
  assessmentId: number,
  questionId: number,
  input: QuestionUpdateInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<QuestionRecord, QuestionInputField>> {
  const { skillIds, acceptedAnswerGroups, rubricCriteria, ...rest } = input;
  const result = await requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}`,
    parseQuestionRecord,
    {
      method: "PATCH",
      body: {
        ...rest,
        [BACKEND_SKILL_IDS_FIELD]: skillIds,
        ...(acceptedAnswerGroups === undefined
          ? {}
          : { [BACKEND_ACCEPTED_ANSWERS_FIELD]: acceptedAnswerGroups }),
        ...(rubricCriteria === undefined
          ? {}
          : { [BACKEND_RUBRIC_FIELD]: rubricCriteria }),
      },
      signal,
      errorFields: QUESTION_FIELDS,
    },
  );
  return withTranslatedSkillErrors(result);
}

export function updateQuestionPosition(
  assessmentId: number,
  questionId: number,
  input: QuestionPositionUpdateInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<QuestionRecord, "position">> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}`,
    parseQuestionRecord,
    {
      method: "PATCH",
      body: { position: input.position },
      signal,
      errorFields: POSITION_FIELD,
    },
  );
}

export function deleteQuestion(
  assessmentId: number,
  questionId: number,
  signal: AbortSignal,
): Promise<AuthoringClientResult<void, never>> {
  return requestAssessmentNoContent(
    `/api/assessments/${assessmentId}/questions/${questionId}`,
    signal,
  );
}

export function createChoice(
  assessmentId: number,
  questionId: number,
  input: ChoiceInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<ChoiceRecord, ChoiceInputField>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}/choices`,
    parseChoiceRecord,
    {
      method: "POST",
      body: input,
      signal,
      errorFields: CHOICE_FIELDS,
    },
  );
}

export function updateChoiceText(
  assessmentId: number,
  questionId: number,
  choiceId: number,
  input: ChoiceTextUpdateInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<ChoiceRecord, ChoiceInputField>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}/choices/${choiceId}`,
    parseChoiceRecord,
    {
      method: "PATCH",
      body: input,
      signal,
      errorFields: CHOICE_FIELDS,
    },
  );
}

export function updateChoiceCorrectness(
  assessmentId: number,
  questionId: number,
  choiceId: number,
  input: ChoiceCorrectUpdateInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<ChoiceRecord, ChoiceInputField>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}/choices/${choiceId}`,
    parseChoiceRecord,
    {
      method: "PATCH",
      body: input,
      signal,
      errorFields: CHOICE_FIELDS,
    },
  );
}

export function updateChoicePosition(
  assessmentId: number,
  questionId: number,
  choiceId: number,
  input: ChoicePositionUpdateInput,
  signal: AbortSignal,
): Promise<AuthoringClientResult<ChoiceRecord, "position">> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/questions/${questionId}/choices/${choiceId}`,
    parseChoiceRecord,
    {
      method: "PATCH",
      body: { position: input.position },
      signal,
      errorFields: POSITION_FIELD,
    },
  );
}

export function deleteChoice(
  assessmentId: number,
  questionId: number,
  choiceId: number,
  signal: AbortSignal,
): Promise<AuthoringClientResult<void, never>> {
  return requestAssessmentNoContent(
    `/api/assessments/${assessmentId}/questions/${questionId}/choices/${choiceId}`,
    signal,
  );
}

export function validateAssessmentStructure(
  assessmentId: number,
  signal: AbortSignal,
): Promise<AuthoringClientResult<AssessmentValidationReport, never>> {
  return requestAssessment(
    `/api/assessments/${assessmentId}/validate`,
    parseAssessmentValidationReport,
    {
      method: "POST",
      signal,
      errorFields: NO_FIELDS,
    },
  );
}

/**
 * Student delivery. This list is read-only, so unlike `loadAssessmentList` it
 * carries no metadata field errors to translate.
 */
export function loadAssignedAssessments(
  signal: AbortSignal,
): Promise<AuthoringClientResult<StudentAssignmentListItem[], never>> {
  return requestAssessment(
    "/api/assessments/assigned",
    parseStudentAssignmentList,
    { signal, errorFields: NO_FIELDS },
  );
}

export function loadStudentDashboardSummary(
  signal: AbortSignal,
): Promise<AuthoringClientResult<StudentDashboardSummary, never>> {
  return requestAssessment(
    "/api/assessments/student-dashboard-summary",
    parseStudentDashboardSummary,
    { signal, errorFields: NO_FIELDS },
  );
}

export function loadTeacherDashboardSummary(
  signal: AbortSignal,
): Promise<AuthoringClientResult<TeacherDashboardSummary, never>> {
  return requestAssessment(
    "/api/assessments/dashboard-summary",
    parseTeacherDashboardSummary,
    { signal, errorFields: NO_FIELDS },
  );
}

export function loadAssignedAssessmentDetail(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentAssessmentDetail>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}`,
    parseStudentAssessmentDetail,
    {
      signal,
      parseError: (value, status) =>
        status === 403 ? parseAssignmentTimerGateApiError(value) : null,
    },
  );
}

export function loadStudentAssessmentTiming(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentAssessmentTiming>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/timing`,
    parseStudentAssessmentTiming,
    { signal },
  );
}

export type StudentAssessmentStartResult =
  StudentDeliveryResult<StudentAssessmentTiming>;

export async function startStudentAssessment(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentAssessmentStartResult> {
  const result = await requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/start`,
    parseStudentAssessmentTiming,
    {
      method: "POST",
      body: {},
      signal,
      parseError: parseStudentAssessmentStartApiError,
    },
  );
  return result;
}

export function finalizeExpiredStudentAssessment(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentSubmissionResponse>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/finalize-expired`,
    parseStudentSubmissionResponse,
    {
      method: "POST",
      body: {},
      signal,
      parseError: parseStudentTimeoutFinalizationApiError,
    },
  );
}

export type StudentDeliveryResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: StudentDeliveryApiError | null };

/**
 * Shared by the result-fetch and submit calls: both routes report failure as
 * a flat `{code, detail, question_ids?}` body rather than the field-keyed
 * shape `requestAssessment` expects, so they parse the response themselves.
 */
async function requestStudentDelivery<T>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: object;
    signal: AbortSignal;
    parseError?: (
      value: unknown,
      status: number,
    ) => StudentDeliveryApiError | null;
  },
): Promise<StudentDeliveryResult<T>> {
  const method = options.method ?? "GET";
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    ...(options.body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }
      : {}),
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: options.parseError
        ? options.parseError(value, response.status)
        : parseStudentDeliveryApiError(value),
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function loadStudentAssessmentDraft(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentDraftSnapshot>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/draft`,
    parseStudentDraftSnapshot,
    {
      signal,
      parseError: parseStudentDraftApiError,
    },
  );
}

export function saveStudentAssessmentDraft(
  assignmentId: number,
  draft: StudentDraftWriteInput,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentDraftSnapshot>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/draft`,
    parseStudentDraftSnapshot,
    {
      method: "PUT",
      body: draft,
      signal,
      parseError: parseStudentDraftApiError,
    },
  );
}

export function loadAssignedAssessmentResult(
  assignmentId: number,
  signal: AbortSignal,
): Promise<StudentDeliveryResult<SubmissionResult>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/result`,
    parseSubmissionResult,
    { signal, parseError: parseStudentResultPassthroughError },
  );
}

export function submitAssignedAssessment(
  assignmentId: number,
  answers: SubmissionAnswerInput[],
  signal: AbortSignal,
): Promise<StudentDeliveryResult<StudentSubmissionResponse>> {
  return requestStudentDelivery(
    `/api/assessments/assigned/${assignmentId}/submit`,
    parseStudentSubmissionResponse,
    {
      method: "POST",
      body: { answers },
      signal,
      parseError: (value, status) =>
        status === 403 || status === 409
          ? parseStudentSubmitPassthroughError(value, status)
          : parseStudentDeliveryApiError(value),
    },
  );
}

export type PublishClientResult =
  | { ok: true; status: number; report: AssessmentValidationReport }
  | { ok: false; status: number; report: AssessmentValidationReport | null };

/**
 * Publishing rejects an incomplete draft with HTTP 400 *and* a validation
 * report body, so this cannot reuse `requestAssessment`, which discards the
 * body of any non-OK response.
 */
export async function publishAssessment(
  assessmentId: number,
  signal: AbortSignal,
): Promise<PublishClientResult> {
  const response = await fetch(`/api/assessments/${assessmentId}/publish`, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      report: null,
    };
  }

  const report = parseAssessmentValidationReport(value);
  if (!response.ok) {
    return { ok: false, status: response.status, report };
  }

  return report?.valid
    ? { ok: true, status: response.status, report }
    : { ok: false, status: 502, report: null };
}

export type TeacherAssignmentResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: AssignmentApiError | null };

/**
 * Teacher assignment management reports failure as a flat `{code, detail}`
 * body, the same shape as student delivery errors, so this mirrors
 * `requestStudentDelivery` rather than the field-keyed `requestAssessment`
 * used by authoring mutations.
 */
async function requestTeacherAssignment<T>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: object;
    signal: AbortSignal;
  },
): Promise<TeacherAssignmentResult<T>> {
  const method = options.method ?? "GET";
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    ...(options.body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }
      : {}),
  });

  if (response.status === 204) {
    return { ok: true, status: response.status, data: undefined as T };
  }

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseAssignmentApiError(value),
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function loadAssignableAssessments(
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<AssignableAssessmentListItem[]>> {
  return requestTeacherAssignment(
    "/api/assessments/assignable",
    parseAssignableAssessmentList,
    { signal },
  );
}

export function loadTeacherAssignments(
  assessmentId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherAssignmentListItem[]>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/assignments`,
    parseTeacherAssignmentList,
    { signal },
  );
}

export function assignStudentToAssessment(
  assessmentId: number,
  input: AssignStudentInput,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherAssignmentListItem>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/assignments`,
    (value) => {
      const parsed = parseTeacherAssignmentListItem(value);
      return parsed && (parsed.allow_late_submissions ?? false) === (input.allow_late_submissions ?? false) ? parsed : null;
    },
    { method: "POST", body: input, signal },
  );
}

export function unassignStudentFromAssessment(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<void>> {
  return requestTeacherAssignment<void>(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}`,
    (): void | null => undefined,
    { method: "DELETE", signal },
  );
}

export function grantAssessmentRetake(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<RetakeGrantRecord>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/grant-retake`,
    parseRetakeGrantRecord,
    { method: "POST", body: {}, signal },
  );
}

/**
 * Teacher/admin results review. Read-only, so this reuses
 * `requestTeacherAssignment`'s flat `{code, detail}` error shape rather than
 * introducing a new one.
 */
export function loadTeacherResults(
  assessmentId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherResultListItem[]>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/results`,
    parseTeacherResultList,
    { signal },
  );
}

export function loadTeacherResultDetail(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherResultDetail>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/result`,
    parseTeacherResultDetail,
    { signal },
  );
}

export function loadTeacherSubmissionResultDetail(
  assessmentId: number,
  submissionId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherResultDetail>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/result`,
    parseTeacherResultDetail,
    { signal },
  );
}

export function reviewPendingStudentAnswer(
  assessmentId: number,
  submissionId: number,
  answerId: number,
  input: TeacherGradingInput,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<TeacherResultDetail>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/answers/${answerId}/review`,
    parseTeacherResultDetail,
    { method: "PATCH", body: input, signal },
  );
}

export function requestConstructedGradingSuggestion(
  assessmentId: number,
  submissionId: number,
  answerId: number,
  signal: AbortSignal,
): Promise<TeacherAssignmentResult<ConstructedGradingSuggestion>> {
  return requestTeacherAssignment(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/answers/${answerId}/constructed-suggestion`,
    parseConstructedGradingSuggestion,
    { method: "POST", body: {}, signal },
  );
}

export type EssayGradingSuggestionResult =
  | { ok: true; status: number; data: EssayGradingSuggestion }
  | {
      ok: false;
      status: number;
      error: EssayGradingSuggestionApiError | null;
    };

export async function requestEssayGradingSuggestion(
  assessmentId: number,
  submissionId: number,
  answerId: number,
  signal: AbortSignal,
): Promise<EssayGradingSuggestionResult> {
  const response = await fetch(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/answers/${answerId}/essay-suggestion`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    },
  );

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseEssayGradingSuggestionApiError(value, response.status),
    };
  }

  const data = parseEssayGradingSuggestion(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export type RecommendationResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: RecommendationApiError | null };

/**
 * Teacher recommendation review. A dedicated request helper — rather than
 * reusing `requestTeacherAssignment` — so a recommendation failure body is
 * always parsed as a `RecommendationApiError`, not coincidentally reused
 * from the unrelated assignment-error domain.
 */
async function requestRecommendation<T>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST" | "PATCH";
    body?: object;
    signal: AbortSignal;
  },
): Promise<RecommendationResult<T>> {
  const method = options.method ?? "GET";
  const response = await fetch(path, {
    method,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    ...(options.body
      ? {
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(options.body),
        }
      : {}),
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseRecommendationApiError(value),
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function loadTeacherRecommendation(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/recommendation`,
    parseTeacherRecommendation,
    { signal },
  );
}

export function loadTeacherSubmissionRecommendation(
  assessmentId: number,
  submissionId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/recommendation`,
    parseTeacherRecommendation,
    { signal },
  );
}

export function generateRecommendation(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/recommendation/generate`,
    parseTeacherRecommendation,
    { method: "POST", signal },
  );
}

export function generateSubmissionRecommendation(
  assessmentId: number,
  submissionId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/recommendation/generate`,
    parseTeacherRecommendation,
    { method: "POST", signal },
  );
}

export function regenerateTeacherRecommendation(
  assessmentId: number,
  target: { assignmentId: number } | { submissionId: number },
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  const path = "submissionId" in target
    ? `submissions/${target.submissionId}`
    : `assignments/${target.assignmentId}`;
  return requestRecommendation(
    `/api/assessments/${assessmentId}/${path}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "regenerate" }, signal },
  );
}

export function approveRecommendation(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "approve" }, signal },
  );
}

export function approveSubmissionRecommendation(
  assessmentId: number,
  submissionId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "approve" }, signal },
  );
}

export function approveRecommendationWithEdits(
  assessmentId: number,
  assignmentId: number,
  content: RecommendationContent,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "approve", content }, signal },
  );
}

export function approveSubmissionRecommendationWithEdits(
  assessmentId: number,
  submissionId: number,
  content: RecommendationContent,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "approve", content }, signal },
  );
}

export function rejectRecommendation(
  assessmentId: number,
  assignmentId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/assignments/${assignmentId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "reject" }, signal },
  );
}

export function rejectSubmissionRecommendation(
  assessmentId: number,
  submissionId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<TeacherRecommendation>> {
  return requestRecommendation(
    `/api/assessments/${assessmentId}/submissions/${submissionId}/recommendation`,
    parseTeacherRecommendation,
    { method: "PATCH", body: { action: "reject" }, signal },
  );
}

/**
 * The student's own approved recommendation. A missing/pending/rejected
 * recommendation surfaces as an ordinary `ok: false` result — callers must
 * treat that as "no approved recommendation to display," never as an error
 * banner, and never let it replace the existing result page.
 */
export function loadStudentRecommendation(
  assignmentId: number,
  signal: AbortSignal,
): Promise<RecommendationResult<StudentRecommendation>> {
  return requestRecommendation(
    `/api/assessments/assigned/${assignmentId}/recommendation`,
    parseStudentRecommendation,
    { signal },
  );
}

export type AiQuestionDraftResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: AiQuestionDraftApiError | null };

/**
 * AI question-draft generation/approval. A dedicated request helper — like
 * `requestRecommendation` — because every failure from these two endpoints
 * (including basic field-validation failures) is reported as one fixed
 * `{code, detail}` body, never the field-keyed shape `requestAssessment`
 * expects. A 404 (unavailable/non-owned/non-DRAFT assessment) has no such
 * body; callers must fall back to a status-based message for that case.
 */
async function requestAiQuestionDraft<T>(
  path: string,
  parser: SuccessParser<T>,
  options: { body: object; signal: AbortSignal },
): Promise<AiQuestionDraftResult<T>> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(options.body),
  });

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseAiQuestionDraftApiError(value, response.status),
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function generateAiQuestionDrafts(
  assessmentId: number,
  input: AiQuestionDraftGenerateInput,
  signal: AbortSignal,
): Promise<AiQuestionDraftResult<AiQuestionDraftGenerateResult>> {
  return requestAiQuestionDraft(
    `/api/assessments/${assessmentId}/ai-question-drafts/generate`,
    parseAiQuestionDraftGenerateResult,
    { body: input, signal },
  );
}

export async function generateAssessmentQuestionDraftsFromDocument(
  assessmentId: number,
  input: DocumentQuestionDraftGenerateInput,
  signal: AbortSignal,
): Promise<AiQuestionDraftResult<AiQuestionDraftGenerateResult>> {
  const body = new FormData();
  body.set("file", input.file, input.file.name);
  body.set("skill_id", String(input.skillId));
  body.set("difficulty", input.difficulty);
  body.set("count", String(input.count));
  if (input.questionType) body.set("question_type", input.questionType);

  const response = await fetch(
    `/api/assessments/${assessmentId}/ai-question-drafts/generate-from-document`,
    {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      signal,
      body,
    },
  );

  let value: unknown;
  try {
    value = await response.json();
  } catch {
    return {
      ok: false,
      status: response.ok ? 502 : response.status,
      error: null,
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: parseDocumentQuestionDraftApiError(value, response.status),
    };
  }

  if (response.status !== 200) {
    return { ok: false, status: 502, error: null };
  }

  const data = parseDocumentQuestionDraftGenerateResult(value, {
    questionType: input.questionType,
    skillId: input.skillId,
    difficulty: input.difficulty,
    count: input.count,
  });
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function approveAiQuestionDraft(
  assessmentId: number,
  input: AiQuestionDraftApproveInput,
  signal: AbortSignal,
): Promise<AiQuestionDraftResult<QuestionRecord>> {
  return requestAiQuestionDraft(
    `/api/assessments/${assessmentId}/ai-question-drafts/approve`,
    parseQuestionRecord,
    { body: input, signal },
  );
}

export async function approveAiQuestionBatch(
  assessmentId: number, input: AiQuestionBatchInput, signal: AbortSignal,
): Promise<AiQuestionDraftResult<AiQuestionBatchResult>> {
  const parsed = parseAiQuestionBatchInput(input);
  if (!Number.isSafeInteger(assessmentId) || assessmentId < 1 || !parsed) {
    return { ok: false, status: 400, error: null };
  }
  const response = await fetch(`/api/assessments/${assessmentId}/ai-question-drafts/approve-batch`, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed),
  });
  let value: unknown;
  try { value = await response.json(); }
  catch { return { ok: false, status: response.ok ? 502 : response.status, error: null }; }
  if (!response.ok) return { ok: false, status: response.status, error: parseAiQuestionBatchError(value, response.status) };
  const data = (response.status === 200 || response.status === 201)
    ? parseAiQuestionBatchResult(value, assessmentId, parsed) : null;
  return data ? { ok: true, status: response.status, data } : { ok: false, status: 502, error: null };
}
import {
  parseClassAssignmentInput,
  parseClassAssignmentSummary,
  parseClassAssignmentApiError,
  type ClassAssignmentInput,
  type ClassAssignmentSummary,
  type ClassAssignmentApiError,
} from "@/lib/assessments/types";

import {
  parseTeacherClassAnalyticsContextsPage,
  parseTeacherClassSkillPerformance,
  parseTeacherClassSkillHistoryPage,
  parseClassAnalyticsApiError,
  type TeacherClassAnalyticsContextsPage,
  type TeacherClassSkillPerformance,
  type TeacherClassSkillHistoryPage,
  type ClassAnalyticsApiError,
} from "@/lib/assessments/types";

export interface TeacherClassAnalyticsPagination {
  page?: number;
  page_size?: number;
}

export type TeacherClassAnalyticsResult<T> =
  | { ok: true; status: 200; data: T }
  | { ok: false; status: number; error: ClassAnalyticsApiError | null };

async function requestTeacherClassAnalytics<T>(
  path: string, parser: SuccessParser<T>, signal?: AbortSignal,
): Promise<TeacherClassAnalyticsResult<T>> {
  const cancelled = (error: unknown) => Boolean(signal?.aborted)
    || (typeof error === "object" && error !== null && "name" in error && error.name === "AbortError");
  let response: Response;
  try {
    response = await fetch(path, { method: "GET", credentials: "same-origin", cache: "no-store", signal });
  } catch (error) {
    if (cancelled(error)) throw error;
    return { ok: false, status: 503, error: null };
  }
  let value: unknown;
  try { value = await response.json(); } catch (error) {
    if (cancelled(error)) throw error;
    return { ok: false, status: response.ok ? 502 : response.status, error: null };
  }
  if (!response.ok) return { ok: false, status: response.status, error: parseClassAnalyticsApiError(value, response.status) };
  const data = response.status === 200 ? parser(value) : null;
  return data ? { ok: true, status: 200, data } : { ok: false, status: 502, error: null };
}

export function loadTeacherClassAnalyticsContexts(
  teachingClassId: number, pagination: TeacherClassAnalyticsPagination = {}, signal?: AbortSignal,
): Promise<TeacherClassAnalyticsResult<TeacherClassAnalyticsContextsPage>> {
  if (!Number.isSafeInteger(teachingClassId) || teachingClassId < 1) {
    return Promise.resolve({ ok: false, status: 400, error: null });
  }
  if (typeof pagination !== "object" || pagination === null || Array.isArray(pagination)) {
    return Promise.resolve({ ok: false, status: 400, error: null });
  }
  const query = new URLSearchParams({ teaching_class_id: String(teachingClassId) });
  for (const [key, value] of Object.entries(pagination)) {
    if (key !== "page" && key !== "page_size") return Promise.resolve({ ok: false, status: 400, error: null });
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 1 || (key === "page_size" && value > 50)) {
      return Promise.resolve({ ok: false, status: 400, error: null });
    }
    query.set(key, String(value));
  }
  return requestTeacherClassAnalytics(`/api/assessments/class-analytics/contexts?${query}`,
    (value) => parseTeacherClassAnalyticsContextsPage(value, teachingClassId), signal);
}

export function loadTeacherClassSkillPerformance(
  contextId: number, signal?: AbortSignal,
): Promise<TeacherClassAnalyticsResult<TeacherClassSkillPerformance>> {
  if (!Number.isSafeInteger(contextId) || contextId < 1) return Promise.resolve({ ok: false, status: 404, error: null });
  return requestTeacherClassAnalytics(`/api/assessments/class-analytics/contexts/${contextId}/performance`,
    (value) => parseTeacherClassSkillPerformance(value, contextId), signal);
}

export function loadTeacherClassSkillHistory(
  teachingClassId: number, skillId: number, pagination: TeacherClassAnalyticsPagination = {}, signal?: AbortSignal,
): Promise<TeacherClassAnalyticsResult<TeacherClassSkillHistoryPage>> {
  if (!Number.isSafeInteger(teachingClassId) || teachingClassId < 1
    || !Number.isSafeInteger(skillId) || skillId < 1
    || typeof pagination !== "object" || pagination === null || Array.isArray(pagination)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(pagination))) {
    return Promise.resolve({ ok: false, status: 400, error: null });
  }
  const query = new URLSearchParams({ teaching_class_id: String(teachingClassId), skill_id: String(skillId) });
  for (const key of Reflect.ownKeys(pagination)) {
    if (key !== "page" && key !== "page_size") return Promise.resolve({ ok: false, status: 400, error: null });
    const value = pagination[key];
    if (value === undefined) continue;
    if (!Number.isSafeInteger(value) || value < 1 || (key === "page_size" && value > 50)) {
      return Promise.resolve({ ok: false, status: 400, error: null });
    }
    query.set(key, String(value));
  }
  return requestTeacherClassAnalytics(`/api/assessments/class-analytics/history?${query}`,
    (value) => parseTeacherClassSkillHistoryPage(value, teachingClassId, skillId), signal);
}

export async function assignClassesToAssessment(
  assessmentId: number, input: ClassAssignmentInput, signal?: AbortSignal,
): Promise<{ ok: true; status: 201; data: ClassAssignmentSummary }
  | { ok: false; status: number; error: ClassAssignmentApiError | null }> {
  const body = parseClassAssignmentInput(input);
  if (!Number.isSafeInteger(assessmentId) || assessmentId <= 0) return { ok: false, status: 404, error: null };
  if (!body) return { ok: false, status: 400, error: null };
  const response = await fetch(`/api/assessments/${assessmentId}/class-assignments`, {
    method: "POST", credentials: "same-origin", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  let value: unknown;
  try { value = await response.json(); } catch { value = null; }
  if (!response.ok) return { ok: false, status: response.status,
    error: parseClassAssignmentApiError(value, response.status) };
  const data = response.status === 201 ? parseClassAssignmentSummary(value, assessmentId, body) : null;
  return data ? { ok: true, status: 201, data } : { ok: false, status: 502, error: null };
}
