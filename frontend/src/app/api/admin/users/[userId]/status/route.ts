import { handleAccountsMutation } from "@/lib/accounts/handlers";
import { parseAdminUserRecord } from "@/lib/accounts/types";
import { parsePositiveResourceId } from "@/lib/resource-id";
import { apiError } from "@/lib/auth/responses";

interface AdminUserStatusRouteContext {
  params: Promise<{ userId: string }>;
}

const PASSTHROUGH_STATUSES = new Set([400]);

export async function PATCH(
  request: Request,
  context: AdminUserStatusRouteContext,
) {
  const { userId } = await context.params;
  const parsedUserId = parsePositiveResourceId(userId);
  if (!parsedUserId) {
    return apiError("Not found.", 404);
  }

  return handleAccountsMutation(
    request,
    `/api/auth/admin/users/${parsedUserId}/status/`,
    "PATCH",
    parseAdminUserRecord,
    PASSTHROUGH_STATUSES,
  );
}
