import "server-only";

import { requestAccountsBackend } from "@/lib/accounts/backend";
import type { SuccessParser } from "@/lib/accounts/types";

export async function handleAccountsGet<T>(
  path: string,
  parser: SuccessParser<T>,
): Promise<Response> {
  return requestAccountsBackend(path, parser);
}
