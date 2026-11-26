import {
  parseParentPerformanceTrend,
  type ParentPerformanceTrend,
  parseParentDashboardSummary,
  type ParentDashboardSummary,
  parseParentLearnerDashboard,
  type ParentLearnerDashboard,
  parseLinkedStudentList,
  parseParentPortalApiError,
  parseParentReportRequestDetail,
  parseParentReportRequestSummary,
  parseParentReportRequestSummaryList,
  parseReportableSubmissionList,
  parseTeacherParentReportRequest,
  parseTeacherParentReportRequestList,
  type ParentPortalApiError,
  type ParentReportRequestDetail,
  type ParentReportRequestSummary,
  type ReportableSubmission,
  type SuccessParser,
  type TeacherParentReportRequest,
  type UserIdentity,
} from "@/lib/parent-portal/types";

export type ParentPortalResult<T> =
  | { ok: true; status: number; data: T }
  | { ok: false; status: number; error: ParentPortalApiError | null };

export type ParentReportPdfResult =
  | { ok: true; status: number; data: Blob }
  | { ok: false; status: number };

async function request<T>(
  path: string,
  parser: SuccessParser<T>,
  options: {
    method?: "GET" | "POST";
    body?: object;
    signal?: AbortSignal;
  },
): Promise<ParentPortalResult<T>> {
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
      error: parseParentPortalApiError(value),
    };
  }

  const data = parser(value);
  return data
    ? { ok: true, status: response.status, data }
    : { ok: false, status: 502, error: null };
}

export function loadParentDashboardSummary(
  signal?: AbortSignal,
): Promise<ParentPortalResult<ParentDashboardSummary>> {
  return request("/api/parent/dashboard-summary", parseParentDashboardSummary, { signal });
}

export function loadParentLearnerDashboard(studentId: number, signal: AbortSignal): Promise<ParentPortalResult<ParentLearnerDashboard>> {
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Promise.resolve({ ok: false, status: 404, error: null });
  }
  return request(`/api/parent/dashboard-summary?student_id=${studentId}`, (value) => parseParentLearnerDashboard(value, studentId), { signal });
}

export function loadParentPerformanceTrend(
  studentId: number,
  signal?: AbortSignal,
): Promise<ParentPortalResult<ParentPerformanceTrend>> {
  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return Promise.resolve({ ok: false, status: 404, error: null });
  }
  return request(`/api/parent/performance-trend/${studentId}`, parseParentPerformanceTrend, { signal });
}

export function loadLinkedStudents(
  signal: AbortSignal,
): Promise<ParentPortalResult<UserIdentity[]>> {
  return request(
    "/api/parent/linked-students",
    parseLinkedStudentList,
    { signal },
  );
}

export function loadReportableResults(
  signal: AbortSignal,
): Promise<ParentPortalResult<ReportableSubmission[]>> {
  return request(
    "/api/parent/reportable-results",
    parseReportableSubmissionList,
    { signal },
  );
}

export function loadParentReportRequests(
  signal: AbortSignal,
): Promise<ParentPortalResult<ParentReportRequestSummary[]>> {
  return request(
    "/api/parent/requests",
    parseParentReportRequestSummaryList,
    { signal },
  );
}

export function createParentReportRequest(
  submissionId: number,
  signal: AbortSignal,
): Promise<ParentPortalResult<ParentReportRequestSummary>> {
  return request(
    "/api/parent/requests",
    parseParentReportRequestSummary,
    { method: "POST", body: { submission_id: submissionId }, signal },
  );
}

export function loadParentReportRequestDetail(
  requestId: number,
  signal: AbortSignal,
): Promise<ParentPortalResult<ParentReportRequestDetail>> {
  return request(
    `/api/parent/requests/${requestId}`,
    parseParentReportRequestDetail,
    { signal },
  );
}

export async function downloadParentReportPdf(
  requestId: number,
  signal: AbortSignal,
): Promise<ParentReportPdfResult> {
  const response = await fetch(`/api/parent/requests/${requestId}/pdf`, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    return { ok: false, status: response.status };
  }
  return { ok: true, status: response.status, data: await response.blob() };
}

export function loadTeacherParentReportRequests(
  signal: AbortSignal,
): Promise<ParentPortalResult<TeacherParentReportRequest[]>> {
  return request(
    "/api/parent/teacher/requests",
    parseTeacherParentReportRequestList,
    { signal },
  );
}

export function loadTeacherParentReportRequestDetail(
  requestId: number,
  signal: AbortSignal,
): Promise<ParentPortalResult<TeacherParentReportRequest>> {
  return request(
    `/api/parent/teacher/requests/${requestId}`,
    parseTeacherParentReportRequest,
    { signal },
  );
}

export function approveParentReportRequest(
  requestId: number,
  signal: AbortSignal,
): Promise<ParentPortalResult<TeacherParentReportRequest>> {
  return request(
    `/api/parent/teacher/requests/${requestId}/approve`,
    parseTeacherParentReportRequest,
    { method: "POST", signal },
  );
}

export function rejectParentReportRequest(
  requestId: number,
  signal: AbortSignal,
): Promise<ParentPortalResult<TeacherParentReportRequest>> {
  return request(
    `/api/parent/teacher/requests/${requestId}/reject`,
    parseTeacherParentReportRequest,
    { method: "POST", signal },
  );
}
