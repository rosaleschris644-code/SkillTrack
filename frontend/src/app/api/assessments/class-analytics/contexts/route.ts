import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseClassAnalyticsApiError,
  parseClassAnalyticsTeachingClassQuery,
  parseTeacherClassAnalyticsContextsPage,
} from "@/lib/assessments/types";

export async function GET(request: Request) {
  const search = new URL(request.url).search;
  const teachingClassId = parseClassAnalyticsTeachingClassQuery(search);
  // Preserve duplicate, unknown and malformed query parameters for Django.
  return requestAssessmentBackend({
    path: `/api/assessments/class-analytics/contexts/${search}`,
    method: "GET",
    expectedSuccessStatuses: new Set([200]),
    parseSuccess: (value) => teachingClassId === null ? null
      : parseTeacherClassAnalyticsContextsPage(value, teachingClassId),
    passthroughErrorStatuses: new Set([400, 409, 413]),
    parsePassthroughError: parseClassAnalyticsApiError,
  });
}
