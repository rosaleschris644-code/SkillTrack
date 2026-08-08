import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseReportableSubmissionList } from "@/lib/parent-portal/types";

const DJANGO_REPORTABLE_RESULTS_PATH = "/api/parent/reportable-results/";

export async function GET() {
  return handleParentPortalGet(
    DJANGO_REPORTABLE_RESULTS_PATH,
    parseReportableSubmissionList,
  );
}
