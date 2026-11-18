"use client";

import {
  CalendarClock,
  LoaderCircle,
  Lock,
  RotateCcw,
  UserX,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { TeacherAssignmentListItem } from "@/lib/assessments/types";
import type { AssignmentOverrides } from "@/lib/assessments/types";
import { AssignmentOverridesForm } from "./assignment-overrides-form";

function formatLocalDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function studentDisplayName(assignment: TeacherAssignmentListItem): string {
  const fullName = [
    assignment.student_first_name.trim(),
    assignment.student_last_name.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  return fullName || assignment.student_username;
}

function retakeStatusLabel(assignment: TeacherAssignmentListItem): string {
  if (assignment.current_attempt_status === "ACTIVE") {
    return "Retake in progress";
  }
  if (assignment.current_attempt_status === "EXPIRED") {
    return "Retake expired";
  }
  if (assignment.current_attempt_status === "CANCELLED") {
    return "Retake closed";
  }
  return "Retake ready";
}

function retakeStatusDescription(
  assignment: TeacherAssignmentListItem,
): string {
  if (assignment.current_attempt_status === "ACTIVE") {
    return "The retake is in progress.";
  }
  if (assignment.current_attempt_status === "EXPIRED") {
    return "The retake has expired.";
  }
  if (assignment.current_attempt_status === "CANCELLED") {
    return "The retake is no longer available.";
  }
  return "The retake is ready for the student.";
}

interface TeacherAssignmentListProps {
  onSaveOverrides?: (assignment: TeacherAssignmentListItem, value: AssignmentOverrides) => Promise<boolean>;
  assignments: TeacherAssignmentListItem[];
  pendingUnassignId: number | null;
  pendingRetakeId: number | null;
  retakeConfirmationId: number | null;
  controlsDisabled: boolean;
  assignmentAllowed: boolean;
  onUnassign: (assignment: TeacherAssignmentListItem) => void;
  onRequestRetake: (assignment: TeacherAssignmentListItem) => void;
  onConfirmRetake: (assignment: TeacherAssignmentListItem) => void;
  onCancelRetake: () => void;
}

export function TeacherAssignmentList({
  onSaveOverrides,
  assignments,
  pendingUnassignId,
  pendingRetakeId,
  retakeConfirmationId,
  controlsDisabled,
  assignmentAllowed,
  onUnassign,
  onRequestRetake,
  onConfirmRetake,
  onCancelRetake,
}: TeacherAssignmentListProps) {
  if (assignments.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
          <UserX aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
          No students assigned yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          {assignmentAllowed
            ? "Assign an active student below to give them access to this assessment."
            : "No students are currently assigned to this assessment."}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="assigned-students-heading">
      <div className="flex items-end justify-between gap-4">
        <h2
          id="assigned-students-heading"
          className="text-xl font-semibold text-foreground"
        >
          Assigned students
        </h2>
        <p className="text-sm text-muted-foreground">
          {assignments.length}{" "}
          {assignments.length === 1 ? "student" : "students"}
        </p>
      </div>
      <div className="mt-4 space-y-3">
        {assignments.map((assignment) => {
          const pending = pendingUnassignId === assignment.id;
          const retakePending = pendingRetakeId === assignment.id;
          const confirmingRetake = retakeConfirmationId === assignment.id;
          return (
            <Card
              key={assignment.id}
              className="gap-0 rounded-2xl border border-sky-100 bg-card py-0 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] ring-0 dark:border-sky-900/40 dark:shadow-none"
            >
              <CardContent className="p-5 sm:p-6">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {assignment.is_submitted ? (
                        <Badge
                          data-assignment-status="SUBMITTED"
                          variant="outline"
                          className="border-emerald-200 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200"
                        >
                          <Lock aria-hidden="true" className="size-3" />
                          Submitted - locked
                        </Badge>
                      ) : assignment.current_attempt_number === 2 ? (
                        <Badge
                          data-assignment-status={assignment.current_attempt_status}
                          variant="outline"
                          className="border-sky-200 bg-sky-50 font-semibold text-sky-800 dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-200"
                        >
                          <RotateCcw aria-hidden="true" className="size-3" />
                          {retakeStatusLabel(assignment)}
                        </Badge>
                      ) : (
                        <Badge
                          data-assignment-status="NOT_SUBMITTED"
                          variant="outline"
                          className="border-border bg-muted font-semibold text-muted-foreground"
                        >
                          Not submitted
                        </Badge>
                      )}
                    </div>
                    <h3 className="mt-2 break-words text-lg font-semibold tracking-tight text-foreground">
                      {studentDisplayName(assignment)}
                    </h3>
                    <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                      <CalendarClock aria-hidden="true" className="size-4" />
                      Assigned {formatLocalDateTime(assignment.assigned_at)}
                    </p>
                    {assignment.available_from || assignment.due_at ? (
                      <dl className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
                        {assignment.available_from ? (
                          <div className="min-w-0">
                            <dt className="font-medium text-foreground">Opens</dt>
                            <dd className="mt-0.5 break-words">
                              <time dateTime={assignment.available_from}>
                                {formatLocalDateTime(assignment.available_from)}
                              </time>
                            </dd>
                          </div>
                        ) : null}
                        {assignment.due_at ? (
                          <div className="min-w-0">
                            <dt className="font-medium text-foreground">
                              Deadline
                            </dt>
                            <dd className="mt-0.5 break-words">
                              <time dateTime={assignment.due_at}>
                                {formatLocalDateTime(assignment.due_at)}
                              </time>
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                    ) : null}
                  </div>
                  <div className="w-full shrink-0 sm:w-auto">
                    {assignment.can_grant_retake ? (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={controlsDisabled}
                        aria-label={`Grant retake to ${studentDisplayName(assignment)}`}
                        onClick={() => onRequestRetake(assignment)}
                        className="h-11 w-full rounded-xl border-sky-200 bg-white px-4 text-sky-800 hover:bg-sky-50 hover:text-sky-900 sm:w-auto dark:border-sky-900/50 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
                      >
                        <RotateCcw aria-hidden="true" className="size-4" />
                        Grant retake
                      </Button>
                    ) : assignment.has_submission_history ? (
                      <p className="text-sm text-muted-foreground">
                        {assignment.current_attempt_number === 2 &&
                        !assignment.is_submitted
                          ? retakeStatusDescription(assignment)
                          : "This assignment cannot be removed because the student has already submitted the assessment."}
                      </p>
                    ) : !assignmentAllowed ? (
                      <p className="text-sm text-muted-foreground">
                        This assignment is preserved while assignment management
                        is read-only.
                      </p>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        disabled={controlsDisabled}
                        aria-label={`Unassign ${studentDisplayName(assignment)}`}
                        onClick={() => onUnassign(assignment)}
                        className="h-11 w-full rounded-xl border-red-200 bg-white px-4 text-red-800 hover:bg-red-50 hover:text-red-900 sm:w-auto dark:border-red-900/50 dark:bg-card dark:text-red-300 dark:hover:bg-red-950/40 dark:hover:text-red-200"
                      >
                        {pending ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="size-4 animate-spin"
                          />
                        ) : (
                          <UserX aria-hidden="true" className="size-4" />
                        )}
                        {pending ? "Unassigning..." : "Unassign"}
                      </Button>
                    )}
                  </div>
                </div>
                {confirmingRetake ? (
                  <div
                    role="group"
                    aria-labelledby={`confirm-retake-${assignment.id}`}
                    className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
                  >
                    <h4
                      id={`confirm-retake-${assignment.id}`}
                      className="font-semibold"
                    >
                      Grant one final retake?
                    </h4>
                    <p className="mt-1 text-sm leading-6">
                      {studentDisplayName(assignment)} will receive Attempt 2.
                      This cannot be revoked.
                    </p>
                    <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={controlsDisabled}
                        onClick={onCancelRetake}
                        className="h-11 rounded-xl"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        disabled={controlsDisabled}
                        onClick={() => onConfirmRetake(assignment)}
                        className="h-11 rounded-xl bg-sky-700 text-white hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                      >
                        {retakePending ? (
                          <LoaderCircle
                            aria-hidden="true"
                            className="size-4 animate-spin"
                          />
                        ) : (
                          <RotateCcw aria-hidden="true" className="size-4" />
                        )}
                        {retakePending ? "Granting retake..." : "Confirm retake"}
                      </Button>
                    </div>
                  </div>
                ) : null}
                {onSaveOverrides ? <AssignmentOverridesForm
                  key={JSON.stringify(assignment.overrides)} value={assignment.overrides}
                  disabled={controlsDisabled || !assignmentAllowed}
                  onSave={(value) => onSaveOverrides(assignment, value)} /> : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
