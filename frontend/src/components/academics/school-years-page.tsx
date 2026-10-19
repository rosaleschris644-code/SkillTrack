"use client";

import { Pencil, Plus } from "lucide-react";
import { useMemo, useState } from "react";

import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import {
  CURRICULUM_PANEL_SURFACE,
} from "@/components/academics/curriculum-surfaces";
import {
  CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { SchoolYearActivateDialog } from "@/components/academics/school-year-activate-dialog";
import { SchoolYearFormDialog } from "@/components/academics/school-year-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadAcademicYearList } from "@/lib/academics/client";
import type { AcademicYearRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

const SCHOOL_DATE_FORMATTER = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function describeSchoolYearListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load School Years. Please try again.";
}

function formatSchoolDate(value: string): string {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(parsed.valueOf())) return "Date unavailable";
  return SCHOOL_DATE_FORMATTER.format(parsed);
}

const PAGE_SIZE = 10;
type SortField = "name" | "starts_on" | "ends_on" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: {
  field: SortField;
  label: string;
  directions: readonly [string, string];
}[] = [
  { field: "name", label: "School Year", directions: ["A–Z", "Z–A"] },
  { field: "starts_on", label: "Start date", directions: ["oldest first", "newest first"] },
  { field: "ends_on", label: "End date", directions: ["oldest first", "newest first"] },
  { field: "status", label: "Status", directions: ["Active first", "Inactive first"] },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: AcademicYearRecord, b: AcademicYearRecord, field: SortField): number {
  switch (field) {
    case "name":
      return TEXT_ORDER.compare(a.name, b.name);
    case "starts_on":
      return a.starts_on.localeCompare(b.starts_on);
    case "ends_on":
      return a.ends_on.localeCompare(b.ends_on);
    case "status":
      return Number(b.is_active) - Number(a.is_active);
  }
}

export function SchoolYearsPage() {
  const [sort, setSort] = useState<SortValue>("starts_on:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<AcademicYearRecord | null>(
    null,
  );
  const [activationRecord, setActivationRecord] =
    useState<AcademicYearRecord | null>(null);

  const { state, reload } = useCurriculumList<AcademicYearRecord>(
    "school-years",
    loadAcademicYearList,
    describeSchoolYearListError,
  );

  // Both list endpoints return a complete array, not a server-paginated page.
  const records = useMemo(() => {
    if (state.status !== "loaded") return [];
    return [...state.data].sort((a, b) =>
      compareRecords(a, b, sortField) * (sortDirection === "asc" ? 1 : -1) || a.id - b.id,
    );
  }, [state, sortField, sortDirection]);
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  // Do not clamp against an empty loading state during mutation refreshes.
  if (state.status === "loaded" && page !== currentPage) {
    setPage(currentPage);
  }
  const pageRows = records.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = records.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(currentPage * PAGE_SIZE, records.length);

  function changeSort(next: SortValue) {
    setSort(next);
    setPage(1);
  }

  let content: React.ReactNode;
  if (state.status === "loading") {
    content = <CurriculumListSkeleton label="Loading School Years." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No School Years yet."
        description="Add the first School Year to define its name and dates. It will remain inactive until you activate it."
      />
    );
  } else {
    content = (
      <div
        role="region"
        aria-label="School Years table"
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-2xl border border-sky-100 bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-sky-900/40"
      >
        <table className="w-full min-w-[56rem] table-fixed text-left text-sm">
          <caption className="sr-only">School Years. Ten records per page. Use the column buttons or sort control to change ordering.</caption>
          <thead className="border-b border-border bg-muted/60 text-xs text-muted-foreground">
            <tr>
              {SORT_COLUMNS.map(({ field, label }) => (
                <th key={field} scope="col" className="px-3 py-3 align-top"
                  aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                  <button
                    type="button"
                    aria-label={"Sort by " + label}
                    className="flex min-h-9 w-full items-center justify-between gap-2 rounded-sm text-left font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-sky-500"
                    onClick={() => changeSort((field + ":" + (sortField === field && sortDirection === "asc" ? "desc" : "asc")) as SortValue)}
                  >
                    {label}
                    <span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
              <th scope="col" className="w-[24%] px-3 py-3 align-top">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {pageRows.map((academicYear) => (
              <tr key={academicYear.id} className={cn("align-top", academicYear.is_active && "bg-emerald-50/40 dark:bg-emerald-950/10")}>
                <th scope="row" className="px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">{academicYear.name}</th>
                <td className="px-3 py-3 text-muted-foreground">
                  <time dateTime={academicYear.starts_on}>{formatSchoolDate(academicYear.starts_on)}</time>
                </td>
                <td className="px-3 py-3 text-muted-foreground">
                  <time dateTime={academicYear.ends_on}>{formatSchoolDate(academicYear.ends_on)}</time>
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <CurriculumStatusBadge isActive={academicYear.is_active} />
                    {academicYear.is_active ? (
                      <Badge className="max-w-full whitespace-normal bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200">
                        Current School Year
                      </Badge>
                    ) : null}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div
                    role="group"
                    aria-label={`Actions for ${academicYear.name}`}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${academicYear.name}`}
                      onClick={() => setEditingRecord(academicYear)}
                      className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                    {!academicYear.is_active ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Activate ${academicYear.name}`}
                        onClick={() => setActivationRecord(academicYear)}
                        className={cn(
                          "min-h-10",
                          EMERALD_POSITIVE_ACTION_COLORS,
                        )}
                      >
                        Activate
                      </Button>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div data-school-years-panel className="min-w-0 max-w-full">
      <section
        aria-labelledby="school-years-heading"
        className={cn("min-w-0 max-w-full p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
      >
        {successMessage ? (
          <MutationSuccessBanner message={successMessage} />
        ) : null}

        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2
              id="school-years-heading"
              className="text-xl font-semibold text-foreground sm:text-2xl"
            >
              School Years
            </h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Define each School Year&apos;s dates, then explicitly activate the
              one that should be current.
            </p>
          </div>
          <CurriculumPrimaryButton
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            <Plus aria-hidden="true" className="size-4" />
            Add School Year
          </CurriculumPrimaryButton>
        </div>

        <div className="mt-5 min-w-0 max-w-full sm:max-w-xs">
          <Label htmlFor="school-years-page-sort">Sort School Years</Label>
          <Select
            id="school-years-page-sort"
            className="mt-1.5"
            value={sort}
            onChange={(event) => changeSort(event.target.value as SortValue)}
          >
            {SORT_COLUMNS.flatMap(({ field, label, directions }) =>
              (["asc", "desc"] as const).map((direction, index) => (
                <option key={`${field}:${direction}`} value={`${field}:${direction}`}>
                  {label}: {directions[index]}
                </option>
              )),
            )}
          </Select>
        </div>
        <div className="mt-4 min-w-0 max-w-full">{content}</div>
        {state.status === "loaded" ? (
          <nav aria-label="School Years pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
              {firstShown}–{lastShown} of {records.length} School Years; Page {currentPage} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}>Previous</Button>
              <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}>Next</Button>
            </div>
          </nav>
        ) : null}
      </section>

      <SchoolYearFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(record) => {
          reload();
          setSuccessMessage(
            `School Year "${record.name}" created. Activate it when it should become current.`,
          );
        }}
      />

      {editingRecord ? (
        <SchoolYearFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          academicYear={editingRecord}
          onSaved={(record) => {
            setEditingRecord(null);
            reload();
            setSuccessMessage(`School Year "${record.name}" updated.`);
          }}
        />
      ) : null}

      {activationRecord ? (
        <SchoolYearActivateDialog
          key={activationRecord.id}
          open={Boolean(activationRecord)}
          onOpenChange={(open) => {
            if (!open) setActivationRecord(null);
          }}
          academicYear={activationRecord}
          onActivated={(record) => {
            setActivationRecord(null);
            reload();
            setSuccessMessage(
              `School Year "${record.name}" is now current.`,
            );
          }}
        />
      ) : null}
    </div>
  );
}
