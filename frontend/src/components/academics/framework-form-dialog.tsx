"use client";

import { LoaderCircle, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { RequiredMark } from "@/components/academics/mutation-form-helpers";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createCurriculumFramework,
  updateCurriculumFramework,
} from "@/lib/academics/client";
import type {
  CurriculumFrameworkField,
  CurriculumFrameworkPatchInput,
  CurriculumFrameworkRecord,
} from "@/lib/academics/types";

interface FormValues {
  code: string;
  name: string;
  is_active: boolean;
}

function valuesFromFramework(
  framework?: CurriculumFrameworkRecord,
): FormValues {
  if (!framework) {
    return { code: "", name: "", is_active: true };
  }
  return {
    code: framework.code,
    name: framework.name,
    is_active: framework.is_active,
  };
}

function buildPatch(
  original: CurriculumFrameworkRecord,
  values: FormValues,
): CurriculumFrameworkPatchInput {
  const patch: CurriculumFrameworkPatchInput = {};
  const code = values.code.trim();
  const name = values.name.trim();
  if (code !== original.code) {
    patch.code = code;
  }
  if (name !== original.name) {
    patch.name = name;
  }
  if (values.is_active !== original.is_active) {
    patch.is_active = values.is_active;
  }
  return patch;
}

function validate(values: FormValues) {
  const errors: Partial<Record<CurriculumFrameworkField, string>> = {};
  if (!values.code.trim()) {
    errors.code = "Enter a framework code.";
  }
  if (!values.name.trim()) {
    errors.name = "Enter a framework name.";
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
    ? "We could not create the curriculum framework. Please try again."
    : "We could not save the curriculum framework. Please try again.";
}

interface FrameworkFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  framework?: CurriculumFrameworkRecord;
  onSaved: (record: CurriculumFrameworkRecord, mode: "create" | "edit") => void;
}

export function FrameworkFormDialog({
  mode,
  open,
  onOpenChange,
  framework,
  onSaved,
}: FrameworkFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    valuesFromFramework(framework),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<CurriculumFrameworkField, string>>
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
  const resetKey = open ? `open:${framework?.id ?? "create"}` : "closed";
  const [committedResetKey, setCommittedResetKey] = useState(resetKey);
  if (open && committedResetKey !== resetKey) {
    setCommittedResetKey(resetKey);
    setValues(valuesFromFramework(framework));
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
    if (field === "code" || field === "name") {
      setFieldErrors((current) => {
        if (!current[field as CurriculumFrameworkField]) return current;
        const next = { ...current };
        delete next[field as CurriculumFrameworkField];
        return next;
      });
    }
    setFormError(null);
  }

  const patch = framework ? buildPatch(framework, values) : null;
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
          ? await createCurriculumFramework(
              {
                code: values.code.trim(),
                name: values.name.trim(),
                is_active: values.is_active,
              },
              controller.signal,
            )
          : await updateCurriculumFramework(
              (framework as CurriculumFrameworkRecord).id,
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

  const title = mode === "create" ? "Add framework" : "Edit framework";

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
              ? "Define a new curriculum framework available for offerings."
              : `Update the details for "${framework?.name}".`}
          </DialogDescription>
        </DialogHeader>

        <form noValidate onSubmit={(event) => void handleSubmit(event)}>
          <DialogBody className="grid gap-4">
            {formError ? (
              <div
                ref={summaryRef}
                role="alert"
                aria-live="assertive"
                tabIndex={-1}
                className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300"
              >
                <p className="font-semibold">We could not submit the form.</p>
                <p>{formError}</p>
              </div>
            ) : null}

            <div>
              <Label htmlFor="framework-code">
                Code
                <RequiredMark />
              </Label>
              <Input
                id="framework-code"
                value={values.code}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.code)}
                aria-describedby={
                  fieldErrors.code ? "framework-code-error" : undefined
                }
                onChange={(event) => updateField("code", event.target.value)}
                className="mt-1.5"
              />
              {fieldErrors.code ? (
                <p
                  id="framework-code-error"
                  className="mt-1.5 text-sm text-red-700"
                >
                  {fieldErrors.code}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="framework-name">
                Name
                <RequiredMark />
              </Label>
              <Input
                id="framework-name"
                value={values.name}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "framework-name-error" : undefined
                }
                onChange={(event) => updateField("name", event.target.value)}
                className="mt-1.5"
              />
              {fieldErrors.name ? (
                <p
                  id="framework-name-error"
                  className="mt-1.5 text-sm text-red-700"
                >
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <label
              htmlFor="framework-is-active"
              className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
            >
              <Checkbox
                id="framework-is-active"
                checked={values.is_active}
                disabled={isPending}
                onCheckedChange={(checked) =>
                  updateField("is_active", checked)
                }
              />
              Active
            </label>
          </DialogBody>

          <DialogFooter>
            <Button
              type="submit"
              disabled={isPending || (mode === "edit" && !hasChanges)}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <Save aria-hidden="true" className="size-4" />
              )}
              {isPending
                ? mode === "create"
                  ? "Creating…"
                  : "Saving…"
                : mode === "create"
                  ? "Create framework"
                  : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
