export const ALLOWED_RETURN_PATHS = new Set(["/workspace"] as const);

export type AllowedReturnPath = "/workspace";

export function getAllowedReturnPath(
  value: string | string[] | undefined,
): AllowedReturnPath | null {
  if (typeof value !== "string") {
    return null;
  }

  return ALLOWED_RETURN_PATHS.has(value as AllowedReturnPath)
    ? (value as AllowedReturnPath)
    : null;
}
