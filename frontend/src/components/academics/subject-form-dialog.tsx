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
import { Select } from "@/components/ui/select";
import { createSubject, loadSubjectList, updateSubject } from "@/lib/academics/client";
import type { SubjectField, SubjectPatchInput, SubjectRecord } from "@/lib/academics/types";

interface FormValues {
  name: string;
  parentSubjectId: string;
  is_active: boolean;
}

function valuesFromSubject(subject?: SubjectRecord): FormValues {
  if (!subject) {
    return { name: "", parentSubjectId: "", is_active: true };
  }
  return {
    name: subject.name,
    parentSubjectId:
      subject.parent_subject === null ? "" : String(subject.parent_subject),
    is_active: subject.is_active,
  };
}

function buildPatch(
  original: SubjectRecord,
  values: FormValues,
): SubjectPatchInput {
  const patch: SubjectPatchInput = {};
  const name = values.name.trim();
  const parentSubject =
    values.parentSubjectId === "" ? null : Number(values.parentSubjectId);
  if (name !== original.name) {
    patch.name = name;
  }
  if (parentSubject !== original.parent_subject) {
    patch.parent_subject = parentSubject;
  }
  if (values.is_active !== original.is_active) {
    patch.is_active = values.is_active;
  }
  return patch;
}

function validate(values: FormValues) {
  const errors: Partial<Record<SubjectField, string>> = {};
  if (!values.name.trim()) {
    errors.name = "Enter a subject name.";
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
    ? "We could not create the subject. Please try again."
    : "We could not save the subject. Please try again.";
}

interface SubjectFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subject?: SubjectRecord;
  onSaved: (record: SubjectRecord, mode: "create" | "edit") => void;
}

export function SubjectFormDialog({
  mode,
  open,
  onOpenChange,
  subject,
  onSaved,
}: SubjectFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromSubject(subject),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<SubjectField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [parentOptions, setParentOptions] = useState<SubjectRecord[]>([]);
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
  const resetKey = open ? `open:${subject?.id ?? "create"}` : "closed";
  const [committedResetKey, setCommittedResetKey] = useState(resetKey);
  if (open && committedResetKey !== resetKey) {
    setCommittedResetKey(resetKey);
    setValues(valuesFromSubject(subject));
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

  // Parent-subject options must always include inactive records and are
  // independent of the section list's own include-inactive toggle, so this
  // dialog loads its own copy every time it opens rather than reusing the
  // section's already-filtered list.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    loadSubjectList({ includeInactive: true }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok) {
          setParentOptions(result.data);
        }
      })
      .catch(() => {
        // Leave parentOptions as-is; the Select still works with no options
        // beyond "No parent subject".
      });
    return () => controller.abort();
  }, [open]);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function updateField<K extends keyof FormValues>(
    field: K,
    value: FormValues[K],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    if (field === "name") {
      setFieldErrors((current) => {
        if (!current.name) return current;
        const next = { ...current };
        delete next.name;
        return next;
      });
    }
    if (field === "parentSubjectId") {
      setFieldErrors((current) => {
        if (!current.parent_subject) return current;
        const next = { ...current };
        delete next.parent_subject;
        return next;
      });
    }
    setFormError(null);
  }

  const patch = subject ? buildPatch(subject, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;
  const selectableParentOptions = parentOptions.filter(
    (option) => !subject || option.id !== subject.id,
  );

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
          ? await createSubject(
              {
                name: values.name.trim(),
                parent_subject:
                  values.parentSubjectId === ""
                    ? null
                    : Number(values.parentSubjectId),
                is_active: values.is_active,
              },
              controller.signal,
            )
          : await updateSubject(
              (subject as SubjectRecord).id,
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

  const title = mode === "create" ? "Add subject" : "Edit subject";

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
              ? "Define a new subject available across curriculum offerings."
              : `Update the details for "${subject?.name}".`}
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
              <Label htmlFor="subject-name" className="text-foreground">
                Name
                <RequiredMark />
              </Label>
              <Input
                id="subject-name"
                value={values.name}
                required
                maxLength={100}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "subject-name-error" : undefined
                }
                onChange={(event) => updateField("name", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.name ? (
                <p
                  id="subject-name-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="subject-parent" className="text-foreground">
                Parent subject
              </Label>
              <Select
                id="subject-parent"
                value={values.parentSubjectId}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.parent_subject)}
                aria-describedby={
                  fieldErrors.parent_subject ? "subject-parent-error" : undefined
                }
                onChange={(event) =>
                  updateField("parentSubjectId", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">No parent subject</option>
                {selectableParentOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                    {option.is_active ? "" : " — Inactive"}
                  </option>
                ))}
              </Select>
              {fieldErrors.parent_subject ? (
                <p
                  id="subject-parent-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.parent_subject}
                </p>
              ) : null}
            </div>

            <label
              htmlFor="subject-is-active"
              className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
            >
              <Checkbox
                id="subject-is-active"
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
                  ? "Create subject"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
