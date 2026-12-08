"use client";

import { LoaderCircle, UserPlus } from "lucide-react";
import { useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { StudentPickerRecord } from "@/lib/accounts/types";
import type { AssignStudentInput } from "@/lib/assessments/types";

const LOCAL_DATE_TIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

export function parseLocalDateTime(value: string): Date | null {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value);
  if (!match) return null;

  const [, year, month, day, hour, minute, second = "0"] = match;
  const parsed = new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
  );
  if (
    Number.isNaN(parsed.valueOf()) ||
    parsed.getFullYear() !== Number(year) ||
    parsed.getMonth() !== Number(month) - 1 ||
    parsed.getDate() !== Number(day) ||
    parsed.getHours() !== Number(hour) ||
    parsed.getMinutes() !== Number(minute) ||
    parsed.getSeconds() !== Number(second)
  ) {
    return null;
  }
  return parsed;
}

function studentOptionLabel(student: StudentPickerRecord): string {
  const fullName = [student.first_name.trim(), student.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName ? `${fullName} (${student.username})` : student.username;
}

export type StudentAssignmentSchedule = { availableFrom: string; dueAt: string; allowLate: boolean };

export const EMPTY_STUDENT_ASSIGNMENT_SCHEDULE: StudentAssignmentSchedule = {
  availableFrom: "",
  dueAt: "",
  allowLate: false,
};

interface AssignStudentFormProps {
  scheduleDraft?: { value: StudentAssignmentSchedule; onChange: (value: StudentAssignmentSchedule) => void };
  availableStudents: StudentPickerRecord[] | null;
  studentsLoading: boolean;
  studentsError: string | null;
  emptyMessage?: string;
  assignmentDisabled: boolean;
  disabledReason: string | null;
  controlsDisabled: boolean;
  isSubmitting: boolean;
  onAssign: (input: AssignStudentInput) => void;
}

export function AssignStudentForm({
  availableStudents,
  scheduleDraft,
  studentsLoading,
  studentsError,
  emptyMessage = "All active students are already assigned to this assessment.",
  assignmentDisabled,
  disabledReason,
  controlsDisabled,
  isSubmitting,
  onAssign,
}: AssignStudentFormProps) {
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [localSchedule, setLocalSchedule] = useState(EMPTY_STUDENT_ASSIGNMENT_SCHEDULE);
  const { availableFrom, dueAt, allowLate } = scheduleDraft?.value ?? localSchedule;
  const [availableFromError, setAvailableFromError] = useState<string | null>(
    null,
  );
  const [dueAtError, setDueAtError] = useState<string | null>(null);
  const draft = useRef({ selectedStudentId, schedule: { availableFrom, dueAt, allowLate } });

  function updateSchedule(change: Partial<StudentAssignmentSchedule>) {
    const next = { ...draft.current.schedule, ...change };
    draft.current.schedule = next;
    (scheduleDraft?.onChange ?? setLocalSchedule)(next);
  }
  const selectId = useId();
  const availableFromId = useId();
  const dueAtId = useId();
  const timezoneHelpId = useId();
  const availableFromErrorId = useId();
  const dueAtErrorId = useId();

  if (assignmentDisabled) {
    return (
      <section
        data-assign-form-disabled
        className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950 sm:p-6 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <h2 className="font-semibold">Assigning students is unavailable</h2>
        <p className="mt-2 text-sm leading-6">
          {disabledReason ??
            "This assessment is no longer available for new assignments."}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="assign-student-heading"
      className="min-w-0 rounded-xl border border-border bg-card p-4"
    >
      <h2 id="assign-student-heading" className="text-base font-semibold text-foreground">
        Assign a student
      </h2>

      {studentsError ? (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
        >
          {studentsError}
        </p>
      ) : studentsLoading ? (
        <p role="status" aria-live="polite" className="mt-4 text-sm text-muted-foreground">
          Loading active students...
        </p>
      ) : availableStudents === null || availableStudents.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-muted-foreground">
          {emptyMessage}
        </p>
      ) : (
        <form
          className="mt-4 grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const { selectedStudentId, schedule: { availableFrom, dueAt, allowLate } } = draft.current;
            const studentId = Number(selectedStudentId);
            if (controlsDisabled || assignmentDisabled || !availableStudents.some(({ id }) => id === studentId)) return;
            const parsedAvailableFrom = availableFrom
              ? parseLocalDateTime(availableFrom)
              : null;
            const parsedDueAt = dueAt ? parseLocalDateTime(dueAt) : null;

            const nextAvailableFromError =
              availableFrom && !parsedAvailableFrom
                ? "Enter a valid opening date and time."
                : null;
            let nextDueAtError =
              dueAt && !parsedDueAt
                ? "Enter a valid deadline date and time."
                : null;
            if (
              parsedAvailableFrom &&
              parsedDueAt &&
              parsedAvailableFrom.valueOf() >= parsedDueAt.valueOf()
            ) {
              nextDueAtError = "Deadline must be later than the opening time.";
            }
            setAvailableFromError(nextAvailableFromError);
            setDueAtError(nextDueAtError);

            if (
              !Number.isInteger(studentId) ||
              studentId < 1 ||
              nextAvailableFromError ||
              nextDueAtError
            ) {
              return;
            }

            onAssign({
              student_id: studentId,
              ...(allowLate ? { allow_late_submissions: true } : {}),
              ...(parsedAvailableFrom
                ? { available_from: parsedAvailableFrom.toISOString() }
                : {}),
              ...(parsedDueAt ? { due_at: parsedDueAt.toISOString() } : {}),
            });
          }}
        >
          <div className="min-w-0">
            <Label htmlFor={selectId}>Student</Label>
            <select
              id={selectId}
              required
              disabled={controlsDisabled}
              value={selectedStudentId}
              onChange={(event) => {
                draft.current.selectedStudentId = event.target.value;
                setSelectedStudentId(event.target.value);
              }}
              className="mt-2 h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30"
            >
              <option value="" disabled>
                Choose a student
              </option>
              {availableStudents.map((student) => (
                <option key={student.id} value={student.id}>
                  {studentOptionLabel(student)}
                </option>
              ))}
            </select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="accent-primary" checked={allowLate} disabled={controlsDisabled} onChange={(event) => {
            updateSchedule({ allowLate: event.target.checked });
          }} />Allow Late Submissions</label>
          <div>
            <p id={timezoneHelpId} className="text-sm text-muted-foreground">
              Schedule times use your current local timezone.
            </p>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <Label htmlFor={availableFromId}>Opens at (optional)</Label>
                <Input
                  id={availableFromId}
                  type="datetime-local"
                  step={60}
                  disabled={controlsDisabled}
                  value={availableFrom}
                  aria-invalid={availableFromError ? true : undefined}
                  aria-describedby={`${timezoneHelpId}${
                    availableFromError ? ` ${availableFromErrorId}` : ""
                  }`}
                  onChange={(event) => {
                    updateSchedule({ availableFrom: event.target.value });
                    setAvailableFromError(null);
                    setDueAtError(null);
                  }}
                  className="mt-2 h-11 w-full min-w-0 rounded-xl"
                />
                {availableFromError ? (
                  <p
                    id={availableFromErrorId}
                    role="alert"
                    className="mt-2 text-sm text-red-700 dark:text-red-300"
                  >
                    {availableFromError}
                  </p>
                ) : null}
              </div>
              <div className="min-w-0">
                <Label htmlFor={dueAtId}>Deadline (optional)</Label>
                <Input
                  id={dueAtId}
                  type="datetime-local"
                  step={60}
                  disabled={controlsDisabled}
                  value={dueAt}
                  aria-invalid={dueAtError ? true : undefined}
                  aria-describedby={`${timezoneHelpId}${
                    dueAtError ? ` ${dueAtErrorId}` : ""
                  }`}
                  onChange={(event) => {
                    updateSchedule({ dueAt: event.target.value });
                    setDueAtError(null);
                  }}
                  className="mt-2 h-11 w-full min-w-0 rounded-xl"
                />
                {dueAtError ? (
                  <p
                    id={dueAtErrorId}
                    role="alert"
                    className="mt-2 text-sm text-red-700 dark:text-red-300"
                  >
                    {dueAtError}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
          <Button
            type="submit"
            size="lg"
            disabled={controlsDisabled || !selectedStudentId}
            className="h-11 w-full sm:w-fit"
          >
            {isSubmitting ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <UserPlus aria-hidden="true" className="size-4" />
            )}
            {isSubmitting ? "Assigning..." : "Assign student"}
          </Button>
        </form>
      )}
    </section>
  );
}
