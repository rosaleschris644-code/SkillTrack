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

/** Low-emphasis styling for existing compact outline actions. */
export const SKY_SECONDARY_ACTION_COLORS =
  "border-input bg-control text-selection-foreground hover:bg-selection";

/** Positive/reversible activation treatment, reusing the app's established emerald "active"/"success" tokens. */
export const EMERALD_POSITIVE_ACTION_COLORS =
  "border-success bg-success-surface text-success hover:bg-card";

/** Reversible caution treatment for deactivation — never destructive red. */
export const AMBER_CAUTION_ACTION_COLORS =
  "border-warning bg-warning-surface text-warning hover:bg-card";

/**
 * Restrained rose destructive treatment reserved for permanent deletion —
 * red is warranted here (unlike deactivation) because the action is
 * irreversible, but stays within the same bordered/tinted shell as the
 * other Curriculum confirmation actions rather than a solid alarm-red fill.
 */
export const ROSE_DESTRUCTIVE_ACTION_COLORS =
  "border-destructive bg-danger-surface text-destructive hover:bg-destructive/15";

export function CurriculumPrimaryButton(props: ComponentProps<typeof Button>) {
  return <Button {...props} />;
}

export function CurriculumSecondaryButton(props: ComponentProps<typeof Button>) {
  return <Button variant="outline" {...props} />;
}

/** The confirmation dialog's Activate action — same shell, positive/emerald color. */
export function CurriculumPositiveButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      className={cn(EMERALD_POSITIVE_ACTION_COLORS, className)}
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
      className={cn(AMBER_CAUTION_ACTION_COLORS, className)}
      {...props}
    />
  );
}

/** Permanent deletion retains destructive styling. */
export function CurriculumDestructiveButton({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="outline"
      className={cn(ROSE_DESTRUCTIVE_ACTION_COLORS, className)}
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
