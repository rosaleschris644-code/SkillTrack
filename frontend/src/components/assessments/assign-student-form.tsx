"use client";

import { LoaderCircle, UserPlus } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import type { StudentPickerRecord } from "@/lib/accounts/types";

function studentOptionLabel(student: StudentPickerRecord): string {
  const fullName = [student.first_name.trim(), student.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName ? `${fullName} (${student.username})` : student.username;
}

interface AssignStudentFormProps {
  availableStudents: StudentPickerRecord[] | null;
  studentsLoading: boolean;
  studentsError: string | null;
  assignmentDisabled: boolean;
  disabledReason: string | null;
  controlsDisabled: boolean;
  isSubmitting: boolean;
  onAssign: (studentId: number) => void;
}

export function AssignStudentForm({
  availableStudents,
  studentsLoading,
  studentsError,
  assignmentDisabled,
  disabledReason,
  controlsDisabled,
  isSubmitting,
  onAssign,
}: AssignStudentFormProps) {
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const selectId = useId();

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
      className="rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-6 dark:border-sky-900/40 dark:shadow-none"
    >
      <h2 id="assign-student-heading" className="text-xl font-semibold text-foreground">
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
          All active students are already assigned to this assessment.
        </p>
      ) : (
        <form
          className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            const parsed = Number(selectedStudentId);
            if (Number.isInteger(parsed) && parsed >= 1) {
              onAssign(parsed);
            }
          }}
        >
          <div className="min-w-0 flex-1">
            <Label htmlFor={selectId}>Student</Label>
            <select
              id={selectId}
              required
              disabled={controlsDisabled}
              value={selectedStudentId}
              onChange={(event) => setSelectedStudentId(event.target.value)}
              className="mt-2 h-11 w-full rounded-xl border border-input bg-transparent px-3 text-sm text-foreground outline-none transition focus-visible:border-sky-500 focus-visible:ring-3 focus-visible:ring-sky-500/20 disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70 dark:bg-input/30"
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
          <Button
            type="submit"
            size="lg"
            disabled={controlsDisabled || !selectedStudentId}
            className="h-11 shrink-0 rounded-xl bg-sky-900 px-5 text-white hover:bg-sky-800 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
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
