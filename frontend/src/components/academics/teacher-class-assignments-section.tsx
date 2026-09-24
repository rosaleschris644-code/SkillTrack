"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import {
  CURRICULUM_PANEL_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  MutationSuccessBanner,
  ROSE_DESTRUCTIVE_ACTION_COLORS,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { TeacherClassAssignmentFormDialog } from "@/components/academics/teacher-class-assignment-form-dialog";
import { TeacherClassAssignmentRemoveDialog } from "@/components/academics/teacher-class-assignment-remove-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  loadTeacherClassAssignments,
  loadTeachingClasses,
} from "@/lib/academics/client";
import type {
  TeacherClassAssignmentRecord,
  TeachingClassRecord,
} from "@/lib/academics/types";
import { cn } from "@/lib/utils";

const DATE_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const ROLE_LABELS = {
  PRIMARY: "Primary Teacher",
  CO_TEACHER: "Co-teacher",
} as const;

const STATUS_LABELS = {
  UPCOMING: "Upcoming",
  CURRENT: "Current",
  ENDED: "Ended",
} as const;

function formatDate(value: string): string {
  return DATE_FORMATTER.format(new Date(`${value}T00:00:00.000Z`));
}

function displayName(assignment: TeacherClassAssignmentRecord): string {
  const teacher = assignment.teacher;
  return (
    [teacher.first_name, teacher.last_name].filter(Boolean).join(" ") ||
    teacher.username
  );
}

function classLabel(teachingClass: TeachingClassRecord): string {
  return `${teachingClass.subject.name} — ${teachingClass.section.name} — ${teachingClass.section.grade_level.name}`;
}

function isHistoricalClass(teachingClass: TeachingClassRecord): boolean {
  return !(
    teachingClass.is_active &&
    teachingClass.subject.is_active &&
    teachingClass.section.academic_year.is_active &&
    teachingClass.section.grade_level.is_active
  );
}

function describeAssignmentListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load Teacher Assignments. Please try again.";
}

function describeClassLookupError(status: number): string {
  if (status === 503) {
    return "Class choices are temporarily unavailable. Try again.";
  }
  return "We could not load Class filter choices. Try again.";
}

export function TeacherClassAssignmentsSection() {
  const [classFilter, setClassFilter] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] =
    useState<TeacherClassAssignmentRecord | null>(null);
  const [removingAssignment, setRemovingAssignment] =
    useState<TeacherClassAssignmentRecord | null>(null);

  const { state, reload } = useCurriculumList<TeacherClassAssignmentRecord>(
    `teacher-class-assignments:${classFilter}`,
    (signal) =>
      loadTeacherClassAssignments(
        classFilter ? { teachingClassId: Number(classFilter) } : {},
        signal,
      ),
    describeAssignmentListError,
  );
  const { state: classState, reload: retryClasses } =
    useCurriculumList<TeachingClassRecord>(
      "teacher-assignment-filter-classes",
      loadTeachingClasses,
      describeClassLookupError,
    );

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading Teacher Assignments." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No Teacher Assignments found."
        description={
          classFilter
            ? "No assignments match the selected Class."
            : "Add the first Teacher Assignment to connect a Teacher with a Class."
        }
      />
    );
  } else {
    content = (
      <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
        {state.data.map((assignment) => {
          const teachingClass = assignment.teaching_class;
          const section = teachingClass.section;
          return (
            <li key={assignment.id}>
              <article className="flex flex-col gap-3 py-4 sm:py-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-foreground">
                          {displayName(assignment)}
                        </p>
                        <Badge variant="outline">
                          {ROLE_LABELS[assignment.role]}
                        </Badge>
                        <Badge variant="secondary">
                          {STATUS_LABELS[assignment.status]}
                        </Badge>
                        {!assignment.teacher.is_active ? (
                          <Badge variant="outline">Inactive Teacher</Badge>
                        ) : null}
                        {isHistoricalClass(teachingClass) ? (
                          <Badge variant="outline">Historical Class</Badge>
                        ) : null}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        @{assignment.teacher.username}
                      </p>
                    </div>
                    <div
                      role="group"
                      aria-label={`Actions for ${displayName(assignment)}`}
                      className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Edit assignment for ${displayName(assignment)}`}
                        onClick={() => setEditingAssignment(assignment)}
                        className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Remove assignment for ${displayName(assignment)}`}
                        onClick={() => setRemovingAssignment(assignment)}
                        className={cn("min-h-10", ROSE_DESTRUCTIVE_ACTION_COLORS)}
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        Remove
                      </Button>
                    </div>
                  </div>

                  <dl className="grid gap-x-5 gap-y-2 text-sm text-muted-foreground sm:grid-cols-2">
                    <div>
                      <dt className="font-medium text-foreground">
                        Subject / Class
                      </dt>
                      <dd>{teachingClass.subject.name}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">Section</dt>
                      <dd>{section.name}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">
                        Grade Level
                      </dt>
                      <dd>{section.grade_level.name}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">
                        School Year
                      </dt>
                      <dd>{section.academic_year.name}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">
                        Start date
                      </dt>
                      <dd>{formatDate(assignment.start_date)}</dd>
                    </div>
                    <div>
                      <dt className="font-medium text-foreground">End date</dt>
                      <dd>
                        {assignment.end_date
                          ? formatDate(assignment.end_date)
                          : `Through School Year end (${formatDate(assignment.effective_end_date)})`}
                      </dd>
                    </div>
                  </dl>
              </article>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section
      aria-labelledby="teacher-assignments-heading"
      className={cn("p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
    >
      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="teacher-assignments-heading"
            className="text-xl font-semibold text-foreground sm:text-2xl"
          >
            Teacher Assignments
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Connect Teachers with Classes and maintain accurate teaching
            responsibility dates.
          </p>
        </div>
        <CurriculumPrimaryButton
          type="button"
          onClick={() => setCreateOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add Assignment
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5 max-w-sm">
        <Label htmlFor="teacher-assignment-class-filter">Class</Label>
        {classState.status === "error" ? (
          <div className="mt-1.5">
            <CurriculumListErrorState
              message={classState.message}
              onRetry={retryClasses}
            />
          </div>
        ) : (
          <Select
            id="teacher-assignment-class-filter"
            value={classFilter}
            disabled={classState.status === "loading"}
            onChange={(event) => setClassFilter(event.target.value)}
            className="mt-1.5 h-10 rounded-xl px-3"
          >
            <option value="">All Classes</option>
            {classState.status === "loaded"
              ? classState.data.map((teachingClass) => (
                  <option key={teachingClass.id} value={teachingClass.id}>
                    {classLabel(teachingClass)}
                    {isHistoricalClass(teachingClass) ? " — Historical" : ""}
                  </option>
                ))
              : null}
          </Select>
        )}
      </div>

      <div className="mt-5">{content}</div>

      {createOpen ? (
        <TeacherClassAssignmentFormDialog
          mode="create"
          open
          onOpenChange={setCreateOpen}
          onSaved={(record) => {
            setCreateOpen(false);
            reload();
            setSuccessMessage(
              `Teacher Assignment for @${record.teacher.username} created.`,
            );
          }}
        />
      ) : null}

      {editingAssignment ? (
        <TeacherClassAssignmentFormDialog
          key={editingAssignment.id}
          mode="edit"
          open
          assignment={editingAssignment}
          onOpenChange={(next) => {
            if (!next) setEditingAssignment(null);
          }}
          onSaved={(record) => {
            setEditingAssignment(null);
            reload();
            setSuccessMessage(
              `Teacher Assignment for @${record.teacher.username} updated.`,
            );
          }}
        />
      ) : null}

      {removingAssignment ? (
        <TeacherClassAssignmentRemoveDialog
          key={removingAssignment.id}
          open
          assignment={removingAssignment}
          onOpenChange={(next) => {
            if (!next) setRemovingAssignment(null);
          }}
          onRemoved={() => {
            const username = removingAssignment.teacher.username;
            setRemovingAssignment(null);
            reload();
            setSuccessMessage(
              `Teacher Assignment for @${username} removed.`,
            );
          }}
        />
      ) : null}
    </section>
  );
}
