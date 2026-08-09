import { CircleCheck } from "lucide-react";
import type { ComponentProps } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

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

/**
 * The canonical SkillTrack action shell — the exact height, radius, padding,
 * gap, and typography used by the committed Assessments primary/secondary
 * actions ("Create assessment", "Manage assignments", the assessment
 * metadata form's submit button). Curriculum mutation surfaces reuse this
 * verbatim rather than approximating it, so the two designs can never drift.
 */
const SKILLTRACK_ACTION_SHELL =
  "h-11 gap-2 rounded-xl px-5 text-sm font-semibold transition focus-visible:ring-3";

/** Copied verbatim from assessment-list-page.tsx's "Create assessment" CTA. */
export const SKY_PRIMARY_ACTION_COLORS =
  "bg-sky-900 text-white hover:bg-sky-800 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400";

/** Copied verbatim from assessment-list-page.tsx's "Manage assignments" / "Edit metadata" secondary action. */
export const SKY_SECONDARY_ACTION_COLORS =
  "border-sky-200 bg-white text-sky-900 hover:bg-sky-50 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40";

/** Positive/reversible activation treatment, reusing the app's established emerald "active"/"success" tokens. */
export const EMERALD_POSITIVE_ACTION_COLORS =
  "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100 focus-visible:ring-emerald-500/30 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200";

/** Reversible caution treatment for deactivation — never destructive red. */
export const AMBER_CAUTION_ACTION_COLORS =
  "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 focus-visible:ring-amber-500/30 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200";

/**
 * Restrained rose destructive treatment reserved for permanent deletion —
 * red is warranted here (unlike deactivation) because the action is
 * irreversible, but stays within the same bordered/tinted shell as the
 * other Curriculum confirmation actions rather than a solid alarm-red fill.
 */
export const ROSE_DESTRUCTIVE_ACTION_COLORS =
  "border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100 focus-visible:ring-rose-500/30 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200";

/**
 * The Curriculum primary action — same shell and navy-blue color as
 * Assessments' "Create assessment" CTA. Used by dialog Create/Save actions
 * and the page-level "Add grade level" / "Add framework" buttons.
 */
export function CurriculumPrimaryButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      size="lg"
      className={cn(SKILLTRACK_ACTION_SHELL, SKY_PRIMARY_ACTION_COLORS, className)}
      {...props}
    />
  );
}

/**
 * The Curriculum secondary action — same shell as the primary action, with
 * Assessments' sky-bordered/white secondary color treatment. Used by dialog
 * Cancel actions and (where a Button, not a Link, is required) equivalent
 * page-level secondary actions.
 */
export function CurriculumSecondaryButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      size="lg"
      className={cn(SKILLTRACK_ACTION_SHELL, SKY_SECONDARY_ACTION_COLORS, className)}
      {...props}
    />
  );
}

/** The confirmation dialog's Activate action — same shell, positive/emerald color. */
export function CurriculumPositiveButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      size="lg"
      className={cn(SKILLTRACK_ACTION_SHELL, EMERALD_POSITIVE_ACTION_COLORS, className)}
      {...props}
    />
  );
}

/** The confirmation dialog's Deactivate action — same shell, reversible-caution/amber color, never red. */
export function CurriculumCautionButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      size="lg"
      className={cn(SKILLTRACK_ACTION_SHELL, AMBER_CAUTION_ACTION_COLORS, className)}
      {...props}
    />
  );
}

/**
 * The permanent-deletion confirmation dialog's Delete action — same shell as
 * every other Curriculum action button, rose/destructive color. Not yet
 * wired into any dialog or section; introduced here so Stage B can consume
 * it without touching this file again.
 */
export function CurriculumDestructiveButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      size="lg"
      className={cn(SKILLTRACK_ACTION_SHELL, ROSE_DESTRUCTIVE_ACTION_COLORS, className)}
      {...props}
    />
  );
}

export function MutationSuccessBanner({ message }: { message: string }) {
  return (
    <Alert
      variant="success"
      role="status"
      aria-live="polite"
      className="mb-4"
    >
      <CircleCheck aria-hidden="true" />
      <AlertDescription className="font-medium">{message}</AlertDescription>
    </Alert>
  );
}
