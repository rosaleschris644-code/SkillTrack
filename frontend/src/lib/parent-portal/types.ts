import {
  parseSkillBreakdownEntry,
  parseStudentRecommendation,
  type SkillBreakdownEntry,
  type StudentRecommendation,
} from "@/lib/assessments/types";

export type SuccessParser<T> = (value: unknown) => T | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isIntegerAtLeast(value: unknown, minimum: number): value is number {
  return (
    typeof value === "number" && Number.isInteger(value) && value >= minimum
  );
}

function parseArray<T>(
  value: unknown,
  parseItem: (item: unknown) => T | null,
): T[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const parsed: T[] = [];
  for (const item of value) {
    const parsedItem = parseItem(item);
    if (parsedItem === null) {
      return null;
    }
    parsed.push(parsedItem);
  }
  return parsed;
}

export interface UserIdentity {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
}

export function parseUserIdentity(value: unknown): UserIdentity | null {
  if (!isRecord(value)) {
    return null;
  }
  const { id, username, first_name, last_name } = value;
  if (
    !isIntegerAtLeast(id, 1) ||
    !isNonEmptyString(username) ||
    !isString(first_name) ||
    !isString(last_name)
  ) {
    return null;
  }
  return { id, username, first_name, last_name };
}

export function parseLinkedStudentList(value: unknown): UserIdentity[] | null {
  return parseArray(value, parseUserIdentity);
}

export const PARENT_REPORT_REQUEST_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const;

export type ParentReportRequestStatus =
  (typeof PARENT_REPORT_REQUEST_STATUSES)[number];

function isParentReportRequestStatus(
  value: unknown,
): value is ParentReportRequestStatus {
  return (
    typeof value === "string" &&
    PARENT_REPORT_REQUEST_STATUSES.some((status) => status === value)
  );
}

export interface ReportableSubmission {
  id: number;
  assignment_id: number;
  assessment_id: number;
  assessment_title: string;
  student: UserIdentity;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number;
  request_id: number | null;
  request_status: ParentReportRequestStatus | null;
}

export function parseReportableSubmission(
  value: unknown,
): ReportableSubmission | null {
  if (!isRecord(value)) {
    return null;
  }
  const {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    student,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    request_id,
    request_status,
  } = value;

  const parsedStudent = parseUserIdentity(student);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isIntegerAtLeast(assignment_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isNonEmptyString(assessment_title) ||
    !parsedStudent ||
    !isNonEmptyString(submitted_at) ||
    !isIntegerAtLeast(earned_points, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !isIntegerAtLeast(percentage, 0)
  ) {
    return null;
  }
  if (request_id !== null && !isIntegerAtLeast(request_id, 1)) {
    return null;
  }
  if (request_status !== null && !isParentReportRequestStatus(request_status)) {
    return null;
  }

  return {
    id,
    assignment_id,
    assessment_id,
    assessment_title,
    student: parsedStudent,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    request_id,
    request_status,
  };
}

export function parseReportableSubmissionList(
  value: unknown,
): ReportableSubmission[] | null {
  return parseArray(value, parseReportableSubmission);
}

export interface ParentReportRequestSummary {
  id: number;
  status: ParentReportRequestStatus;
  submission_id: number;
  assessment_id: number;
  assessment_title: string;
  submitted_at: string;
  created_at: string;
  reviewed_at: string | null;
}

function parseParentReportRequestSummaryFields(
  value: Record<string, unknown>,
): ParentReportRequestSummary | null {
  const {
    id,
    status,
    submission_id,
    assessment_id,
    assessment_title,
    submitted_at,
    created_at,
    reviewed_at,
  } = value;

  if (
    !isIntegerAtLeast(id, 1) ||
    !isParentReportRequestStatus(status) ||
    !isIntegerAtLeast(submission_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isNonEmptyString(assessment_title) ||
    !isNonEmptyString(submitted_at) ||
    !isNonEmptyString(created_at)
  ) {
    return null;
  }
  if (reviewed_at !== null && !isNonEmptyString(reviewed_at)) {
    return null;
  }

  return {
    id,
    status,
    submission_id,
    assessment_id,
    assessment_title,
    submitted_at,
    created_at,
    reviewed_at,
  };
}

export function parseParentReportRequestSummary(
  value: unknown,
): ParentReportRequestSummary | null {
  if (!isRecord(value)) {
    return null;
  }
  return parseParentReportRequestSummaryFields(value);
}

export function parseParentReportRequestSummaryList(
  value: unknown,
): ParentReportRequestSummary[] | null {
  return parseArray(value, parseParentReportRequestSummary);
}

export interface ApprovedParentReport {
  learner: UserIdentity;
  assessment_title: string;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number;
  skill_breakdown: SkillBreakdownEntry[];
  recommendation: StudentRecommendation | null;
}

export function parseApprovedParentReport(
  value: unknown,
): ApprovedParentReport | null {
  if (!isRecord(value)) {
    return null;
  }
  const {
    learner,
    assessment_title,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    skill_breakdown,
    recommendation,
  } = value;

  const parsedLearner = parseUserIdentity(learner);
  const parsedSkillBreakdown = parseArray(
    skill_breakdown,
    parseSkillBreakdownEntry,
  );
  if (
    !parsedLearner ||
    !isNonEmptyString(assessment_title) ||
    !isNonEmptyString(submitted_at) ||
    !isIntegerAtLeast(earned_points, 0) ||
    !isIntegerAtLeast(total_points, 0) ||
    !isIntegerAtLeast(percentage, 0) ||
    !parsedSkillBreakdown
  ) {
    return null;
  }

  let parsedRecommendation: StudentRecommendation | null = null;
  if (recommendation !== null) {
    parsedRecommendation = parseStudentRecommendation(recommendation);
    if (!parsedRecommendation) {
      return null;
    }
  }

  return {
    learner: parsedLearner,
    assessment_title,
    submitted_at,
    earned_points,
    total_points,
    percentage,
    skill_breakdown: parsedSkillBreakdown,
    recommendation: parsedRecommendation,
  };
}

/**
 * A parent's own request detail: the summary fields plus `report`, which is
 * `null` unless `status === "APPROVED"` — PENDING/REJECTED must never carry
 * report contents, and this parser enforces that shape rather than trusting
 * the caller to check `status` before reading `report`.
 */
export interface ParentReportRequestDetail extends ParentReportRequestSummary {
  report: ApprovedParentReport | null;
}

export function parseParentReportRequestDetail(
  value: unknown,
): ParentReportRequestDetail | null {
  if (!isRecord(value)) {
    return null;
  }
  const summary = parseParentReportRequestSummaryFields(value);
  if (!summary) {
    return null;
  }

  const { report } = value;
  if (summary.status !== "APPROVED") {
    return report === null ? { ...summary, report: null } : null;
  }

  const parsedReport = parseApprovedParentReport(report);
  if (!parsedReport) {
    return null;
  }
  return { ...summary, report: parsedReport };
}

export interface TeacherParentReportRequest {
  id: number;
  status: ParentReportRequestStatus;
  parent: UserIdentity;
  student: UserIdentity;
  submission_id: number;
  assessment_id: number;
  assessment_title: string;
  submitted_at: string;
  created_at: string;
  reviewed_at: string | null;
}

export function parseTeacherParentReportRequest(
  value: unknown,
): TeacherParentReportRequest | null {
  if (!isRecord(value)) {
    return null;
  }
  const {
    id,
    status,
    parent,
    student,
    submission_id,
    assessment_id,
    assessment_title,
    submitted_at,
    created_at,
    reviewed_at,
  } = value;

  const parsedParent = parseUserIdentity(parent);
  const parsedStudent = parseUserIdentity(student);
  if (
    !isIntegerAtLeast(id, 1) ||
    !isParentReportRequestStatus(status) ||
    !parsedParent ||
    !parsedStudent ||
    !isIntegerAtLeast(submission_id, 1) ||
    !isIntegerAtLeast(assessment_id, 1) ||
    !isNonEmptyString(assessment_title) ||
    !isNonEmptyString(submitted_at) ||
    !isNonEmptyString(created_at)
  ) {
    return null;
  }
  if (reviewed_at !== null && !isNonEmptyString(reviewed_at)) {
    return null;
  }

  return {
    id,
    status,
    parent: parsedParent,
    student: parsedStudent,
    submission_id,
    assessment_id,
    assessment_title,
    submitted_at,
    created_at,
    reviewed_at,
  };
}

export function parseTeacherParentReportRequestList(
  value: unknown,
): TeacherParentReportRequest[] | null {
  return parseArray(value, parseTeacherParentReportRequest);
}

export interface ParentPortalApiError {
  code: string;
  detail: string;
}

export function parseParentPortalApiError(
  value: unknown,
): ParentPortalApiError | null {
  if (!isRecord(value)) {
    return null;
  }
  const { code, detail } = value;
  if (!isNonEmptyString(code) || !isNonEmptyString(detail)) {
    return null;
  }
  return { code, detail };
}
