import { requestAssessmentBackend } from "@/lib/assessments/backend";
import {
  parseClassAnalyticsApiError,
  parseClassSkillHistoryQuery,
  parseTeacherClassSkillHistoryPage,
} from "@/lib/assessments/types";

export async function GET(request: Request) {
  const search = new URL(request.url).search;
  const selectors = parseClassSkillHistoryQuery(search);
  // Django validates the complete raw query, including duplicates/unknown keys.
  return requestAssessmentBackend({
    path: `/api/assessments/class-analytics/history/${search}`,
    method: "GET",
    expectedSuccessStatuses: new Set([200]),
    parseSuccess: (value) => selectors === null ? null
      : parseTeacherClassSkillHistoryPage(value, selectors.teachingClassId, selectors.skillId),
    typedPassthroughErrorStatuses: new Set([400, 409, 413]),
    parsePassthroughError: parseClassAnalyticsApiError,
  });
}
