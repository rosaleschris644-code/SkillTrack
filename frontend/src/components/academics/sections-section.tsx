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
import { SectionFormDialog } from "@/components/academics/section-form-dialog";
import { useCurriculumList } from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadSections } from "@/lib/academics/client";
import type { SectionRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function describeSectionListError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load Sections. Please try again.";
}

const PAGE_SIZE = 10;
type SortField = "name" | "grade" | "year";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: {
  field: SortField;
  label: string;
  directions: readonly [string, string];
}[] = [
  { field: "name", label: "Section", directions: ["A–Z", "Z–A"] },
  { field: "grade", label: "Grade Level", directions: ["low to high", "high to low"] },
  { field: "year", label: "School Year", directions: ["A–Z", "Z–A"] },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: SectionRecord, b: SectionRecord, field: SortField): number {
  switch (field) {
    case "name":
      return TEXT_ORDER.compare(a.name, b.name);
    case "grade":
      return a.grade_level.position - b.grade_level.position;
    case "year":
      return TEXT_ORDER.compare(a.academic_year.name, b.academic_year.name);
  }
}

export function SectionsSection() {
  const [sort, setSort] = useState<SortValue>("name:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<SectionRecord | null>(
    null,
  );
  const { state, reload } = useCurriculumList<SectionRecord>(
    "sections",
    loadSections,
    describeSectionListError,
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
    content = <CurriculumListSkeleton label="Loading Sections." />;
  } else if (state.status === "error") {
    content = (
      <CurriculumListErrorState message={state.message} onRetry={reload} />
    );
  } else if (state.data.length === 0) {
    content = (
      <CurriculumListEmptyState
        title="No Sections yet."
        description="Add the first Section and connect it to a School Year and Grade Level."
      />
    );
  } else {
    content = (
      <AdaptiveRecords label="Sections table">
          <caption className="sr-only">Sections. Ten records per page. Use the column buttons or sort control to change ordering.</caption>
          <thead role="rowgroup" className="op-table-head border-b border-border">
            <tr role="row">
              {SORT_COLUMNS.map(({ field, label }) => (
                <th key={field} scope="col" role="columnheader" className="px-3 py-3 align-top"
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
              <th scope="col" role="columnheader" className="w-[24%] px-3 py-3 align-top">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-border">
            {pageRows.map((section) => (
              <tr role="row" key={section.id} className="align-top">
                <th scope="row" role="rowheader" className="px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">{section.name}</th>
                <RecordField label="Grade" className="[overflow-wrap:anywhere]">
                  <p>{section.grade_level.name}</p>
                  {!section.grade_level.is_active ? (
                    <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Inactive Grade Level</Badge>
                  ) : null}
                </RecordField>
                <RecordField label="School year" className="[overflow-wrap:anywhere]">
                  <p>{section.academic_year.name}</p>
                  {!section.academic_year.is_active ? (
                    <Badge variant="outline" className="mt-1 max-w-full whitespace-normal">Historical School Year</Badge>
                  ) : null}
                </RecordField>
                <RecordField span="full">
                  <div
                    role="group"
                    aria-label={`Actions for ${section.name}`}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label={`Edit ${section.name}`}
                      onClick={() => setEditingSection(section)}
                      className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                  </div>
                </RecordField>
              </tr>
            ))}
          </tbody>
      </AdaptiveRecords>
    );
  }

  return (
    <section
      aria-labelledby="sections-heading"
      className={cn("min-w-0 max-w-full p-5 sm:p-6", CURRICULUM_PANEL_SURFACE)}
    >
      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2
            id="sections-heading"
            className="text-xl font-semibold text-foreground sm:text-2xl"
          >
            Sections
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
            Organize learners by School Year and Grade Level without changing
            historical records.
          </p>
        </div>
        <CurriculumPrimaryButton
          type="button"
          onClick={() => setCreateOpen(true)}
        >
          <Plus aria-hidden="true" className="size-4" />
          Add Section
        </CurriculumPrimaryButton>
      </div>

      <div className="mt-5 min-w-0 max-w-full sm:max-w-xs">
        <Label htmlFor="sections-section-sort">Sort Sections</Label>
        <Select
          id="sections-section-sort"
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
        <nav aria-label="Sections pagination" className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
            {firstShown}–{lastShown} of {records.length} Sections; Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>
      ) : null}

      {createOpen ? (
        <SectionFormDialog
          mode="create"
          open
          onOpenChange={setCreateOpen}
          onSaved={(record) => {
            setCreateOpen(false);
            reload();
            setSuccessMessage(`Section "${record.name}" created.`);
          }}
        />
      ) : null}

      {editingSection ? (
        <SectionFormDialog
          key={editingSection.id}
          mode="edit"
          open
          section={editingSection}
          onOpenChange={(open) => {
            if (!open) setEditingSection(null);
          }}
          onSaved={(record) => {
            setEditingSection(null);
            reload();
            setSuccessMessage(`Section "${record.name}" updated.`);
          }}
        />
      ) : null}
    </section>
  );
}
