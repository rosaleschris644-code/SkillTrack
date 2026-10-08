"use client";

import { LoaderCircle, Plus, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import {
  createAcademicYear,
  updateAcademicYear,
} from "@/lib/academics/client";
import type {
  AcademicYearField,
  AcademicYearPatchInput,
  AcademicYearRecord,
} from "@/lib/academics/types";

interface FormValues {
  name: string;
  starts_on: string;
  ends_on: string;
}

function valuesFromAcademicYear(
  academicYear?: AcademicYearRecord,
): FormValues {
  return academicYear
    ? {
        name: academicYear.name,
        starts_on: academicYear.starts_on,
        ends_on: academicYear.ends_on,
      }
    : { name: "", starts_on: "", ends_on: "" };
}

function buildPatch(
  original: AcademicYearRecord,
  values: FormValues,
): AcademicYearPatchInput {
  const patch: AcademicYearPatchInput = {};
  const name = values.name.trim();
  if (name !== original.name) patch.name = name;
  if (values.starts_on !== original.starts_on) {
    patch.starts_on = values.starts_on;
  }
  if (values.ends_on !== original.ends_on) patch.ends_on = values.ends_on;
  return patch;
}

function validate(values: FormValues) {
  const errors: Partial<Record<AcademicYearField, string>> = {};
  if (!values.name.trim()) errors.name = "Enter a School Year name.";
  if (!values.starts_on) errors.starts_on = "Enter a start date.";
  if (!values.ends_on) errors.ends_on = "Enter an end date.";
  if (
    values.starts_on &&
    values.ends_on &&
    values.starts_on >= values.ends_on
  ) {
    errors.ends_on = "The end date must be after the start date.";
  }
  return errors;
}

function mutationErrorMessage(status: number, mode: "create" | "edit") {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This School Year is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the School Year. Please try again."
    : "We could not save the School Year. Please try again.";
}

interface SchoolYearFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  academicYear?: AcademicYearRecord;
  onSaved: (record: AcademicYearRecord, mode: "create" | "edit") => void;
}

export function SchoolYearFormDialog({
  mode,
  open,
  onOpenChange,
  academicYear,
  onSaved,
}: SchoolYearFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromAcademicYear(academicYear),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<AcademicYearField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  function resetForm() {
    setValues(valuesFromAcademicYear(academicYear));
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

  function updateField(field: AcademicYearField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  const patch = academicYear ? buildPatch(academicYear, values) : null;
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
    if (mode === "edit" && !hasChanges) return;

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
          ? await createAcademicYear(
              {
                name: values.name.trim(),
                starts_on: values.starts_on,
                ends_on: values.ends_on,
              },
              controller.signal,
            )
          : await updateAcademicYear(
              (academicYear as AcademicYearRecord).id,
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
        resetForm();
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

  const title = mode === "create" ? "Add School Year" : "Edit School Year";

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isPending) {
          eventDetails.cancel();
          return;
        }
        if (!next) resetForm();
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Create the dates for a School Year. It will remain inactive until you activate it separately."
              : `Update the name and dates for "${academicYear?.name}".`}
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          <DialogBody className="grid min-h-0 flex-1 gap-5">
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
              <Label htmlFor="school-year-name">
                Name
                <RequiredMark />
              </Label>
              <Input
                id="school-year-name"
                value={values.name}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "school-year-name-error" : undefined
                }
                onChange={(event) => updateField("name", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.name ? (
                <p id="school-year-name-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="school-year-starts-on">
                  Start date
                  <RequiredMark />
                </Label>
                <Input
                  id="school-year-starts-on"
                  type="date"
                  value={values.starts_on}
                  required
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.starts_on)}
                  aria-describedby={
                    fieldErrors.starts_on
                      ? "school-year-starts-on-error"
                      : undefined
                  }
                  onChange={(event) =>
                    updateField("starts_on", event.target.value)
                  }
                  className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
                />
                {fieldErrors.starts_on ? (
                  <p
                    id="school-year-starts-on-error"
                    className="mt-1.5 text-sm text-destructive"
                  >
                    {fieldErrors.starts_on}
                  </p>
                ) : null}
              </div>

              <div>
                <Label htmlFor="school-year-ends-on">
                  End date
                  <RequiredMark />
                </Label>
                <Input
                  id="school-year-ends-on"
                  type="date"
                  value={values.ends_on}
                  required
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.ends_on)}
                  aria-describedby={
                    fieldErrors.ends_on
                      ? "school-year-ends-on-error"
                      : undefined
                  }
                  onChange={(event) =>
                    updateField("ends_on", event.target.value)
                  }
                  className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
                />
                {fieldErrors.ends_on ? (
                  <p
                    id="school-year-ends-on-error"
                    className="mt-1.5 text-sm text-destructive"
                  >
                    {fieldErrors.ends_on}
                  </p>
                ) : null}
              </div>
            </div>
          </DialogBody>

          <DialogFooter>
            <DialogClose
              render={
                <CurriculumSecondaryButton type="button" disabled={isPending} />
              }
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
                  ? "Create School Year"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
