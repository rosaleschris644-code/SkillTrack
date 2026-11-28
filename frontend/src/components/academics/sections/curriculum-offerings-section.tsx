"use client";

import { Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import {
  formatCourseType,
  formatTrack,
} from "@/components/academics/course-metadata-labels";
import { CurriculumOfferingFormDialog } from "@/components/academics/curriculum-offering-form-dialog";
import { CurriculumDeletionConfirmDialog } from "@/components/academics/curriculum-deletion-confirm-dialog";
import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import { CurriculumStatusConfirmDialog } from "@/components/academics/curriculum-status-confirm-dialog";
import { CURRICULUM_PANEL_SURFACE } from "@/components/academics/curriculum-surfaces";
import {
  AMBER_CAUTION_ACTION_COLORS,
  CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
  ROSE_DESTRUCTIVE_ACTION_COLORS,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import {
  describeCurriculumListError,
  useCurriculumList,
} from "@/components/academics/use-curriculum-list";
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FilterDisclosure } from "@/components/ui/filter-disclosure";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  loadCurriculumFrameworkList,
  loadCurriculumSubjectList,
  loadGradeLevelList,
  loadSubjectList,
  previewCurriculumSubjectDeletion,
  deleteCurriculumSubject,
  updateCurriculumSubject,
} from "@/lib/academics/client";
import type { CurriculumSubjectRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function statusChangeErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this subject by grade. Please try again.";
}

function offeringLabel(offering: CurriculumSubjectRecord): string {
  return `${offering.framework.code} — ${offering.subject.name} (${offering.grade_level.name})`;
}

interface StructuredFilters {
  frameworkId: string;
  gradeLevelId: string;
  subjectId: string;
  courseType: string;
  track: string;
}

const EMPTY_FILTERS: StructuredFilters = {
  frameworkId: "",
  gradeLevelId: "",
  subjectId: "",
  courseType: "",
  track: "",
};

const PAGE_SIZE = 10;
type SortField = "subject" | "grade" | "curriculum" | "category" | "track" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string; width: string }[] = [
  { field: "subject", label: "Subject", width: "w-[18%]" },
  { field: "grade", label: "Grade Level", width: "w-[9%]" },
  { field: "curriculum", label: "Curriculum", width: "w-[18%]" },
  { field: "category", label: "Subject Category", width: "w-[14%]" },
  { field: "track", label: "Track / Strand or Specialization", width: "w-[15%]" },
  { field: "status", label: "Status", width: "w-[8%]" },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function categoryLabel(value: string | null): string {
  switch (value) {
    case null: return "Not specified";
    case "CORE": return "Core Subject";
    case "ACADEMIC_ELECTIVE": return "Academic Elective";
    case "TECH_PRO_ELECTIVE": return "Tech-Pro Elective";
    default: return formatCourseType(value);
  }
}

function trackLabel(value: string | null): string {
  return value === null ? "Not specified" : formatTrack(value);
}

function clusterLabel(value: string): string {
  return value.trim() === "" ? "Not specified" : value;
}

function compareOfferings(a: CurriculumSubjectRecord, b: CurriculumSubjectRecord, field: SortField): number {
  switch (field) {
    case "subject": return TEXT_ORDER.compare(a.subject.name, b.subject.name);
    case "grade": return a.grade_level.position - b.grade_level.position;
    case "curriculum": return TEXT_ORDER.compare(a.framework.code, b.framework.code) || TEXT_ORDER.compare(a.framework.name, b.framework.name);
    case "category": return TEXT_ORDER.compare(categoryLabel(a.course_type), categoryLabel(b.course_type));
    case "track": return TEXT_ORDER.compare(trackLabel(a.track), trackLabel(b.track)) || TEXT_ORDER.compare(clusterLabel(a.cluster), clusterLabel(b.cluster));
    case "status": return Number(b.is_active) - Number(a.is_active);
  }
}

export function CurriculumOfferingsSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [filters, setFilters] = useState<StructuredFilters>(EMPTY_FILTERS);
  const [sort, setSort] = useState<SortValue>("subject:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] =
    useState<CurriculumSubjectRecord | null>(null);
  const [statusRecord, setStatusRecord] =
    useState<CurriculumSubjectRecord | null>(null);
  const [deletionRecord, setDeletionRecord] =
    useState<CurriculumSubjectRecord | null>(null);

  const frameworkOptions = useCurriculumList(
    "framework-options",
    (signal) => loadCurriculumFrameworkList({ includeInactive: true }, signal),
    describeCurriculumListError,
  );
  const gradeLevelOptions = useCurriculumList(
    "grade-level-options",
    (signal) => loadGradeLevelList({ includeInactive: true }, signal),
    describeCurriculumListError,
  );
  const subjectOptions = useCurriculumList(
    "subject-options",
    (signal) => loadSubjectList({ includeInactive: true }, signal),
    describeCurriculumListError,
  );

  const reloadKey = JSON.stringify({ includeInactive, ...filters });
  const { state, reload } = useCurriculumList<CurriculumSubjectRecord>(
    reloadKey,
    (signal) =>
      loadCurriculumSubjectList(
        {
          includeInactive,
          framework: filters.frameworkId
            ? Number(filters.frameworkId)
            : undefined,
          gradeLevel: filters.gradeLevelId
            ? Number(filters.gradeLevelId)
            : undefined,
          subject: filters.subjectId ? Number(filters.subjectId) : undefined,
          courseType: filters.courseType || undefined,
          track: filters.track || undefined,
        },
        signal,
      ),
    describeCurriculumListError,
  );

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    const filtered = state.data.filter((offering) => {
      const haystack = [
        offering.framework.code,
        offering.framework.name,
        offering.grade_level.name,
        offering.subject.name,
        formatCourseType(offering.course_type),
        categoryLabel(offering.course_type),
        formatTrack(offering.track),
        trackLabel(offering.track),
        offering.cluster,
        clusterLabel(offering.cluster),
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
    return [...filtered].sort((a, b) =>
      compareOfferings(a, b, sortField) * (sortDirection === "asc" ? 1 : -1) || a.id - b.id,
    );
  }, [search, state, sortField, sortDirection]);

  const paginationKey = JSON.stringify([search, reloadKey, sort]);
  const [pageContext, setPageContext] = useState(paginationKey);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  // Reset on control changes, but retain (and clamp) the page on mutation reloads.
  if (pageContext !== paginationKey) {
    setPageContext(paginationKey);
    setPage(1);
  } else if (state.status === "loaded" && page !== currentPage) {
    setPage(currentPage);
  }
  const pageRows = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = visible.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(currentPage * PAGE_SIZE, visible.length);

  const hasActiveFilters =
    filters.frameworkId !== "" ||
    filters.gradeLevelId !== "" ||
    filters.subjectId !== "" ||
    filters.courseType !== "" ||
    filters.track !== "" ||
    search !== "";

  const activeSecondaryControls = Object.values(filters).filter(Boolean).length + Number(includeInactive) + Number(sort !== "subject:asc");

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    setSearch("");
  }

  async function handleStatusConfirm(record: CurriculumSubjectRecord) {
    const controller = new AbortController();
    try {
      const result = await updateCurriculumSubject(
        record.id,
        { is_active: !record.is_active },
        controller.signal,
      );
      if (result.ok) {
        reload();
        setSuccessMessage(
          `Subject by grade ${result.data.is_active ? "activated" : "deactivated"}.`,
        );
        return { ok: true, errorMessage: null };
      }
      return {
        ok: false,
        errorMessage:
          result.nonFieldError ?? statusChangeErrorMessage(result.status),
      };
    } catch {
      return { ok: false, errorMessage: statusChangeErrorMessage(0) };
    }
  }

  const courseTypeChoices =
    state.status === "loaded"
      ? Array.from(
          new Set(
            state.data
              .map((offering) => offering.course_type)
              .filter((value): value is string => value !== null),
          ),
        )
      : [];
  const trackChoices =
    state.status === "loaded"
      ? Array.from(
          new Set(
            state.data
              .map((offering) => offering.track)
              .filter((value): value is string => value !== null),
          ),
        )
      : [];

  return (
    <section aria-labelledby="curriculum-offerings-heading" className="min-w-0 max-w-full space-y-4">
      <h2 id="curriculum-offerings-heading" className="sr-only">
        Subjects by Grade
      </h2>

      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add subject by grade
        </CurriculumPrimaryButton>
      </div>

      <div className={cn("filter-scope", CURRICULUM_PANEL_SURFACE)}>
        <div className="space-y-3 p-3 sm:p-4">
          <div className="max-w-lg">
            <Label htmlFor="curriculum-offerings-search">
              Search subjects by grade
            </Label>
            <div className="relative mt-1.5">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                id="curriculum-offerings-search"
                type="search"
                value={search}
                placeholder="Search subject, grade, or curriculum…"
                onChange={(event) => setSearch(event.target.value)}
                className="pl-8"
              />
            </div>
          </div>
          <FilterDisclosure activeCount={activeSecondaryControls}>
            <div className="grid min-w-0 grid-cols-2 items-end gap-3 [&>*]:min-w-0 md:grid-cols-3 xl:grid-cols-4">
              <div>
                <Label htmlFor="curriculum-offerings-framework">Curriculum</Label>
                <Select
                  id="curriculum-offerings-framework"
                  className="mt-1.5"
                  value={filters.frameworkId}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      frameworkId: event.target.value,
                    }))
                  }
                >
                  <option value="">All</option>
                  {frameworkOptions.state.status === "loaded"
                    ? frameworkOptions.state.data.map((framework) => (
                        <option key={framework.id} value={framework.id}>
                          {framework.code} — {framework.name}
                        </option>
                      ))
                    : null}
                </Select>
              </div>

              <div>
                <Label htmlFor="curriculum-offerings-grade-level">
                  Grade level
                </Label>
                <Select
                  id="curriculum-offerings-grade-level"
                  className="mt-1.5"
                  value={filters.gradeLevelId}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      gradeLevelId: event.target.value,
                    }))
                  }
                >
                  <option value="">All grade levels</option>
                  {gradeLevelOptions.state.status === "loaded"
                    ? gradeLevelOptions.state.data.map((grade) => (
                        <option key={grade.id} value={grade.id}>
                          {grade.name}
                        </option>
                      ))
                    : null}
                </Select>
              </div>

              <div>
                <Label htmlFor="curriculum-offerings-subject">Subject</Label>
                <Select
                  id="curriculum-offerings-subject"
                  className="mt-1.5"
                  value={filters.subjectId}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      subjectId: event.target.value,
                    }))
                  }
                >
                  <option value="">All subjects</option>
                  {subjectOptions.state.status === "loaded"
                    ? subjectOptions.state.data.map((subject) => (
                        <option key={subject.id} value={subject.id}>
                          {subject.name}
                        </option>
                      ))
                    : null}
                </Select>
              </div>

              <div>
                <Label htmlFor="curriculum-offerings-course-type">
                  Subject Category
                </Label>
                <Select
                  id="curriculum-offerings-course-type"
                  className="mt-1.5"
                  value={filters.courseType}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      courseType: event.target.value,
                    }))
                  }
                >
                  <option value="">All subject categories</option>
                  {courseTypeChoices.map((value) => (
                    <option key={value} value={value}>
                      {categoryLabel(value)}
                    </option>
                  ))}
                </Select>
              </div>

              <div>
                <Label htmlFor="curriculum-offerings-track">Track</Label>
                <Select
                  id="curriculum-offerings-track"
                  className="mt-1.5"
                  value={filters.track}
                  onChange={(event) =>
                    setFilters((current) => ({
                      ...current,
                      track: event.target.value,
                    }))
                  }
                >
                  <option value="">All tracks</option>
                  {trackChoices.map((value) => (
                    <option key={value} value={value}>
                      {formatTrack(value)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="col-span-full sm:col-span-1">
                <Label htmlFor="curriculum-offerings-sort">Sort subjects by grade</Label>
                <Select id="curriculum-offerings-sort" value={sort} className="mt-1.5"
                  onChange={(event) => setSort(event.target.value as SortValue)}>
                  {SORT_COLUMNS.flatMap(({ field, label }) => (["asc", "desc"] as const).map((direction) => (
                    <option key={`${field}:${direction}`} value={`${field}:${direction}`}>
                      {label}: {field === "grade" ? (direction === "asc" ? "low to high" : "high to low")
                        : field === "status" ? (direction === "asc" ? "Active first" : "Inactive first")
                        : direction === "asc" ? "A–Z" : "Z–A"}
                    </option>
                  )))}
                </Select>
              </div>
            </div>
            <div className="op-actions mt-3 justify-between">
              <label
                htmlFor="curriculum-offerings-include-inactive"
                className="flex min-h-10 items-center gap-2 text-sm font-medium text-foreground select-none"
              >
                <Checkbox
                  id="curriculum-offerings-include-inactive"
                  checked={includeInactive}
                  onCheckedChange={setIncludeInactive}
                />
                Include inactive records
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!hasActiveFilters}
                onClick={resetFilters}
              >
                <RotateCcw aria-hidden="true" />
                Reset filters
              </Button>
            </div>
          </FilterDisclosure>

          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            {state.status === "loaded"
              ? `${visible.length} ${visible.length === 1 ? "subject by grade matches" : "subjects by grade match"} the current search and filters (${state.data.length} loaded); ${firstShown}–${lastShown} shown`
              : state.status === "error" ? "Subjects by grade unavailable." : "Loading…"}
          </p>
        </div>

        <div className={cn("border-t border-border", (state.status !== "loaded" || visible.length === 0) && "p-3 sm:p-4")}>
          {state.status === "loading" ? (
            <CurriculumListSkeleton label="Loading subjects by grade." />
          ) : state.status === "error" ? (
            <CurriculumListErrorState message={state.message} onRetry={reload} />
          ) : visible.length === 0 ? (
            <CurriculumListEmptyState
              title="No subjects by grade found."
              description={
                state.data.length === 0 && !hasActiveFilters
                  ? "No subjects by grade have been configured yet."
                  : "No subjects by grade match your search or filters."
              }
            />
          ) : (
            <AdaptiveRecords label="Subjects by Grade table" density="wide" embedded>
                <caption className="sr-only">Subjects by Grade. Ten subjects by grade per page. Use the column buttons or Sort subjects by grade control to change ordering.</caption>
                <thead role="rowgroup" className="op-table-head border-b border-border">
                  <tr role="row">
                    {SORT_COLUMNS.map(({ field, label, width }) => (
                      <th key={field} scope="col" role="columnheader" className={cn("px-3 py-3 align-top", width)}
                        aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                        <button type="button" aria-label={"Sort by " + label}
                          className="flex min-h-9 w-full items-center justify-between gap-2 rounded-sm text-left font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-sky-500"
                          onClick={() => setSort((field + ":" + (sortField === field && sortDirection === "asc" ? "desc" : "asc")) as SortValue)}>
                          {label}
                          <span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                        </button>
                      </th>
                    ))}
                    <th scope="col" role="columnheader" className="w-[18%] px-3 py-3 align-top">Actions</th>
                  </tr>
                </thead>
                <tbody role="rowgroup" className="divide-y divide-border">
                  {pageRows.map((offering) => (
                    <tr role="row" key={offering.id} className="align-top">
                      <th scope="row" role="rowheader" className="break-words px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">
                        {offering.subject.name}
                      </th>
                      <RecordField label="Grade" className="break-words  [overflow-wrap:anywhere]">{offering.grade_level.name}</RecordField>
                      <RecordField label="Curriculum" className="break-words  [overflow-wrap:anywhere]">
                        <span className="record-code">{offering.framework.code}</span> — {offering.framework.name}
                      </RecordField>
                      <RecordField label="Category" className="break-words  [overflow-wrap:anywhere]">{categoryLabel(offering.course_type)}</RecordField>
                      <RecordField label="Track / specialization" className="break-words  [overflow-wrap:anywhere]">
                        {offering.track !== null ? <span className="block">{trackLabel(offering.track)}</span> : null}
                        {offering.cluster.trim() !== "" ? (
                          <span className="mt-1 block whitespace-pre-wrap text-xs text-muted-foreground">
                            <span className="sr-only">Strand / Specialization: </span>{offering.cluster}
                          </span>
                        ) : offering.track === null ? <span>Not specified</span> : null}
                      </RecordField>
                      <RecordField label="Status"><CurriculumStatusBadge isActive={offering.is_active} /></RecordField>
                      <RecordField span="full">
                        <div className="op-actions [&_button]:min-h-9 [&_button]:pointer-coarse:min-h-11">
                          <Button type="button" variant="outline" size="sm"
                            aria-label={"Edit " + offeringLabel(offering)}
                            onClick={() => setEditingRecord(offering)}
                            className={SKY_SECONDARY_ACTION_COLORS}>
                            <Pencil aria-hidden="true" className="size-3.5" />
                            Edit
                          </Button>
                          <Button type="button" variant="outline" size="sm"
                            aria-label={(offering.is_active ? "Deactivate " : "Activate ") + offeringLabel(offering)}
                            onClick={() => setStatusRecord(offering)}
                            className={offering.is_active ? AMBER_CAUTION_ACTION_COLORS : EMERALD_POSITIVE_ACTION_COLORS}>
                            {offering.is_active ? "Deactivate" : "Activate"}
                          </Button>
                          {!offering.is_active ? (
                            <Button type="button" variant="outline" size="sm"
                              aria-label={"Delete " + offeringLabel(offering)}
                              onClick={() => setDeletionRecord(offering)}
                              className={ROSE_DESTRUCTIVE_ACTION_COLORS}>
                              <Trash2 aria-hidden="true" className="size-3.5" />
                              Delete
                            </Button>
                          ) : null}
                        </div>
                      </RecordField>
                    </tr>
                  ))}
                </tbody>
            </AdaptiveRecords>
          )}
        </div>

        {state.status === "loaded" ? (
          <nav aria-label="Subjects by Grade pages" className="op-pager text-sm tabular-nums">
            <p aria-live="polite" aria-atomic="true">Page {currentPage} of {totalPages}</p>
            <div className="op-actions">
              <Button type="button" variant="outline" className="min-h-10" disabled={currentPage <= 1}
                onClick={() => setPage(currentPage - 1)}>Previous</Button>
              <Button type="button" variant="outline" className="min-h-10" disabled={currentPage >= totalPages}
                onClick={() => setPage(currentPage + 1)}>Next</Button>
            </div>
          </nav>
        ) : null}
      </div>

      <CurriculumOfferingFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => {
          reload();
          setSuccessMessage("Subject by grade created.");
        }}
      />

      {editingRecord ? (
        <CurriculumOfferingFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          offering={editingRecord}
          onSaved={() => {
            reload();
            setSuccessMessage("Subject by grade updated.");
          }}
        />
      ) : null}

      {statusRecord ? (
        <CurriculumStatusConfirmDialog
          key={statusRecord.id}
          open={Boolean(statusRecord)}
          onOpenChange={(open) => {
            if (!open) setStatusRecord(null);
          }}
          resourceLabel="subject by grade"
          recordName={offeringLabel(statusRecord)}
          isCurrentlyActive={statusRecord.is_active}
          onConfirm={() => handleStatusConfirm(statusRecord)}
        />
      ) : null}

      {deletionRecord ? (
        <CurriculumDeletionConfirmDialog
          key={deletionRecord.id}
          open={Boolean(deletionRecord)}
          onOpenChange={(open) => {
            if (!open) setDeletionRecord(null);
          }}
          resourceLabel="subject by grade"
          recordName={offeringLabel(deletionRecord)}
          previewDeletion={(signal) =>
            previewCurriculumSubjectDeletion(deletionRecord.id, signal)
          }
          deleteRecord={(signal) =>
            deleteCurriculumSubject(deletionRecord.id, signal)
          }
          onDeleted={() => {
            setDeletionRecord(null);
            reload();
            setSuccessMessage("Subject by grade deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
