import { requestAccountsBackend } from "@/lib/accounts/backend";
import { parseAdminUserRecord } from "@/lib/accounts/types";
import { readJsonObject } from "@/lib/assessments/validation";
import { validateMutationOrigin } from "@/lib/auth/origin";
import { apiError, authJsonResponse } from "@/lib/auth/responses";
import { parsePositiveResourceId } from "@/lib/resource-id";

interface AdminUserEmailRouteContext {
  params: Promise<{ userId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400]);

export async function PATCH(
  request: Request,
  context: AdminUserEmailRouteContext,
) {
  const { userId } = await context.params;
  const parsedUserId = parsePositiveResourceId(userId);
  if (!parsedUserId) {
    return apiError("Not found.", 404);
  }

  const originError = validateMutationOrigin(request);
  if (originError) return originError;

  const parsedBody = await readJsonObject(request);
  if (parsedBody.error) return parsedBody.error;

  const keys = Object.keys(parsedBody.body);
  if (keys.some((key) => key !== "email")) {
    return authJsonResponse(
      { non_field_errors: ["This request has unknown fields."] },
      { status: 400 },
    );
  }
  if (!("email" in parsedBody.body)) {
    return authJsonResponse(
      { email: ["This field is required."] },
      { status: 400 },
    );
  }
  if (typeof parsedBody.body.email !== "string") {
    return authJsonResponse(
      { email: ["Enter a valid email address."] },
      { status: 400 },
    );
  }

  return requestAccountsBackend({
    path: `/api/auth/admin/users/${parsedUserId}/email/`,
    method: "PATCH",
    body: { email: parsedBody.body.email },
    parseSuccess: parseAdminUserRecord,
    passthroughErrorStatuses: PASSTHROUGH_STATUSES,
  });
}
