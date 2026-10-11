import { requestAccountsBackend } from "@/lib/accounts/backend";
import { parseAccountSetupInvitationRecord } from "@/lib/accounts/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parsePositiveResourceId } from "@/lib/resource-id";

interface Context { params: Promise<{ userId: string }> }

export async function POST(request: Request, context: Context) {
  const { userId } = await context.params;
  const id = parsePositiveResourceId(userId);
  if (!id) return apiError("Not found.", 404);
  const originError = validateMutationOrigin(request);
  if (originError) return originError;
  const parsed = await readJsonObject(request);
  if (parsed.error) return parsed.error;
  if (Object.keys(parsed.body).length > 0) return authJsonResponse(
    { non_field_errors: ["This request has unknown fields."] }, { status: 400 },
  );
  return requestAccountsBackend({
    path: `/api/auth/admin/users/${id}/password-reset/`,
    method: "POST", body: {},
    parseSuccess: parseAccountSetupInvitationRecord,
    passthroughErrorStatuses: new Set([400]),
  });
}
