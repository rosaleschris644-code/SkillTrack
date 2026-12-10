export const ASSESSMENT_STATUSES = [
  "DRAFT",
  "FOR_REVIEW",
  "APPROVED",
  "PUBLISHED",
  "CLOSED",
  "ARCHIVED",
] as const;

export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export const RESULT_RELEASE_MODES = ["IMMEDIATE", "MANUAL"] as const;

export type ResultReleaseMode = (typeof RESULT_RELEASE_MODES)[number];
export type AnswerReviewPolicy = "IMMEDIATE" | "AFTER_CLOSE" | "HIDDEN";

export const ASSESSMENT_METADATA_LIMITS = {
  title: 200,
  subject: 100,
  grade_level: 50,
  duration_minutes: 600,
} as const;

export interface AssessmentMetadataInput {
  answer_review_policy?: AnswerReviewPolicy;
  title: string;
  description: string;
  instructions: string;
  subject: string;
  grade_level: string;
  duration_minutes: number | null;
  curriculum_subject?: number;
  randomize_delivery_order?: boolean;
}

export interface AssessmentUpdateMetadataInput {
  answer_review_policy?: AnswerReviewPolicy;
  title: string;
  description: string;
  instructions: string;
  duration_minutes: number | null;
  subject?: string;
  grade_level?: string;
  curriculum_subject?: number;
  result_release_mode?: ResultReleaseMode;
  randomize_delivery_order?: boolean;
}

export interface AssessmentCreateMetadataInput {
  answer_review_policy?: AnswerReviewPolicy;
  title: string;
  description: string;
  instructions: string;
  duration_minutes: number | null;
  curriculum_subject: number;
  result_release_mode?: ResultReleaseMode;
  randomize_delivery_order?: boolean;
}

export type AssessmentMetadataField = keyof AssessmentMetadataInput | "result_release_mode";

export type AssessmentFieldErrors = Partial<
  Record<AssessmentMetadataField, string>
>;

export const QUESTION_LIMITS = {
  minimum_points: 1,
  maximum_points: 100,
} as const;

export const QUESTION_TYPES = [
  "MCQ",
  "TRUE_FALSE",
  "SHORT_ANSWER",
  "ENUMERATION",
  "ESSAY",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export interface AcceptedAnswerGroupInput {
  alternatives: string[];
}

export interface RubricCriterionInput {
  id?: number;
  title: string;
  description: string;
  max_points: number;
}

export interface QuestionInput {
  questionType: QuestionType;
  prompt: string;
  explanation?: string;
  position: number;
  points: number;
  skillIds: number[];
  acceptedAnswerGroups?: AcceptedAnswerGroupInput[];
  rubricCriteria?: RubricCriterionInput[];
}

export interface QuestionUpdateInput {
  prompt: string;
  explanation?: string;
  points: number;
  skillIds: number[];
  acceptedAnswerGroups?: AcceptedAnswerGroupInput[];
  rubricCriteria?: RubricCriterionInput[];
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
  question_type: QuestionType;
  prompt: string;
  position: number;
  points: number;
  explanation: string;
  choices: ChoiceRecord[];
  accepted_answer_groups: AcceptedAnswerGroupRecord[];
  rubric_criteria: RubricCriterionRecord[];
  skills: QuestionSkillRecord[];
}

export interface AcceptedAnswerAlternativeRecord {
  id: number;
  text: string;
}

export interface AcceptedAnswerGroupRecord {
  id: number;
  position: number;
  alternatives: AcceptedAnswerAlternativeRecord[];
}

export interface RubricCriterionRecord {
  id: number;
  position: number;
  title: string;
  description: string;
  max_points: number;
}

export interface QuestionSkillRecord {
  id: number;
  name: string;
  is_active: boolean;
}

export interface AssessmentListItem {
  id: number;
  title: string;
  subject: string;
  grade_level: string;
  status: AssessmentStatus;
  duration_minutes: number | null;
  randomize_delivery_order: boolean;
  result_release_mode: ResultReleaseMode;
  results_released_at: string | null;
  question_count: number;
  total_points: number;
  created_at: string;
  updated_at: string;
}

export type ManagedAssessmentStatus = Extract<
  AssessmentStatus,
  "DRAFT" | "PUBLISHED" | "CLOSED" | "ARCHIVED"
>;

export interface ManagedAssessmentListItem
  extends Omit<AssessmentListItem, "status"> {
  status: ManagedAssessmentStatus;
}

export interface AssessmentLifecycleResult {
  id: number;
  status: "CLOSED";
}

export interface AssessmentLifecycleApiError {
  code: "assessment.invalid_transition";
  detail: "This assessment cannot be closed from its current status.";
}

export interface AssessmentArchiveResult {
  id: number;
  status: "ARCHIVED";
}

export interface AssessmentArchiveApiError {
  code:
    | "assessment.invalid_transition"
    | "assessment.results_unreleased";
  detail:
    | "This assessment cannot be archived from its current status."
    | "Release results before archiving this assessment.";
}

export interface AssessmentResultReleaseResult {
  id: number;
  status: "CLOSED" | "ARCHIVED";
  result_release_mode: "MANUAL";
  results_released_at: string;
}

export interface AssessmentResultReleaseApiError {
  code: "assessment.result_release_invalid_transition";
  detail: "Results can be released only for a closed assessment configured for manual release.";
}

export interface AssessmentDuplicateApiError {
  code:
    | "assessment.invalid_request"
    | "assessment.not_found"
    | "assessment.invalid_source";
  detail:
    | "The duplicate assessment request must be an empty JSON object."
    | "Assessment not found."
    | "This assessment cannot be duplicated because its reusable content is no longer valid.";
}

export interface AssessmentCurriculumSubject {
  id: number;
  is_active: boolean;
  framework: {
    id: number;
    code: string;
    name: string;
  };
  grade_level: {
    id: number;
    name: string;
  };
  subject: {
    id: number;
    name: string;
  };
  course_type: string | null;
  track: string | null;
  cluster: string;
}

export interface AssessmentDetail {
  answer_review_policy?: AnswerReviewPolicy;
  id: number;
  created_by: number;
  title: string;
  description: string;
  instructions: string;
  subject: string;
  grade_level: string;
  curriculum_subject: AssessmentCurriculumSubject | null;
  status: AssessmentStatus;
  duration_minutes: number | null;
  randomize_delivery_order: boolean;
  result_release_mode: ResultReleaseMode;
  results_released_at: string | null;
  total_points: number;
  created_at: string;
  updated_at: string;
  questions: QuestionRecord[];
}

export interface SavedStructureObservation {
  draft: AssessmentDetail | null;
  revision: number;
}

export function orderedByPosition<T extends { id: number; position: number }>(
  items: T[],
): T[] {
  return [...items].sort(
    (left, right) => left.position - right.position || left.id - right.id,
  );
}

function validationStructure(draft: AssessmentDetail) {
  return JSON.stringify([
    draft.id, draft.created_by, draft.status, draft.title, draft.subject,
    draft.grade_level, draft.duration_minutes, draft.curriculum_subject?.id,
    draft.result_release_mode, draft.results_released_at,
    orderedByPosition(draft.questions).map((question) => [
      question.id, question.position, question.question_type, question.prompt, question.points,
      orderedByPosition(question.choices).map((choice) => [
        choice.id, choice.position, choice.text, choice.is_correct,
      ]),
      [...question.skills].sort((left, right) => left.id - right.id)
        .map((skill) => [skill.id, skill.is_active]),
      orderedByPosition(question.accepted_answer_groups).map((group) => [
        group.position, group.alternatives.map(({ text }) => text).sort(),
      ]),
      orderedByPosition(question.rubric_criteria).map((criterion) => [
        criterion.position, criterion.title, criterion.description, criterion.max_points,
      ]),
    ]),
  ]);
}

export function hasSameAuthoringStructure(
  left: AssessmentDetail,
  right: AssessmentDetail,
): boolean {
  return left === right || validationStructure(left) === validationStructure(right);
}

export function observeSavedStructure(
  previous: SavedStructureObservation,
  draft: AssessmentDetail | null,
): SavedStructureObservation {
  if (previous.draft === draft) return previous;
  const equivalent = previous.draft !== null && draft !== null &&
    hasSameAuthoringStructure(previous.draft, draft);
  return { draft, revision: equivalent ? previous.revision : previous.revision + 1 };
}

export interface StudentAssignmentListItem {
  attempt_expires_at?: string | null;
  allow_late_submissions?: boolean;
  id: number;
  assessment_id: number;
  assessment_title: string;
  assessment_status: AssessmentStatus;
  available_from: string | null;
  due_at: string | null;
  assigned_at: string;
  is_submitted: boolean;
  submitted_at: string | null;
  result_available: boolean;
}

export const STUDENT_DASHBOARD_ACTIONS = [
  "START", "CONTINUE", "FINALIZE_EXPIRED", "UPCOMING",
] as const;

export type StudentDashboardAction = (typeof STUDENT_DASHBOARD_ACTIONS)[number];

export interface StudentDashboardAssessment {
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  attempt_number: number;
  action: StudentDashboardAction;
  duration_minutes: number | null;
  available_from: string | null;
  due_at: string | null;
  effective_cutoff: string | null;
}

export interface StudentDashboardResult {
  submission_id: number;
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number;
}

export interface StudentDashboardSkillProgress {
  skill_id: number;
  skill_name: string;
  earned: number;
  possible: number;
  percentage: number;
  level: SkillLevel;
}

export interface StudentDashboardSummary {
  server_now: string;
  assignments_total: number;
  submitted_total: number;
  not_submitted_total: number;
  next_assessment: StudentDashboardAssessment | null;
  upcoming_assessments: StudentDashboardAssessment[];
  recent_results: StudentDashboardResult[];
  performance_trend: StudentDashboardResult[];
  skill_progress: StudentDashboardSkillProgress[];
  results_sampled: number;
}

export interface TeacherDashboardLegacySummary {
  assessments_total: number;
  assessments_draft: number;
  assessments_published: number;
  assignments_total: number;
  submissions_total: number;
  recommendations_pending: number;
}

export interface TeacherDashboardExpandedSummary
  extends TeacherDashboardLegacySummary {
  responses_needing_review: number;
  parent_requests_pending: number;
  grading_attention: TeacherDashboardGradingAttention[];
  active_assessments: TeacherDashboardActiveAssessment[];
}

export type TeacherDashboardSummary =
  | TeacherDashboardLegacySummary
  | TeacherDashboardExpandedSummary
  | TeacherDashboardAnalyticsSummary
  | TeacherDashboardActivitySummary;

export interface TeacherDashboardAnalyticsSummary extends TeacherDashboardExpandedSummary {
  performance_trend: TeacherDashboardPerformanceObservation[];
  skill_performance: TeacherDashboardSkillPerformance[];
  recent_activity: TeacherDashboardRecentActivity[];
  results_sampled: number;
}

export interface TeacherDashboardActivitySummary extends TeacherDashboardAnalyticsSummary {
  activity_events: TeacherDashboardActivityEvent[];
}

export type TeacherDashboardActivityEvent = {
  source_id: number;
  occurred_at: string;
  assessment_id: number;
  assessment_title: string;
} & (
  | { event_type: "SUBMISSION_RECEIVED"; submission_status: TeacherDashboardRecentActivity["status"] }
  | { event_type: "PARENT_REPORT_APPROVED" | "PARENT_REPORT_REJECTED"; submission_status: null }
);

export interface TeacherDashboardPerformanceObservation {
  submission_id: number;
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  submitted_at: string;
  percentage: number;
}

export interface TeacherDashboardSkillPerformance {
  skill_id: number;
  skill_name: string;
  earned: number;
  possible: number;
  percentage: number;
  level: SkillLevel;
}

export interface TeacherDashboardRecentActivity {
  submission_id: number;
  assessment_id: number;
  assessment_title: string;
  submitted_at: string;
  status: "SUBMITTED" | "SCORED" | "RESULT_PUBLISHED";
}

export interface TeacherDashboardGradingAttention {
  assessment_id: number;
  assessment_title: string;
  assessment_status: Extract<AssessmentStatus, "PUBLISHED" | "CLOSED">;
  responses_needing_review: number;
}

export interface TeacherDashboardActiveAssessment {
  assessment_id: number;
  title: string;
  subject: string;
  grade_level: string;
  assigned_students: number;
  submitted_students: number;
  responses_needing_review: number;
}

export interface StudentChoiceRecord {
  id: number;
  text: string;
  position: number;
}

export interface StudentQuestionRecord {
  id: number;
  question_type: QuestionType;
  prompt: string;
  position: number;
  points: number;
  choices: StudentChoiceRecord[];
  response_item_count: number | null;
}

export interface StudentAssessmentDetail {
  id: number;
  title: string;
  description: string;
  instructions: string;
  status: AssessmentStatus;
  duration_minutes: number | null;
  total_points: number;
  questions: StudentQuestionRecord[];
}

export const SKILL_LEVELS = [
  "Proficient",
  "Developing",
  "Needs Improvement",
] as const;

export type SkillLevel = (typeof SKILL_LEVELS)[number];

export interface SkillBreakdownEntry {
  skill_id: number;
  skill_name: string;
  earned: number;
  possible: number;
  percentage: number;
  level: SkillLevel;
}

export const SUBMISSION_STATUSES = [
  "NOT_STARTED",
  "IN_PROGRESS",
  "SUBMITTED",
  "SCORED",
  "RESULT_PUBLISHED",
] as const;

export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export interface SubmissionResult {
  id: number;
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  status: SubmissionStatus;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number;
  skill_breakdown: SkillBreakdownEntry[];
  graded_essays: FinalizedEssayAnswer[];
}

export interface WithheldSubmissionReceipt {
  assignment_id: number;
  submitted_at: string;
  result_available: false;
  grading_pending: boolean;
}

export type StudentSubmissionResponse =
  | SubmissionResult
  | WithheldSubmissionReceipt;

export type SubmissionAnswerInput =
  | { question_id: number; choice_id: number }
  | { question_id: number; text_response: string }
  | { question_id: number; enumeration_response: string[] };

export interface StudentDeliveryApiError {
  code: string;
  detail: string;
  question_ids?: number[];
}

export type StudentDraftAnswer = SubmissionAnswerInput;

export interface StudentDraftSnapshot {
  revision: number;
  updated_at: string | null;
  answers: StudentDraftAnswer[];
}

export interface StudentDraftWriteInput {
  revision: number;
  answers: StudentDraftAnswer[];
}

export interface StudentDraftApiError {
  code: string;
  detail: string;
  question_ids?: number[];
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

export interface AssignableAssessmentListItem {
  id: number;
  title: string;
  subject: string;
  assigned_student_count: number;
}

export interface TeacherAssignmentListItem {
  overrides?: AssignmentOverrides;
  allow_late_submissions?: boolean;
  id: number;
  student_id: number;
  student_username: string;
  student_first_name: string;
  student_last_name: string;
  available_from: string | null;
  due_at: string | null;
  assigned_at: string;
  is_submitted: boolean;
  has_submission_history: boolean;
  current_attempt_number: 1 | 2;
  current_attempt_status: AssessmentAttemptStatus;
  can_grant_retake: boolean;
}

export type AssessmentAttemptStatus =
  | "READY"
  | "ACTIVE"
  | "COMPLETED"
  | "EXPIRED"
  | "CANCELLED";

export interface AssignmentOverrides {
  due_at_override: string | null;
  duration_minutes_override: number | null;
  attempt_limit_override: 1 | 2 | null;
}

function parseAssignmentOverrides(value: unknown): AssignmentOverrides | null {
  if (!isRecord(value) || Object.keys(value).length !== 3) return null;
  const due = parseNullableIsoDateTime(value.due_at_override);
  if (due === false || (value.duration_minutes_override !== null &&
      (!isSafeIntegerAtLeast(value.duration_minutes_override, 1) || value.duration_minutes_override > 600)) ||
      (value.attempt_limit_override !== null && value.attempt_limit_override !== 1 && value.attempt_limit_override !== 2)) return null;
  return { due_at_override: due, duration_minutes_override: value.duration_minutes_override as number | null,
    attempt_limit_override: value.attempt_limit_override as 1 | 2 | null };
}

export interface RetakeGrantRecord {
  id: number;
  assignment_id: number;
  attempt_number: 2;
  status: "READY";
  granted_at: string;
}

export interface RetakeGrantApiError {
  code: "assignment.retake_invalid_transition";
  detail: "A retake can be granted only for a published assessment after the current attempt is completed or expired.";
}

export interface AssignmentApiError {
  code: string;
  detail: string;
}

export interface TeacherResultListItem {
  assignment_id: number;
  submission_id: number;
  assessment_id: number;
  assessment_title: string;
  student_id: number;
  student_username: string;
  student_first_name: string;
  student_last_name: string;
  status: SubmissionStatus;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number | null;
  attempt_number: 1 | 2;
  is_official: boolean;
  grading_pending: boolean;
}

export interface PendingStudentAnswer {
  id: number;
  question_id: number;
  question_prompt: string;
  question_type: "SHORT_ANSWER" | "ENUMERATION" | "ESSAY";
  question_points: number;
  text_response: string | null;
  enumeration_response: string[] | null;
  accepted_answer_groups: AcceptedAnswerGroupRecord[];
  rubric_criteria: RubricCriterionRecord[];
  teacher_feedback: string;
}

export type GradingDecision = "accept" | "reject";

export interface RubricScoreInput {
  criterion_id: number;
  points_awarded: number;
}

export type TeacherGradingInput =
  | { decision: GradingDecision; feedback?: string }
  | { rubric_scores: RubricScoreInput[]; feedback: string };

export function parseTeacherGradingInput(
  value: unknown,
): TeacherGradingInput | null {
  if (!isRecord(value)) return null;
  if (hasExactKeys(value, ["decision"]) || hasExactKeys(value, ["decision", "feedback"])) {
    if (value.decision !== "accept" && value.decision !== "reject") return null;
    if (!Object.hasOwn(value, "feedback")) return { decision: value.decision };
    return isString(value.feedback) && value.feedback.length <= 5000
      ? { decision: value.decision, feedback: value.feedback } : null;
  }
  const hasRubricFields =
    hasExactKeys(value, ["rubric_scores"]) ||
    hasExactKeys(value, ["rubric_scores", "feedback"]);
  if (
    !hasRubricFields ||
    !Array.isArray(value.rubric_scores) ||
    value.rubric_scores.length === 0 ||
    value.rubric_scores.length > 200 ||
    !(value.feedback === undefined || isString(value.feedback)) ||
    (isString(value.feedback) && value.feedback.length > 5000)
  ) {
    return null;
  }
  const criterionIds = new Set<number>();
  const rubricScores: RubricScoreInput[] = [];
  for (const score of value.rubric_scores) {
    if (
      !isRecord(score) ||
      !hasExactKeys(score, ["criterion_id", "points_awarded"]) ||
      !isIntegerAtLeast(score.criterion_id, 1) ||
      !Number.isSafeInteger(score.criterion_id) ||
      !Number.isSafeInteger(score.points_awarded) ||
      typeof score.points_awarded !== "number" ||
      score.points_awarded < 0 ||
      score.points_awarded > 100 ||
      criterionIds.has(score.criterion_id)
    ) {
      return null;
    }
    criterionIds.add(score.criterion_id);
    rubricScores.push({
      criterion_id: score.criterion_id,
      points_awarded: score.points_awarded,
    });
  }
  return {
    rubric_scores: rubricScores,
    feedback: isString(value.feedback) ? value.feedback : "",
  };
}

export interface GradingApiError {
  code: "grading.invalid_transition";
  detail: "This answer is no longer awaiting teacher review.";
}

export interface ConstructedGradingSuggestion {
  suggested_score: number;
  reasoning: string;
  feedback: string;
  matches: { response_index: number; group_index: number }[];
  unmatched_response_indices: number[];
  unmatched_group_indices: number[];
}

export function parseConstructedGradingSuggestion(value: unknown): ConstructedGradingSuggestion | null {
  const index = (entry: unknown): entry is number => typeof entry === "number" && Number.isSafeInteger(entry) && entry >= 0;
  if (!isRecord(value) || !hasExactKeys(value, [
    "suggested_score", "reasoning", "feedback", "matches", "unmatched_response_indices", "unmatched_group_indices",
  ]) || !index(value.suggested_score)
    || !isString(value.reasoning) || !value.reasoning.trim() || value.reasoning.length > 500
    || !isString(value.feedback) || !value.feedback.trim() || value.feedback.length > 2000
    || !Array.isArray(value.matches) || value.matches.length > 200
    || !Array.isArray(value.unmatched_response_indices) || value.unmatched_response_indices.length > 200
    || !value.unmatched_response_indices.every(index)
    || !Array.isArray(value.unmatched_group_indices) || value.unmatched_group_indices.length > 200
    || !value.unmatched_group_indices.every(index)) return null;
  const responses = new Set<number>(value.unmatched_response_indices);
  const groups = new Set<number>(value.unmatched_group_indices);
  if (responses.size !== value.unmatched_response_indices.length || groups.size !== value.unmatched_group_indices.length) return null;
  const matches: ConstructedGradingSuggestion["matches"] = [];
  for (const item of value.matches) {
    if (!isRecord(item) || !hasExactKeys(item, ["response_index", "group_index"])
      || !index(item.response_index) || !index(item.group_index)
      || responses.has(item.response_index) || groups.has(item.group_index)) return null;
    responses.add(item.response_index);
    groups.add(item.group_index);
    matches.push({ response_index: item.response_index, group_index: item.group_index });
  }
  return {
    suggested_score: value.suggested_score, reasoning: value.reasoning, feedback: value.feedback, matches,
    unmatched_response_indices: value.unmatched_response_indices,
    unmatched_group_indices: value.unmatched_group_indices,
  };
}

export function parseConstructedGradingSuggestionError(value: unknown, status: number) {
  const grading = parseGradingApiError(value, status);
  if (grading) return grading;
  if (!isRecord(value) || !hasExactKeys(value, ["code", "detail"])) return null;
  if (status === 503 && value.code === "constructed_grading.ai_disabled") {
    return { code: value.code, detail: "AI suggestions are not enabled for these answers. Grade manually." };
  }
  return null;
}

export interface EssayCriterionSuggestion {
  criterion_id: number;
  points_awarded: number;
  justification: string;
}

export interface EssayGradingSuggestion {
  criterion_suggestions: EssayCriterionSuggestion[];
  overall_feedback: string;
  suggested_total: number;
}

export type EssayGradingSuggestionApiError =
  | GradingApiError
  | {
      code: "essay_grading.ai_unavailable";
      detail: "AI grading suggestions are temporarily unavailable. Grade this Essay manually.";
    }
  | {
      code: "essay_grading.ai_invalid_response";
      detail: "AI returned an invalid grading suggestion. Grade this Essay manually.";
    };

export interface FinalizedEssayRubricScore {
  criterion_id: number;
  position: number;
  title: string;
  description: string;
  max_points: number;
  points_awarded: number;
}

export interface FinalizedEssayAnswer {
  id: number;
  question_id: number;
  question_prompt: string;
  question_points: number;
  text_response: string;
  points_awarded: number;
  teacher_feedback: string;
  reviewed_at: string;
  rubric_scores: FinalizedEssayRubricScore[];
}

export interface TeacherResultDetail {
  id: number;
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  student_id: number;
  student_username: string;
  student_first_name: string;
  student_last_name: string;
  status: SubmissionStatus;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number | null;
  skill_breakdown: SkillBreakdownEntry[];
  attempt_number: 1 | 2;
  is_official: boolean;
  grading_pending: boolean;
  pending_answers: PendingStudentAnswer[];
  graded_essays: FinalizedEssayAnswer[];
}

export const RECOMMENDATION_STATUSES = [
  "PENDING_TEACHER_REVIEW",
  "APPROVED",
  "REJECTED",
] as const;

export type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];

export const RECOMMENDATION_SOURCES = ["GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE", "RULE_BASED"] as const;

export type RecommendationSource = (typeof RECOMMENDATION_SOURCES)[number];

export interface RecommendationContent {
  summary: string;
  strengths: string[];
  focus_areas: string[];
  recommended_actions: string[];
}

export interface TeacherRecommendation {
  id: number;
  status: RecommendationStatus;
  source: RecommendationSource;
  generated_content: RecommendationContent;
  final_content: RecommendationContent | null;
  is_teacher_revised: boolean;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StudentRecommendation {
  content: RecommendationContent;
  is_teacher_revised: boolean;
}

export interface RecommendationApiError {
  code: string;
  detail: string;
}

export interface AssignStudentInput {
  allow_late_submissions?: boolean;
  student_id: number;
  available_from?: string | null;
  due_at?: string | null;
}

export type AssignmentSchedulingErrorCode =
  | "assignment.not_open"
  | "assignment.deadline_passed";

export interface AssignmentSchedulingApiError {
  code: AssignmentSchedulingErrorCode;
  detail: string;
}

export const STUDENT_ASSESSMENT_TIMING_STATUSES = [
  "UNTIMED",
  "NOT_STARTED",
  "ACTIVE",
  "EXPIRED",
  "SUBMITTED",
] as const;

export type StudentAssessmentTimingStatus =
  (typeof STUDENT_ASSESSMENT_TIMING_STATUSES)[number];

export interface StudentAssessmentTiming {
  allow_late_submissions?: boolean;
  pre_start?: { title: string; question_count: number; total_points: number; duration_minutes: number;
    attempts_allowed: number; attempt_limit_override?: 1 | 2 | null; instructions: string; track_focus_changes: boolean } | null;
  status: StudentAssessmentTimingStatus;
  availability_code: AssignmentSchedulingErrorCode | null;
  available_from: string | null;
  due_at: string | null;
  started_at: string | null;
  expires_at: string | null;
  effective_cutoff: string | null;
  server_now: string;
}

export type AssignmentTimerGateErrorCode =
  | AssignmentSchedulingErrorCode
  | "assignment.not_started"
  | "assignment.expired";

export interface AssignmentTimerGateApiError {
  code: AssignmentTimerGateErrorCode;
  detail: string;
}

export type StudentAssessmentStartApiError =
  | AssignmentTimerGateApiError
  | { code: "assignment.not_timed"; detail: string }
  | { code: "submission.already_submitted"; detail: string };

export type StudentTimeoutFinalizationApiError =
  | { code: "assignment.not_timed"; detail: string }
  | { code: "assignment.not_started"; detail: string }
  | { code: "assignment.not_expired"; detail: string };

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

function isValidIsoDateTime(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) {
    return false;
  }
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|([+-])(\d{2}):(\d{2}))$/.exec(
      value,
    );
  if (!match) {
    return false;
  }
  const [
    ,
    yearText,
    monthText,
    dayText,
    hourText,
    minuteText,
    secondText,
    ,
    offsetHourText,
    offsetMinuteText,
  ] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];
  return (
    year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= daysInMonth[month - 1] &&
    Number(hourText) <= 23 &&
    Number(minuteText) <= 59 &&
    Number(secondText) <= 59 &&
    (offsetHourText === undefined ||
      (Number(offsetHourText) <= 23 && Number(offsetMinuteText) <= 59)) &&
    Number.isFinite(Date.parse(value))
  );
}

function parseNullableIsoDateTime(
  value: unknown,
): string | null | false {
  if (value === null) {
    return null;
  }
  return isValidIsoDateTime(value) ? value : false;
}

function hasValidScheduleOrder(
  availableFrom: string | null,
  dueAt: string | null,
): boolean {
  return (
    availableFrom === null ||
    dueAt === null ||
    Date.parse(availableFrom) < Date.parse(dueAt)
  );
}

function isAssessmentStatus(value: unknown): value is AssessmentStatus {
  return (
    typeof value === "string" &&
    ASSESSMENT_STATUSES.some((status) => status === value)
  );
}

function isResultReleaseMode(value: unknown): value is ResultReleaseMode {
  return typeof value === "string" && RESULT_RELEASE_MODES.includes(
    value as ResultReleaseMode,
  );
}

function parseNullablePositiveInteger(value: unknown): number | null | false {
  if (value === null) {
    return null;
  }

  return isIntegerAtLeast(value, 1) ? value : false;
}

function parseAssessmentCurriculumSubject(
  value: unknown,
): AssessmentCurriculumSubject | null | false {
  if (value === null || value === undefined) {
    return null;
  }
  if (!isRecord(value)) {
    return false;
  }

  const {
    id,
    is_active,
    framework,
    grade_level,
    subject,
    course_type,
    track,
    cluster,
  } = value;
  if (!isIntegerAtLeast(id, 1) || typeof is_active !== "boolean") {
    return false;
  }
  if (
    !isRecord(framework) ||
    !isIntegerAtLeast(framework.id, 1) ||
    !isNonEmptyString(framework.code) ||
    !isNonEmptyString(framework.name)
  ) {
    return false;
  }
  if (
    !isRecord(grade_level) ||
    !isIntegerAtLeast(grade_level.id, 1) ||
    !isNonEmptyString(grade_level.name)
  ) {
    return false;
  }
  if (
    !isRecord(subject) ||
    !isIntegerAtLeast(subject.id, 1) ||
    !isNonEmptyString(subject.name)
  ) {
    return false;
  }
  if (
    (course_type !== null && !isString(course_type)) ||
    (track !== null && !isString(track)) ||
    !isString(cluster)
  ) {
    return false;
  }

  return {
    id,
    is_active,
    framework: {
      id: framework.id,
      code: framework.code,
      name: framework.name,
    },
    grade_level: { id: grade_level.id, name: grade_level.name },
    subject: { id: subject.id, name: subject.name },
    course_type,
    track,
    cluster,
  };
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

function parseAcceptedAnswerGroups(
  value: unknown,
): AcceptedAnswerGroupRecord[] | null {
  if (!Array.isArray(value)) return null;
  const groups: AcceptedAnswerGroupRecord[] = [];
  for (const group of value) {
    if (!isRecord(group) || !hasExactKeys(group, ["id", "position", "alternatives"])) {
      return null;
    }
    if (!isIntegerAtLeast(group.id, 1) || !isIntegerAtLeast(group.position, 1) || !Array.isArray(group.alternatives)) {
      return null;
    }
    const alternatives: AcceptedAnswerAlternativeRecord[] = [];
    for (const alternative of group.alternatives) {
      if (
        !isRecord(alternative) ||
        !hasExactKeys(alternative, ["id", "text"]) ||
        !isIntegerAtLeast(alternative.id, 1) ||
        !isString(alternative.text) ||
        alternative.text.trim().length === 0
      ) {
        return null;
      }
      alternatives.push({ id: alternative.id, text: alternative.text });
    }
    groups.push({ id: group.id, position: group.position, alternatives });
  }
  return groups;
}

function parseRubricCriteria(value: unknown): RubricCriterionRecord[] | null {
  if (!Array.isArray(value)) return null;
  const criteria: RubricCriterionRecord[] = [];
  for (const criterion of value) {
    if (
      !isRecord(criterion) ||
      !hasExactKeys(criterion, [
        "id",
        "position",
        "title",
        "description",
        "max_points",
      ]) ||
      !isIntegerAtLeast(criterion.id, 1) ||
      !isIntegerAtLeast(criterion.position, 1) ||
      !isString(criterion.title) ||
      criterion.title.trim().length === 0 ||
      !isString(criterion.description) ||
      criterion.description.trim().length === 0 ||
      !isIntegerAtLeast(criterion.max_points, 1) ||
      criterion.max_points > 100
    ) {
      return null;
    }
    criteria.push({
      id: criterion.id,
      position: criterion.position,
      title: criterion.title,
      description: criterion.description,
      max_points: criterion.max_points,
    });
  }
  return criteria;
}

function parseQuestionSkillRecord(value: unknown): QuestionSkillRecord | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, name, is_active } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(name) ||
    typeof is_active !== "boolean"
  ) {
    return null;
  }
  return { id, name, is_active };
}

function parseQuestionSkillList(value: unknown): QuestionSkillRecord[] | null {
  return parseArray(value, parseQuestionSkillRecord);
}

export function parseQuestionRecord(value: unknown): QuestionRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, question_type, prompt, position, points, explanation } = value;
  const choices = parseChoiceList(value.choices);
  const acceptedAnswerGroups = parseAcceptedAnswerGroups(
    value.accepted_answer_groups,
  );
  const rubricCriteria = parseRubricCriteria(value.rubric_criteria);
  const skills = parseQuestionSkillList(value.skills);
  if (
    !isIntegerAtLeast(id, 1) ||
    !QUESTION_TYPES.includes(question_type as QuestionType) ||
    !isString(prompt) ||
    !isIntegerAtLeast(position, 1) ||
    !isIntegerAtLeast(points, 1) ||
    points > 100 ||
    !isString(explanation) ||
    !choices ||
    !acceptedAnswerGroups ||
    !rubricCriteria ||
    !skills ||
    ((question_type === "MCQ" || question_type === "TRUE_FALSE") &&
      acceptedAnswerGroups.length !== 0) ||
    ((question_type === "SHORT_ANSWER" ||
      question_type === "ENUMERATION" ||
      question_type === "ESSAY") &&
      choices.length !== 0) ||
    (question_type === "SHORT_ANSWER" && acceptedAnswerGroups.length !== 1) ||
    (question_type === "ENUMERATION" && acceptedAnswerGroups.length === 0) ||
    (question_type === "ESSAY" &&
      (acceptedAnswerGroups.length !== 0 ||
        rubricCriteria.length === 0 ||
        rubricCriteria.reduce((total, item) => total + item.max_points, 0) !==
          points)) ||
    (question_type !== "ESSAY" && rubricCriteria.length !== 0) ||
    rubricCriteria.some((criterion, index) => criterion.position !== index + 1) ||
    acceptedAnswerGroups.some(
      (group, index) =>
        group.position !== index + 1 || group.alternatives.length === 0,
    )
  ) {
    return null;
  }

  return {
    id,
    question_type: question_type as QuestionType,
    prompt,
    position,
    points,
    explanation,
    choices,
    accepted_answer_groups: acceptedAnswerGroups,
    rubric_criteria: rubricCriteria,
    skills,
  };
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
  const releasedAt = parseNullableIsoDateTime(value.results_released_at);
  const {
    id,
    title,
    subject,
    grade_level,
    status,
    randomize_delivery_order,
    result_release_mode,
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
    typeof randomize_delivery_order !== "boolean" ||
    !isResultReleaseMode(result_release_mode) ||
    releasedAt === false ||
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
    randomize_delivery_order,
    result_release_mode,
    results_released_at: releasedAt,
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

export function parseManagedAssessmentListItem(
  value: unknown,
): ManagedAssessmentListItem | null {
  const assessment = parseAssessmentListItem(value);
  if (
    !assessment ||
    (assessment.status !== "DRAFT" &&
      assessment.status !== "PUBLISHED" &&
      assessment.status !== "CLOSED" &&
      assessment.status !== "ARCHIVED")
  ) {
    return null;
  }
  return { ...assessment, status: assessment.status };
}

export function parseManagedAssessmentList(
  value: unknown,
): ManagedAssessmentListItem[] | null {
  return parseArray(value, parseManagedAssessmentListItem);
}

export function parseAssessmentLifecycleResult(
  value: unknown,
): AssessmentLifecycleResult | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { id, status } = value;
  return isIntegerAtLeast(id, 1) && status === "CLOSED" ? { id, status } : null;
}

export function parseAssessmentLifecycleApiError(
  value: unknown,
): AssessmentLifecycleApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { code, detail } = value;
  return code === "assessment.invalid_transition" &&
    detail === "This assessment cannot be closed from its current status."
    ? { code, detail }
    : null;
}

export function parseAssessmentArchiveResult(
  value: unknown,
): AssessmentArchiveResult | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { id, status } = value;
  return isIntegerAtLeast(id, 1) && status === "ARCHIVED" ? { id, status } : null;
}

export function parseAssessmentArchiveApiError(
  value: unknown,
): AssessmentArchiveApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { code, detail } = value;
  if (
    code === "assessment.invalid_transition" &&
    detail === "This assessment cannot be archived from its current status."
  ) {
    return { code, detail };
  }
  if (
    code === "assessment.results_unreleased" &&
    detail === "Release results before archiving this assessment."
  ) {
    return { code, detail };
  }
  return null;
}

export function parseAssessmentResultReleaseResult(
  value: unknown,
): AssessmentResultReleaseResult | null {
  if (!isRecord(value) || Object.keys(value).length !== 4) return null;
  const { id, status, result_release_mode, results_released_at } = value;
  return isIntegerAtLeast(id, 1) &&
    (status === "CLOSED" || status === "ARCHIVED") &&
    result_release_mode === "MANUAL" &&
    isValidIsoDateTime(results_released_at)
    ? { id, status, result_release_mode, results_released_at }
    : null;
}

export function parseAssessmentResultReleaseApiError(
  value: unknown,
): AssessmentResultReleaseApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { code, detail } = value;
  return code === "assessment.result_release_invalid_transition" &&
    detail === "Results can be released only for a closed assessment configured for manual release."
    ? { code, detail }
    : null;
}

export function parseAssessmentDuplicateApiError(
  value: unknown,
  status: number,
): AssessmentDuplicateApiError | null {
  if (!isRecord(value) || !hasExactKeys(value, ["code", "detail"])) {
    return null;
  }
  const { code, detail } = value;
  if (
    status === 400 &&
    code === "assessment.invalid_request" &&
    detail === "The duplicate assessment request must be an empty JSON object."
  ) {
    return { code, detail };
  }
  if (
    status === 404 &&
    code === "assessment.not_found" &&
    detail === "Assessment not found."
  ) {
    return { code, detail };
  }
  if (
    status === 409 &&
    code === "assessment.invalid_source" &&
    detail ===
      "This assessment cannot be duplicated because its reusable content is no longer valid."
  ) {
    return { code, detail };
  }
  return null;
}

export function parseAssignableAssessmentListItem(
  value: unknown,
): AssignableAssessmentListItem | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, title, subject, assigned_student_count } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(title) ||
    !isString(subject) ||
    !isIntegerAtLeast(assigned_student_count, 0)
  ) {
    return null;
  }

  return { id, title, subject, assigned_student_count };
}

export function parseAssignableAssessmentList(
  value: unknown,
): AssignableAssessmentListItem[] | null {
  return parseArray(value, parseAssignableAssessmentListItem);
}

export function parseTeacherAssignmentListItem(
  value: unknown,
): TeacherAssignmentListItem | null {
  const overrides = isRecord(value) && Object.hasOwn(value, "overrides") ? parseAssignmentOverrides(value.overrides) : undefined;
  if (overrides === null) return null;
  if (!isRecord(value) || (Object.hasOwn(value, "allow_late_submissions") && typeof value.allow_late_submissions !== "boolean")) {
    return null;
  }

  const {
    id,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    available_from,
    due_at,
    assigned_at,
    is_submitted,
    has_submission_history,
    current_attempt_number,
    current_attempt_status,
    can_grant_retake,
  } = value;
  const parsedAvailableFrom = parseNullableIsoDateTime(available_from);
  const parsedDueAt = parseNullableIsoDateTime(due_at);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(student_id, 1) ||
    !isString(student_username) ||
    !isString(student_first_name) ||
    !isString(student_last_name) ||
    parsedAvailableFrom === false ||
    parsedDueAt === false ||
    !hasValidScheduleOrder(parsedAvailableFrom, parsedDueAt) ||
    !isNonEmptyString(assigned_at) ||
    typeof is_submitted !== "boolean" ||
    typeof has_submission_history !== "boolean" ||
    (current_attempt_number !== 1 && current_attempt_number !== 2) ||
    !isAssessmentAttemptStatus(current_attempt_status) ||
    typeof can_grant_retake !== "boolean"
  ) {
    return null;
  }

  return {
    ...(Object.hasOwn(value, "allow_late_submissions") ? { allow_late_submissions: value.allow_late_submissions as boolean } : {}),
    id,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    available_from: parsedAvailableFrom,
    due_at: parsedDueAt,
    assigned_at,
    is_submitted,
    has_submission_history,
    current_attempt_number,
    current_attempt_status,
    can_grant_retake,
    ...(overrides ? { overrides } : {}),
  };
}

function isAssessmentAttemptStatus(
  value: unknown,
): value is AssessmentAttemptStatus {
  return (
    value === "READY" ||
    value === "ACTIVE" ||
    value === "COMPLETED" ||
    value === "EXPIRED" ||
    value === "CANCELLED"
  );
}

export function parseRetakeGrantRecord(
  value: unknown,
): RetakeGrantRecord | null {
  if (!isRecord(value) || Object.keys(value).length !== 5) return null;
  const { id, assignment_id, attempt_number, status, granted_at } = value;
  return isIntegerAtLeast(id, 1) &&
    isIntegerAtLeast(assignment_id, 1) &&
    attempt_number === 2 &&
    status === "READY" &&
    isValidIsoDateTime(granted_at)
    ? { id, assignment_id, attempt_number, status, granted_at }
    : null;
}

export function parseRetakeGrantApiError(
  value: unknown,
): RetakeGrantApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { code, detail } = value;
  return code === "assignment.retake_invalid_transition" &&
    detail ===
      "A retake can be granted only for a published assessment after the current attempt is completed or expired."
    ? { code, detail }
    : null;
}

export function parseTeacherAssignmentList(
  value: unknown,
): TeacherAssignmentListItem[] | null {
  return parseArray(value, parseTeacherAssignmentListItem);
}

export function parseTeacherResultListItem(
  value: unknown,
): TeacherResultListItem | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "assignment_id", "submission_id", "assessment_id", "assessment_title",
      "student_id", "student_username", "student_first_name", "student_last_name",
      "status", "submitted_at", "earned_points", "total_points", "percentage",
      "attempt_number", "is_official", "grading_pending",
    ])
  ) {
    return null;
  }

  const {
    assignment_id,
    submission_id,
    assessment_id,
    assessment_title,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    attempt_number,
    is_official,
    grading_pending,
  } = value;
  if (
    !isIntegerAtLeast(assignment_id, 1) ||
    !isIntegerAtLeast(submission_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isString(assessment_title) ||
    !isIntegerAtLeast(student_id, 1) ||
    !isString(student_username) ||
    !isString(student_first_name) ||
    !isString(student_last_name) ||
    !isSubmissionStatus(status) ||
    !isNonEmptyString(submitted_at) ||
    !isIntegerAtLeast(earned_points, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !(percentage === null || isIntegerAtLeast(percentage, 0)) ||
    (attempt_number !== 1 && attempt_number !== 2) ||
    typeof is_official !== "boolean" ||
    typeof grading_pending !== "boolean" ||
    (grading_pending && (status !== "SUBMITTED" || percentage !== null)) ||
    (!grading_pending && percentage === null)
  ) {
    return null;
  }

  return {
    assignment_id,
    submission_id,
    assessment_id,
    assessment_title,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    attempt_number,
    is_official,
    grading_pending,
  };
}

export function parseTeacherResultList(
  value: unknown,
): TeacherResultListItem[] | null {
  return parseArray(value, parseTeacherResultListItem);
}

function parsePendingStudentAnswers(
  value: unknown,
): PendingStudentAnswer[] | null {
  if (!Array.isArray(value)) return null;
  const answers: PendingStudentAnswer[] = [];
  for (const answer of value) {
    if (
      !isRecord(answer) ||
      !hasExactKeys(answer, [
        "id",
        "question_id",
        "question_prompt",
        "question_type",
        "question_points",
        "text_response",
        "enumeration_response",
        "accepted_answer_groups",
        "rubric_criteria",
        "teacher_feedback",
      ]) ||
      !isIntegerAtLeast(answer.id, 1) ||
      !isIntegerAtLeast(answer.question_id, 1) ||
      !isString(answer.question_prompt) ||
      (answer.question_type !== "SHORT_ANSWER" &&
        answer.question_type !== "ENUMERATION" &&
        answer.question_type !== "ESSAY") ||
      !isIntegerAtLeast(answer.question_points, 1) ||
      !(answer.text_response === null || isString(answer.text_response)) ||
      !(
        answer.enumeration_response === null ||
        (Array.isArray(answer.enumeration_response) &&
          answer.enumeration_response.every(isString))
      ) ||
      parseAcceptedAnswerGroups(answer.accepted_answer_groups) === null ||
      parseRubricCriteria(answer.rubric_criteria) === null ||
      !isString(answer.teacher_feedback) ||
      (answer.question_type === "SHORT_ANSWER" &&
        (answer.text_response === null || answer.enumeration_response !== null)) ||
      (answer.question_type === "ENUMERATION" &&
        (answer.enumeration_response === null || answer.text_response !== null)) ||
      (answer.question_type === "ESSAY" &&
        (answer.text_response === null ||
          answer.enumeration_response !== null ||
          (parseAcceptedAnswerGroups(answer.accepted_answer_groups) as AcceptedAnswerGroupRecord[]).length !== 0 ||
          (parseRubricCriteria(answer.rubric_criteria) as RubricCriterionRecord[]).length === 0)) ||
      (answer.question_type !== "ESSAY" &&
        (parseRubricCriteria(answer.rubric_criteria) as RubricCriterionRecord[]).length !== 0)
    ) {
      return null;
    }
    answers.push({
      ...(answer as unknown as Omit<
        PendingStudentAnswer,
        "accepted_answer_groups" | "rubric_criteria"
      >),
      accepted_answer_groups: parseAcceptedAnswerGroups(
        answer.accepted_answer_groups,
      ) as AcceptedAnswerGroupRecord[],
      rubric_criteria: parseRubricCriteria(
        answer.rubric_criteria,
      ) as RubricCriterionRecord[],
    });
  }
  return answers;
}

function parseFinalizedEssayRubricScores(
  value: unknown,
): FinalizedEssayRubricScore[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;
  const rows: FinalizedEssayRubricScore[] = [];
  const ids = new Set<number>();
  const positions = new Set<number>();
  for (const item of value) {
    if (
      !isRecord(item) ||
      !hasExactKeys(item, [
        "criterion_id", "position", "title", "description",
        "max_points", "points_awarded",
      ]) ||
      !isIntegerAtLeast(item.criterion_id, 1) ||
      !isIntegerAtLeast(item.position, 1) ||
      !isString(item.title) || item.title.trim().length === 0 ||
      !isString(item.description) || item.description.trim().length === 0 ||
      !isIntegerAtLeast(item.max_points, 1) || item.max_points > 100 ||
      !isIntegerAtLeast(item.points_awarded, 0) ||
      item.points_awarded > item.max_points ||
      ids.has(item.criterion_id) || positions.has(item.position)
    ) return null;
    ids.add(item.criterion_id);
    positions.add(item.position);
    rows.push({
      criterion_id: item.criterion_id,
      position: item.position,
      title: item.title,
      description: item.description,
      max_points: item.max_points,
      points_awarded: item.points_awarded,
    });
  }
  return rows;
}

function parseFinalizedEssayAnswers(value: unknown): FinalizedEssayAnswer[] | null {
  if (!Array.isArray(value) || value.length > 200) return null;
  const essays: FinalizedEssayAnswer[] = [];
  const ids = new Set<number>();
  const questionIds = new Set<number>();
  for (const answer of value) {
    if (
      !isRecord(answer) ||
      !hasExactKeys(answer, [
        "id", "question_id", "question_prompt", "question_points",
        "text_response", "points_awarded", "teacher_feedback",
        "reviewed_at", "rubric_scores",
      ]) ||
      !isIntegerAtLeast(answer.id, 1) ||
      !isIntegerAtLeast(answer.question_id, 1) ||
      !isString(answer.question_prompt) || answer.question_prompt.trim().length === 0 ||
      !isIntegerAtLeast(answer.question_points, 1) || answer.question_points > 100 ||
      !isString(answer.text_response) || answer.text_response.trim().length === 0 ||
      !isIntegerAtLeast(answer.points_awarded, 0) ||
      answer.points_awarded > answer.question_points ||
      !isString(answer.teacher_feedback) || answer.teacher_feedback.length > 5000 ||
      !isNonEmptyString(answer.reviewed_at) ||
      ids.has(answer.id) || questionIds.has(answer.question_id)
    ) return null;
    const rubricScores = parseFinalizedEssayRubricScores(answer.rubric_scores);
    if (
      rubricScores === null ||
      rubricScores.reduce((total, row) => total + row.max_points, 0) !== answer.question_points ||
      rubricScores.reduce((total, row) => total + row.points_awarded, 0) !== answer.points_awarded
    ) return null;
    ids.add(answer.id);
    questionIds.add(answer.question_id);
    essays.push({
      id: answer.id,
      question_id: answer.question_id,
      question_prompt: answer.question_prompt,
      question_points: answer.question_points,
      text_response: answer.text_response,
      points_awarded: answer.points_awarded,
      teacher_feedback: answer.teacher_feedback,
      reviewed_at: answer.reviewed_at,
      rubric_scores: rubricScores,
    });
  }
  return essays;
}

export function parseTeacherResultDetail(
  value: unknown,
): TeacherResultDetail | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "id", "assignment_id", "assessment_id", "assessment_title", "student_id",
      "student_username", "student_first_name", "student_last_name", "status",
      "submitted_at", "earned_points", "total_points", "percentage",
      "skill_breakdown", "attempt_number", "is_official",
      "grading_pending", "pending_answers", "graded_essays",
    ])
  ) {
    return null;
  }

  const skillBreakdown = parseSkillBreakdown(value.skill_breakdown);
  const pendingAnswers = parsePendingStudentAnswers(value.pending_answers);
  const gradedEssays = parseFinalizedEssayAnswers(value.graded_essays);
  const {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    attempt_number,
    is_official,
    grading_pending,
  } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(assignment_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isString(assessment_title) ||
    !isIntegerAtLeast(student_id, 1) ||
    !isString(student_username) ||
    !isString(student_first_name) ||
    !isString(student_last_name) ||
    !isSubmissionStatus(status) ||
    !isNonEmptyString(submitted_at) ||
    !isIntegerAtLeast(earned_points, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !(percentage === null || isIntegerAtLeast(percentage, 0)) ||
    !skillBreakdown ||
    !pendingAnswers ||
    !gradedEssays ||
    (attempt_number !== 1 && attempt_number !== 2) ||
    typeof is_official !== "boolean" ||
    typeof grading_pending !== "boolean" ||
    (grading_pending && (status !== "SUBMITTED" || percentage !== null)) ||
    (!grading_pending && (percentage === null || pendingAnswers.length > 0))
  ) {
    return null;
  }

  return {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    student_id,
    student_username,
    student_first_name,
    student_last_name,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    skill_breakdown: skillBreakdown,
    attempt_number,
    is_official,
    grading_pending,
    pending_answers: pendingAnswers,
    graded_essays: gradedEssays,
  };
}

export function parseGradingApiError(
  value: unknown,
  status: number,
): GradingApiError | null {
  if (
    status !== 409 ||
    !isRecord(value) ||
    !hasExactKeys(value, ["code", "detail"]) ||
    value.code !== "grading.invalid_transition" ||
    value.detail !== "This answer is no longer awaiting teacher review."
  ) {
    return null;
  }
  return { code: value.code, detail: value.detail };
}

export function parseEssayGradingSuggestion(
  value: unknown,
): EssayGradingSuggestion | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, [
      "criterion_suggestions",
      "overall_feedback",
      "suggested_total",
    ]) ||
    !Array.isArray(value.criterion_suggestions) ||
    value.criterion_suggestions.length === 0 ||
    value.criterion_suggestions.length > 200 ||
    !isString(value.overall_feedback) ||
    value.overall_feedback.trim().length === 0 ||
    value.overall_feedback.length > 2000 ||
    !Number.isSafeInteger(value.suggested_total) ||
    typeof value.suggested_total !== "number" ||
    value.suggested_total < 0 ||
    value.suggested_total > 100
  ) {
    return null;
  }
  const seen = new Set<number>();
  const criterionSuggestions: EssayCriterionSuggestion[] = [];
  for (const suggestion of value.criterion_suggestions) {
    if (
      !isRecord(suggestion) ||
      !hasExactKeys(suggestion, [
        "criterion_id",
        "points_awarded",
        "justification",
      ]) ||
      !Number.isSafeInteger(suggestion.criterion_id) ||
      typeof suggestion.criterion_id !== "number" ||
      suggestion.criterion_id < 1 ||
      seen.has(suggestion.criterion_id) ||
      !Number.isSafeInteger(suggestion.points_awarded) ||
      typeof suggestion.points_awarded !== "number" ||
      suggestion.points_awarded < 0 ||
      suggestion.points_awarded > 100 ||
      !isString(suggestion.justification) ||
      suggestion.justification.trim().length === 0 ||
      suggestion.justification.length > 500
    ) {
      return null;
    }
    seen.add(suggestion.criterion_id);
    criterionSuggestions.push({
      criterion_id: suggestion.criterion_id,
      points_awarded: suggestion.points_awarded,
      justification: suggestion.justification,
    });
  }
  if (
    criterionSuggestions.reduce(
      (total, suggestion) => total + suggestion.points_awarded,
      0,
    ) !== value.suggested_total
  ) {
    return null;
  }
  return {
    criterion_suggestions: criterionSuggestions,
    overall_feedback: value.overall_feedback,
    suggested_total: value.suggested_total,
  };
}

export function parseEssayGradingSuggestionApiError(
  value: unknown,
  status: number,
): EssayGradingSuggestionApiError | null {
  const gradingError = parseGradingApiError(value, status);
  if (gradingError) return gradingError;
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ["code", "detail"])
  ) {
    return null;
  }
  if (
    status === 503 &&
    value.code === "essay_grading.ai_unavailable" &&
    value.detail ===
      "AI grading suggestions are temporarily unavailable. Grade this Essay manually."
  ) {
    return { code: value.code, detail: value.detail };
  }
  if (
    status === 502 &&
    value.code === "essay_grading.ai_invalid_response" &&
    value.detail ===
      "AI returned an invalid grading suggestion. Grade this Essay manually."
  ) {
    return { code: value.code, detail: value.detail };
  }
  return null;
}

// Mirrors backend/assessments/recommendation_content.py exactly, so a
// malformed upstream payload is rejected here rather than rendered.
export const RECOMMENDATION_MAX_SUMMARY_LENGTH = 400;
export const RECOMMENDATION_MAX_ITEM_LENGTH = 200;
const RECOMMENDATION_MAX_STRENGTHS = 3;
const RECOMMENDATION_MAX_FOCUS_AREAS = 3;
const RECOMMENDATION_MIN_RECOMMENDED_ACTIONS = 1;
const RECOMMENDATION_MAX_RECOMMENDED_ACTIONS = 3;

export function trimRecommendationText(value: string): string {
  // Python str.strip() also trims U+001C–U+001F and U+0085, but keeps U+FEFF.
  return value.replace(/^[\p{White_Space}\u001c-\u001f]+|[\p{White_Space}\u001c-\u001f]+$/gu, "");
}

function isBoundedNonEmptyString(value: unknown, maxLength: number): value is string {
  if (typeof value !== "string") return false;
  const length = Array.from(trimRecommendationText(value)).length;
  return length > 0 && length <= maxLength;
}

export function recommendationTimestamp(value: string): number | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const milliseconds = Date.parse(match[1] + match[3]);
  return Number.isFinite(milliseconds) ? milliseconds * 1000 + Number((match[2] ?? "").padEnd(6, "0")) : null;
}

function parseBoundedStringList(
  value: unknown,
  { minimum, maximum }: { minimum: number; maximum: number },
): string[] | null {
  if (!Array.isArray(value) || value.length < minimum || value.length > maximum) {
    return null;
  }
  const items: string[] = [];
  for (const item of value) {
    if (!isBoundedNonEmptyString(item, RECOMMENDATION_MAX_ITEM_LENGTH)) {
      return null;
    }
    items.push(item);
  }
  return items;
}

function isRecommendationStatus(value: unknown): value is RecommendationStatus {
  return (
    typeof value === "string" &&
    RECOMMENDATION_STATUSES.some((status) => status === value)
  );
}

function isRecommendationSource(value: unknown): value is RecommendationSource {
  return (
    typeof value === "string" &&
    RECOMMENDATION_SOURCES.some((source) => source === value)
  );
}

export function parseRecommendationContent(
  value: unknown,
): RecommendationContent | null {
  if (!isRecord(value) || !hasExactKeys(value, ["summary", "strengths", "focus_areas", "recommended_actions"])) {
    return null;
  }

  const { summary, strengths, focus_areas, recommended_actions } = value;
  if (!isBoundedNonEmptyString(summary, RECOMMENDATION_MAX_SUMMARY_LENGTH)) {
    return null;
  }

  const parsedStrengths = parseBoundedStringList(strengths, {
    minimum: 0,
    maximum: RECOMMENDATION_MAX_STRENGTHS,
  });
  const parsedFocusAreas = parseBoundedStringList(focus_areas, {
    minimum: 0,
    maximum: RECOMMENDATION_MAX_FOCUS_AREAS,
  });
  const parsedActions = parseBoundedStringList(recommended_actions, {
    minimum: RECOMMENDATION_MIN_RECOMMENDED_ACTIONS,
    maximum: RECOMMENDATION_MAX_RECOMMENDED_ACTIONS,
  });
  if (!parsedStrengths || !parsedFocusAreas || !parsedActions) {
    return null;
  }

  return {
    summary,
    strengths: parsedStrengths,
    focus_areas: parsedFocusAreas,
    recommended_actions: parsedActions,
  };
}

export function parseTeacherRecommendation(
  value: unknown,
): TeacherRecommendation | null {
  if (!isRecord(value)) {
    return null;
  }

  const {
    id,
    status,
    source,
    generated_content,
    final_content,
    is_teacher_revised,
    reviewed_at,
    created_at,
    updated_at,
  } = value;

  const generatedContent = parseRecommendationContent(generated_content);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isRecommendationStatus(status) ||
    !isRecommendationSource(source) ||
    !generatedContent ||
    typeof is_teacher_revised !== "boolean" ||
    typeof created_at !== "string" || recommendationTimestamp(created_at) === null ||
    typeof updated_at !== "string" || recommendationTimestamp(updated_at) === null
  ) {
    return null;
  }

  let finalContent: RecommendationContent | null = null;
  if (final_content !== null) {
    finalContent = parseRecommendationContent(final_content);
    if (!finalContent) {
      return null;
    }
  }

  if (reviewed_at !== null && (typeof reviewed_at !== "string" || recommendationTimestamp(reviewed_at) === null)) {
    return null;
  }
  if (status === "APPROVED") {
    if (!finalContent || reviewed_at === null ||
      is_teacher_revised !== (JSON.stringify(finalContent) !== JSON.stringify(generatedContent))) return null;
  } else if (finalContent || is_teacher_revised || (status === "REJECTED") !== (reviewed_at !== null)) {
    return null;
  }

  return {
    id,
    status,
    source,
    generated_content: generatedContent,
    final_content: finalContent,
    is_teacher_revised,
    reviewed_at: reviewed_at === null ? null : reviewed_at,
    created_at,
    updated_at,
  };
}

export function parseStudentRecommendation(
  value: unknown,
): StudentRecommendation | null {
  if (!isRecord(value)) {
    return null;
  }

  const { content, is_teacher_revised } = value;
  const parsedContent = parseRecommendationContent(content);
  if (!parsedContent || typeof is_teacher_revised !== "boolean") {
    return null;
  }

  return { content: parsedContent, is_teacher_revised };
}

export function parseRecommendationApiError(
  value: unknown,
): RecommendationApiError | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, detail } = value;
  if (
    !isNonEmptyString(code) ||
    !SAFE_VALIDATION_ERROR_CODE.test(code) ||
    !isNonEmptyString(detail)
  ) {
    return null;
  }

  return { code, detail };
}

export function parseAssignmentApiError(
  value: unknown,
): AssignmentApiError | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, detail } = value;
  if (
    !isNonEmptyString(code) ||
    !SAFE_VALIDATION_ERROR_CODE.test(code) ||
    !isNonEmptyString(detail)
  ) {
    return null;
  }

  return { code, detail };
}

const ASSIGNMENT_SCHEDULING_ERROR_DETAILS = {
  "assignment.not_open": "This assessment is not available yet.",
  "assignment.deadline_passed":
    "The deadline for this assessment has passed.",
} as const satisfies Record<AssignmentSchedulingErrorCode, string>;

const ASSIGNMENT_TIMER_GATE_ERROR_DETAILS = {
  ...ASSIGNMENT_SCHEDULING_ERROR_DETAILS,
  "assignment.not_started": "Start this assessment before answering.",
  "assignment.expired": "The time limit for this assessment has expired.",
} as const satisfies Record<AssignmentTimerGateErrorCode, string>;

export function parseAssignmentSchedulingApiError(
  value: unknown,
): AssignmentSchedulingApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { code, detail } = value;
  if (
    !isString(code) ||
    !isString(detail) ||
    !(code in ASSIGNMENT_SCHEDULING_ERROR_DETAILS) ||
    detail !==
      ASSIGNMENT_SCHEDULING_ERROR_DETAILS[
        code as AssignmentSchedulingErrorCode
      ]
  ) {
    return null;
  }
  return { code: code as AssignmentSchedulingErrorCode, detail };
}

export function parseAssignmentTimerGateApiError(
  value: unknown,
): AssignmentTimerGateApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { code, detail } = value;
  if (
    !isString(code) ||
    !isString(detail) ||
    !(code in ASSIGNMENT_TIMER_GATE_ERROR_DETAILS) ||
    detail !==
      ASSIGNMENT_TIMER_GATE_ERROR_DETAILS[
        code as AssignmentTimerGateErrorCode
      ]
  ) {
    return null;
  }
  return { code: code as AssignmentTimerGateErrorCode, detail };
}

const STUDENT_ASSESSMENT_START_ERROR_DETAILS = {
  ...ASSIGNMENT_TIMER_GATE_ERROR_DETAILS,
  "assignment.not_timed": "This assessment does not require a timed start.",
  "submission.already_submitted": "This assessment has already been submitted.",
} as const satisfies Record<StudentAssessmentStartApiError["code"], string>;

export function parseStudentAssessmentStartApiError(
  value: unknown,
  status: number,
): StudentAssessmentStartApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) {
    return null;
  }
  const { code, detail } = value;
  if (
    !isString(code) ||
    !isString(detail) ||
    !(code in STUDENT_ASSESSMENT_START_ERROR_DETAILS) ||
    detail !==
      STUDENT_ASSESSMENT_START_ERROR_DETAILS[
        code as StudentAssessmentStartApiError["code"]
      ]
  ) {
    return null;
  }
  const expectedStatus =
    code === "assignment.not_timed"
      ? 400
      : code === "submission.already_submitted"
        ? 409
        : 403;
  return status === expectedStatus
    ? {
        code: code as StudentAssessmentStartApiError["code"],
        detail,
      } as StudentAssessmentStartApiError
    : null;
}

const STUDENT_TIMEOUT_FINALIZATION_ERROR_DETAILS = {
  "assignment.not_timed": "This assessment does not require a timed start.",
  "assignment.not_started": "Start this assessment before answering.",
  "assignment.not_expired": "This timed assessment has not expired yet.",
} as const satisfies Record<StudentTimeoutFinalizationApiError["code"], string>;

export function parseStudentTimeoutFinalizationApiError(
  value: unknown,
  status: number,
): StudentTimeoutFinalizationApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { code, detail } = value;
  if (
    !isString(code) ||
    !isString(detail) ||
    !(code in STUDENT_TIMEOUT_FINALIZATION_ERROR_DETAILS) ||
    detail !==
      STUDENT_TIMEOUT_FINALIZATION_ERROR_DETAILS[
        code as StudentTimeoutFinalizationApiError["code"]
      ]
  ) {
    return null;
  }
  const expectedStatus =
    code === "assignment.not_timed"
      ? 400
      : code === "assignment.not_started"
        ? 403
        : 409;
  return status === expectedStatus
    ? { code: code as StudentTimeoutFinalizationApiError["code"], detail }
    : null;
}

export function parseStudentSubmitPassthroughError(
  value: unknown,
  status: number,
): StudentDeliveryApiError | null {
  if (status === 403) {
    return parseAssignmentTimerGateApiError(value);
  }
  if (
    status === 409 &&
    isRecord(value) &&
    Object.keys(value).length === 2 &&
    value.code === "submission.already_submitted" &&
    value.detail === "This assessment has already been submitted."
  ) {
    return {
      code: value.code,
      detail: value.detail,
    };
  }
  return null;
}

export function parseStudentResultPassthroughError(
  value: unknown,
  status: number,
): StudentDeliveryApiError | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { code, detail } = value;
  if (
    status === 404 &&
    code === "submission.not_found" &&
    detail === "This assessment has not been submitted yet."
  ) {
    return { code, detail };
  }
  if (
    status === 409 &&
    code === "result.not_released" &&
    detail === "Your result has been submitted and is awaiting teacher release."
  ) {
    return { code, detail };
  }
  if (
    status === 409 &&
    code === "result.grading_pending" &&
    detail === "Your assessment was submitted and is awaiting teacher review."
  ) {
    return { code, detail };
  }
  return null;
}

const STUDENT_DRAFT_KEYS = ["revision", "updated_at", "answers"] as const;
const STUDENT_DRAFT_WRITE_KEYS = ["revision", "answers"] as const;
const MAX_STUDENT_DRAFT_ANSWERS = 200;

function hasExactKeys(
  value: Record<string, unknown>,
  keys: readonly string[],
): boolean {
  const actualKeys = Object.keys(value);
  return (
    actualKeys.length === keys.length && keys.every((key) => key in value)
  );
}

const STUDENT_ASSESSMENT_TIMING_KEYS = [
  "status",
  "availability_code",
  "available_from",
  "due_at",
  "started_at",
  "expires_at",
  "effective_cutoff",
  "server_now",
] as const;

function isStudentAssessmentTimingStatus(
  value: unknown,
): value is StudentAssessmentTimingStatus {
  return (
    typeof value === "string" &&
    STUDENT_ASSESSMENT_TIMING_STATUSES.includes(
      value as StudentAssessmentTimingStatus,
    )
  );
}

export function parseStudentAssessmentTiming(
  value: unknown,
): StudentAssessmentTiming | null {
  if (!isRecord(value) || (Object.hasOwn(value, "allow_late_submissions") && typeof value.allow_late_submissions !== "boolean")
    || !hasExactKeys(value, [...STUDENT_ASSESSMENT_TIMING_KEYS,
      ...(Object.hasOwn(value, "pre_start") ? ["pre_start"] : []),
      ...(Object.hasOwn(value, "allow_late_submissions") ? ["allow_late_submissions"] : [])])) {
    return null;
  }

  const summary = value.pre_start;
  if (summary !== undefined && summary !== null && (
    !isRecord(summary) || !hasExactKeys(summary, ["title", "question_count", "total_points", "duration_minutes", "attempts_allowed", "instructions", "track_focus_changes",
      ...(Object.hasOwn(summary, "attempt_limit_override") ? ["attempt_limit_override"] : [])])
    || (summary.attempt_limit_override !== undefined && summary.attempt_limit_override !== null && summary.attempt_limit_override !== 1 && summary.attempt_limit_override !== 2)
    || value.status !== "NOT_STARTED" || value.availability_code !== null
    || typeof summary.title !== "string" || typeof summary.instructions !== "string"
    || typeof summary.track_focus_changes !== "boolean"
    || !isSafeIntegerAtLeast(summary.question_count, 0) || !isSafeIntegerAtLeast(summary.total_points, 0)
    || !isSafeIntegerAtLeast(summary.duration_minutes, 1) || summary.duration_minutes > 600
    || !isSafeIntegerAtLeast(summary.attempts_allowed, 1))) return null;

  const availableFrom = parseNullableIsoDateTime(value.available_from);
  const dueAt = parseNullableIsoDateTime(value.due_at);
  const startedAt = parseNullableIsoDateTime(value.started_at);
  const expiresAt = parseNullableIsoDateTime(value.expires_at);
  const effectiveCutoff = parseNullableIsoDateTime(value.effective_cutoff);
  const availabilityCode = value.availability_code;
  if (
    !isStudentAssessmentTimingStatus(value.status) ||
    !isValidIsoDateTime(value.server_now) ||
    availableFrom === false ||
    dueAt === false ||
    startedAt === false ||
    expiresAt === false ||
    effectiveCutoff === false ||
    !hasValidScheduleOrder(availableFrom, dueAt) ||
    (value.status === "ACTIVE" &&
      (startedAt === null || expiresAt === null || effectiveCutoff === null)) ||
    (value.status === "UNTIMED" &&
      (startedAt !== null || expiresAt !== null)) ||
    (availabilityCode !== null &&
      !(
        availabilityCode === "assignment.not_open" ||
        availabilityCode === "assignment.deadline_passed"
      ))
  ) {
    return null;
  }

  return {
    ...(Object.hasOwn(value, "allow_late_submissions") ? { allow_late_submissions: value.allow_late_submissions as boolean } : {}),
    status: value.status,
    availability_code: availabilityCode,
    ...(summary !== undefined ? { pre_start: summary as StudentAssessmentTiming["pre_start"] } : {}),
    available_from: availableFrom,
    due_at: dueAt,
    started_at: startedAt,
    expires_at: expiresAt,
    effective_cutoff: effectiveCutoff,
    server_now: value.server_now,
  };
}

function isSafeIntegerAtLeast(value: unknown, minimum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum
  );
}

function parseStudentDraftAnswer(value: unknown): StudentDraftAnswer | null {
  if (!isRecord(value) || !isSafeIntegerAtLeast(value.question_id, 1)) {
    return null;
  }
  const keys = Object.keys(value);
  if (hasExactKeys(value, ["question_id", "choice_id"])) {
    return isSafeIntegerAtLeast(value.choice_id, 1)
      ? { question_id: value.question_id, choice_id: value.choice_id }
      : null;
  }
  if (hasExactKeys(value, ["question_id", "text_response"])) {
    return isString(value.text_response)
      ? { question_id: value.question_id, text_response: value.text_response }
      : null;
  }
  if (
    keys.length === 2 &&
    "enumeration_response" in value &&
    Array.isArray(value.enumeration_response) &&
    value.enumeration_response.every(isString)
  ) {
    return {
      question_id: value.question_id,
      enumeration_response: value.enumeration_response,
    };
  }
  return null;
}

function parseStudentDraftAnswers(value: unknown): StudentDraftAnswer[] | null {
  if (!Array.isArray(value) || value.length > MAX_STUDENT_DRAFT_ANSWERS) {
    return null;
  }
  const answers: StudentDraftAnswer[] = [];
  for (const answer of value) {
    const parsed = parseStudentDraftAnswer(answer);
    if (!parsed) {
      return null;
    }
    answers.push(parsed);
  }
  return answers;
}

export function parseStudentDraftSnapshot(
  value: unknown,
): StudentDraftSnapshot | null {
  if (!isRecord(value) || !hasExactKeys(value, STUDENT_DRAFT_KEYS)) {
    return null;
  }
  const answers = parseStudentDraftAnswers(value.answers);
  const { revision, updated_at } = value;
  if (
    !isSafeIntegerAtLeast(revision, 0) ||
    (updated_at !== null && !isValidIsoDateTime(updated_at)) ||
    !answers
  ) {
    return null;
  }
  return { revision, updated_at, answers };
}

export function parseStudentDraftWriteInput(
  value: unknown,
): StudentDraftWriteInput | null {
  if (!isRecord(value) || !hasExactKeys(value, STUDENT_DRAFT_WRITE_KEYS)) {
    return null;
  }
  const answers = parseStudentDraftAnswers(value.answers);
  if (!isSafeIntegerAtLeast(value.revision, 0) || !answers) {
    return null;
  }
  return { revision: value.revision, answers };
}

const STUDENT_DRAFT_ERROR_DETAILS = {
  "draft.invalid": "The draft request could not be completed.",
  "draft.invalid_revision": "Use a valid draft revision.",
  "draft.too_many_answers": "A draft may contain at most 200 answers.",
  "draft.malformed_answer":
    "Each draft answer must name a question and its selected choice.",
  "draft.duplicate_questions":
    "Each question may appear only once in a draft.",
  "draft.unknown_questions":
    "Some draft answers do not belong to this assessment.",
  "draft.choice_question_mismatch":
    "Each draft answer must select a choice from its own question.",
  "draft.version_conflict":
    "This draft has changed. Reload it before saving again.",
  "submission.already_submitted":
    "This assessment has already been submitted.",
  "assignment.not_open": "This assessment is not available yet.",
  "assignment.deadline_passed":
    "The deadline for this assessment has passed.",
  "assignment.not_started": "Start this assessment before answering.",
  "assignment.expired": "The time limit for this assessment has expired.",
} as const;

const STUDENT_DRAFT_ERROR_STATUSES: Record<
  keyof typeof STUDENT_DRAFT_ERROR_DETAILS,
  number
> = {
  "draft.invalid": 400,
  "draft.invalid_revision": 400,
  "draft.too_many_answers": 400,
  "draft.malformed_answer": 400,
  "draft.duplicate_questions": 400,
  "draft.unknown_questions": 400,
  "draft.choice_question_mismatch": 400,
  "draft.version_conflict": 409,
  "submission.already_submitted": 409,
  "assignment.not_open": 403,
  "assignment.deadline_passed": 403,
  "assignment.not_started": 403,
  "assignment.expired": 403,
};

const DRAFT_QUESTION_ERROR_CODES = new Set([
  "draft.duplicate_questions",
  "draft.unknown_questions",
  "draft.choice_question_mismatch",
]);

export function parseStudentDraftApiError(
  value: unknown,
  status: number,
): StudentDraftApiError | null {
  if (!isRecord(value)) {
    return null;
  }
  const { code, detail, question_ids } = value;
  if (
    typeof code !== "string" ||
    !(code in STUDENT_DRAFT_ERROR_DETAILS)
  ) {
    return null;
  }
  const approvedCode = code as keyof typeof STUDENT_DRAFT_ERROR_DETAILS;
  const approvedDetail = STUDENT_DRAFT_ERROR_DETAILS[approvedCode];
  if (
    STUDENT_DRAFT_ERROR_STATUSES[approvedCode] !== status ||
    detail !== approvedDetail
  ) {
    return null;
  }

  const allowsQuestionIds = DRAFT_QUESTION_ERROR_CODES.has(code);
  const expectedKeys = question_ids === undefined ? 2 : 3;
  if (Object.keys(value).length !== expectedKeys) {
    return null;
  }
  if (question_ids === undefined) {
    return { code: approvedCode, detail: approvedDetail };
  }
  if (
    !allowsQuestionIds ||
    !Array.isArray(question_ids) ||
    question_ids.length > MAX_STUDENT_DRAFT_ANSWERS ||
    question_ids.some((id) => !isSafeIntegerAtLeast(id, 1))
  ) {
    return null;
  }
  return { code: approvedCode, detail: approvedDetail, question_ids };
}

export function parseAssessmentDetail(
  value: unknown,
): AssessmentDetail | null {
  if (!isRecord(value)) {
    return null;
  }
  if (value.answer_review_policy !== undefined && !["IMMEDIATE", "AFTER_CLOSE", "HIDDEN"].includes(value.answer_review_policy as string)) return null;

  const duration = parseNullablePositiveInteger(value.duration_minutes);
  const releasedAt = parseNullableIsoDateTime(value.results_released_at);
  const curriculumSubject = parseAssessmentCurriculumSubject(
    value.curriculum_subject,
  );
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
    randomize_delivery_order,
    result_release_mode,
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
    typeof randomize_delivery_order !== "boolean" ||
    !isResultReleaseMode(result_release_mode) ||
    releasedAt === false ||
    curriculumSubject === false ||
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
    ...(value.answer_review_policy !== undefined ? { answer_review_policy: value.answer_review_policy as AnswerReviewPolicy } : {}),
    title,
    description,
    instructions,
    subject,
    grade_level,
    curriculum_subject: curriculumSubject,
    status,
    duration_minutes: duration,
    randomize_delivery_order,
    result_release_mode,
    results_released_at: releasedAt,
    total_points,
    created_at,
    updated_at,
    questions,
  };
}

const ASSESSMENT_DETAIL_KEYS = [
  "id",
  "created_by",
  "title",
  "description",
  "instructions",
  "subject",
  "grade_level",
  "curriculum_subject",
  "status",
  "duration_minutes",
  "randomize_delivery_order",
  "result_release_mode",
  "results_released_at",
  "total_points",
  "created_at",
  "updated_at",
  "questions",
] as const;
const DUPLICATE_QUESTION_KEYS = [
  "id",
  "question_type",
  "prompt",
  "position",
  "points",
  "explanation",
  "choices",
  "accepted_answer_groups",
  "rubric_criteria",
  "skills",
] as const;
const DUPLICATE_CHOICE_KEYS = ["id", "text", "position", "is_correct"] as const;
const DUPLICATE_SKILL_KEYS = ["id", "name", "is_active"] as const;
const DUPLICATE_OFFERING_KEYS = [
  "id",
  "is_active",
  "framework",
  "grade_level",
  "subject",
  "course_type",
  "track",
  "cluster",
] as const;

function parseExactDuplicateOfferingShape(
  value: unknown,
): { gradeLevelPosition: number } | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, DUPLICATE_OFFERING_KEYS) ||
    !isRecord(value.framework) ||
    !hasExactKeys(value.framework, ["id", "code", "name"]) ||
    !isRecord(value.grade_level) ||
    !hasExactKeys(value.grade_level, ["id", "name", "position"]) ||
    !isSafeIntegerAtLeast(value.grade_level.position, 1) ||
    !isRecord(value.subject) ||
    !hasExactKeys(value.subject, ["id", "name"])
  ) {
    return null;
  }
  return { gradeLevelPosition: value.grade_level.position };
}

function hasExactDuplicateQuestionShape(value: unknown): boolean {
  if (!isRecord(value) || !hasExactKeys(value, DUPLICATE_QUESTION_KEYS)) {
    return false;
  }
  return (
    Array.isArray(value.choices) &&
    value.choices.every(
      (choice) =>
        isRecord(choice) && hasExactKeys(choice, DUPLICATE_CHOICE_KEYS),
    ) &&
    parseAcceptedAnswerGroups(value.accepted_answer_groups) !== null &&
    parseRubricCriteria(value.rubric_criteria) !== null &&
    Array.isArray(value.skills) &&
    value.skills.every(
      (skill) => isRecord(skill) && hasExactKeys(skill, DUPLICATE_SKILL_KEYS),
    )
  );
}

export function parseAssessmentDuplicateResult(
  value: unknown,
): AssessmentDetail | null {
  const offeringShape = isRecord(value)
    ? parseExactDuplicateOfferingShape(value.curriculum_subject)
    : null;
  if (
    !isRecord(value) ||
    !hasExactKeys(value, Object.hasOwn(value, "answer_review_policy") ? [...ASSESSMENT_DETAIL_KEYS, "answer_review_policy"] : ASSESSMENT_DETAIL_KEYS) ||
    !offeringShape ||
    !Array.isArray(value.questions) ||
    !value.questions.every(hasExactDuplicateQuestionShape)
  ) {
    return null;
  }
  const assessment = parseAssessmentDetail(value);
  if (assessment?.status !== "DRAFT" || !assessment.curriculum_subject) {
    return null;
  }
  const duplicate = {
    ...assessment,
    curriculum_subject: {
      ...assessment.curriculum_subject,
      grade_level: {
        ...assessment.curriculum_subject.grade_level,
        position: offeringShape.gradeLevelPosition,
      },
    },
  };
  return duplicate;
}

export function parseStudentAssignmentListItem(
  value: unknown,
): StudentAssignmentListItem | null {
  if (!isRecord(value) || (Object.hasOwn(value, "allow_late_submissions") && typeof value.allow_late_submissions !== "boolean")) {
    return null;
  }

  const {
    id,
    assessment_id,
    assessment_title,
    assessment_status,
    available_from,
    due_at,
    assigned_at,
    is_submitted,
    submitted_at,
    result_available,
  } = value;
  const parsedAvailableFrom = parseNullableIsoDateTime(available_from);
  const parsedDueAt = parseNullableIsoDateTime(due_at);
  const parsedAttemptExpiry = Object.hasOwn(value, "attempt_expires_at") ? parseNullableIsoDateTime(value.attempt_expires_at) : undefined;
  const parsedSubmittedAt = parseNullableIsoDateTime(submitted_at);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isString(assessment_title) ||
    !isAssessmentStatus(assessment_status) ||
    parsedAvailableFrom === false ||
    parsedDueAt === false ||
    parsedAttemptExpiry === false ||
    parsedSubmittedAt === false ||
    !hasValidScheduleOrder(parsedAvailableFrom, parsedDueAt) ||
    !isNonEmptyString(assigned_at) ||
    typeof is_submitted !== "boolean" ||
    typeof result_available !== "boolean" ||
    (is_submitted && parsedSubmittedAt === null) ||
    (!is_submitted && (parsedSubmittedAt !== null || result_available))
  ) {
    return null;
  }

  return {
    ...(parsedAttemptExpiry !== undefined ? { attempt_expires_at: parsedAttemptExpiry } : {}),
    ...(Object.hasOwn(value, "allow_late_submissions") ? { allow_late_submissions: value.allow_late_submissions as boolean } : {}),
    id,
    assessment_id,
    assessment_title,
    assessment_status,
    available_from: parsedAvailableFrom,
    due_at: parsedDueAt,
    assigned_at,
    is_submitted,
    submitted_at: parsedSubmittedAt,
    result_available,
  };
}

export function parseStudentAssignmentList(
  value: unknown,
): StudentAssignmentListItem[] | null {
  return parseArray(value, parseStudentAssignmentListItem);
}

const TEACHER_DASHBOARD_LEGACY_SUMMARY_KEYS = [
  "assessments_total",
  "assessments_draft",
  "assessments_published",
  "assignments_total",
  "submissions_total",
  "recommendations_pending",
] as const;

const TEACHER_DASHBOARD_EXPANDED_SUMMARY_KEYS = [
  ...TEACHER_DASHBOARD_LEGACY_SUMMARY_KEYS,
  "responses_needing_review",
  "parent_requests_pending",
  "grading_attention",
  "active_assessments",
] as const;

const TEACHER_DASHBOARD_ANALYTICS_SUMMARY_KEYS = [
  ...TEACHER_DASHBOARD_EXPANDED_SUMMARY_KEYS,
  "performance_trend", "skill_performance", "recent_activity", "results_sampled",
] as const;

const TEACHER_DASHBOARD_ACTIVITY_SUMMARY_KEYS = [
  ...TEACHER_DASHBOARD_ANALYTICS_SUMMARY_KEYS, "activity_events",
] as const;

function parseTeacherDashboardActivityEvents(value: unknown): TeacherDashboardActivityEvent[] | null {
  if (!Array.isArray(value) || value.length > 5) return null;
  const keys = ["event_type", "source_id", "occurred_at", "assessment_id", "assessment_title", "submission_status"];
  const events: TeacherDashboardActivityEvent[] = [];
  const identities = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || Object.keys(item).length !== keys.length
      || !keys.every((key) => Object.prototype.hasOwnProperty.call(item, key))
      || !isSafeIntegerAtLeast(item.source_id, 1) || !isSafeIntegerAtLeast(item.assessment_id, 1)
      || !isString(item.assessment_title) || !isValidIsoDateTime(item.occurred_at)) return null;
    const base = { source_id: item.source_id, occurred_at: item.occurred_at,
      assessment_id: item.assessment_id, assessment_title: item.assessment_title };
    if (item.event_type === "SUBMISSION_RECEIVED") {
      if (item.submission_status !== "SUBMITTED" && item.submission_status !== "SCORED"
        && item.submission_status !== "RESULT_PUBLISHED") return null;
      events.push({ ...base, event_type: item.event_type, submission_status: item.submission_status });
    } else if (item.event_type === "PARENT_REPORT_APPROVED" || item.event_type === "PARENT_REPORT_REJECTED") {
      if (item.submission_status !== null) return null;
      events.push({ ...base, event_type: item.event_type, submission_status: null });
    } else return null;
    const identity = `${item.event_type}:${item.source_id}`;
    if (identities.has(identity)) return null;
    identities.add(identity);
  }
  // Compare actual instants while preserving Django's six-digit precision.
  // Date.parse alone loses microseconds; multiplying epoch milliseconds can
  // exceed safe integers for otherwise supported four-digit years.
  const instant = (date: string) => [Math.floor(Date.parse(date) / 1000), Number(/\.(\d{1,6})/.exec(date)?.[1].padEnd(6, "0") ?? 0)];
  const ranks = { SUBMISSION_RECEIVED: 0, PARENT_REPORT_APPROVED: 1, PARENT_REPORT_REJECTED: 2 };
  for (let index = 1; index < events.length; index++) {
    const previous = events[index - 1];
    const next = events[index];
    const [previousSeconds, previousMicros] = instant(previous.occurred_at);
    const [nextSeconds, nextMicros] = instant(next.occurred_at);
    const order = previousSeconds - nextSeconds || previousMicros - nextMicros
      || previous.source_id - next.source_id || ranks[previous.event_type] - ranks[next.event_type];
    if (order < 0) return null;
  }
  return events;
}

function parseTeacherDashboardPerformanceObservation(value: unknown): TeacherDashboardPerformanceObservation | null {
  if (
    !isRecord(value) || !hasExactKeys(value, [
      "submission_id", "assignment_id", "assessment_id", "assessment_title", "submitted_at", "percentage",
    ]) ||
    !isSafeIntegerAtLeast(value.submission_id, 1) ||
    !isSafeIntegerAtLeast(value.assignment_id, 1) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.assessment_title) || !isValidIsoDateTime(value.submitted_at) ||
    !isSafeIntegerAtLeast(value.percentage, 0) || value.percentage > 100
  ) return null;
  return {
    submission_id: value.submission_id, assignment_id: value.assignment_id,
    assessment_id: value.assessment_id, assessment_title: value.assessment_title,
    submitted_at: value.submitted_at, percentage: value.percentage,
  };
}

function parseTeacherDashboardSkillPerformance(value: unknown): TeacherDashboardSkillPerformance | null {
  if (
    !isRecord(value) || !hasExactKeys(value, [
      "skill_id", "skill_name", "earned", "possible", "percentage", "level",
    ]) ||
    !isSafeIntegerAtLeast(value.skill_id, 1) || !isString(value.skill_name) ||
    !isSafeIntegerAtLeast(value.earned, 0) || !isSafeIntegerAtLeast(value.possible, 1) ||
    value.earned > value.possible ||
    !isSafeIntegerAtLeast(value.percentage, 0) || value.percentage > 100 ||
    !isSkillLevel(value.level)
  ) return null;
  return {
    skill_id: value.skill_id, skill_name: value.skill_name,
    earned: value.earned, possible: value.possible,
    percentage: value.percentage, level: value.level,
  };
}

function parseTeacherDashboardRecentActivity(value: unknown): TeacherDashboardRecentActivity | null {
  if (
    !isRecord(value) || !hasExactKeys(value, [
      "submission_id", "assessment_id", "assessment_title", "submitted_at", "status",
    ]) ||
    !isSafeIntegerAtLeast(value.submission_id, 1) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.assessment_title) || !isValidIsoDateTime(value.submitted_at) ||
    (value.status !== "SUBMITTED" && value.status !== "SCORED" && value.status !== "RESULT_PUBLISHED")
  ) return null;
  return {
    submission_id: value.submission_id, assessment_id: value.assessment_id,
    assessment_title: value.assessment_title, submitted_at: value.submitted_at,
    status: value.status,
  };
}

const TEACHER_DASHBOARD_GRADING_ATTENTION_KEYS = [
  "assessment_id",
  "assessment_title",
  "assessment_status",
  "responses_needing_review",
] as const;

const TEACHER_DASHBOARD_ACTIVE_ASSESSMENT_KEYS = [
  "assessment_id",
  "title",
  "subject",
  "grade_level",
  "assigned_students",
  "submitted_students",
  "responses_needing_review",
] as const;

function parseTeacherDashboardGradingAttention(
  value: unknown,
): TeacherDashboardGradingAttention | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, TEACHER_DASHBOARD_GRADING_ATTENTION_KEYS) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.assessment_title) ||
    (value.assessment_status !== "PUBLISHED" &&
      value.assessment_status !== "CLOSED") ||
    !isSafeIntegerAtLeast(value.responses_needing_review, 0)
  ) {
    return null;
  }

  return {
    assessment_id: value.assessment_id,
    assessment_title: value.assessment_title,
    assessment_status: value.assessment_status,
    responses_needing_review: value.responses_needing_review,
  };
}

function parseTeacherDashboardActiveAssessment(
  value: unknown,
): TeacherDashboardActiveAssessment | null {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, TEACHER_DASHBOARD_ACTIVE_ASSESSMENT_KEYS) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.title) ||
    !isString(value.subject) ||
    !isString(value.grade_level) ||
    !isSafeIntegerAtLeast(value.assigned_students, 0) ||
    !isSafeIntegerAtLeast(value.submitted_students, 0) ||
    value.submitted_students > value.assigned_students ||
    !isSafeIntegerAtLeast(value.responses_needing_review, 0)
  ) {
    return null;
  }

  return {
    assessment_id: value.assessment_id,
    title: value.title,
    subject: value.subject,
    grade_level: value.grade_level,
    assigned_students: value.assigned_students,
    submitted_students: value.submitted_students,
    responses_needing_review: value.responses_needing_review,
  };
}

function parseTeacherDashboardPreview<T extends { assessment_id: number }>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): T[] | null {
  if (!Array.isArray(value) || value.length > 5) {
    return null;
  }

  const parsed: T[] = [];
  const assessmentIds = new Set<number>();
  for (const item of value) {
    const parsedItem = parseItem(item);
    if (parsedItem === null || assessmentIds.has(parsedItem.assessment_id)) {
      return null;
    }
    assessmentIds.add(parsedItem.assessment_id);
    parsed.push(parsedItem);
  }
  return parsed;
}

export function parseTeacherDashboardSummary(
  value: unknown,
): TeacherDashboardSummary | null {
  if (!isRecord(value)) {
    return null;
  }

  const isLegacyContract = hasExactKeys(
    value,
    TEACHER_DASHBOARD_LEGACY_SUMMARY_KEYS,
  );
  const isExpandedContract = hasExactKeys(
    value,
    TEACHER_DASHBOARD_EXPANDED_SUMMARY_KEYS,
  );
  const isAnalyticsContract = hasExactKeys(value, TEACHER_DASHBOARD_ANALYTICS_SUMMARY_KEYS);
  const isActivityContract = hasExactKeys(value, TEACHER_DASHBOARD_ACTIVITY_SUMMARY_KEYS)
    && TEACHER_DASHBOARD_ACTIVITY_SUMMARY_KEYS.every((key) => Object.prototype.hasOwnProperty.call(value, key));
  if (!isLegacyContract && !isExpandedContract && !isAnalyticsContract && !isActivityContract) return null;

  const {
    assessments_total,
    assessments_draft,
    assessments_published,
    assignments_total,
    submissions_total,
    recommendations_pending,
  } = value;
  if (
    !isSafeIntegerAtLeast(assessments_total, 0) ||
    !isSafeIntegerAtLeast(assessments_draft, 0) ||
    !isSafeIntegerAtLeast(assessments_published, 0) ||
    !isSafeIntegerAtLeast(assignments_total, 0) ||
    !isSafeIntegerAtLeast(submissions_total, 0) ||
    !isSafeIntegerAtLeast(recommendations_pending, 0)
  ) {
    return null;
  }

  const legacySummary: TeacherDashboardLegacySummary = {
    assessments_total,
    assessments_draft,
    assessments_published,
    assignments_total,
    submissions_total,
    recommendations_pending,
  };
  if (isLegacyContract) return legacySummary;

  const {
    responses_needing_review,
    parent_requests_pending,
    grading_attention,
    active_assessments,
  } = value;
  const parsedGradingAttention = parseTeacherDashboardPreview(
    grading_attention,
    parseTeacherDashboardGradingAttention,
  );
  const parsedActiveAssessments = parseTeacherDashboardPreview(
    active_assessments,
    parseTeacherDashboardActiveAssessment,
  );
  if (
    !isSafeIntegerAtLeast(responses_needing_review, 0) ||
    !isSafeIntegerAtLeast(parent_requests_pending, 0) ||
    parsedGradingAttention === null ||
    parsedActiveAssessments === null
  ) {
    return null;
  }

  const expandedSummary: TeacherDashboardExpandedSummary = {
    ...legacySummary,
    responses_needing_review,
    parent_requests_pending,
    grading_attention: parsedGradingAttention,
    active_assessments: parsedActiveAssessments,
  };
  if (!isAnalyticsContract && !isActivityContract) return expandedSummary;

  const trend = parseStudentDashboardItems(
    value.performance_trend, 20, parseTeacherDashboardPerformanceObservation, (item) => item.submission_id,
  );
  const skills = parseStudentDashboardItems(
    value.skill_performance, 20, parseTeacherDashboardSkillPerformance, (item) => item.skill_id,
  );
  const activity = parseStudentDashboardItems(
    value.recent_activity, 5, parseTeacherDashboardRecentActivity, (item) => item.submission_id,
  );
  if (
    !isSafeIntegerAtLeast(value.results_sampled, 0) || value.results_sampled > 20 ||
    trend === null || skills === null || activity === null ||
    trend.length !== (value.results_sampled >= 2 ? value.results_sampled : 0) ||
    new Set(trend.map((item) => item.assignment_id)).size !== trend.length
  ) return null;

  const analyticsSummary: TeacherDashboardAnalyticsSummary = {
    ...expandedSummary, performance_trend: trend, skill_performance: skills,
    recent_activity: activity, results_sampled: value.results_sampled,
  };
  if (!isActivityContract) return analyticsSummary;
  const events = parseTeacherDashboardActivityEvents(value.activity_events);
  return events === null ? null : { ...analyticsSummary, activity_events: events };
}

const STUDENT_DASHBOARD_SUMMARY_KEYS = [
  "server_now", "assignments_total", "submitted_total", "not_submitted_total",
  "next_assessment", "upcoming_assessments", "recent_results",
  "performance_trend", "skill_progress", "results_sampled",
] as const;

function parseStudentDashboardAssessment(
  value: unknown,
): StudentDashboardAssessment | null {
  if (!isRecord(value) || !hasExactKeys(value, [
    "assignment_id", "assessment_id", "assessment_title", "attempt_number",
    "action", "duration_minutes", "available_from", "due_at", "effective_cutoff",
  ])) return null;

  const availableFrom = parseNullableIsoDateTime(value.available_from);
  const dueAt = parseNullableIsoDateTime(value.due_at);
  const cutoff = parseNullableIsoDateTime(value.effective_cutoff);
  if (
    !isSafeIntegerAtLeast(value.assignment_id, 1) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.assessment_title) ||
    !isSafeIntegerAtLeast(value.attempt_number, 1) || value.attempt_number > 2 ||
    typeof value.action !== "string" ||
    !STUDENT_DASHBOARD_ACTIONS.includes(value.action as StudentDashboardAction) ||
    (value.duration_minutes !== null && (
      !isSafeIntegerAtLeast(value.duration_minutes, 1) || value.duration_minutes > 600
    )) ||
    availableFrom === false || dueAt === false || cutoff === false
  ) return null;

  return {
    assignment_id: value.assignment_id,
    assessment_id: value.assessment_id,
    assessment_title: value.assessment_title,
    attempt_number: value.attempt_number,
    action: value.action as StudentDashboardAction,
    duration_minutes: value.duration_minutes,
    available_from: availableFrom,
    due_at: dueAt,
    effective_cutoff: cutoff,
  };
}

function parseStudentDashboardResult(value: unknown): StudentDashboardResult | null {
  if (
    !isRecord(value) || !hasExactKeys(value, [
      "submission_id", "assignment_id", "assessment_id", "assessment_title",
      "submitted_at", "earned_points", "total_points", "percentage",
    ]) ||
    !isSafeIntegerAtLeast(value.submission_id, 1) ||
    !isSafeIntegerAtLeast(value.assignment_id, 1) ||
    !isSafeIntegerAtLeast(value.assessment_id, 1) ||
    !isString(value.assessment_title) || !isValidIsoDateTime(value.submitted_at) ||
    !isSafeIntegerAtLeast(value.earned_points, 0) ||
    !isSafeIntegerAtLeast(value.total_points, 1) ||
    value.earned_points > value.total_points ||
    !isSafeIntegerAtLeast(value.percentage, 0) || value.percentage > 100
  ) return null;

  return {
    submission_id: value.submission_id,
    assignment_id: value.assignment_id,
    assessment_id: value.assessment_id,
    assessment_title: value.assessment_title,
    submitted_at: value.submitted_at,
    earned_points: value.earned_points,
    total_points: value.total_points,
    percentage: value.percentage,
  };
}

function parseStudentDashboardSkill(value: unknown): StudentDashboardSkillProgress | null {
  if (
    !isRecord(value) || !hasExactKeys(value, [
      "skill_id", "skill_name", "earned", "possible", "percentage", "level",
    ]) ||
    !isSafeIntegerAtLeast(value.skill_id, 1) || !isString(value.skill_name) ||
    !isSafeIntegerAtLeast(value.earned, 0) || !isSafeIntegerAtLeast(value.possible, 0) ||
    value.earned > value.possible ||
    !isSafeIntegerAtLeast(value.percentage, 0) || value.percentage > 100 ||
    (value.possible === 0 && value.percentage !== 0) || !isSkillLevel(value.level)
  ) return null;

  return {
    skill_id: value.skill_id, skill_name: value.skill_name,
    earned: value.earned, possible: value.possible,
    percentage: value.percentage, level: value.level,
  };
}

function parseStudentDashboardItems<T>(
  value: unknown, limit: number, parseItem: SuccessParser<T>, identity: (item: T) => number,
): T[] | null {
  if (!Array.isArray(value) || value.length > limit) return null;
  const parsed: T[] = [];
  const ids = new Set<number>();
  for (const item of value) {
    const result = parseItem(item);
    if (result === null || ids.has(identity(result))) return null;
    ids.add(identity(result));
    parsed.push(result);
  }
  return parsed;
}

export function parseStudentDashboardSummary(value: unknown): StudentDashboardSummary | null {
  if (
    !isRecord(value) || !hasExactKeys(value, STUDENT_DASHBOARD_SUMMARY_KEYS) ||
    !isValidIsoDateTime(value.server_now) ||
    !isSafeIntegerAtLeast(value.assignments_total, 0) ||
    !isSafeIntegerAtLeast(value.submitted_total, 0) ||
    !isSafeIntegerAtLeast(value.not_submitted_total, 0) ||
    value.submitted_total > value.assignments_total ||
    value.not_submitted_total !== value.assignments_total - value.submitted_total ||
    !isSafeIntegerAtLeast(value.results_sampled, 0) || value.results_sampled > 20
  ) return null;

  const next = value.next_assessment === null
    ? null : parseStudentDashboardAssessment(value.next_assessment);
  const upcoming = parseStudentDashboardItems(
    value.upcoming_assessments, 5, parseStudentDashboardAssessment, (item) => item.assignment_id,
  );
  const recent = parseStudentDashboardItems(
    value.recent_results, 5, parseStudentDashboardResult, (item) => item.submission_id,
  );
  const trend = parseStudentDashboardItems(
    value.performance_trend, 20, parseStudentDashboardResult, (item) => item.submission_id,
  );
  const skills = parseStudentDashboardItems(
    value.skill_progress, 20, parseStudentDashboardSkill, (item) => item.skill_id,
  );
  // These lengths follow directly from the backend's one shared result sample.
  // Counts describe submissions, not release; no visibility is inferred here.
  if (
    (value.next_assessment !== null && next === null) || next?.action === "UPCOMING" ||
    upcoming === null || upcoming.some((item) => item.action !== "UPCOMING") ||
    recent === null || recent.length !== Math.min(5, value.results_sampled) ||
    trend === null || trend.length !== (value.results_sampled >= 2 ? value.results_sampled : 0) ||
    skills === null || (value.results_sampled === 0 && skills.length !== 0) ||
    new Set(recent.map((item) => item.assignment_id)).size !== recent.length ||
    new Set(trend.map((item) => item.assignment_id)).size !== trend.length
  ) return null;

  return {
    server_now: value.server_now,
    assignments_total: value.assignments_total,
    submitted_total: value.submitted_total,
    not_submitted_total: value.not_submitted_total,
    next_assessment: next,
    upcoming_assessments: upcoming,
    recent_results: recent,
    performance_trend: trend,
    skill_progress: skills,
    results_sampled: value.results_sampled,
  };
}

export function parseStudentChoiceRecord(
  value: unknown,
): StudentChoiceRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, text, position } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(text) ||
    !isIntegerAtLeast(position, 1)
  ) {
    return null;
  }

  return { id, text, position };
}

function parseStudentChoiceList(
  value: unknown,
): StudentChoiceRecord[] | null {
  return parseArray(value, parseStudentChoiceRecord);
}

export function parseStudentQuestionRecord(
  value: unknown,
): StudentQuestionRecord | null {
  if (!isRecord(value)) {
    return null;
  }

  const { id, question_type, prompt, position, points, response_item_count } = value;
  const choices = parseStudentChoiceList(value.choices);
  if (
    !isIntegerAtLeast(id, 1) ||
    !QUESTION_TYPES.includes(question_type as QuestionType) ||
    !isString(prompt) ||
    !isIntegerAtLeast(position, 1) ||
    !isIntegerAtLeast(points, 1) ||
    points > 100 ||
    !choices
    || !(
      response_item_count === null ||
      isIntegerAtLeast(response_item_count, 1)
    ) ||
    ((question_type === "MCQ" || question_type === "TRUE_FALSE") &&
      response_item_count !== null) ||
    (question_type === "SHORT_ANSWER" && response_item_count !== 1) ||
    (question_type === "ESSAY" && response_item_count !== 1) ||
    (question_type === "ENUMERATION" && response_item_count === null)
  ) {
    return null;
  }

  return {
    id,
    question_type: question_type as QuestionType,
    prompt,
    position,
    points,
    choices,
    response_item_count,
  };
}

function parseStudentQuestionList(
  value: unknown,
): StudentQuestionRecord[] | null {
  return parseArray(value, parseStudentQuestionRecord);
}

export function parseStudentAssessmentDetail(
  value: unknown,
): StudentAssessmentDetail | null {
  if (!isRecord(value)) {
    return null;
  }

  const duration = parseNullablePositiveInteger(value.duration_minutes);
  const questions = parseStudentQuestionList(value.questions);
  const { id, title, description, instructions, status, total_points } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isString(title) ||
    !isString(description) ||
    !isString(instructions) ||
    !isAssessmentStatus(status) ||
    duration === false ||
    !isIntegerAtLeast(total_points, 0) ||
    !questions
  ) {
    return null;
  }

  return {
    id,
    title,
    description,
    instructions,
    status,
    duration_minutes: duration,
    total_points,
    questions,
  };
}

function isSkillLevel(value: unknown): value is SkillLevel {
  return (
    typeof value === "string" &&
    SKILL_LEVELS.some((level) => level === value)
  );
}

export function parseSkillBreakdownEntry(
  value: unknown,
): SkillBreakdownEntry | null {
  if (!isRecord(value)) {
    return null;
  }

  const { skill_id, skill_name, earned, possible, percentage, level } = value;
  if (
    !isIntegerAtLeast(skill_id, 1) ||
    !isString(skill_name) ||
    !isIntegerAtLeast(earned, 0) ||
    !isIntegerAtLeast(possible, 0) ||
    !isIntegerAtLeast(percentage, 0) ||
    !isSkillLevel(level)
  ) {
    return null;
  }

  return { skill_id, skill_name, earned, possible, percentage, level };
}

function parseSkillBreakdown(value: unknown): SkillBreakdownEntry[] | null {
  return parseArray(value, parseSkillBreakdownEntry);
}

function isSubmissionStatus(value: unknown): value is SubmissionStatus {
  return (
    typeof value === "string" &&
    SUBMISSION_STATUSES.some((status) => status === value)
  );
}

export function parseSubmissionResult(value: unknown): SubmissionResult | null {
  if (!isRecord(value) || !hasExactKeys(value, SUBMISSION_RESULT_KEYS)) {
    return null;
  }

  const skillBreakdown = parseSkillBreakdown(value.skill_breakdown);
  const gradedEssays = parseFinalizedEssayAnswers(value.graded_essays);
  const {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
  } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(assignment_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isString(assessment_title) ||
    !isSubmissionStatus(status) ||
    !isNonEmptyString(submitted_at) ||
    !isIntegerAtLeast(earned_points, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !isIntegerAtLeast(percentage, 0) ||
    !skillBreakdown ||
    gradedEssays === null
  ) {
    return null;
  }

  return {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    status,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    skill_breakdown: skillBreakdown,
    graded_essays: gradedEssays,
  };
}

const SUBMISSION_RESULT_KEYS = [
  "id",
  "assignment_id",
  "assessment_id",
  "assessment_title",
  "status",
  "submitted_at",
  "earned_points",
  "total_points",
  "percentage",
  "skill_breakdown",
  "graded_essays",
] as const;

const WITHHELD_SUBMISSION_RECEIPT_KEYS = [
  "assignment_id",
  "submitted_at",
  "result_available",
  "grading_pending",
] as const;

export function parseWithheldSubmissionReceipt(
  value: unknown,
): WithheldSubmissionReceipt | null {
  if (!isRecord(value) || !hasExactKeys(value, WITHHELD_SUBMISSION_RECEIPT_KEYS)) {
    return null;
  }
  const { assignment_id, submitted_at, result_available, grading_pending } = value;
  return isIntegerAtLeast(assignment_id, 1) &&
    isValidIsoDateTime(submitted_at) &&
    result_available === false &&
    typeof grading_pending === "boolean"
    ? { assignment_id, submitted_at, result_available, grading_pending }
    : null;
}

export function parseStudentSubmissionResponse(
  value: unknown,
): StudentSubmissionResponse | null {
  return parseSubmissionResult(value) ?? parseWithheldSubmissionReceipt(value);
}

export function parseStudentDeliveryApiError(
  value: unknown,
): StudentDeliveryApiError | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, detail } = value;
  if (
    !isNonEmptyString(code) ||
    !SAFE_VALIDATION_ERROR_CODE.test(code) ||
    !isNonEmptyString(detail)
  ) {
    return null;
  }

  const questionIds = value.question_ids;
  if (questionIds === undefined) {
    return { code, detail };
  }
  if (!Array.isArray(questionIds) || questionIds.some((id) => !isIntegerAtLeast(id, 1))) {
    return null;
  }
  return { code, detail, question_ids: questionIds as number[] };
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

export const AI_QUESTION_DRAFT_DIFFICULTIES = ["easy", "medium", "hard"] as const;

export type AiQuestionDraftDifficulty =
  (typeof AI_QUESTION_DRAFT_DIFFICULTIES)[number];

export const AI_QUESTION_DRAFT_SOURCES = ["GEMINI", "GROQ", "CEREBRAS", "CLOUDFLARE", "RULE_BASED"] as const;

export type AiQuestionDraftSource = (typeof AI_QUESTION_DRAFT_SOURCES)[number];

export const AI_QUESTION_DRAFT_COUNTS = [1, 2, 3] as const;

export type AiQuestionDraftCount = (typeof AI_QUESTION_DRAFT_COUNTS)[number];

export interface AiQuestionDraftGenerateInput {
  topic: string;
  learner_level?: string;
  skill_id: number;
  difficulty: AiQuestionDraftDifficulty;
  count: AiQuestionDraftCount;
}

import { parseTypedDocumentQuestion, type TypedDocumentQuestion } from "./typed-document-question";
export type { TypedDocumentQuestion } from "./typed-document-question";

export interface DocumentQuestionDraftGenerateInput {
  questionType?: QuestionType;
  file: File;
  skillId: number;
  difficulty: AiQuestionDraftDifficulty;
  count: AiQuestionDraftCount;
}

export interface DocumentQuestionDraftGenerateExpectation {
  questionType?: QuestionType;
  skillId: number;
  difficulty: AiQuestionDraftDifficulty;
  count: AiQuestionDraftCount;
}

export interface AiQuestionDraftChoice {
  text: string;
  is_correct: boolean;
}

export interface AiQuestionDraftSkill {
  id: number;
  code: string;
  name: string;
}

export interface AiQuestionDraft {
  question_data?: TypedDocumentQuestion;
  source_quote?: string;
  thinking_level?: ThinkingLevel;
  draft_id: string;
  prompt: string;
  points: number;
  explanation: string;
  difficulty: AiQuestionDraftDifficulty;
  skill: AiQuestionDraftSkill;
  choices: AiQuestionDraftChoice[];
}

export interface AiQuestionDraftGenerateResult {
  source: AiQuestionDraftSource;
  fallback_reason: string | null;
  drafts: AiQuestionDraft[];
}

export interface AiQuestionDraftApproveInput {
  question_data?: TypedDocumentQuestion;
  draft_id: string;
  prompt: string;
  points: number;
  skill_id: number;
  choices: AiQuestionDraftChoice[];
}

export interface AiQuestionDraftApiError {
  code: string;
  detail: string;
  retry_after?: number;
}

export interface AiQuestionBatchInput {
  operation_id: string;
  drafts: AiQuestionDraftApproveInput[];
}

export interface AiQuestionBatchResult {
  operation_id: string;
  assessment_id: number;
  questions: QuestionRecord[];
}

const AI_BATCH_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function batchOwnKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return isRecord(value) && Object.keys(value).length === keys.length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));
}
function batchId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}
function batchText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 &&
    Array.from(value.trim()).length <= max && !/[\u0000\uD800-\uDFFF]/u.test(value);
}

export function parseAiQuestionBatchInput(value: unknown): AiQuestionBatchInput | null {
  if (!batchOwnKeys(value, ["operation_id", "drafts"]) ||
      typeof value.operation_id !== "string" || !AI_BATCH_UUID.test(value.operation_id) ||
      !Array.isArray(value.drafts) || value.drafts.length < 1 || value.drafts.length > 3) return null;
  const drafts: AiQuestionDraftApproveInput[] = [];
  for (const item of value.drafts) {
    if (isRecord(item) && Object.hasOwn(item, "question_data")) {
      const questionData = parseTypedDocumentQuestion(item.question_data, item.points);
      if (!questionData || !batchOwnKeys(item, ["draft_id", "prompt", "points", "skill_id", "choices", "question_data"]) ||
          !batchText(item.draft_id, 64) || !batchText(item.prompt, 500) || !batchId(item.points) || item.points > 100 ||
          !batchId(item.skill_id) || !Array.isArray(item.choices) || item.choices.length !== 0) return null;
      drafts.push({ draft_id: item.draft_id.trim(), prompt: item.prompt.trim(), points: item.points,
        skill_id: item.skill_id, choices: [], question_data: questionData });
      continue;
    }
    if (!batchOwnKeys(item, ["draft_id", "prompt", "points", "skill_id", "choices"]) ||
        !batchText(item.draft_id, 64) || !batchText(item.prompt, 500) ||
        !batchId(item.points) || item.points > 100 || !batchId(item.skill_id) ||
        !Array.isArray(item.choices) || item.choices.length !== 4) return null;
    const choices: AiQuestionDraftChoice[] = [];
    for (const choice of item.choices) {
      if (!batchOwnKeys(choice, ["text", "is_correct"]) || !batchText(choice.text, 200) ||
          typeof choice.is_correct !== "boolean") return null;
      choices.push({ text: choice.text.trim(), is_correct: choice.is_correct });
    }
    if (choices.filter((choice) => choice.is_correct).length !== 1 ||
        new Set(choices.map((choice) => choice.text.toLowerCase().replace(/ß/g, "ss").replace(/ς/g, "σ"))).size !== 4) return null;
    drafts.push({ draft_id: item.draft_id.trim(), prompt: item.prompt.trim(),
      points: item.points, skill_id: item.skill_id, choices });
  }
  if (new Set(drafts.map((draft) => draft.draft_id)).size !== drafts.length) return null;
  return { operation_id: value.operation_id.toLowerCase(), drafts };
}

export function parseAiQuestionBatchResult(
  value: unknown, assessmentId: number, input: AiQuestionBatchInput,
): AiQuestionBatchResult | null {
  if (!batchOwnKeys(value, ["operation_id", "assessment_id", "questions"]) ||
      value.operation_id !== input.operation_id || value.assessment_id !== assessmentId ||
      !batchId(value.assessment_id)) return null;
  const questions = parseAiApprovalQuestions(value.questions, input.drafts);
  return questions ? { operation_id: input.operation_id, assessment_id: assessmentId, questions } : null;
}

export function parseAiQuestionApprovalReceipt(value: unknown, input: AiQuestionDraftApproveInput): QuestionRecord | null {
  return parseAiApprovalQuestions([value], [input])?.[0] ?? null;
}

function parseAiApprovalQuestions(value: unknown, drafts: AiQuestionDraftApproveInput[]): QuestionRecord[] | null {
  if (!Array.isArray(value) || value.length !== drafts.length) return null;
  const questions: QuestionRecord[] = [];
  const questionIds = new Set<number>();
  const choiceIds = new Set<number>();
  for (const [index, raw] of value.entries()) {
    if (!batchOwnKeys(raw, ["id", "question_type", "prompt", "position", "points", "explanation",
      "choices", "accepted_answer_groups", "rubric_criteria", "skills"])) return null;
    const question = parseQuestionRecord(raw);
    const expected = drafts[index];
    if (expected.question_data) {
      if (!question || !batchId(question.id) || questionIds.has(question.id) ||
          question.question_type !== expected.question_data.question_type ||
          question.prompt !== expected.prompt || question.points !== expected.points ||
          question.skills.length !== 1 || question.skills[0].id !== expected.skill_id ||
          (index > 0 && question.position !== questions[index - 1].position + 1)) return null;
      const actual = question.question_type === "TRUE_FALSE"
        ? { question_type: question.question_type, correct_answer: question.choices.find((choice) => choice.text === "True")?.is_correct }
        : question.question_type === "ESSAY"
        ? { question_type: question.question_type, rubric_criteria: question.rubric_criteria.map(({ title, description, max_points }) => ({ title, description, max_points })) }
        : { question_type: question.question_type, accepted_answer_groups: question.accepted_answer_groups.map((group) => ({ alternatives: group.alternatives.map((answer) => answer.text) })) };
      if (JSON.stringify(actual) !== JSON.stringify(expected.question_data)) return null;
      questionIds.add(question.id);
      questions.push(question);
      continue;
    }
    if (!question || !batchId(question.id) || questionIds.has(question.id) ||
        !batchId(question.position) || question.question_type !== "MCQ" ||
        question.prompt !== expected.prompt || question.points !== expected.points ||
        question.explanation !== "" || question.accepted_answer_groups.length !== 0 ||
        question.rubric_criteria.length !== 0 || question.skills.length !== 1 ||
        !Array.isArray(raw.skills) || !batchOwnKeys(raw.skills[0], ["id", "name", "is_active"]) ||
        question.skills[0].id !== expected.skill_id || !batchText(question.skills[0].name, 100) ||
        question.choices.length !== 4 || !Array.isArray(raw.choices) ||
        (index > 0 && question.position !== questions[index - 1].position + 1)) return null;
    for (const [choiceIndex, choice] of question.choices.entries()) {
      if (!batchOwnKeys(raw.choices[choiceIndex], ["id", "text", "position", "is_correct"]) ||
          !batchId(choice.id) || choiceIds.has(choice.id) || choice.position !== choiceIndex + 1 ||
          choice.text !== expected.choices[choiceIndex].text ||
          choice.is_correct !== expected.choices[choiceIndex].is_correct) return null;
      choiceIds.add(choice.id);
    }
    questionIds.add(question.id);
    questions.push(question);
  }
  return questions;
}

const AI_BATCH_ERRORS: Record<string, { status: number; detail: string }> = {
  "ai_batch.invalid_request": { status: 400, detail: "Provide one to three valid reviewed question drafts and an operation UUID." },
  "ai_batch.invalid_skill": { status: 400, detail: "Select active Skills compatible with this assessment." },
  "ai_batch.idempotency_conflict": { status: 409, detail: "This operation UUID was already used for different question drafts." },
  "ai_batch.conflict": { status: 409, detail: "The batch conflicts with current assessment data. Refresh and try again." },
};
export function parseAiQuestionBatchError(value: unknown, status: number): AiQuestionDraftApiError | null {
  if (!batchOwnKeys(value, ["code", "detail"]) || typeof value.code !== "string" ||
      !Object.prototype.hasOwnProperty.call(AI_BATCH_ERRORS, value.code)) return null;
  const expected = AI_BATCH_ERRORS[value.code];
  return status === expected.status && value.detail === expected.detail
    ? { code: value.code, detail: expected.detail } : null;
}

export function parseAiGenerationGuardError(
  value: unknown,
  status: number,
): AiQuestionDraftApiError | null {
  if (!isRecord(value)) return null;
  const keys = status === 429 ? ["code", "detail", "retry_after"] : ["code", "detail"];
  if (Object.keys(value).length !== keys.length || !keys.every(
    (key) => Object.prototype.hasOwnProperty.call(value, key),
  )) return null;
  if (status === 429 && value.code === "ai_draft.rate_limited" &&
      value.detail === "Too many question generation requests." &&
      typeof value.retry_after === "number" && Number.isSafeInteger(value.retry_after) &&
      value.retry_after >= 1 && value.retry_after <= 3600) {
    return { code: value.code, detail: value.detail, retry_after: value.retry_after };
  }
  if (status === 409 && value.code === "ai_draft.generation_in_progress" &&
      value.detail === "Question generation is already in progress for this assessment. Please wait.") {
    return { code: value.code, detail: value.detail };
  }
  return null;
}

const AI_QUESTION_DRAFT_REQUIRED_CHOICE_COUNT = 4;
const AI_QUESTION_DRAFT_CHOICE_KEYS = ["text", "is_correct"] as const;

function isAiQuestionDraftDifficulty(
  value: unknown,
): value is AiQuestionDraftDifficulty {
  return (
    typeof value === "string" &&
    AI_QUESTION_DRAFT_DIFFICULTIES.some((difficulty) => difficulty === value)
  );
}

function isAiQuestionDraftSource(value: unknown): value is AiQuestionDraftSource {
  return (
    typeof value === "string" &&
    AI_QUESTION_DRAFT_SOURCES.some((source) => source === value)
  );
}

// A backend-issued temporary identifier used only to correlate a draft card
// with its own generate response; it is never persisted server-side, so
// this only needs to reject the empty/oversized/non-string/unsafe-character
// cases sufficiently for safe client use, not enforce byte-exact UUID
// grammar.
const AI_QUESTION_DRAFT_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

function isAiQuestionDraftId(value: unknown): value is string {
  return typeof value === "string" && AI_QUESTION_DRAFT_ID_PATTERN.test(value);
}

function parseAiQuestionDraftChoice(
  value: unknown,
): AiQuestionDraftChoice | null {
  if (!isRecord(value)) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== AI_QUESTION_DRAFT_CHOICE_KEYS.length ||
    !AI_QUESTION_DRAFT_CHOICE_KEYS.every((key) => key in value)
  ) {
    return null;
  }

  const { text, is_correct } = value;
  if (!isNonEmptyString(text) || typeof is_correct !== "boolean") {
    return null;
  }

  return { text, is_correct };
}

function parseAiQuestionDraftChoiceList(
  value: unknown,
): AiQuestionDraftChoice[] | null {
  const choices = parseArray(value, parseAiQuestionDraftChoice);
  if (!choices || choices.length !== AI_QUESTION_DRAFT_REQUIRED_CHOICE_COUNT) {
    return null;
  }

  const correctCount = choices.filter((choice) => choice.is_correct).length;
  if (correctCount !== 1) {
    return null;
  }

  return choices;
}

const AI_QUESTION_DRAFT_SKILL_KEYS = ["id", "code", "name"] as const;

function parseAiQuestionDraftSkill(value: unknown): AiQuestionDraftSkill | null {
  if (!isRecord(value)) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== AI_QUESTION_DRAFT_SKILL_KEYS.length ||
    !AI_QUESTION_DRAFT_SKILL_KEYS.every((key) => key in value)
  ) {
    return null;
  }

  const { id, code, name } = value;
  if (!isIntegerAtLeast(id, 1) || !isNonEmptyString(code) || !isNonEmptyString(name)) {
    return null;
  }

  return { id, code, name };
}

const AI_QUESTION_DRAFT_KEYS = [
  "draft_id",
  "prompt",
  "points",
  "explanation",
  "difficulty",
  "skill",
  "choices",
] as const;

export function parseAiQuestionDraft(value: unknown): AiQuestionDraft | null {
  if (isRecord(value) && Object.hasOwn(value, "question_data")) {
    const questionData = parseTypedDocumentQuestion(value.question_data, value.points);
    const { question_data: _data, source_quote: quote, ...base } = value;
    void _data;
    if (!questionData || typeof quote !== "string" || !quote.trim() || quote.length > 1000 ||
        !Array.isArray(value.choices) || value.choices.length !== 0) return null;
    // Reuse all existing envelope/identity/text checks with an internal MCQ scaffold.
    const parsed = parseAiQuestionDraft({ ...base, choices: [
      { text: "a", is_correct: true }, { text: "b", is_correct: false },
      { text: "c", is_correct: false }, { text: "d", is_correct: false },
    ] });
    return parsed ? { ...parsed, choices: [], question_data: questionData, source_quote: quote } : null;
  }
  if (!isRecord(value)) {
    return null;
  }

  const keys = Object.keys(value);
  const expectedKeys = Object.hasOwn(value, "thinking_level") ? [...AI_QUESTION_DRAFT_KEYS, "thinking_level"] : AI_QUESTION_DRAFT_KEYS;
  if (
    keys.length !== expectedKeys.length ||
    !expectedKeys.every((key) => Object.hasOwn(value, key))
  ) {
    return null;
  }

  const { draft_id, prompt, points, explanation, difficulty } = value;
  const skill = parseAiQuestionDraftSkill(value.skill);
  const choices = parseAiQuestionDraftChoiceList(value.choices);
  if (
    !isAiQuestionDraftId(draft_id) ||
    !isNonEmptyString(prompt) ||
    !isIntegerAtLeast(points, 1) ||
    !isString(explanation) ||
    !isAiQuestionDraftDifficulty(difficulty) ||
    !skill ||
    !choices
  ) {
    return null;
  }

  const thinking = normalizeThinkingLevel(value.thinking_level);
  return { draft_id, prompt, points, explanation, difficulty, skill, choices,
    ...(thinking ? { thinking_level: thinking } : {}) };
}

export const THINKING_LEVELS = ["remember", "understand", "apply", "analyze", "evaluate", "create"] as const;
export type ThinkingLevel = typeof THINKING_LEVELS[number];
export function normalizeThinkingLevel(value: unknown): ThinkingLevel | undefined {
  return typeof value === "string" && (THINKING_LEVELS as readonly string[]).includes(value) ? value as ThinkingLevel : undefined;
}

function parseAiQuestionDraftList(value: unknown): AiQuestionDraft[] | null {
  return parseArray(value, parseAiQuestionDraft);
}

const AI_QUESTION_DRAFT_RESULT_KEYS = ["source", "fallback_reason", "drafts"] as const;
const SAFE_FALLBACK_REASON = /^[A-Za-z0-9_]{1,60}$/;

export function parseAiQuestionDraftGenerateResult(
  value: unknown,
): AiQuestionDraftGenerateResult | null {
  if (!isRecord(value)) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== AI_QUESTION_DRAFT_RESULT_KEYS.length ||
    !AI_QUESTION_DRAFT_RESULT_KEYS.every((key) => Object.prototype.hasOwnProperty.call(value, key))
  ) {
    return null;
  }

  const { source, fallback_reason } = value;
  const drafts = parseAiQuestionDraftList(value.drafts);
  if (!isAiQuestionDraftSource(source) || !drafts) {
    return null;
  }
  if (
    fallback_reason !== null &&
    !(typeof fallback_reason === "string" && SAFE_FALLBACK_REASON.test(fallback_reason))
  ) {
    return null;
  }
  if (source !== "RULE_BASED" && fallback_reason !== null) {
    return null;
  }

  return { source, fallback_reason: fallback_reason as string | null, drafts };
}

const DOCUMENT_DRAFT_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isBoundedTrimmedText(value: string, maximum: number): boolean {
  return value.length > 0 && value.length <= maximum && value.trim() === value;
}

export function parseDocumentQuestionDraftGenerateResult(
  value: unknown,
  expected: DocumentQuestionDraftGenerateExpectation,
): AiQuestionDraftGenerateResult | null {
  const parsed = parseAiQuestionDraftGenerateResult(value);
  if (
    !parsed ||
    parsed.source === "RULE_BASED" ||
    parsed.fallback_reason !== null ||
    parsed.drafts.length !== expected.count
  ) {
    return null;
  }

  const draftIds = new Set<string>();
  for (const draft of parsed.drafts) {
    if ((draft.question_data?.question_type ?? "MCQ") !== (expected.questionType ?? "MCQ")) return null;
    if (
      !DOCUMENT_DRAFT_UUID_PATTERN.test(draft.draft_id) ||
      draftIds.has(draft.draft_id) ||
      draft.points !== 1 ||
      draft.difficulty !== expected.difficulty ||
      !Number.isSafeInteger(draft.skill.id) ||
      draft.skill.id !== expected.skillId ||
      !isBoundedTrimmedText(draft.prompt, 500) ||
      !isBoundedTrimmedText(draft.explanation, 400) ||
      !isBoundedTrimmedText(draft.skill.code, 255) ||
      !isBoundedTrimmedText(draft.skill.name, 255)
    ) {
      return null;
    }
    draftIds.add(draft.draft_id);

    const choiceTexts = new Set<string>();
    for (const choice of draft.choices) {
      if (!isBoundedTrimmedText(choice.text, 200)) {
        return null;
      }
      const normalized = choice.text.toLowerCase();
      if (choiceTexts.has(normalized)) {
        return null;
      }
      choiceTexts.add(normalized);
    }
  }

  return parsed;
}

const DOCUMENT_QUESTION_DRAFT_ERROR_CONTRACTS = [
  {
    status: 400,
    code: "document_generation.invalid_request",
    details: ["The document generation request is invalid."],
  },
  {
    status: 400,
    code: "document.invalid_file",
    details: [
      "Upload one valid DOCX or PDF file.",
      "The uploaded file does not match the selected document type.",
    ],
  },
  {
    status: 400,
    code: "document.unsupported_type",
    details: ["This document type is not supported."],
  },
  {
    status: 400,
    code: "document.too_large",
    details: ["The document must be 4 MiB or smaller."],
  },
  {
    status: 400,
    code: "document.malformed",
    details: ["The document could not be read."],
  },
  {
    status: 400,
    code: "document.encrypted",
    details: ["Encrypted or password-protected documents are not supported."],
  },
  {
    status: 400,
    code: "document.page_limit_exceeded",
    details: ["PDF documents may contain at most 100 pages."],
  },
  {
    status: 400,
    code: "document.no_extractable_text",
    details: ["Upload a document containing readable text."],
  },
  {
    status: 400,
    code: "document.extracted_text_too_large",
    details: ["The document contains too much extracted text."],
  },
  {
    status: 400,
    code: "document.unsafe_container",
    details: ["The document contains an unsupported or unsafe package."],
  },
  {
    status: 400,
    code: "ai_draft.invalid_skill",
    details: ["Select an active skill."],
  },
  {
    status: 400,
    code: "ai_draft.incompatible_skill",
    details: [
      "Select a Skill linked to this assessment's Curriculum Offering.",
    ],
  },
  {
    status: 400,
    code: "ai_draft.invalid_difficulty",
    details: ["Select easy, medium, or hard difficulty."],
  },
  {
    status: 400,
    code: "ai_draft.invalid_count",
    details: ["Select a draft count from 1 to 3."],
  },
  {
    status: 502,
    code: "document_generation.invalid_response",
    details: [
      "The question generator returned an invalid response. Please try again.",
    ],
  },
  {
    status: 503,
    code: "ai_draft.generation_unavailable",
    details: [
      "Question generation is temporarily unavailable. Please try again.",
    ],
  },
] as const;

export function parseDocumentQuestionDraftApiError(
  value: unknown,
  status: number,
): AiQuestionDraftApiError | null {
  if (status === 429 || status === 409) return parseAiGenerationGuardError(value, status);
  if (!isRecord(value)) {
    return null;
  }
  const keys = Object.keys(value);
  if (keys.length !== 2 || !("code" in value) || !("detail" in value)) {
    return null;
  }
  if (typeof value.code !== "string" || typeof value.detail !== "string") {
    return null;
  }

  const contract = DOCUMENT_QUESTION_DRAFT_ERROR_CONTRACTS.find(
    (candidate) =>
      candidate.status === status &&
      candidate.code === value.code &&
      candidate.details.some((detail) => detail === value.detail),
  );
  return contract ? { code: value.code, detail: value.detail } : null;
}

export function parseAiQuestionDraftApiError(
  value: unknown,
  status?: number,
): AiQuestionDraftApiError | null {
  if (!isRecord(value)) {
    return null;
  }

  const { code, detail } = value;
  if (status === 429 || code === "ai_draft.rate_limited" || code === "ai_draft.generation_in_progress") {
    return parseAiGenerationGuardError(value, status ?? 0);
  }
  if (
    !isNonEmptyString(code) ||
    !SAFE_VALIDATION_ERROR_CODE.test(code) ||
    !isNonEmptyString(detail)
  ) {
    return null;
  }

  return { code, detail };
}
export interface ClassAssignmentScheduleInput {
  allow_late_submissions?: boolean;
  teaching_class_id: number;
  available_from?: string | null;
  due_at?: string | null;
}

export interface ClassAssignmentInput {
  classes: ClassAssignmentScheduleInput[];
}

export interface CreatedClassAssignment {
  allow_late_submissions?: boolean;
  class_assignment_id: number;
  teaching_class_id: number;
  recipient_count: number;
  available_from: string | null;
  due_at: string | null;
}

export interface ClassAssignmentSummary {
  assessment_id: number;
  roster_reference_date: string;
  class_assignments_created: number;
  student_assignments_created: number;
  classes: CreatedClassAssignment[];
}

const classAssignmentErrors = [
  [400, "class_assignment.invalid_request", "Provide valid classes and timezone-aware schedules."],
  [400, "class_assignment.invalid_request", "Provide a valid assessment identifier."],
  [400, "class_assignment.too_many_recipients", "Assign no more than 2,000 recipients in one operation."],
  [409, "class_assignment.conflict", "Assignment conflicts with existing records or changed eligibility. Refresh and try again."],
  [409, "class_assignment.assessment_not_published", "Select a published assessment."],
  [409, "class_assignment.curriculum_incompatible", "The assessment curriculum must match every selected class."],
  [409, "class_assignment.empty_roster", "Every selected class must have an eligible current roster."],
] as const;

export interface ClassAssignmentApiError {
  code: (typeof classAssignmentErrors)[number][1];
  detail: string;
}

export function parseClassAssignmentApiError(value: unknown, status: number): ClassAssignmentApiError | null {
  if (!isRecord(value) || !hasExactKeys(value, ["code", "detail"])) return null;
  const match = classAssignmentErrors.find(([httpStatus, code, detail]) =>
    status === httpStatus && value.code === code && value.detail === detail);
  return match ? { code: match[1], detail: match[2] } : null;
}

function classAssignmentId(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

// Normalize only for validation/comparison; retain the original wire timestamp.
function classScheduleInstant(value: unknown): bigint | null {
  if (typeof value !== "string" || value.length > 40) return null;
  const match = /^(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2})(?::(\d{2})(\.\d{1,6})?)?(Z|[+-]\d{2}(?::?\d{2})?)$/.exec(value);
  if (!match) return null;
  const zone = match[4].replace(/^([+-]\d{2})$/, "$1:00").replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  const normalized = `${match[1].replace(" ", "T")}:${match[2] ?? "00"}${match[3] ?? ""}${zone}`;
  if (!isValidIsoDateTime(normalized)) return null;
  const subMillisecond = (match[3]?.slice(1) ?? "").padEnd(6, "0").slice(3);
  return BigInt(Date.parse(normalized)) * BigInt(1000) + BigInt(subMillisecond);
}

function validClassSchedule(opening: unknown, deadline: unknown): boolean {
  const start = opening == null ? null : classScheduleInstant(opening);
  const end = deadline == null ? null : classScheduleInstant(deadline);
  return (opening == null || start !== null) && (deadline == null || end !== null)
    && (start === null || end === null || start < end);
}

export function parseClassAssignmentInput(value: unknown): ClassAssignmentInput | null {
  if (!isRecord(value) || !hasExactKeys(value, ["classes"]) || !Array.isArray(value.classes)
    || value.classes.length < 1 || value.classes.length > 50) return null;
  const ids = new Set<number>();
  const classes: ClassAssignmentScheduleInput[] = [];
  for (const item of value.classes) {
    if (!isRecord(item) || !classAssignmentId(item.teaching_class_id)
      || Object.keys(item).some((key) => !["teaching_class_id", "available_from", "due_at", "allow_late_submissions"].includes(key))
      || ids.has(item.teaching_class_id)
      || ("available_from" in item && item.available_from === undefined)
      || ("due_at" in item && item.due_at === undefined)
      || (Object.hasOwn(item, "allow_late_submissions") && typeof item.allow_late_submissions !== "boolean")
      || !validClassSchedule(item.available_from, item.due_at)) return null;
    ids.add(item.teaching_class_id);
    classes.push({ teaching_class_id: item.teaching_class_id,
      ...("available_from" in item ? { available_from: item.available_from as string | null } : {}),
      ...("due_at" in item ? { due_at: item.due_at as string | null } : {}),
      ...("allow_late_submissions" in item ? { allow_late_submissions: item.allow_late_submissions as boolean } : {}),
    });
  }
  return { classes };
}

export function parseClassAssignmentSummary(
  value: unknown, expectedAssessmentId?: number, input?: ClassAssignmentInput,
): ClassAssignmentSummary | null {
  if (!isRecord(value) || !hasExactKeys(value, ["assessment_id", "roster_reference_date",
    "class_assignments_created", "student_assignments_created", "classes"])
    || !classAssignmentId(value.assessment_id)
    || (expectedAssessmentId !== undefined && value.assessment_id !== expectedAssessmentId)
    || typeof value.roster_reference_date !== "string"
    || !/^\d{4}-\d{2}-\d{2}$/.test(value.roster_reference_date)
    || !isValidIsoDateTime(`${value.roster_reference_date}T00:00:00Z`)
    || !Array.isArray(value.classes) || value.classes.length < 1 || value.classes.length > 50
    || value.class_assignments_created !== value.classes.length
    || !classAssignmentId(value.student_assignments_created) || value.student_assignments_created > 2000
    || (input && input.classes.length !== value.classes.length)) return null;
  const ids = new Set<number>();
  const contexts = new Set<number>();
  const classes: CreatedClassAssignment[] = [];
  for (const item of value.classes) {
    if (!isRecord(item) || !hasExactKeys(item, ["class_assignment_id", "teaching_class_id",
      "recipient_count", "available_from", "due_at", ...(Object.hasOwn(item, "allow_late_submissions") ? ["allow_late_submissions"] : [])])
      || !classAssignmentId(item.class_assignment_id) || !classAssignmentId(item.teaching_class_id)
      || !classAssignmentId(item.recipient_count) || item.recipient_count > 2000
      || ids.has(item.teaching_class_id) || contexts.has(item.class_assignment_id)
      || item.available_from === undefined || item.due_at === undefined
      || (Object.hasOwn(item, "allow_late_submissions") && typeof item.allow_late_submissions !== "boolean")
      || !validClassSchedule(item.available_from, item.due_at)) return null;
    if (input) {
      const requested = input.classes.find((entry) => entry.teaching_class_id === item.teaching_class_id);
      if (!requested || (item.allow_late_submissions ?? false) !== (requested.allow_late_submissions ?? false) || ["available_from", "due_at"].some((key) => {
        const field = key as "available_from" | "due_at";
        const expected = requested[field] ?? null;
        return expected === null ? item[field] !== null
          : classScheduleInstant(expected) !== classScheduleInstant(item[field]);
      })) return null;
    }
    ids.add(item.teaching_class_id);
    contexts.add(item.class_assignment_id);
    classes.push(item as unknown as CreatedClassAssignment);
  }
  if (classes.reduce((sum, item) => sum + item.recipient_count, 0) !== value.student_assignments_created) return null;
  return { assessment_id: value.assessment_id, roster_reference_date: value.roster_reference_date,
    class_assignments_created: classes.length, student_assignments_created: value.student_assignments_created, classes };
}

export interface TeacherClassAnalyticsSnapshot {
  id: number;
  name: string;
}

export interface TeacherClassAnalyticsContext {
  id: number;
  assessment: { id: number; title: string; status: "PUBLISHED" | "CLOSED" | "ARCHIVED" };
  teaching_class_id: number;
  academic_year: TeacherClassAnalyticsSnapshot;
  section: TeacherClassAnalyticsSnapshot;
  grade_level: TeacherClassAnalyticsSnapshot;
  subject: TeacherClassAnalyticsSnapshot;
  roster_reference_date: string;
  created_at: string;
}

export interface TeacherClassAnalyticsContextsPage {
  as_of: string;
  page: number;
  page_size: number;
  total: number;
  results: TeacherClassAnalyticsContext[];
}

export interface TeacherClassSkillPerformance {
  as_of: string;
  context: TeacherClassAnalyticsContext;
  assigned_recipients: number;
  submitted_recipients: number;
  eligible_scored_recipients: number;
  has_eligible_results: boolean;
  skill_performance: SkillBreakdownEntry[];
}

function isClassAnalyticsDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && isValidIsoDateTime(`${value}T00:00:00Z`);
}

function parseClassAnalyticsSnapshot(value: unknown): TeacherClassAnalyticsSnapshot | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "name"])
    || !isSafeIntegerAtLeast(value.id, 1) || !isString(value.name)) return null;
  return { id: value.id, name: value.name };
}

export function parseTeacherClassAnalyticsContext(value: unknown): TeacherClassAnalyticsContext | null {
  if (!isRecord(value) || !hasExactKeys(value, ["id", "assessment", "teaching_class_id",
    "academic_year", "section", "grade_level", "subject", "roster_reference_date", "created_at"])
    || !isSafeIntegerAtLeast(value.id, 1) || !isSafeIntegerAtLeast(value.teaching_class_id, 1)
    || !isClassAnalyticsDate(value.roster_reference_date) || !isValidIsoDateTime(value.created_at)) return null;
  const assessment = value.assessment;
  if (!isRecord(assessment) || !hasExactKeys(assessment, ["id", "title", "status"])
    || !isSafeIntegerAtLeast(assessment.id, 1) || !isString(assessment.title)
    || (assessment.status !== "PUBLISHED" && assessment.status !== "CLOSED" && assessment.status !== "ARCHIVED")) return null;
  const academic_year = parseClassAnalyticsSnapshot(value.academic_year);
  const section = parseClassAnalyticsSnapshot(value.section);
  const grade_level = parseClassAnalyticsSnapshot(value.grade_level);
  const subject = parseClassAnalyticsSnapshot(value.subject);
  if (!academic_year || !section || !grade_level || !subject) return null;
  return { id: value.id, assessment: { id: assessment.id, title: assessment.title, status: assessment.status },
    teaching_class_id: value.teaching_class_id, academic_year, section, grade_level, subject,
    roster_reference_date: value.roster_reference_date, created_at: value.created_at };
}

// Query IDs follow Django's decimal-query grammar, not canonical path-ID
// grammar. Only inspect the selector; callers forward the entire raw query.
export function parseClassAnalyticsTeachingClassQuery(search: string): number | null {
  const supplied = new URLSearchParams(search).getAll("teaching_class_id");
  if (supplied.length !== 1 || !/^[0-9]{1,16}$/.test(supplied[0])) return null;
  const id = Number(supplied[0]);
  return isSafeIntegerAtLeast(id, 1) ? id : null;
}

export function parseTeacherClassAnalyticsContextsPage(
  value: unknown, expectedTeachingClassId?: number,
): TeacherClassAnalyticsContextsPage | null {
  if (!isRecord(value) || !hasExactKeys(value, ["as_of", "page", "page_size", "total", "results"])
    || !isClassAnalyticsDate(value.as_of) || !isSafeIntegerAtLeast(value.page, 1)
    || !isSafeIntegerAtLeast(value.page_size, 1) || value.page_size > 50
    || !isSafeIntegerAtLeast(value.total, 0) || !Array.isArray(value.results)
    || value.results.length > value.page_size
    || (expectedTeachingClassId !== undefined && !isSafeIntegerAtLeast(expectedTeachingClassId, 1))) return null;
  const ids = new Set<number>();
  const results: TeacherClassAnalyticsContext[] = [];
  for (const raw of value.results) {
    const item = parseTeacherClassAnalyticsContext(raw);
    if (!item || ids.has(item.id)
      || (expectedTeachingClassId !== undefined && item.teaching_class_id !== expectedTeachingClassId)) return null;
    ids.add(item.id);
    results.push(item);
  }
  // Count and page reads are separate statements; concurrent changes can
  // legitimately make total disagree with this page's length.
  return { as_of: value.as_of, page: value.page, page_size: value.page_size, total: value.total, results };
}

function parseClassAnalyticsSkill(value: unknown): SkillBreakdownEntry | null {
  if (!isRecord(value) || !hasExactKeys(value, ["skill_id", "skill_name", "earned", "possible", "percentage", "level"])
    || !isSafeIntegerAtLeast(value.skill_id, 1) || !isString(value.skill_name)
    || !isSafeIntegerAtLeast(value.earned, 0) || !isSafeIntegerAtLeast(value.possible, 1)
    || value.earned > value.possible || !isSafeIntegerAtLeast(value.percentage, 0)
    || value.percentage > 100 || !isSkillLevel(value.level)) return null;
  return { skill_id: value.skill_id, skill_name: value.skill_name, earned: value.earned,
    possible: value.possible, percentage: value.percentage, level: value.level };
}

export function parseTeacherClassSkillPerformance(
  value: unknown, expectedContextId?: number,
): TeacherClassSkillPerformance | null {
  if (!isRecord(value) || !hasExactKeys(value, ["as_of", "context", "assigned_recipients", "submitted_recipients",
    "eligible_scored_recipients", "has_eligible_results", "skill_performance"])
    || !isClassAnalyticsDate(value.as_of) || !isSafeIntegerAtLeast(value.assigned_recipients, 0)
    || value.assigned_recipients > 2000 || !isSafeIntegerAtLeast(value.submitted_recipients, 0)
    || !isSafeIntegerAtLeast(value.eligible_scored_recipients, 0)
    || value.eligible_scored_recipients > value.submitted_recipients
    || value.submitted_recipients > value.assigned_recipients
    || value.has_eligible_results !== (value.eligible_scored_recipients > 0)
    || !Array.isArray(value.skill_performance)
    || (value.eligible_scored_recipients === 0 && value.skill_performance.length !== 0)
    || (expectedContextId !== undefined && !isSafeIntegerAtLeast(expectedContextId, 1))) return null;
  const context = parseTeacherClassAnalyticsContext(value.context);
  if (!context || (expectedContextId !== undefined && context.id !== expectedContextId)) return null;
  const ids = new Set<number>();
  const skill_performance: SkillBreakdownEntry[] = [];
  // Complete backend totals: the recipient cap is not a skill-array cap.
  for (const raw of value.skill_performance) {
    const skill = parseClassAnalyticsSkill(raw);
    if (!skill || ids.has(skill.skill_id)) return null;
    ids.add(skill.skill_id);
    skill_performance.push(skill);
  }
  return { as_of: value.as_of, context, assigned_recipients: value.assigned_recipients,
    submitted_recipients: value.submitted_recipients, eligible_scored_recipients: value.eligible_scored_recipients,
    has_eligible_results: value.has_eligible_results, skill_performance };
}

const classAnalyticsErrors = [
  [400, "class_analytics.invalid_request", "Provide a teaching class and valid pagination parameters."],
  [409, "class_analytics.changed", "Class performance changed while loading. Please try again."],
  [413, "class_analytics.limit_exceeded", "This context exceeds the reporting limit of 2,000 retained recipients."],
] as const;

export interface ClassAnalyticsApiError {
  code: (typeof classAnalyticsErrors)[number][1];
  detail: string;
}

export function parseClassAnalyticsApiError(value: unknown, status: number): ClassAnalyticsApiError | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 2 || !keys.every((key) => key === "code" || key === "detail")
    || !Object.prototype.hasOwnProperty.call(value, "code")
    || !Object.prototype.hasOwnProperty.call(value, "detail")) return null;
  const match = classAnalyticsErrors.find(([httpStatus, code, detail]) =>
    status === httpStatus && value.code === code && value.detail === detail);
  return match ? { code: match[1], detail: match[2] } : null;
}

export interface TeacherClassSkillHistoryValue {
  earned: number;
  possible: number;
  percentage: number;
  level: SkillLevel;
}

export interface TeacherClassSkillHistoryItem {
  context: TeacherClassAnalyticsContext;
  assigned_recipients: number;
  submitted_recipients: number;
  eligible_scored_recipients: number;
  skill_state: "NO_ELIGIBLE_RESULTS" | "SKILL_NOT_COVERED" | "PERFORMANCE_UNAVAILABLE" | "AVAILABLE";
  skill_performance: TeacherClassSkillHistoryValue | null;
}

export interface TeacherClassSkillHistoryPage {
  as_of: string;
  page: number;
  page_size: number;
  total: number;
  skill_id: number;
  calculation_mode: "RETROSPECTIVE_CURRENT_RESULTS";
  ordering: "CREATED_AT_ASC_ID_ASC";
  results: TeacherClassSkillHistoryItem[];
}

export function parseClassSkillHistoryQuery(search: string): {
  teachingClassId: number; skillId: number;
} | null {
  const teachingClassId = parseClassAnalyticsTeachingClassQuery(search);
  const supplied = new URLSearchParams(search).getAll("skill_id");
  if (teachingClassId === null || supplied.length !== 1 || !/^[0-9]{1,16}$/.test(supplied[0])) return null;
  const skillId = Number(supplied[0]);
  return isSafeIntegerAtLeast(skillId, 1) ? { teachingClassId, skillId } : null;
}

export function parseTeacherClassSkillHistoryPage(
  value: unknown, expectedTeachingClassId?: number, expectedSkillId?: number,
): TeacherClassSkillHistoryPage | null {
  if (!isRecord(value) || !hasExactKeys(value, ["as_of", "page", "page_size", "total", "skill_id",
    "calculation_mode", "ordering", "results"])
    || !isValidIsoDateTime(value.as_of) || !isSafeIntegerAtLeast(value.page, 1)
    || !isSafeIntegerAtLeast(value.page_size, 1) || value.page_size > 50
    || !isSafeIntegerAtLeast(value.total, 0) || !isSafeIntegerAtLeast(value.skill_id, 1)
    || value.calculation_mode !== "RETROSPECTIVE_CURRENT_RESULTS" || value.ordering !== "CREATED_AT_ASC_ID_ASC"
    || !Array.isArray(value.results) || value.results.length > value.page_size
    || (expectedTeachingClassId !== undefined && !isSafeIntegerAtLeast(expectedTeachingClassId, 1))
    || (expectedSkillId !== undefined && (!isSafeIntegerAtLeast(expectedSkillId, 1) || value.skill_id !== expectedSkillId))) return null;
  const ids = new Set<number>();
  const results: TeacherClassSkillHistoryItem[] = [];
  for (const raw of value.results) {
    if (!isRecord(raw) || !hasExactKeys(raw, ["context", "assigned_recipients", "submitted_recipients",
      "eligible_scored_recipients", "skill_state", "skill_performance"])
      || !isSafeIntegerAtLeast(raw.assigned_recipients, 0) || raw.assigned_recipients > 2000
      || !isSafeIntegerAtLeast(raw.submitted_recipients, 0) || !isSafeIntegerAtLeast(raw.eligible_scored_recipients, 0)
      || raw.eligible_scored_recipients > raw.submitted_recipients || raw.submitted_recipients > raw.assigned_recipients) return null;
    const context = parseTeacherClassAnalyticsContext(raw.context);
    if (!context || ids.has(context.id)
      || (expectedTeachingClassId !== undefined && context.teaching_class_id !== expectedTeachingClassId)) return null;
    let skill_performance: TeacherClassSkillHistoryValue | null = null;
    if (raw.skill_state === "AVAILABLE") {
      const score = raw.skill_performance;
      if (raw.eligible_scored_recipients === 0 || !isRecord(score)
        || !hasExactKeys(score, ["earned", "possible", "percentage", "level"])
        || !isSafeIntegerAtLeast(score.earned, 0) || !isSafeIntegerAtLeast(score.possible, 1)
        || score.earned > score.possible || !isSafeIntegerAtLeast(score.percentage, 0)
        || score.percentage > 100 || !isSkillLevel(score.level)) return null;
      // Preserve server rounding and classification; never recompute historical scores.
      skill_performance = { earned: score.earned, possible: score.possible, percentage: score.percentage, level: score.level };
    } else if (raw.skill_state === "NO_ELIGIBLE_RESULTS") {
      if (raw.eligible_scored_recipients !== 0 || raw.skill_performance !== null) return null;
    } else if (raw.skill_state === "SKILL_NOT_COVERED" || raw.skill_state === "PERFORMANCE_UNAVAILABLE") {
      if (raw.eligible_scored_recipients === 0 || raw.skill_performance !== null) return null;
    } else return null;
    ids.add(context.id);
    results.push({ context, assigned_recipients: raw.assigned_recipients, submitted_recipients: raw.submitted_recipients,
      eligible_scored_recipients: raw.eligible_scored_recipients, skill_state: raw.skill_state, skill_performance });
  }
  // Count/page reads are separate statements; no fabricated total/chronology invariants.
  return { as_of: value.as_of, page: value.page, page_size: value.page_size, total: value.total,
    skill_id: value.skill_id, calculation_mode: value.calculation_mode, ordering: value.ordering, results };
}
