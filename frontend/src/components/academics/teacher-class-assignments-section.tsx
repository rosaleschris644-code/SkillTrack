"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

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
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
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

const PAGE_SIZE = 10;
type SortField = "teacher" | "subject" | "section" | "year" | "start";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string; sortLabel: string; width: string; directions: readonly [string, string] }[] = [
  { field: "teacher", label: "Teacher", sortLabel: "Teacher", width: "w-[18%]", directions: ["A–Z","Z–A"] },
  { field: "subject", label: "Class / Subject", sortLabel: "Class / Subject", width: "w-[15%]", directions: ["A–Z","Z–A"] },
  { field: "section", label: "Section", sortLabel: "Section", width: "w-[14%]", directions: ["A–Z","Z–A"] },
  { field: "year", label: "School Year", sortLabel: "School Year", width: "w-[12%]", directions: ["A–Z","Z–A"] },
  { field: "start", label: "Assignment details", sortLabel: "Assignment start date", width: "w-[28%]", directions: ["oldest first","newest first"] },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: TeacherClassAssignmentRecord, b: TeacherClassAssignmentRecord, field: SortField): number {
  switch (field) {
    case "teacher":
      return TEXT_ORDER.compare(displayName(a), displayName(b));
    case "subject":
      return TEXT_ORDER.compare(a.teaching_class.subject.name, b.teaching_class.subject.name);
    case "section":
      return TEXT_ORDER.compare(a.teaching_class.section.name, b.teaching_class.section.name);
    case "year":
      return TEXT_ORDER.compare(a.teaching_class.section.academic_year.name, b.teaching_class.section.academic_year.name);
    case "start":
      return a.start_date.localeCompare(b.start_date);
  }
}

export function TeacherClassAssignmentsSection() {
  const [sort, setSort] = useState<SortValue>("teacher:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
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

  // The endpoint returns the full matching array for the current server filters.
  const records = useMemo(() => {
    if (state.status !== "loaded") return [];
    return [...state.data].sort((a, b) =>
      compareRecords(a, b, sortField) * (sortDirection === "asc" ? 1 : -1) || a.id - b.id,
    );
  }, [state, sortField, sortDirection]);
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  // Preserve the page during loading; clamp only against authoritative loaded data.
  if (state.status === "loaded" && page !== currentPage) setPage(currentPage);
  const pageRows = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = records.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(currentPage * PAGE_SIZE, records.length);

  function changeSort(next: SortValue) {
    setSort(next);
    setPage(1);
  }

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
      <AdaptiveRecords label="Teacher Assignments table" density="wide">
          <caption className="sr-only">Teacher Assignments. Ten records per page for the current filters. Use the column buttons or sort control to change ordering.</caption>
          <thead role="rowgroup" className="op-table-head border-b border-border">
            <tr role="row">
              {SORT_COLUMNS.map(({ field, label, sortLabel, width }) => (
                <th key={field} scope="col" role="columnheader" className={cn("px-3 py-3 align-top", width)}
                  aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                  <button type="button" aria-label={"Sort by " + sortLabel}
                    className="flex min-h-9 w-full items-center justify-between gap-2 rounded-sm text-left font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-sky-500"
                    onClick={() => changeSort((field + ":" + (sortField === field && sortDirection === "asc" ? "desc" : "asc")) as SortValue)}>
                    {label}
                    <span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
              <th scope="col" role="columnheader" className="px-3 py-3 align-top">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-border">
            {pageRows.map((assignment) => {
              const teachingClass = assignment.teaching_class;
              const section = teachingClass.section;
              return (
                <tr role="row" key={assignment.id} className="align-top">
                  <th scope="row" role="rowheader" className="px-3 py-3 text-left font-normal [overflow-wrap:anywhere]">
                    <p className="font-semibold text-foreground">{displayName(assignment)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">@{assignment.teacher.username}</p>
                    {!assignment.teacher.is_active ? <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Inactive Teacher</Badge> : null}
                  </th>
                  <RecordField label="Class" className="[overflow-wrap:anywhere]">
                    <p>{teachingClass.subject.name}</p>
                    {isHistoricalClass(teachingClass) ? <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Historical Class</Badge> : null}
                  </RecordField>
                  <RecordField label="Grade / section" className="[overflow-wrap:anywhere]">
                    <p>{section.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground"><span className="sr-only">Grade Level: </span>{section.grade_level.name}</p>
                  </RecordField>
                  <RecordField label="School year" className="[overflow-wrap:anywhere]">{section.academic_year.name}</RecordField>
                  <RecordField label="Assignment" className="[overflow-wrap:anywhere]">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant="outline" className="max-w-full whitespace-normal">{ROLE_LABELS[assignment.role]}</Badge>
                      <Badge variant="secondary">{STATUS_LABELS[assignment.status]}</Badge>
                    </div>
                    <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                      <div><dt className="font-medium text-foreground">Start date</dt><dd>{formatDate(assignment.start_date)}</dd></div>
                      <div><dt className="font-medium text-foreground">End date</dt><dd>{assignment.end_date ? formatDate(assignment.end_date) : `Through School Year end (${formatDate(assignment.effective_end_date)})`}</dd></div>
                    </dl>
                  </RecordField>
                  <RecordField span="full">
                    <div
                      role="group"
                      aria-label={`Actions for ${displayName(assignment)}`}
                      className="flex flex-wrap items-center gap-2"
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
                  </RecordField>
                </tr>
              );
            })}
          </tbody>
      </AdaptiveRecords>
    );
  }

  return (
    <section
      aria-labelledby="teacher-assignments-heading"
      className={cn("min-w-0 max-w-full p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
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
            onChange={(event) => { setClassFilter(event.target.value); setPage(1); }}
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

      <div className="mt-4 min-w-0 max-w-full sm:max-w-xs">
        <Label htmlFor="teacher-class-assignments-section-sort">Sort Teacher Assignments</Label>
        <Select id="teacher-class-assignments-section-sort" className="mt-1.5" value={sort}
          onChange={(event) => changeSort(event.target.value as SortValue)}>
          {SORT_COLUMNS.flatMap(({ field, sortLabel, directions }) => (["asc", "desc"] as const).map((direction, index) => (
            <option key={`${field}:${direction}`} value={`${field}:${direction}`}>{sortLabel}: {directions[index]}</option>
          )))}
        </Select>
      </div>

      <div className="mt-4 min-w-0 max-w-full">{content}</div>
      {state.status === "loaded" ? (
        <nav aria-label="Teacher Assignments pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
            {firstShown}–{lastShown} of {records.length} matching records returned by the server; Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>
      ) : null}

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
