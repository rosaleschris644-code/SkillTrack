"use client";

import { LoaderCircle, Plus, RotateCw, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
  createSkillConfig,
  loadCurriculumSubjectList,
  updateSkillConfig,
} from "@/lib/academics/client";
import type {
  CurriculumSubjectRecord,
  SkillConfigField,
  SkillConfigPatchInput,
  SkillConfigRecord,
} from "@/lib/academics/types";

interface FormValues {
  name: string;
  isActive: boolean;
  curriculumSubjectIds: number[];
}

type LookupState =
  | { status: "loading"; data: CurriculumSubjectRecord[] }
  | { status: "error"; data: CurriculumSubjectRecord[] }
  | { status: "ready"; data: CurriculumSubjectRecord[] };

function valuesFromSkill(skill?: SkillConfigRecord): FormValues {
  return skill
    ? {
        name: skill.name,
        isActive: skill.is_active,
        curriculumSubjectIds: skill.curriculum_subjects.map(({ id }) => id),
      }
    : { name: "", isActive: true, curriculumSubjectIds: [] };
}

function mergeCurrentOfferings(
  loaded: CurriculumSubjectRecord[],
  current: CurriculumSubjectRecord[],
): CurriculumSubjectRecord[] {
  const byId = new Map(loaded.map((offering) => [offering.id, offering]));
  current.forEach((offering) => {
    if (!byId.has(offering.id)) byId.set(offering.id, offering);
  });
  return [...byId.values()];
}

function offeringLabel(offering: CurriculumSubjectRecord): string {
  return `${offering.framework.code || offering.framework.name} — ${offering.grade_level.name} — ${offering.subject.name}`;
}

function sameIds(left: number[], right: number[]): boolean {
  if (left.length !== right.length) return false;
  const rightIds = new Set(right);
  return left.every((id) => rightIds.has(id));
}

function buildPatch(
  original: SkillConfigRecord,
  values: FormValues,
): SkillConfigPatchInput {
  const patch: SkillConfigPatchInput = {};
  const name = values.name.trim();
  if (name !== original.name) patch.name = name;
  if (values.isActive !== original.is_active) patch.is_active = values.isActive;
  const originalIds = original.curriculum_subjects.map(({ id }) => id);
  if (!sameIds(values.curriculumSubjectIds, originalIds)) {
    patch.curriculum_subjects = values.curriculumSubjectIds;
  }
  return patch;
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
    ? "We could not create the skill. Please try again."
    : "We could not save the skill. Please try again.";
}

interface SkillFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  skill?: SkillConfigRecord;
  onSaved: (record: SkillConfigRecord, mode: "create" | "edit") => void;
}

export function SkillFormDialog({
  mode,
  open,
  onOpenChange,
  skill,
  onSaved,
}: SkillFormDialogProps) {
  const currentOfferings = useMemo(() => skill?.curriculum_subjects ?? [], [skill]);
  const [values, setValues] = useState<FormValues>(() => valuesFromSkill(skill));
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<SkillConfigField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const [lookup, setLookup] = useState<LookupState>({
    status: "loading",
    data: currentOfferings,
  });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const mutationControllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mutationControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    loadCurriculumSubjectList({ includeInactive: true }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setLookup(
          result.ok
            ? {
                status: "ready",
                data: mergeCurrentOfferings(result.data, currentOfferings),
              }
            : { status: "error", data: currentOfferings },
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLookup({ status: "error", data: currentOfferings });
        }
      });
    return () => controller.abort();
  }, [currentOfferings, lookupAttempt, open]);

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  function clearFieldError(field: SkillConfigField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function updateOffering(id: number, checked: boolean) {
    setValues((current) => ({
      ...current,
      curriculumSubjectIds: checked
        ? [...current.curriculumSubjectIds, id]
        : current.curriculumSubjectIds.filter((currentId) => currentId !== id),
    }));
    clearFieldError("curriculum_subjects");
  }

  const patch = skill ? buildPatch(skill, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || lookup.status === "loading") return;

    if (!values.name.trim()) {
      setFieldErrors({ name: "Enter a skill name." });
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }
    if (mode === "edit" && !hasChanges) return;

    pendingRef.current = true;
    setIsPending(true);
    setFieldErrors({});
    setFormError(null);
    mutationControllerRef.current?.abort();
    const controller = new AbortController();
    mutationControllerRef.current = controller;
    const generation = ++requestGenerationRef.current;

    try {
      const result =
        mode === "create"
          ? await createSkillConfig(
              {
                name: values.name.trim(),
                is_active: values.isActive,
                ...(lookup.status === "ready"
                  ? { curriculum_subjects: values.curriculumSubjectIds }
                  : {}),
              },
              controller.signal,
            )
          : await updateSkillConfig(
              (skill as SkillConfigRecord).id,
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
        (!result.ok && result.nonFieldError) || mutationErrorMessage(status, mode),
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

  const title = mode === "create" ? "Add skill" : "Edit skill";
  const relationshipDisabled = isPending || lookup.status !== "ready";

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
              ? "Define a Skill and optionally link it to configured Curriculum Offerings."
              : `Update the details for "${skill?.name}".`}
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
              <Label htmlFor="skill-name">
                Name
                <RequiredMark />
              </Label>
              <Input
                id="skill-name"
                className="mt-1.5"
                value={values.name}
                required
                maxLength={255}
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={fieldErrors.name ? "skill-name-error" : undefined}
                onChange={(event) => {
                  setValues((current) => ({ ...current, name: event.target.value }));
                  clearFieldError("name");
                }}
              />
              {fieldErrors.name ? (
                <p id="skill-name-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="skill-is-active"
                className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
              >
                <Checkbox
                  id="skill-is-active"
                  checked={values.isActive}
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.is_active)}
                  aria-describedby={
                    fieldErrors.is_active ? "skill-is-active-error" : undefined
                  }
                  onCheckedChange={(checked) => {
                    setValues((current) => ({ ...current, isActive: checked }));
                    clearFieldError("is_active");
                  }}
                />
                Active
              </label>
              {fieldErrors.is_active ? (
                <p id="skill-is-active-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.is_active}
                </p>
              ) : null}
            </div>

            <fieldset
              aria-disabled={relationshipDisabled}
              aria-describedby={
                fieldErrors.curriculum_subjects
                  ? "skill-curriculum-subjects-error"
                  : undefined
              }
              className="space-y-3"
            >
              <legend className="text-sm font-medium text-foreground">
                Curriculum Offering links
              </legend>
              {lookup.status === "loading" ? (
                <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                  Loading Curriculum Offerings…
                </p>
              ) : null}
              {lookup.status === "error" ? (
                <Alert variant="destructive" aria-live="assertive">
                  <AlertTitle>Curriculum Offering choices could not be loaded.</AlertTitle>
                  <AlertDescription>
                    <p>
                      {mode === "edit"
                        ? "Current links are preserved. You can still change the name or status."
                        : "Links are optional. You can create this Skill without a link or try again."}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="mt-1"
                      disabled={isPending}
                      onClick={() => {
                        setLookup({ status: "loading", data: currentOfferings });
                        setLookupAttempt((attempt) => attempt + 1);
                      }}
                    >
                      <RotateCw aria-hidden="true" />
                      Try again
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : null}

              {lookup.data.length === 0 && lookup.status === "ready" ? (
                <p className="text-sm text-muted-foreground">
                  No Curriculum Offerings are configured. This Skill can remain unlinked.
                </p>
              ) : (
                <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-border p-3">
                  {lookup.data.map((offering) => (
                    <label
                      key={offering.id}
                      htmlFor={`skill-offering-${offering.id}`}
                      className="flex items-start gap-2 rounded-lg p-2 text-sm hover:bg-muted/50"
                    >
                      <Checkbox
                        id={`skill-offering-${offering.id}`}
                        checked={values.curriculumSubjectIds.includes(offering.id)}
                        disabled={relationshipDisabled}
                        onCheckedChange={(checked) =>
                          updateOffering(offering.id, checked)
                        }
                      />
                      <span>
                        {offeringLabel(offering)}
                        {offering.is_active ? "" : " — Historical/inactive"}
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {fieldErrors.curriculum_subjects ? (
                <p
                  id="skill-curriculum-subjects-error"
                  className="text-sm text-destructive"
                >
                  {fieldErrors.curriculum_subjects}
                </p>
              ) : null}
            </fieldset>
          </DialogBody>

          <DialogFooter>
            <DialogClose
              render={<CurriculumSecondaryButton type="button" disabled={isPending} />}
            >
              Cancel
            </DialogClose>
            <CurriculumPrimaryButton
              type="submit"
              disabled={
                isPending ||
                lookup.status === "loading" ||
                (mode === "edit" && !hasChanges)
              }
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
                  ? "Create skill"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
