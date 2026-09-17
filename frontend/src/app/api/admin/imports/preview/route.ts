import { handleBulkImportMutation } from "@/lib/accounts/bulk-import-route";
import { parseBulkImportPreview } from "@/lib/accounts/types";

const DJANGO_BULK_IMPORT_PREVIEW_PATH =
  "/api/auth/admin/imports/preview/";

export async function POST(request: Request) {
  return handleBulkImportMutation(
    request,
    DJANGO_BULK_IMPORT_PREVIEW_PATH,
    parseBulkImportPreview,
    false,
  );
}
