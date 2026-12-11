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

export interface ParentDashboardPendingRequest {
  request_id: number;
  learner: UserIdentity;
  assessment_title: string;
  created_at: string;
}

export interface ParentDashboardApprovedReport {
  request_id: number;
  learner: UserIdentity;
  assessment_title: string;
  reviewed_at: string;
}

export interface ParentDashboardSummary {
  verified_learners_total: number;
  pending_requests_total: number;
  approved_reports_total: number;
  verified_learners: UserIdentity[];
  pending_requests: ParentDashboardPendingRequest[];
  recent_approved_reports: ParentDashboardApprovedReport[];
}

export interface ParentPerformanceResult {
  request_id: number;
  assessment_title: string;
  submitted_at: string;
  earned_points: number;
  total_points: number;
  percentage: number;
}

export interface ParentPerformanceTrend {
  results: ParentPerformanceResult[];
}

export interface ParentLearnerDashboard extends ParentPerformanceTrend, Omit<ParentDashboardSummary, "verified_learners" | "verified_learners_total"> {
  student_id: number;
  skill_progress: SkillBreakdownEntry[];
  recommendation: { request_id: number; assessment_title: string; summary: string } | null;
}

export function parseParentPerformanceTrend(value: unknown): ParentPerformanceTrend | null {
  if (!isRecord(value) || !hasDashboardKeys(value, ["results"])
    || !Array.isArray(value.results) || value.results.length > 6) return null;
  const results: ParentPerformanceResult[] = [];
  const seen = new Set<number>();
  let previousTime = -Infinity;
  for (const item of value.results) {
    if (!isRecord(item) || !hasDashboardKeys(item, [
      "request_id", "assessment_title", "submitted_at", "earned_points", "total_points", "percentage",
    ]) || !isDashboardInteger(item.request_id, 1) || seen.has(item.request_id)
      || !isNonEmptyString(item.assessment_title) || !isDashboardTimestamp(item.submitted_at)
      || !isDashboardInteger(item.earned_points, 0) || !isDashboardInteger(item.total_points, 1)
      || item.earned_points > item.total_points || !isDashboardInteger(item.percentage, 0)
      || item.percentage > 100) return null;
    const raw = (item.earned_points / item.total_points) * 100;
    const lower = Math.floor(raw);
    const fraction = raw - lower;
    const rounded = fraction === 0.5 ? lower + (lower % 2) : Math.round(raw);
    const time = Date.parse(item.submitted_at);
    if (item.percentage !== rounded || time < previousTime) return null;
    previousTime = time;
    seen.add(item.request_id);
    results.push({
      request_id: item.request_id, assessment_title: item.assessment_title,
      submitted_at: item.submitted_at, earned_points: item.earned_points,
      total_points: item.total_points, percentage: item.percentage,
    });
  }
  return { results };
}

function hasDashboardKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function isDashboardInteger(value: unknown, minimum: number): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= minimum;
}

function isDashboardTimestamp(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return false;
  const [, yearText, monthText, dayText, hour, minute, second, offsetHour, offsetMinute] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1]
    && Number(hour) <= 23 && Number(minute) <= 59 && Number(second) <= 59
    && (offsetHour === undefined || (Number(offsetHour) <= 23 && Number(offsetMinute) <= 59))
    && Number.isFinite(Date.parse(value));
}

function parseDashboardLearner(value: unknown): UserIdentity | null {
  if (!isRecord(value) || !hasDashboardKeys(value, ["id", "username", "first_name", "last_name"])
    || !isDashboardInteger(value.id, 1)) return null;
  return parseUserIdentity(value);
}

function parseDashboardPendingRequest(value: unknown): ParentDashboardPendingRequest | null {
  if (!isRecord(value) || !hasDashboardKeys(value, ["request_id", "learner", "assessment_title", "created_at"])
    || !isDashboardInteger(value.request_id, 1) || !isNonEmptyString(value.assessment_title)
    || !isDashboardTimestamp(value.created_at)) return null;
  const learner = parseDashboardLearner(value.learner);
  return learner ? { request_id: value.request_id, learner, assessment_title: value.assessment_title, created_at: value.created_at } : null;
}

function parseDashboardApprovedReport(value: unknown): ParentDashboardApprovedReport | null {
  if (!isRecord(value) || !hasDashboardKeys(value, ["request_id", "learner", "assessment_title", "reviewed_at"])
    || !isDashboardInteger(value.request_id, 1) || !isNonEmptyString(value.assessment_title)
    || !isDashboardTimestamp(value.reviewed_at)) return null;
  const learner = parseDashboardLearner(value.learner);
  return learner ? { request_id: value.request_id, learner, assessment_title: value.assessment_title, reviewed_at: value.reviewed_at } : null;
}

function parseDashboardPreview<T>(value: unknown, parser: SuccessParser<T>, id: (item: T) => number): T[] | null {
  if (!Array.isArray(value) || value.length > 5) return null;
  const items = parseArray(value, parser);
  return items && new Set(items.map(id)).size === items.length ? items : null;
}

export function parseParentDashboardSummary(value: unknown): ParentDashboardSummary | null {
  if (!isRecord(value) || !hasDashboardKeys(value, [
    "verified_learners_total", "pending_requests_total", "approved_reports_total",
    "verified_learners", "pending_requests", "recent_approved_reports",
  ]) || !isDashboardInteger(value.verified_learners_total, 0)
    || !isDashboardInteger(value.pending_requests_total, 0)
    || !isDashboardInteger(value.approved_reports_total, 0)) return null;
  const learners = parseDashboardPreview(value.verified_learners, parseDashboardLearner, (item) => item.id);
  const pending = parseDashboardPreview(value.pending_requests, parseDashboardPendingRequest, (item) => item.request_id);
  const approved = parseDashboardPreview(value.recent_approved_reports, parseDashboardApprovedReport, (item) => item.request_id);
  if (!learners || !pending || !approved) return null;
  // Preview membership and ordering are server-authoritative. Learner previews
  // are capped independently, so request learners need not appear in them.
  return {
    verified_learners_total: value.verified_learners_total,
    pending_requests_total: value.pending_requests_total,
    approved_reports_total: value.approved_reports_total,
    verified_learners: learners, pending_requests: pending, recent_approved_reports: approved,
  };
}

export function parseParentLearnerDashboard(value: unknown, studentId: number): ParentLearnerDashboard | null {
  if (!isRecord(value) || !hasDashboardKeys(value, [
    "student_id", "results", "skill_progress", "recommendation", "pending_requests_total",
    "approved_reports_total", "pending_requests", "recent_approved_reports",
  ]) || value.student_id !== studentId || !isDashboardInteger(value.pending_requests_total, 0)
    || !isDashboardInteger(value.approved_reports_total, 0)) return null;
  const trend = parseParentPerformanceTrend({ results: value.results });
  const skills = parseArray(value.skill_progress, parseSkillBreakdownEntry);
  const pending = parseDashboardPreview(value.pending_requests, parseDashboardPendingRequest, (item) => item.request_id);
  const approved = parseDashboardPreview(value.recent_approved_reports, parseDashboardApprovedReport, (item) => item.request_id);
  if (!trend || !skills || !pending || !approved || [...pending, ...approved].some((item) => item.learner.id !== studentId)) return null;
  const rec = value.recommendation;
  let recommendation: ParentLearnerDashboard["recommendation"] = null;
  if (rec !== null) {
    if (!isRecord(rec) || !hasDashboardKeys(rec, ["request_id", "assessment_title", "summary"])
      || !isDashboardInteger(rec.request_id, 1) || !isNonEmptyString(rec.assessment_title) || !isNonEmptyString(rec.summary)) return null;
    recommendation = { request_id: rec.request_id, assessment_title: rec.assessment_title, summary: rec.summary };
  }
  return {
    student_id: studentId, results: trend.results, skill_progress: skills,
    pending_requests_total: value.pending_requests_total, approved_reports_total: value.approved_reports_total,
    pending_requests: pending, recent_approved_reports: approved,
    recommendation,
  };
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
    !isNonEmptyString(submitted_at)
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
  approved_at?: string | null;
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
  if (value.approved_at !== undefined && value.approved_at !== null && !isDashboardTimestamp(value.approved_at)) return null;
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
    ...(Object.hasOwn(value, "approved_at") ? { approved_at: value.approved_at as string | null } : {}),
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

// Compare the backend's timezone-aware timestamps without losing microseconds.
export function teacherRequestInstant(value: string): bigint | null {
  const parts = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!parts || parts[1].startsWith("0000")) return null;
  const wallTime = Date.parse(parts[1] + "Z");
  const instant = Date.parse(parts[1] + parts[3]);
  if (!Number.isFinite(wallTime) || !Number.isFinite(instant) ||
      new Date(wallTime).toISOString().slice(0, 19) !== parts[1]) return null;
  return BigInt(instant) * BigInt(1000) + BigInt((parts[2] ?? "").padEnd(6, "0"));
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
    !isIntegerAtLeast(id, 1) || !Number.isSafeInteger(id) ||
    !isParentReportRequestStatus(status) ||
    !parsedParent || !Number.isSafeInteger(parsedParent.id) ||
    !parsedStudent || !Number.isSafeInteger(parsedStudent.id) ||
    !isIntegerAtLeast(submission_id, 1) || !Number.isSafeInteger(submission_id) ||
    !isIntegerAtLeast(assessment_id, 1) || !Number.isSafeInteger(assessment_id) ||
    !isNonEmptyString(assessment_title) ||
    !isNonEmptyString(submitted_at) || teacherRequestInstant(submitted_at) === null ||
    !isNonEmptyString(created_at) || teacherRequestInstant(created_at) === null
  ) {
    return null;
  }
  if (reviewed_at !== null && (!isNonEmptyString(reviewed_at) || teacherRequestInstant(reviewed_at) === null)) {
    return null;
  }
  if ((status === "PENDING") !== (reviewed_at === null)) return null;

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
  const requests = parseArray(value, parseTeacherParentReportRequest);
  return requests && new Set(requests.map(({ id }) => id)).size === requests.length ? requests : null;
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
