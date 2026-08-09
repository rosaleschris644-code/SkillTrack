"use client";

import { LoaderCircle, Plus, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createGradeLevel, updateGradeLevel } from "@/lib/academics/client";
import type {
  GradeLevelField,
  GradeLevelPatchInput,
  GradeLevelRecord,
} from "@/lib/academics/types";

interface FormValues {
  name: string;
  position: string;
  is_active: boolean;
}

function valuesFromGradeLevel(gradeLevel?: GradeLevelRecord): FormValues {
  if (!gradeLevel) {
    return { name: "", position: "", is_active: true };
  }
  return {
    name: gradeLevel.name,
    position: String(gradeLevel.position),
    is_active: gradeLevel.is_active,
  };
}

function buildPatch(
  original: GradeLevelRecord,
  values: FormValues,
): GradeLevelPatchInput {
  const patch: GradeLevelPatchInput = {};
  const name = values.name.trim();
  const position = Number(values.position.trim());
  if (name !== original.name) {
    patch.name = name;
  }
  if (position !== original.position) {
    patch.position = position;
  }
  if (values.is_active !== original.is_active) {
    patch.is_active = values.is_active;
  }
  return patch;
}

function validate(values: FormValues) {
  const errors: Partial<Record<GradeLevelField, string>> = {};
  const name = values.name.trim();
  const position = values.position.trim();

  if (!name) {
    errors.name = "Enter a grade level name.";
  }

  if (!position) {
    errors.position = "Enter a position.";
  } else if (!/^\d+$/.test(position) || Number(position) < 1) {
    errors.position = "Enter a whole positive number.";
  }

  return errors;
}

function mutationErrorMessage(status: number, mode: "create" | "edit"): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the grade level. Please try again."
    : "We could not save the grade level. Please try again.";
}

interface GradeLevelFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gradeLevel?: GradeLevelRecord;
  onSaved: (record: GradeLevelRecord, mode: "create" | "edit") => void;
}

export function GradeLevelFormDialog({
  mode,
  open,
  onOpenChange,
  gradeLevel,
  onSaved,
}: GradeLevelFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromGradeLevel(gradeLevel),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<GradeLevelField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  // Reset the form whenever the dialog opens for a (possibly new) record —
  // computed during render (React's documented pattern for adjusting state
  // from a changed derived value) rather than in an effect, since
  // unconditionally calling setState in an effect body causes cascading
  // renders.
  const resetKey = open ? `open:${gradeLevel?.id ?? "create"}` : "closed";
  const [committedResetKey, setCommittedResetKey] = useState(resetKey);
  if (open && committedResetKey !== resetKey) {
    setCommittedResetKey(resetKey);
    setValues(valuesFromGradeLevel(gradeLevel));
    setFieldErrors({});
    setFormError(null);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function updateField<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === "name" || field === "position") {
      setFieldErrors((current) => {
        if (!current[field as GradeLevelField]) return current;
        const next = { ...current };
        delete next[field as GradeLevelField];
        return next;
      });
    }
    setFormError(null);
  }

  const patch = gradeLevel ? buildPatch(gradeLevel, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;

    const validationErrors = validate(values);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }

    if (mode === "edit" && !hasChanges) {
      return;
    }

    pendingRef.current = true;
    setIsPending(true);
    setFieldErrors({});
    setFormError(null);
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    try {
      const result =
        mode === "create"
          ? await createGradeLevel(
              {
                name: values.name.trim(),
                position: Number(values.position.trim()),
                is_active: values.is_active,
              },
              controller.signal,
            )
          : await updateGradeLevel(
              (gradeLevel as GradeLevelRecord).id,
              patch ?? {},
              controller.signal,
            );

      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }

      const expectedStatus = mode === "create" ? 201 : 200;
      if (result.ok && result.status === expectedStatus) {
        onSaved(result.data, mode);
        onOpenChange(false);
        return;
      }

      const status = result.ok ? 502 : result.status;
      setFieldErrors(result.ok ? {} : result.fieldErrors);
      setFormError(
        (!result.ok && result.nonFieldError) ||
          mutationErrorMessage(status, mode),
      );
      focusSummary();
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setFormError(mutationErrorMessage(0, mode));
        focusSummary();
      }
    } finally {
      if (requestGenerationRef.current === generation) {
        pendingRef.current = false;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  const title = mode === "create" ? "Add grade level" : "Edit grade level";

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isPending) {
          eventDetails.cancel();
          return;
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Define a new grade level available across curriculum offerings."
              : `Update the details for "${gradeLevel?.name}".`}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(event) => void handleSubmit(event)}>
          <DialogBody className="grid gap-5">
            {formError ? (
              <Alert
                ref={summaryRef}
                variant="destructive"
                role="alert"
                aria-live="assertive"
                tabIndex={-1}
                className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"
              >
                <AlertTitle>We could not submit the form.</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="grade-level-name" className="text-foreground">
                Name
                <RequiredMark />
              </Label>
              <Input
                id="grade-level-name"
                value={values.name}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "grade-level-name-error" : undefined
                }
                onChange={(event) => updateField("name", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.name ? (
                <p
                  id="grade-level-name-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="grade-level-position" className="text-foreground">
                Position
                <RequiredMark />
              </Label>
              <Input
                id="grade-level-position"
                type="number"
                inputMode="numeric"
                min={1}
                step={1}
                value={values.position}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.position)}
                aria-describedby={
                  fieldErrors.position ? "grade-level-position-error" : undefined
                }
                onChange={(event) =>
                  updateField("position", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.position ? (
                <p
                  id="grade-level-position-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.position}
                </p>
              ) : null}
            </div>

            <label
              htmlFor="grade-level-is-active"
              className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
            >
              <Checkbox
                id="grade-level-is-active"
                checked={values.is_active}
                disabled={isPending}
                onCheckedChange={(checked) =>
                  updateField("is_active", checked)
                }
                className="border-input focus-visible:border-sky-500 focus-visible:ring-sky-500/20 data-[checked]:border-sky-700 data-[checked]:bg-sky-700 dark:data-[checked]:border-sky-500 dark:data-[checked]:bg-sky-500"
              />
              Active
            </label>
          </DialogBody>

          <DialogFooter>
            <DialogClose
              render={<CurriculumSecondaryButton type="button" disabled={isPending} />}
            >
              Cancel
            </DialogClose>
            <CurriculumPrimaryButton
              type="submit"
              disabled={isPending || (mode === "edit" && !hasChanges)}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : mode === "create" ? (
                <Plus aria-hidden="true" className="size-4" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {isPending
                ? mode === "create"
                  ? "Creating…"
                  : "Saving…"
                : mode === "create"
                  ? "Create grade level"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
