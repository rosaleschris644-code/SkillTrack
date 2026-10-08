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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  createTeachingClass,
  loadSections,
  loadSubjectList,
  updateTeachingClass,
} from "@/lib/academics/client";
import type {
  SectionRecord,
  SubjectRecord,
  TeachingClassField,
  TeachingClassPatchInput,
  TeachingClassRecord,
  TeachingClassSubjectRecord,
} from "@/lib/academics/types";

interface FormValues {
  section: string;
  subject: string;
  is_active: boolean;
}

type LookupState =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "loaded";
      sections: SectionRecord[];
      subjects: SubjectRecord[];
    };

interface TeachingClassFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teachingClass?: TeachingClassRecord;
  onSaved: (record: TeachingClassRecord, mode: "create" | "edit") => void;
}

function initialValues(teachingClass?: TeachingClassRecord): FormValues {
  return {
    section: teachingClass ? String(teachingClass.section.id) : "",
    subject: teachingClass ? String(teachingClass.subject.id) : "",
    is_active: teachingClass?.is_active ?? true,
  };
}

function parseSelectedId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isOperationalSection(section: SectionRecord): boolean {
  return (
    section.academic_year.is_active && section.grade_level.is_active
  );
}

function selectableSections(
  records: SectionRecord[],
  teachingClass?: TeachingClassRecord,
): SectionRecord[] {
  const currentId = teachingClass?.section.id;
  const eligible = records.filter(
    (record) => isOperationalSection(record) || record.id === currentId,
  );
  if (teachingClass && !eligible.some((record) => record.id === currentId)) {
    eligible.push(teachingClass.section);
  }
  return eligible;
}

function selectableSubjects(
  records: SubjectRecord[],
  teachingClass?: TeachingClassRecord,
): TeachingClassSubjectRecord[] {
  const currentId = teachingClass?.subject.id;
  const eligible: TeachingClassSubjectRecord[] = records
    .filter((record) => record.is_active || record.id === currentId)
    .map(({ id, name, is_active }) => ({ id, name, is_active }));
  if (teachingClass && !eligible.some((record) => record.id === currentId)) {
    eligible.push(teachingClass.subject);
  }
  return eligible;
}

function buildTeachingClassPatch(
  teachingClass: TeachingClassRecord,
  values: FormValues,
): TeachingClassPatchInput {
  const patch: TeachingClassPatchInput = {};
  const sectionId = parseSelectedId(values.section);
  const subjectId = parseSelectedId(values.subject);
  if (sectionId !== null && sectionId !== teachingClass.section.id) {
    patch.section = sectionId;
  }
  if (subjectId !== null && subjectId !== teachingClass.subject.id) {
    patch.subject = subjectId;
  }
  if (values.is_active !== teachingClass.is_active) {
    patch.is_active = values.is_active;
  }
  return patch;
}

function mutationErrorMessage(status: number, mode: "create" | "edit") {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This Class is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the Class. Please try again."
    : "We could not save the Class. Please try again.";
}

export function TeachingClassFormDialog({
  mode,
  open,
  onOpenChange,
  teachingClass,
  onSaved,
}: TeachingClassFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    initialValues(teachingClass),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<TeachingClassField, string>>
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
      loadSections(controller.signal),
      loadSubjectList({ includeInactive: true }, controller.signal),
    ])
      .then(([sections, subjects]) => {
        if (controller.signal.aborted) return;
        if (!sections.ok || !subjects.ok) {
          setLookupState({ status: "error" });
          return;
        }
        setLookupState({
          status: "loaded",
          sections: sections.data,
          subjects: subjects.data,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupState({ status: "error" });
      });

    return () => controller.abort();
  }, [lookupAttempt]);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      mutationControllerRef.current?.abort();
    };
  }, []);

  function clearFieldError(field: TeachingClassField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function updateSelection(field: "section" | "subject", value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
  }

  function updateActive(value: boolean) {
    setValues((current) => ({ ...current, is_active: value }));
    clearFieldError("is_active");
  }

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  const sections =
    lookupState.status === "loaded"
      ? selectableSections(lookupState.sections, teachingClass)
      : [];
  const subjects =
    lookupState.status === "loaded"
      ? selectableSubjects(lookupState.subjects, teachingClass)
      : [];
  const operationalSections = sections.filter(isOperationalSection);
  const activeSubjects = subjects.filter((subject) => subject.is_active);
  const configurationBlocked =
    mode === "create" &&
    lookupState.status === "loaded" &&
    (operationalSections.length === 0 || activeSubjects.length === 0);
  const selectedSection = sections.find(
    (section) => section.id === parseSelectedId(values.section),
  );
  const selectedSubject = subjects.find(
    (subject) => subject.id === parseSelectedId(values.subject),
  );
  const isIdentityChange =
    mode === "edit" &&
    Boolean(teachingClass) &&
    (parseSelectedId(values.section) !== teachingClass?.section.id ||
      parseSelectedId(values.subject) !== teachingClass?.subject.id);
  const isReactivating =
    mode === "edit" && !teachingClass?.is_active && values.is_active;
  const requiresOperationalParents = isIdentityChange || isReactivating;
  const operationalSectionBlocked =
    requiresOperationalParents &&
    (!selectedSection || !isOperationalSection(selectedSection));
  const activeSubjectBlocked =
    requiresOperationalParents &&
    (!selectedSubject || !selectedSubject.is_active);
  const patch = teachingClass
    ? buildTeachingClassPatch(teachingClass, values)
    : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;
  const fieldsDisabled = isPending || lookupState.status !== "loaded";
  const submissionBlocked =
    lookupState.status !== "loaded" ||
    configurationBlocked ||
    operationalSectionBlocked ||
    activeSubjectBlocked;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || submissionBlocked) return;

    const errors: Partial<Record<TeachingClassField, string>> = {};
    const sectionId = parseSelectedId(values.section);
    const subjectId = parseSelectedId(values.subject);
    const section = sections.find((record) => record.id === sectionId);
    const subject = subjects.find((record) => record.id === subjectId);
    if (!section || (mode === "create" && !isOperationalSection(section))) {
      errors.section = "Select an operational Section.";
    }
    if (!subject || (mode === "create" && !subject.is_active)) {
      errors.subject = "Select an active Subject.";
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }
    if (sectionId === null || subjectId === null) return;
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
          ? await createTeachingClass(
              {
                section: sectionId,
                subject: subjectId,
                is_active: values.is_active,
              },
              controller.signal,
            )
          : await updateTeachingClass(
              (teachingClass as TeachingClassRecord).id,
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

  const title = mode === "create" ? "Add Class" : "Edit Class";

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
              ? "Connect an operational Section with an active Subject."
              : "Update this Class while preserving valid historical relationships."}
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
              <p
                role="status"
                aria-live="polite"
                className="text-sm text-muted-foreground"
              >
                Loading Section and Subject choices…
              </p>
            ) : null}

            {lookupState.status === "error" ? (
              <Alert variant="destructive" aria-live="assertive">
                <AlertTitle>
                  We could not load Section or Subject choices.
                </AlertTitle>
                <AlertDescription>
                  <p>Try again before submitting this Class.</p>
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
            operationalSections.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An operational Section is required.</AlertTitle>
                <AlertDescription>
                  Activate the Section&apos;s School Year and Grade Level, or
                  configure another operational Section before creating a
                  Class.
                </AlertDescription>
              </Alert>
            ) : null}

            {mode === "create" &&
            lookupState.status === "loaded" &&
            activeSubjects.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An active Subject is required.</AlertTitle>
                <AlertDescription>
                  Configure an active Subject before creating a Class.
                </AlertDescription>
              </Alert>
            ) : null}

            {operationalSectionBlocked ? (
              <Alert aria-live="polite">
                <AlertTitle>
                  {isIdentityChange
                    ? "Changing this Class relationship requires an operational Section."
                    : "This Section is not operational."}
                </AlertTitle>
                <AlertDescription>
                  Select a Section with an active School Year and Grade Level
                  before {isIdentityChange ? "changing" : "reactivating"} this
                  Class.
                </AlertDescription>
              </Alert>
            ) : null}

            {activeSubjectBlocked ? (
              <Alert aria-live="polite">
                <AlertTitle>
                  {isIdentityChange
                    ? "Changing this Class relationship requires an active Subject."
                    : "This Subject is inactive."}
                </AlertTitle>
                <AlertDescription>
                  Select an active Subject before{" "}
                  {isIdentityChange ? "changing" : "reactivating"} this Class.
                </AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="teaching-class-section">
                Section
                <RequiredMark />
              </Label>
              <Select
                id="teaching-class-section"
                value={values.section}
                required
                disabled={fieldsDisabled || sections.length === 0}
                aria-invalid={Boolean(fieldErrors.section)}
                aria-describedby={
                  fieldErrors.section ? "teaching-class-section-error" : undefined
                }
                onChange={(event) =>
                  updateSelection("section", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select Section</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name} — {section.grade_level.name} — {section.academic_year.name}
                    {!isOperationalSection(section)
                      ? " — Historical current value"
                      : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.section ? (
                <p
                  id="teaching-class-section-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.section}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="teaching-class-subject">
                Subject
                <RequiredMark />
              </Label>
              <Select
                id="teaching-class-subject"
                value={values.subject}
                required
                disabled={fieldsDisabled || subjects.length === 0}
                aria-invalid={Boolean(fieldErrors.subject)}
                aria-describedby={
                  fieldErrors.subject ? "teaching-class-subject-error" : undefined
                }
                onChange={(event) =>
                  updateSelection("subject", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3 focus-visible:border-sky-500 focus-visible:ring-sky-500/20"
              >
                <option value="">Select Subject</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                    {!subject.is_active ? " — Inactive current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.subject ? (
                <p
                  id="teaching-class-subject-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.subject}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="teaching-class-is-active"
                className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
              >
                <Checkbox
                  id="teaching-class-is-active"
                  checked={values.is_active}
                  disabled={fieldsDisabled}
                  aria-invalid={Boolean(fieldErrors.is_active)}
                  aria-describedby={
                    fieldErrors.is_active
                      ? "teaching-class-is-active-error"
                      : undefined
                  }
                  onCheckedChange={updateActive}
                  className="border-input focus-visible:border-sky-500 focus-visible:ring-sky-500/20 data-[checked]:border-sky-700 data-[checked]:bg-sky-700 dark:data-[checked]:border-sky-500 dark:data-[checked]:bg-sky-500"
                />
                Active
              </label>
              {fieldErrors.is_active ? (
                <p
                  id="teaching-class-is-active-error"
                  className="mt-1.5 text-sm text-destructive"
                >
                  {fieldErrors.is_active}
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
                submissionBlocked ||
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
                  ? "Create Class"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
