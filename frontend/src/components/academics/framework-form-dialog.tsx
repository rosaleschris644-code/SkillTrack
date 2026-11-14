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
  version: string;
  effective_from: string;
}

function valuesFromFramework(
  framework?: CurriculumFrameworkRecord,
): FormValues {
  if (!framework) {
    return { code: "", name: "", is_active: true, version: "", effective_from: "" };
  }
  return {
    code: framework.code,
    name: framework.name,
    is_active: framework.is_active,
    version: framework.version ?? "",
    effective_from: framework.effective_from ?? "",
  };
}

function buildPatch(
  original: CurriculumFrameworkRecord,
  values: FormValues,
): CurriculumFrameworkPatchInput {
  const patch: CurriculumFrameworkPatchInput = {};
  const code = values.code.trim();
  const name = values.name.trim();
  if (values.version.trim() !== (original.version ?? "")) patch.version = values.version.trim();
  if ((values.effective_from || null) !== (original.effective_from ?? null)) patch.effective_from = values.effective_from || null;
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
    errors.code = "Enter a curriculum program code.";
  }
  if (!values.name.trim()) {
    errors.name = "Enter a curriculum program name.";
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
    ? "We could not create the curriculum program. Please try again."
    : "We could not save the curriculum program. Please try again.";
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
                ...(values.version.trim() ? { version: values.version.trim() } : {}),
                ...(values.effective_from ? { effective_from: values.effective_from } : {}),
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

  const title = mode === "create" ? "Add curriculum program" : "Edit curriculum program";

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
              ? "Define a new curriculum program available for subjects by grade."
              : `Update the details for "${framework?.name}".`}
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
              <Label htmlFor="framework-code" className="text-foreground">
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
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.code ? (
                <p
                  id="framework-code-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.code}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="framework-name" className="text-foreground">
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
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.name ? (
                <p
                  id="framework-name-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <p id="framework-effectivity-help" className="text-sm text-muted-foreground">
              A curriculum version can be used across multiple School Years. This date is descriptive and does not automatically activate or deactivate it. Use a separate program code for a different version; editing metadata does not migrate existing relationships.
            </p>
            {(["version", "effective_from"] as const).map((field) => <div key={field}>
              <Label htmlFor={`framework-${field}`}>{field === "version" ? "Version (optional)" : "Effective from (optional)"}</Label>
              <Input id={`framework-${field}`} type={field === "effective_from" ? "date" : "text"}
                maxLength={field === "version" ? 50 : undefined} value={values[field]} disabled={isPending}
                aria-invalid={Boolean(fieldErrors[field])}
                aria-describedby={`framework-effectivity-help${fieldErrors[field] ? ` framework-${field}-error` : ""}`}
                onChange={(event) => updateField(field, event.target.value)} className="mt-1.5" />
              {fieldErrors[field] ? <p id={`framework-${field}-error`} className="mt-1.5 text-sm text-destructive">{fieldErrors[field]}</p> : null}
            </div>)}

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
                  ? "Create curriculum program"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
