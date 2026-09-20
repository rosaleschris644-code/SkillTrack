import { apiError } from "@/lib/auth/responses";
import { handleAdminParentLinkVerification } from "@/lib/admin-parent-links/handlers";
import { parsePositiveResourceId } from "@/lib/resource-id";

interface RouteContext {
  params: Promise<{ linkId: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const { linkId } = await context.params;
  const parsedLinkId = parsePositiveResourceId(linkId);
  if (!parsedLinkId) return apiError("Not found.", 404);
  return handleAdminParentLinkVerification(request, parsedLinkId);
}
