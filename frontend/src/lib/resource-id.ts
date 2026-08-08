/**
 * Parses a positive decimal integer route/resource id, or null if the
 * string isn't one. Deliberately has no "server-only" import — it's pure
 * and safe to import from both Client Components and server-only modules
 * (e.g. assessments/validation.ts re-exports it for existing API routes).
 */
export function parsePositiveResourceId(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
