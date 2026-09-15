import { requestAccountsBackend } from "@/lib/accounts/backend";
import { parseAccountSetupTokenIssueRecord } from "@/lib/accounts/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parsePositiveResourceId } from "@/lib/resource-id";

interface AdminAccountSetupTokenRouteContext {
  params: Promise<{ userId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400]);

export async function POST(
  request: Request,
  context: AdminAccountSetupTokenRouteContext,
) {
  const { userId } = await context.params;
  const parsedUserId = parsePositiveResourceId(userId);
  if (!parsedUserId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) {
    return originError;
  }

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) {
    return parsedBody.error;
  }
  if (Object.keys(parsedBody.body).length > 0) {
    return authJsonResponse(
      { non_field_errors: ["This request has unknown fields."] },
      { status: 400 },
    );
  }

  return requestAccountsBackend({
    path: `/api/auth/admin/users/${parsedUserId}/setup-token/`,
    method: "POST",
    body: {},
    parseSuccess: parseAccountSetupTokenIssueRecord,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
  });
}
