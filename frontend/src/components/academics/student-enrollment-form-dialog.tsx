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
import { loadAdminUsers } from "@/lib/accounts/client";
import type { AdminUserRecord } from "@/lib/accounts/types";
import {
  createStudentEnrollment,
  loadSections,
  updateStudentEnrollment,
} from "@/lib/academics/client";
import type {
  SectionRecord,
  StudentEnrollmentField,
  StudentEnrollmentPatchInput,
  StudentEnrollmentRecord,
  StudentEnrollmentStudentRecord,
} from "@/lib/academics/types";

interface FormValues {
  student: string;
  section: string;
  start_date: string;
  end_date: string;
}

interface StudentOption extends StudentEnrollmentStudentRecord {
  role?: "STUDENT";
}

type LookupState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "loaded"; students: AdminUserRecord[]; sections: SectionRecord[] };

interface StudentEnrollmentFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  enrollment?: StudentEnrollmentRecord;
  onSaved: (record: StudentEnrollmentRecord, mode: "create" | "edit") => void;
}

function initialValues(enrollment?: StudentEnrollmentRecord): FormValues {
  return {
    student: enrollment ? String(enrollment.student.id) : "",
    section: enrollment ? String(enrollment.section.id) : "",
    start_date: enrollment?.start_date ?? "",
    end_date: enrollment?.end_date ?? "",
  };
}

function parseSelectedId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isOperationalSection(section: SectionRecord): boolean {
  return section.academic_year.is_active && section.grade_level.is_active;
}

function selectableSections(
  records: SectionRecord[],
  enrollment?: StudentEnrollmentRecord,
): SectionRecord[] {
  const currentId = enrollment?.section.id;
  const eligible = records.filter(
    (record) => isOperationalSection(record) || record.id === currentId,
  );
  if (enrollment && !eligible.some((record) => record.id === currentId)) {
    eligible.push(enrollment.section);
  }
  return eligible;
}

function selectableStudents(
  records: AdminUserRecord[],
  enrollment?: StudentEnrollmentRecord,
): StudentOption[] {
  const currentId = enrollment?.student.id;
  const eligible: StudentOption[] = records
    .filter(
      (record): record is AdminUserRecord & { role: "STUDENT" } =>
        record.role === "STUDENT" &&
        (record.is_active || record.id === currentId),
    )
    .map(({ id, username, first_name, last_name, is_active, role }) => ({
      id,
      username,
      first_name,
      last_name,
      is_active,
      role,
    }));
  if (enrollment && !eligible.some((record) => record.id === currentId)) {
    eligible.push(enrollment.student);
  }
  return eligible;
}

function displayName(student: StudentEnrollmentStudentRecord): string {
  return (
    [student.first_name, student.last_name].filter(Boolean).join(" ") ||
    student.username
  );
}

function sectionLabel(section: SectionRecord): string {
  return `${section.name} — ${section.grade_level.name} — ${section.academic_year.name}`;
}

function buildEnrollmentPatch(
  enrollment: StudentEnrollmentRecord,
  values: FormValues,
): StudentEnrollmentPatchInput {
  const patch: StudentEnrollmentPatchInput = {};
  const studentId = parseSelectedId(values.student);
  const sectionId = parseSelectedId(values.section);
  if (studentId !== null && studentId !== enrollment.student.id) {
    patch.student = studentId;
  }
  if (sectionId !== null && sectionId !== enrollment.section.id) {
    patch.section = sectionId;
  }
  if (values.start_date !== enrollment.start_date) {
    patch.start_date = values.start_date;
  }
  const endDate = values.end_date || null;
  if (endDate !== enrollment.end_date) {
    patch.end_date = endDate;
  }
  return patch;
}

function mutationErrorMessage(status: number, mode: "create" | "edit") {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "School setup is available only to administrators.";
  if (status === 404) return "This enrollment is no longer available.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return mode === "create"
    ? "We could not enroll the student. Please try again."
    : "We could not save the enrollment. Please try again.";
}

export function StudentEnrollmentFormDialog({
  mode,
  open,
  onOpenChange,
  enrollment,
  onSaved,
}: StudentEnrollmentFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() => initialValues(enrollment));
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<StudentEnrollmentField, string>>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [lookupState, setLookupState] = useState<LookupState>({ status: "loading" });
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const mutationControllerRef = useRef<AbortController | null>(null);
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      loadAdminUsers({ role: "STUDENT", status: "active" }, controller.signal),
      loadSections(controller.signal),
    ])
      .then(([students, sections]) => {
        if (controller.signal.aborted) return;
        if (!students.ok || !sections.ok) {
          setLookupState({ status: "error" });
          return;
        }
        setLookupState({
          status: "loaded",
          students: students.data,
          sections: sections.data,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLookupState({ status: "error" });
      });
    return () => controller.abort();
  }, [lookupAttempt]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      mutationControllerRef.current?.abort();
    };
  }, []);

  const students =
    lookupState.status === "loaded"
      ? selectableStudents(lookupState.students, enrollment)
      : enrollment
        ? [enrollment.student]
        : [];
  const sections =
    lookupState.status === "loaded"
      ? selectableSections(lookupState.sections, enrollment)
      : enrollment
        ? [enrollment.section]
        : [];
  const activeStudents = students.filter((student) => student.is_active);
  const operationalSections = sections.filter(isOperationalSection);
  const patch = enrollment ? buildEnrollmentPatch(enrollment, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;
  const relationshipChanged = Boolean(
    patch?.student !== undefined || patch?.section !== undefined,
  );
  const lookupsUnavailable = lookupState.status !== "loaded";
  const configurationBlocked =
    mode === "create" &&
    lookupState.status === "loaded" &&
    (activeStudents.length === 0 || operationalSections.length === 0);
  const submissionBlocked =
    configurationBlocked ||
    (mode === "create" && lookupsUnavailable) ||
    (mode === "edit" && relationshipChanged && lookupsUnavailable);
  const relationshipFieldsDisabled = isPending || lookupsUnavailable;

  function updateValue(field: keyof FormValues, value: string) {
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

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || submissionBlocked) return;

    const errors: Partial<Record<StudentEnrollmentField, string>> = {};
    const studentId = parseSelectedId(values.student);
    const sectionId = parseSelectedId(values.section);
    if (studentId === null) errors.student = "Select a Student.";
    if (sectionId === null) errors.section = "Select a Section.";
    if (!values.start_date) errors.start_date = "Enter a Start date.";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }
    if (studentId === null || sectionId === null) return;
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
          ? await createStudentEnrollment(
              {
                student: studentId,
                section: sectionId,
                start_date: values.start_date,
                end_date: values.end_date || null,
              },
              controller.signal,
            )
          : await updateStudentEnrollment(
              (enrollment as StudentEnrollmentRecord).id,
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
      if (mountedRef.current) {
        setFormError(mutationErrorMessage(0, mode));
        focusSummary();
      }
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setIsPending(false);
    }
  }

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
          <DialogTitle>
            {mode === "create" ? "Enroll student" : "Edit enrollment"}
          </DialogTitle>
          <DialogDescription>
            Connect a Student with a Section while preserving enrollment dates.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          <DialogBody className="grid min-h-0 flex-1 gap-5">
            {formError ? (
              <Alert ref={summaryRef} variant="destructive" role="alert" aria-live="assertive" tabIndex={-1}>
                <AlertTitle>We could not submit the form.</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {lookupState.status === "loading" ? (
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                Loading Student and Section choices…
              </p>
            ) : null}

            {lookupState.status === "error" ? (
              <Alert variant="destructive" aria-live="assertive">
                <AlertTitle>We could not load Student or Section choices.</AlertTitle>
                <AlertDescription>
                  <p>Try again before creating or changing a relationship.</p>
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
            activeStudents.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An active Student is required.</AlertTitle>
                <AlertDescription>
                  Create or reactivate a Student account before enrolling it.
                </AlertDescription>
              </Alert>
            ) : null}

            {mode === "create" &&
            lookupState.status === "loaded" &&
            operationalSections.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An operational Section is required.</AlertTitle>
                <AlertDescription>
                  Use a Section whose School Year and Grade Level are active.
                </AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="student-enrollment-student">Student<RequiredMark /></Label>
              <Select
                id="student-enrollment-student"
                value={values.student}
                disabled={relationshipFieldsDisabled || students.length === 0}
                required
                aria-invalid={Boolean(fieldErrors.student)}
                aria-describedby={fieldErrors.student ? "student-enrollment-student-error" : undefined}
                onChange={(event) => updateValue("student", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                <option value="">Select Student</option>
                {students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {displayName(student)} — @{student.username}
                    {!student.is_active ? " — Inactive current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.student ? <p id="student-enrollment-student-error" className="mt-1.5 text-sm text-destructive">{fieldErrors.student}</p> : null}
            </div>

            <div>
              <Label htmlFor="student-enrollment-section">Section<RequiredMark /></Label>
              <Select
                id="student-enrollment-section"
                value={values.section}
                disabled={relationshipFieldsDisabled || sections.length === 0}
                required
                aria-invalid={Boolean(fieldErrors.section)}
                aria-describedby={fieldErrors.section ? "student-enrollment-section-error" : undefined}
                onChange={(event) => updateValue("section", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                <option value="">Select Section</option>
                {sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {sectionLabel(section)}
                    {!isOperationalSection(section) ? " — Historical current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.section ? <p id="student-enrollment-section-error" className="mt-1.5 text-sm text-destructive">{fieldErrors.section}</p> : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="student-enrollment-start-date">Start date<RequiredMark /></Label>
                <Input id="student-enrollment-start-date" type="date" value={values.start_date} disabled={isPending} required aria-invalid={Boolean(fieldErrors.start_date)} aria-describedby={fieldErrors.start_date ? "student-enrollment-start-date-error" : undefined} onChange={(event) => updateValue("start_date", event.target.value)} className="mt-1.5 h-10 rounded-xl" />
                {fieldErrors.start_date ? <p id="student-enrollment-start-date-error" className="mt-1.5 text-sm text-destructive">{fieldErrors.start_date}</p> : null}
              </div>
              <div>
                <Label htmlFor="student-enrollment-end-date">End date</Label>
                <Input id="student-enrollment-end-date" type="date" value={values.end_date} disabled={isPending} aria-invalid={Boolean(fieldErrors.end_date)} aria-describedby={fieldErrors.end_date ? "student-enrollment-end-date-error" : undefined} onChange={(event) => updateValue("end_date", event.target.value)} className="mt-1.5 h-10 rounded-xl" />
                {fieldErrors.end_date ? <p id="student-enrollment-end-date-error" className="mt-1.5 text-sm text-destructive">{fieldErrors.end_date}</p> : null}
              </div>
            </div>
          </DialogBody>

          <DialogFooter>
            <DialogClose render={<CurriculumSecondaryButton type="button" disabled={isPending} />}>
              Cancel
            </DialogClose>
            <CurriculumPrimaryButton type="submit" disabled={isPending || submissionBlocked || (mode === "edit" && !hasChanges)}>
              {isPending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : mode === "create" ? <Plus aria-hidden="true" className="size-4" /> : <Save aria-hidden="true" className="size-4" />}
              {isPending ? (mode === "create" ? "Enrolling…" : "Saving…") : mode === "create" ? "Enroll student" : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
