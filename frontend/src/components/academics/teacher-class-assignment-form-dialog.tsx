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
  createTeacherClassAssignment,
  loadTeachingClasses,
  updateTeacherClassAssignment,
} from "@/lib/academics/client";
import type {
  TeacherClassAssignmentField,
  TeacherClassAssignmentPatchInput,
  TeacherClassAssignmentRecord,
  TeacherClassAssignmentRole,
  TeacherClassAssignmentTeacherRecord,
  TeachingClassRecord,
} from "@/lib/academics/types";

interface FormValues {
  teaching_class: string;
  teacher: string;
  role: TeacherClassAssignmentRole | "";
  start_date: string;
  end_date: string;
}

interface TeacherOption extends TeacherClassAssignmentTeacherRecord {
  role?: "TEACHER";
}

type LookupState =
  | { status: "loading" }
  | { status: "error" }
  | {
      status: "loaded";
      teachingClasses: TeachingClassRecord[];
      teachers: AdminUserRecord[];
    };

interface TeacherClassAssignmentFormDialogProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  assignment?: TeacherClassAssignmentRecord;
  onSaved: (
    record: TeacherClassAssignmentRecord,
    mode: "create" | "edit",
  ) => void;
}

function initialValues(
  assignment?: TeacherClassAssignmentRecord,
): FormValues {
  return {
    teaching_class: assignment ? String(assignment.teaching_class.id) : "",
    teacher: assignment ? String(assignment.teacher.id) : "",
    role: assignment?.role ?? "PRIMARY",
    start_date: assignment?.start_date ?? "",
    end_date: assignment?.end_date ?? "",
  };
}

function parseSelectedId(value: string): number | null {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function isOperationalClass(teachingClass: TeachingClassRecord): boolean {
  return (
    teachingClass.is_active &&
    teachingClass.subject.is_active &&
    teachingClass.section.academic_year.is_active &&
    teachingClass.section.grade_level.is_active
  );
}

function selectableClasses(
  records: TeachingClassRecord[],
  assignment?: TeacherClassAssignmentRecord,
): TeachingClassRecord[] {
  const currentId = assignment?.teaching_class.id;
  const eligible = records.filter(
    (record) => isOperationalClass(record) || record.id === currentId,
  );
  if (assignment && !eligible.some((record) => record.id === currentId)) {
    eligible.push(assignment.teaching_class);
  }
  return eligible;
}

function selectableTeachers(
  records: AdminUserRecord[],
  assignment?: TeacherClassAssignmentRecord,
): TeacherOption[] {
  const currentId = assignment?.teacher.id;
  const eligible: TeacherOption[] = records
    .filter(
      (record): record is AdminUserRecord & { role: "TEACHER" } =>
        record.role === "TEACHER" &&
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
  if (assignment && !eligible.some((record) => record.id === currentId)) {
    eligible.push(assignment.teacher);
  }
  return eligible;
}

function displayName(teacher: TeacherClassAssignmentTeacherRecord): string {
  const fullName = [teacher.first_name, teacher.last_name]
    .filter(Boolean)
    .join(" ");
  return fullName || teacher.username;
}

function classLabel(teachingClass: TeachingClassRecord): string {
  const { section, subject } = teachingClass;
  return `${subject.name} — ${section.name} — ${section.grade_level.name} — ${section.academic_year.name}`;
}

function buildAssignmentPatch(
  assignment: TeacherClassAssignmentRecord,
  values: FormValues,
): TeacherClassAssignmentPatchInput {
  const patch: TeacherClassAssignmentPatchInput = {};
  const teachingClassId = parseSelectedId(values.teaching_class);
  const teacherId = parseSelectedId(values.teacher);
  if (
    teachingClassId !== null &&
    teachingClassId !== assignment.teaching_class.id
  ) {
    patch.teaching_class = teachingClassId;
  }
  if (teacherId !== null && teacherId !== assignment.teacher.id) {
    patch.teacher = teacherId;
  }
  if (values.role && values.role !== assignment.role) {
    patch.role = values.role;
  }
  if (values.start_date !== assignment.start_date) {
    patch.start_date = values.start_date;
  }
  const endDate = values.end_date || null;
  if (endDate !== assignment.end_date) {
    patch.end_date = endDate;
  }
  return patch;
}

function mutationErrorMessage(status: number, mode: "create" | "edit") {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This teacher assignment is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return mode === "create"
    ? "We could not create the teacher assignment. Please try again."
    : "We could not save the teacher assignment. Please try again.";
}

export function TeacherClassAssignmentFormDialog({
  mode,
  open,
  onOpenChange,
  assignment,
  onSaved,
}: TeacherClassAssignmentFormDialogProps) {
  const [values, setValues] = useState<FormValues>(() =>
    initialValues(assignment),
  );
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<TeacherClassAssignmentField, string>>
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
    const controller = new AbortController();
    Promise.all([
      loadTeachingClasses(controller.signal),
      loadAdminUsers(
        { role: "TEACHER", status: "active" },
        controller.signal,
      ),
    ])
      .then(([teachingClasses, teachers]) => {
        if (controller.signal.aborted) return;
        if (!teachingClasses.ok || !teachers.ok) {
          setLookupState({ status: "error" });
          return;
        }
        setLookupState({
          status: "loaded",
          teachingClasses: teachingClasses.data,
          teachers: teachers.data,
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

  const teachingClasses =
    lookupState.status === "loaded"
      ? selectableClasses(lookupState.teachingClasses, assignment)
      : assignment
        ? [assignment.teaching_class]
        : [];
  const teachers =
    lookupState.status === "loaded"
      ? selectableTeachers(lookupState.teachers, assignment)
      : assignment
        ? [assignment.teacher]
        : [];
  const operationalClasses = teachingClasses.filter(isOperationalClass);
  const activeTeachers = teachers.filter((teacher) => teacher.is_active);
  const patch = assignment ? buildAssignmentPatch(assignment, values) : null;
  const hasChanges = mode === "create" || Object.keys(patch ?? {}).length > 0;
  const relationshipChanged = Boolean(
    patch?.teaching_class !== undefined || patch?.teacher !== undefined,
  );
  const lookupsUnavailable = lookupState.status !== "loaded";
  const configurationBlocked =
    mode === "create" &&
    lookupState.status === "loaded" &&
    (operationalClasses.length === 0 || activeTeachers.length === 0);
  const submissionBlocked =
    configurationBlocked ||
    (mode === "create" && lookupsUnavailable) ||
    (mode === "edit" && relationshipChanged && lookupsUnavailable);
  const relationshipFieldsDisabled = isPending || lookupsUnavailable;

  function clearFieldError(field: TeacherClassAssignmentField) {
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError(null);
  }

  function updateValue<Field extends keyof FormValues>(
    field: Field,
    value: FormValues[Field],
  ) {
    setValues((current) => ({ ...current, [field]: value }));
    clearFieldError(field as TeacherClassAssignmentField);
  }

  function focusSummary() {
    window.requestAnimationFrame(() => summaryRef.current?.focus());
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || submissionBlocked) return;

    const errors: Partial<Record<TeacherClassAssignmentField, string>> = {};
    const teachingClassId = parseSelectedId(values.teaching_class);
    const teacherId = parseSelectedId(values.teacher);
    if (teachingClassId === null) errors.teaching_class = "Select a Class.";
    if (teacherId === null) errors.teacher = "Select a Teacher.";
    if (!values.role) errors.role = "Select a Role.";
    if (!values.start_date) errors.start_date = "Enter a Start date.";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      focusSummary();
      return;
    }
    if (teachingClassId === null || teacherId === null || !values.role) return;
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
          ? await createTeacherClassAssignment(
              {
                teaching_class: teachingClassId,
                teacher: teacherId,
                role: values.role,
                start_date: values.start_date,
                end_date: values.end_date || null,
              },
              controller.signal,
            )
          : await updateTeacherClassAssignment(
              (assignment as TeacherClassAssignmentRecord).id,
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

  const title = mode === "create" ? "Add Assignment" : "Edit Assignment";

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
            Assign an active Teacher to an operational Class. Use Co-teacher
            for shared teaching responsibility.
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
              >
                <AlertTitle>We could not submit the form.</AlertTitle>
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            ) : null}

            {lookupState.status === "loading" ? (
              <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                Loading Class and Teacher choices…
              </p>
            ) : null}

            {lookupState.status === "error" ? (
              <Alert variant="destructive" aria-live="assertive">
                <AlertTitle>We could not load Class or Teacher choices.</AlertTitle>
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
            operationalClasses.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An operational Class is required.</AlertTitle>
                <AlertDescription>
                  Activate the Class and its Subject, School Year, and Grade
                  Level before creating an assignment.
                </AlertDescription>
              </Alert>
            ) : null}

            {mode === "create" &&
            lookupState.status === "loaded" &&
            activeTeachers.length === 0 ? (
              <Alert aria-live="polite">
                <AlertTitle>An active Teacher is required.</AlertTitle>
                <AlertDescription>
                  Create or reactivate a Teacher account before assigning it.
                </AlertDescription>
              </Alert>
            ) : null}

            <div>
              <Label htmlFor="teacher-assignment-class">
                Class
                <RequiredMark />
              </Label>
              <Select
                id="teacher-assignment-class"
                value={values.teaching_class}
                disabled={relationshipFieldsDisabled || teachingClasses.length === 0}
                required
                aria-invalid={Boolean(fieldErrors.teaching_class)}
                aria-describedby={
                  fieldErrors.teaching_class
                    ? "teacher-assignment-class-error"
                    : undefined
                }
                onChange={(event) =>
                  updateValue("teaching_class", event.target.value)
                }
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                <option value="">Select Class</option>
                {teachingClasses.map((teachingClass) => (
                  <option key={teachingClass.id} value={teachingClass.id}>
                    {classLabel(teachingClass)}
                    {!isOperationalClass(teachingClass)
                      ? " — Historical current value"
                      : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.teaching_class ? (
                <p id="teacher-assignment-class-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.teaching_class}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="teacher-assignment-teacher">
                Teacher
                <RequiredMark />
              </Label>
              <Select
                id="teacher-assignment-teacher"
                value={values.teacher}
                disabled={relationshipFieldsDisabled || teachers.length === 0}
                required
                aria-invalid={Boolean(fieldErrors.teacher)}
                aria-describedby={
                  fieldErrors.teacher
                    ? "teacher-assignment-teacher-error"
                    : undefined
                }
                onChange={(event) => updateValue("teacher", event.target.value)}
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                <option value="">Select Teacher</option>
                {teachers.map((teacher) => (
                  <option key={teacher.id} value={teacher.id}>
                    {displayName(teacher)} — @{teacher.username}
                    {!teacher.is_active ? " — Inactive current value" : ""}
                  </option>
                ))}
              </Select>
              {fieldErrors.teacher ? (
                <p id="teacher-assignment-teacher-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.teacher}
                </p>
              ) : null}
            </div>

            <div>
              <Label htmlFor="teacher-assignment-role">
                Role
                <RequiredMark />
              </Label>
              <Select
                id="teacher-assignment-role"
                value={values.role}
                disabled={isPending}
                required
                aria-invalid={Boolean(fieldErrors.role)}
                aria-describedby={
                  fieldErrors.role
                    ? "teacher-assignment-role-error"
                    : "teacher-assignment-role-help"
                }
                onChange={(event) => {
                  const role = event.target.value;
                  if (
                    role === "" ||
                    role === "PRIMARY" ||
                    role === "CO_TEACHER"
                  ) {
                    updateValue("role", role);
                  }
                }}
                className="mt-1.5 h-10 rounded-xl px-3"
              >
                <option value="">Select Role</option>
                <option value="PRIMARY">Primary Teacher</option>
                <option value="CO_TEACHER">Co-teacher</option>
              </Select>
              <p id="teacher-assignment-role-help" className="mt-1.5 text-xs text-muted-foreground">
                Co-teacher is for shared teaching and requires Primary Teacher
                coverage.
              </p>
              {fieldErrors.role ? (
                <p id="teacher-assignment-role-error" className="mt-1.5 text-sm text-destructive">
                  {fieldErrors.role}
                </p>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="teacher-assignment-start-date">
                  Start date
                  <RequiredMark />
                </Label>
                <Input
                  id="teacher-assignment-start-date"
                  type="date"
                  value={values.start_date}
                  disabled={isPending}
                  required
                  aria-invalid={Boolean(fieldErrors.start_date)}
                  aria-describedby={
                    fieldErrors.start_date
                      ? "teacher-assignment-start-date-error"
                      : undefined
                  }
                  onChange={(event) => updateValue("start_date", event.target.value)}
                  className="mt-1.5 h-10 rounded-xl"
                />
                {fieldErrors.start_date ? (
                  <p id="teacher-assignment-start-date-error" className="mt-1.5 text-sm text-destructive">
                    {fieldErrors.start_date}
                  </p>
                ) : null}
              </div>
              <div>
                <Label htmlFor="teacher-assignment-end-date">End date</Label>
                <Input
                  id="teacher-assignment-end-date"
                  type="date"
                  value={values.end_date}
                  disabled={isPending}
                  aria-invalid={Boolean(fieldErrors.end_date)}
                  aria-describedby={
                    fieldErrors.end_date
                      ? "teacher-assignment-end-date-error"
                      : undefined
                  }
                  onChange={(event) => updateValue("end_date", event.target.value)}
                  className="mt-1.5 h-10 rounded-xl"
                />
                {fieldErrors.end_date ? (
                  <p id="teacher-assignment-end-date-error" className="mt-1.5 text-sm text-destructive">
                    {fieldErrors.end_date}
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
                  ? "Create Assignment"
                  : "Save changes"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
