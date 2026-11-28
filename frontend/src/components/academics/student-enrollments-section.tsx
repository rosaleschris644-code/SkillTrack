"use client";

import { Pencil, Plus } from "lucide-react";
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
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { StudentEnrollmentFormDialog } from "@/components/academics/student-enrollment-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadSections, loadStudentEnrollments } from "@/lib/academics/client";
import type { SectionRecord, StudentEnrollmentRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

const DATE_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

const STATUS_LABELS = { UPCOMING: "Upcoming", CURRENT: "Current", ENDED: "Ended" } as const;

function formatDate(value: string): string {
  return DATE_FORMATTER.format(new Date(`${value}T00:00:00.000Z`));
}

function displayName(enrollment: StudentEnrollmentRecord): string {
  const { student } = enrollment;
  return [student.first_name, student.last_name].filter(Boolean).join(" ") || student.username;
}

function isHistoricalSection(section: SectionRecord): boolean {
  return !section.academic_year.is_active || !section.grade_level.is_active;
}

function sectionLabel(section: SectionRecord): string {
  return `${section.name} — ${section.grade_level.name} — ${section.academic_year.name}`;
}

function describeRosterError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "School setup is available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load the Student Roster. Please try again.";
}

function describeSectionLookupError(status: number): string {
  if (status === 503) return "Section choices are temporarily unavailable. Try again.";
  return "We could not load Section filter choices. Try again.";
}

const PAGE_SIZE = 10;
type SortField = "student" | "username" | "section" | "grade" | "year" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string; sortLabel: string; width: string; directions: readonly [string, string] }[] = [
  { field: "student", label: "Student", sortLabel: "Student", width: "w-[16%]", directions: ["A–Z","Z–A"] },
  { field: "username", label: "Username", sortLabel: "Username", width: "w-[12%]", directions: ["A–Z","Z–A"] },
  { field: "section", label: "Section", sortLabel: "Section", width: "w-[12%]", directions: ["A–Z","Z–A"] },
  { field: "grade", label: "Grade Level", sortLabel: "Grade Level", width: "w-[10%]", directions: ["low to high","high to low"] },
  { field: "year", label: "School Year", sortLabel: "School Year", width: "w-[12%]", directions: ["A–Z","Z–A"] },
  { field: "status", label: "Enrollment Status", sortLabel: "Enrollment Status", width: "w-[26%]", directions: ["A–Z","Z–A"] },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: StudentEnrollmentRecord, b: StudentEnrollmentRecord, field: SortField): number {
  switch (field) {
    case "student":
      return TEXT_ORDER.compare(displayName(a), displayName(b));
    case "username":
      return TEXT_ORDER.compare(a.student.username, b.student.username);
    case "section":
      return TEXT_ORDER.compare(a.section.name, b.section.name);
    case "grade":
      return a.section.grade_level.position - b.section.grade_level.position;
    case "year":
      return TEXT_ORDER.compare(a.section.academic_year.name, b.section.academic_year.name);
    case "status":
      return TEXT_ORDER.compare(STATUS_LABELS[a.status], STATUS_LABELS[b.status]);
  }
}

export function StudentEnrollmentsSection() {
  const [sort, setSort] = useState<SortValue>("student:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [sectionFilter, setSectionFilter] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingEnrollment, setEditingEnrollment] = useState<StudentEnrollmentRecord | null>(null);

  const { state, reload } = useCurriculumList<StudentEnrollmentRecord>(
    `student-enrollments:${sectionFilter}`,
    (signal) => loadStudentEnrollments(sectionFilter ? { sectionId: Number(sectionFilter) } : {}, signal),
    describeRosterError,
  );
  const { state: sectionState, reload: retrySections } = useCurriculumList<SectionRecord>(
    "student-enrollment-filter-sections",
    loadSections,
    describeSectionLookupError,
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
    content = <CurriculumListSkeleton label="Loading Student Roster." />;
  } else if (state.status === "error") {
    content = <CurriculumListErrorState message={state.message} onRetry={reload} />;
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title={sectionFilter ? "No enrollments found for this Section." : "No students enrolled yet."}
        description={sectionFilter ? "No enrollment records match the selected Section." : "Enroll the first Student to begin the roster."}
      />
    );
  } else {
    content = (
      <AdaptiveRecords label="Student Roster table" density="wide">
          <caption className="sr-only">Student Roster. Ten records per page for the current filters. Use the column buttons or sort control to change ordering.</caption>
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
            {pageRows.map((enrollment) => {
              const { section, student } = enrollment;
              const name = displayName(enrollment);
              return (
                <tr role="row" key={enrollment.id} className="align-top">
                  <th scope="row" role="rowheader" className="px-3 py-3 text-left font-normal [overflow-wrap:anywhere]">
                    <p className="font-semibold text-foreground">{name}</p>
                    {!student.is_active ? <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Inactive Student</Badge> : null}
                  </th>
                  <RecordField label="Username" className="[overflow-wrap:anywhere]">@{student.username}</RecordField>
                  <RecordField label="Section" className="[overflow-wrap:anywhere]">
                    <p>{section.name}</p>
                    {isHistoricalSection(section) ? <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Historical Section</Badge> : null}
                  </RecordField>
                  <RecordField label="Grade" className="[overflow-wrap:anywhere]">{section.grade_level.name}</RecordField>
                  <RecordField label="School year" className="[overflow-wrap:anywhere]">{section.academic_year.name}</RecordField>
                  <RecordField label="Enrollment" className="[overflow-wrap:anywhere]">
                    <Badge variant="secondary">{STATUS_LABELS[enrollment.status]}</Badge>
                    <dl className="mt-2 space-y-1 text-xs text-muted-foreground">
                      <div><dt className="font-medium text-foreground">Start date</dt><dd>{formatDate(enrollment.start_date)}</dd></div>
                      <div><dt className="font-medium text-foreground">End date</dt><dd>{enrollment.end_date ? formatDate(enrollment.end_date) : `Through School Year end (${formatDate(enrollment.effective_end_date)})`}</dd></div>
                    </dl>
                  </RecordField>
                  <RecordField span="full">
                    <div
                      role="group"
                      aria-label={`Actions for ${name}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <Button type="button" variant="outline" size="sm" aria-label={`Edit enrollment for ${name}`} onClick={() => setEditingEnrollment(enrollment)} className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}>
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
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
    <section aria-labelledby="student-roster-heading" className={cn("min-w-0 max-w-full p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}>
      {successMessage ? <MutationSuccessBanner message={successMessage} /> : null}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="student-roster-heading" className="text-xl font-semibold text-foreground sm:text-2xl">Student Roster</h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">Enroll Students into Sections while preserving transfer and enrollment history.</p>
        </div>
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Enroll student
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5 max-w-sm">
        <Label htmlFor="student-roster-section-filter">Section</Label>
        {sectionState.status === "error" ? (
          <div className="mt-1.5"><CurriculumListErrorState message={sectionState.message} onRetry={retrySections} /></div>
        ) : (
          <Select id="student-roster-section-filter" value={sectionFilter} disabled={sectionState.status === "loading"} onChange={(event) => { setSectionFilter(event.target.value); setPage(1); }} className="mt-1.5 h-10 rounded-xl px-3">
            <option value="">All Sections</option>
            {sectionState.status === "loaded" ? sectionState.data.map((section) => <option key={section.id} value={section.id}>{sectionLabel(section)}{isHistoricalSection(section) ? " — Historical" : ""}</option>) : null}
          </Select>
        )}
      </div>

      <div className="mt-4 min-w-0 max-w-full sm:max-w-xs">
        <Label htmlFor="student-enrollments-section-sort">Sort Student Roster</Label>
        <Select id="student-enrollments-section-sort" className="mt-1.5" value={sort}
          onChange={(event) => changeSort(event.target.value as SortValue)}>
          {SORT_COLUMNS.flatMap(({ field, sortLabel, directions }) => (["asc", "desc"] as const).map((direction, index) => (
            <option key={`${field}:${direction}`} value={`${field}:${direction}`}>{sortLabel}: {directions[index]}</option>
          )))}
        </Select>
      </div>

      <div className="mt-4 min-w-0 max-w-full">{content}</div>
      {state.status === "loaded" ? (
        <nav aria-label="Student Roster pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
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
        <StudentEnrollmentFormDialog mode="create" open onOpenChange={setCreateOpen} onSaved={() => { setCreateOpen(false); reload(); setSuccessMessage("Student enrolled successfully."); }} />
      ) : null}
      {editingEnrollment ? (
        <StudentEnrollmentFormDialog key={editingEnrollment.id} mode="edit" open enrollment={editingEnrollment} onOpenChange={(next) => { if (!next) setEditingEnrollment(null); }} onSaved={() => { setEditingEnrollment(null); reload(); setSuccessMessage("Enrollment updated successfully."); }} />
      ) : null}
    </section>
  );
}
