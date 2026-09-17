import { handleBulkImportMutation } from "@/lib/accounts/bulk-import-route";
import { parseBulkImportConfirmResult } from "@/lib/accounts/types";

const DJANGO_BULK_IMPORT_CONFIRM_PATH =
  "/api/auth/admin/imports/confirm/";

export async function POST(request: Request) {
  return handleBulkImportMutation(
    request,
    DJANGO_BULK_IMPORT_CONFIRM_PATH,
    parseBulkImportConfirmResult,
    true,
  );
}
