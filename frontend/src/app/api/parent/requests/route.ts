import {
  handleParentPortalGet,
  handleParentPortalMutation,
} from "@/lib/parent-portal/handlers";
import {
  parseParentReportRequestSummary,
  parseParentReportRequestSummaryList,
} from "@/lib/parent-portal/types";

const DJANGO_REQUESTS_PATH = "/api/parent/requests/";

// A duplicate request for the same submission is a real conflict
// (`parent_report_request.already_exists`), not a malformed request, so its
// sanitized `{code, detail}` body passes through instead of collapsing to a
// generic 502.
const PASSTHROUGH_STATUSES = new Set([409]);

export async function GET() {
  return handleParentPortalGet(
    DJANGO_REQUESTS_PATH,
    parseParentReportRequestSummaryList,
  );
}

export async function POST(request: Request) {
  return handleParentPortalMutation(
    request,
    DJANGO_REQUESTS_PATH,
    "POST",
    parseParentReportRequestSummary,
    PASSTHROUGH_STATUSES,
  );
}
