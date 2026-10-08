"use client";

import { LoaderCircle, Plus, RotateCw, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import {
  createSection,
  loadAcademicYearList,
  loadGradeLevelList,
  updateSection,
} from "@/lib/academics/client";
import type {
  AcademicYearRecord,
  GradeLevelRecord,
  SectionField,
  SectionPatchInput,
  SectionRecord,
} from "@/lib/academics/types";

interface FormValues {
  name: string;
  academic_year: string;
  grade_level: string;
}

type LookupState =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "loaded";
      academicYears: AcademicYearRecord[];
      gradeLevels: GradeLevelRecord[];
    };

interface SectionFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section?: SectionRecord;
  onSaved: (record: SectionRecord, mode: "create" | "edit") => void;
}

function initialValues(section?: SectionRecord): FormValues {
  return {
    name: section?.name ?? "",
    academic_year: section ? String(section.academic_year.id) : "",
    grade_level: section ? String(section.grade_level.id) : "",
  };
}

function parseSelectedId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function buildSectionPatch(
  section: SectionRecord,
  values: FormValues,
): SectionPatchInput {
  const patch: SectionPatchInput = {};
  const name = values.name.trim();
  const academicYearId = parseSelectedId(values.academic_year);
  const gradeLevelId = parseSelectedId(values.grade_level);
  if (name !== section.name) patch.name = name;
  if (
    academicYearId !== null &&
    academicYearId !== section.academic_year.id
  ) {
    patch.academic_year = academicYearId;
  }
  if (gradeLevelId !== null && gradeLevelId !== section.grade_level.id) {
    patch.grade_level = gradeLevelId;
  }
  return patch;
}

function mutationErrorMessage(status: number, mode: "create" | "edit") {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This Section is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the Section. Please try again."
    : "We could not save the Section. Please try again.";
}

function eligibleAcademicYears(
  records: AcademicYearRecord[],
  section?: SectionRecord,
) {
  const currentId = section?.academic_year.id;
  const eligible = records.filter(
    (record) => record.is_active || record.id === currentId,
  );
  if (section && !eligible.some((record) => record.id === currentId)) {
    eligible.push(section.academic_year);
  }
  return eligible;
}

function eligibleGradeLevels(
  records: GradeLevelRecord[],
  section?: SectionRecord,
) {
  const currentId = section?.grade_level.id;
  const eligible = records.filter(
    (record) => record.is_active || record.id === currentId,
  );
  if (section && !eligible.some((record) => record.id === currentId)) {
    eligible.push(section.grade_level);
  }
  return eligible;
}

export function SectionFormDialog({
  mode,
  open,
  onOpenChange,
  section,
  onSaved,
}: SectionFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() => initialValues(section));
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<SectionField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [lookupState, setLookupState] = useState<LookupState>({
    status: "loading",
  });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const mutationControllerRef = useRef<AbortController | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    const controller = new AbortController();

    Promise.all([
      loadAcademicYearList(controller.signal),
      loadGradeLevelList({ includeInactive: true }, controller.signal),
    ])
      .then(([academicYears, gradeLevels]) => {
        if (controller.signal.aborted) return;
        if (!academicYears.ok || !gradeLevels.ok) {
          setLookupState({ status: "error" });
          return;
        }

        setLookupState({
          status: "loaded",
          academicYears: academicYears.data,
          gradeLevels: gradeLevels.data,
        });
        if (mode === "create") {
          const activeYears = academicYears.data.filter(
            (record) => record.is_active,
          );
          if (activeYears.length === 1) {
            setValues((current) => ({
              ...current,
              academic_year: String(activeYears[0].id),
            }));
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupState({ status: "error" });
      });

    return () => controller.abort();
  }, [lookupAttempt, mode]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      mutationControllerRef.current?.abort();
    };
  }, []);

  function updateField(field: SectionField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  const academicYears =
    lookupState.status === "loaded"
      ? eligibleAcademicYears(lookupState.academicYears, section)
      : [];
  const gradeLevels =
    lookupState.status === "loaded"
      ? eligibleGradeLevels(lookupState.gradeLevels, section)
      : [];
  const activeAcademicYears = academicYears.filter(
    (record) => record.is_active,
  );
  const activeGradeLevels = gradeLevels.filter((record) => record.is_active);
  const configurationBlocked =
    mode === "create" &&
    lookupState.status === "loaded" &&
    (activeAcademicYears.length === 0 || activeGradeLevels.length === 0);
  const patch = section ? buildSectionPatch(section, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;
  const fieldsDisabled = isPending || lookupState.status !== "loaded";

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      pendingRef.current ||
      lookupState.status !== "loaded" ||
      configurationBlocked
    ) {
      return;
    }

    const errors: Partial<Record<SectionField, string>> = {};
    const academicYearId = parseSelectedId(values.academic_year);
    const gradeLevelId = parseSelectedId(values.grade_level);
    if (!values.name.trim()) errors.name = "Enter a Section name.";
    if (academicYearId === null) {
      errors.academic_year = "Select a School Year.";
    }
    if (gradeLevelId === null) {
      errors.grade_level = "Select a Grade Level.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }
    if (academicYearId === null || gradeLevelId === null) return;
    if (mode === "edit" && !hasChanges) return;

    pendingRef.current = true;
    setIsPending(true);
    setFieldErrors({});
    setFormError(null);
    mutationControllerRef.current?.abort();
    const controller = new AbortController();
    mutationControllerRef.current = controller;

    try {
      const result =
        mode === "create"
          ? await createSection(
              {
                name: values.name.trim(),
                academic_year: academicYearId,
                grade_level: gradeLevelId,
              },
              controller.signal,
            )
          : await updateSection(
              (section as SectionRecord).id,
              patch ?? {},
              controller.signal,
            );

      if (!mountedRef.current || controller.signal.aborted) return;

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
      if (mountedRef.current) {
        setFormError(mutationErrorMessage(0, mode));
        focusSummary();
      }
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setIsPending(false);
    }
  }

  const title = mode === "create" ? "Add Section" : "Edit Section";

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
              ? "Connect a new Section to an active School Year and Grade Level."
              : "Update this Section while preserving valid historical relationships."}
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

            {lookupState.status === "loading" ? (
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                Loading School Year and Grade Level choices…
              </p>
            ) : null}

            {lookupState.status === "error" ? (
              <Alert variant="destructive" aria-live="assertive">
                <AlertTitle>
                  We could not load School Year or Grade Level choices.
                </AlertTitle>
                <AlertDescription>
                  <p>Try again before submitting this Section.</p>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => {
                      setLookupState({ status: "loading" });
                      setLookupAttempt((attempt) => attempt + 1);
                    }}
                    className="mt-1"
                  >
                    <RotateCw aria-hidden="true" />
                    Try again
                  </Button>
                </AlertDescription>
              </Alert>
            ) : null}

            {mode === "create" &&
            lookupState.status === "loaded" &&
            activeAcademicYears.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An active School Year is required.</AlertTitle>
                <AlertDescription>
                  An administrator must activate a School Year before a Section
                  can be created.
                </AlertDescription>
              </Alert>
            ) : null}

            {mode === "create" &&
            lookupState.status === "loaded" &&
            activeGradeLevels.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An active Grade Level is required.</AlertTitle>
                <AlertDescription>
                  An administrator must configure an active Grade Level before a
                  Section can be created.
                </AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="section-name">
                Section name
                <RequiredMark />
              </Label>
              <Input
                id="section-name"
                value={values.name}
                required
                disabled={isPending}
                aria-invalid={Boolean(fieldErrors.name)}
                aria-describedby={
                  fieldErrors.name ? "section-name-error" : undefined
                }
                onChange={(event) => updateField("name", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              />
              {fieldErrors.name ? (
                <p id="section-name-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.name}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="section-academic-year">
                School Year
                <RequiredMark />
              </Label>
              <Select
                id="section-academic-year"
                value={values.academic_year}
                required
                disabled={fieldsDisabled || academicYears.length === 0}
                aria-invalid={Boolean(fieldErrors.academic_year)}
                aria-describedby={
                  fieldErrors.academic_year
                    ? "section-academic-year-error"
                    : undefined
                }
                onChange={(event) =>
                  updateField("academic_year", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select School Year</option>
                {academicYears.map((academicYear) => (
                  <option key={academicYear.id} value={academicYear.id}>
                    {academicYear.name}
                    {!academicYear.is_active ? " — Historical current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.academic_year ? (
                <p
                  id="section-academic-year-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.academic_year}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="section-grade-level">
                Grade Level
                <RequiredMark />
              </Label>
              <Select
                id="section-grade-level"
                value={values.grade_level}
                required
                disabled={fieldsDisabled || gradeLevels.length === 0}
                aria-invalid={Boolean(fieldErrors.grade_level)}
                aria-describedby={
                  fieldErrors.grade_level
                    ? "section-grade-level-error"
                    : undefined
                }
                onChange={(event) =>
                  updateField("grade_level", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select Grade Level</option>
                {gradeLevels.map((gradeLevel) => (
                  <option key={gradeLevel.id} value={gradeLevel.id}>
                    {gradeLevel.name}
                    {!gradeLevel.is_active ? " — Inactive current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.grade_level ? (
                <p
                  id="section-grade-level-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.grade_level}
                </p>
              ) : null}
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
              disabled={
                isPending ||
                lookupState.status !== "loaded" ||
                configurationBlocked ||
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
                  ? "Create Section"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
