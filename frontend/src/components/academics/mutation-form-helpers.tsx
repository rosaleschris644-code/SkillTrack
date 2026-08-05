import { CircleCheck } from "lucide-react";

/**
 * Only the keys present on `current` are compared, and only those whose
 * value actually differs from `initial` are included — callers pass already
 * semantically-normalized values (e.g. a parsed number, not the raw form
 * string) so formatting differences never produce a spurious "changed"
 * field.
 */
export function buildPatch<T extends Record<string, unknown>>(
  initial: T,
  current: T,
): Partial<T> {
  const patch: Partial<T> = {};
  for (const key of Object.keys(current) as (keyof T)[]) {
    if (current[key] !== initial[key]) {
      patch[key] = current[key];
    }
  }
  return patch;
}

export function RequiredMark() {
  return (
    <span aria-hidden="true" className="text-destructive">
      {" "}
      *
    </span>
  );
}

export function MutationSuccessBanner({ message }: { message: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
    >
      <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
      {message}
    </div>
  );
}
