import {
  buildAccountsListPath,
  handleAccountsGet,
  handleAccountsMutation,
} from "@/lib/accounts/handlers";
import { parseAdminUserList, parseAdminUserRecord } from "@/lib/accounts/types";

const DJANGO_ADMIN_USERS_PATH = "/api/auth/admin/users/";
const ALLOWED_PARAMS = ["search", "role", "status"] as const;

// An invalid role/status filter or a duplicate/invalid create payload is a
// real, field-associated validation error (e.g. `{"username": [...]}`), not
// a malformed request, so its sanitized body passes through instead of
// collapsing to a generic 502.
const PASSTHROUGH_STATUSES = new Set([400]);

export async function GET(request: Request) {
  const path = buildAccountsListPath(
    DJANGO_ADMIN_USERS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAccountsGet(path, parseAdminUserList);
}

export async function POST(request: Request) {
  return handleAccountsMutation(
    request,
    DJANGO_ADMIN_USERS_PATH,
    "POST",
    parseAdminUserRecord,
    PASSTHROUGH_STATUSES,
    { allowPasswordValidationError: true },
  );
}
