import "server-only";

import { requestAcademicsBackend } from "@/lib/academics/backend";
import type { SuccessParser } from "@/lib/academics/types";

export async function handleAcademicsGet<T>(
  path: string,
  parser: SuccessParser<T>,
): Promise<Response> {
  return requestAcademicsBackend(path, parser);
}
