"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { CurriculumDeletionConfirmDialog } from "@/components/academics/curriculum-deletion-confirm-dialog";
import { CurriculumListToolbar } from "@/components/academics/curriculum-list-toolbar";
import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumStatusBadge } from "@/components/academics/curriculum-status-badge";
import { CurriculumStatusConfirmDialog } from "@/components/academics/curriculum-status-confirm-dialog";
import {
  AMBER_CAUTION_ACTION_COLORS,
  CurriculumPrimaryButton,
  EMERALD_POSITIVE_ACTION_COLORS,
  MutationSuccessBanner,
  ROSE_DESTRUCTIVE_ACTION_COLORS,
  SKY_SECONDARY_ACTION_COLORS,
} from "@/components/academics/mutation-form-helpers";
import { SubjectFormDialog } from "@/components/academics/subject-form-dialog";
import {
  describeCurriculumListError,
  useCurriculumList,
} from "@/components/academics/use-curriculum-list";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  deleteSubject,
  loadSubjectList,
  previewSubjectDeletion,
  updateSubject,
} from "@/lib/academics/client";
import type { SubjectRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function statusChangeErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this subject. Please try again.";
}

const PAGE_SIZE = 10;
type SortField = "name" | "kind" | "parent" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string }[] = [
  { field: "name", label: "Subject" },
  { field: "kind", label: "Type" },
  { field: "parent", label: "Parent subject" },
  { field: "status", label: "Status" },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: SubjectRecord, b: SubjectRecord, field: SortField): number {
  switch (field) {
    case "name":
      return TEXT_ORDER.compare(a.name, b.name);
    case "kind":
      return TEXT_ORDER.compare(a.parent_subject === null ? "Root" : "Component", b.parent_subject === null ? "Root" : "Component");
    case "parent":
      return TEXT_ORDER.compare(a.parent_subject_name ?? "", b.parent_subject_name ?? "");
    case "status":
      return Number(b.is_active) - Number(a.is_active);
  }
}

export function SubjectsSection() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>("name:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SubjectRecord | null>(
    null,
  );
  const [statusRecord, setStatusRecord] = useState<SubjectRecord | null>(
    null,
  );
  const [deletionRecord, setDeletionRecord] = useState<SubjectRecord | null>(
    null,
  );

  const { state, reload } = useCurriculumList<SubjectRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadSubjectList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const filtered = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter(
      (subject) =>
        subject.name.toLowerCase().includes(term) ||
        (subject.parent_subject_name ?? "").toLowerCase().includes(term),
    );
  }, [search, state]);

  const visible = useMemo(() => [...filtered].sort((a, b) =>
    compareRecords(a, b, sortField) * (sortDirection === "asc" ? 1 : -1) || a.id - b.id,
  ), [filtered, sortField, sortDirection]);

  const paginationKey = JSON.stringify([search, includeInactive, sort]);
  const [pageContext, setPageContext] = useState(paginationKey);
  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  // Control changes reset the page; successful mutation reloads retain and clamp it.
  if (pageContext !== paginationKey) {
    setPageContext(paginationKey);
    setPage(1);
  } else if (state.status === "loaded" && page !== currentPage) {
    setPage(currentPage);
  }
  const pageRows = visible.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const firstShown = visible.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const lastShown = Math.min(currentPage * PAGE_SIZE, visible.length);

  async function handleStatusConfirm(record: SubjectRecord) {
    const controller = new AbortController();
    try {
      const result = await updateSubject(
        record.id,
        { is_active: !record.is_active },
        controller.signal,
      );
      if (result.ok) {
        reload();
        setSuccessMessage(
          `Subject ${result.data.is_active ? "activated" : "deactivated"}.`,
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

  return (
    <section aria-labelledby="subjects-heading" className="min-w-0 max-w-full space-y-4">
      <h2 id="subjects-heading" className="sr-only">
        Subjects
      </h2>

      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add subject
        </CurriculumPrimaryButton>
      </div>

      <CurriculumListToolbar
        idPrefix="subjects"
        searchLabel="Search subjects"
        searchPlaceholder="Search by subject or parent name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? pageRows.length : null}
        resultNoun="subject"
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor="subjects-sort">Sort subjects</Label>
          <Select id="subjects-sort" className="mt-1.5" value={sort}
            onChange={(event) => setSort(event.target.value as SortValue)}>
            {SORT_COLUMNS.flatMap(({ field, label }) => (["asc", "desc"] as const).map((direction) => (
              <option key={`${field}:${direction}`} value={`${field}:${direction}`}>
                {label}: {field === "status" ? (direction === "asc" ? "Active first" : "Inactive first")
                  : direction === "asc" ? "A–Z" : "Z–A"}
              </option>
            )))}
          </Select>
        </div>
        <Button type="button" variant="outline" size="sm" disabled={!search && !includeInactive}
          onClick={() => { setSearch(""); setIncludeInactive(false); }}>
          Reset filters
        </Button>
      </div>

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading subjects." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No subjects found."
          description={
            state.data.length === 0
              ? "No subjects have been configured yet."
              : "No subjects match your search."
          }
        />
      ) : (
        <div role="region" aria-label="Subjects table" tabIndex={0}
          className="max-w-full overflow-x-auto rounded-2xl border border-sky-100 bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-sky-900/40">
          <table className="w-full min-w-[48rem] table-fixed text-left text-sm">
            <caption className="sr-only">Subjects. Ten records per page for the current filters. Use the column buttons or sort control to change ordering.</caption>
            <thead className="border-b border-border bg-muted/60 text-xs text-muted-foreground">
              <tr>
                {SORT_COLUMNS.map(({ field, label }) => (
                  <th key={field} scope="col" className="px-3 py-3 align-top"
                    aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                    <button type="button" aria-label={"Sort by " + label}
                      className="flex min-h-9 w-full items-center justify-between gap-2 rounded-sm text-left font-semibold text-foreground focus-visible:outline-2 focus-visible:outline-sky-500"
                      onClick={() => setSort((field + ":" + (sortField === field && sortDirection === "asc" ? "desc" : "asc")) as SortValue)}>
                      {label}
                      <span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                    </button>
                  </th>
                ))}
                <th scope="col" className="w-[30%] px-3 py-3 text-left font-semibold text-foreground">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pageRows.map((subject) => (
                <tr key={subject.id} className="align-top">
                  <th scope="row" className="px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">{subject.name}</th>
                  <td className="px-3 py-3 text-muted-foreground [overflow-wrap:anywhere]"><Badge variant="outline">{subject.parent_subject === null ? "Root" : "Component"}</Badge></td>
                  <td className="px-3 py-3 text-muted-foreground [overflow-wrap:anywhere]">{subject.parent_subject_name ?? "None"}</td>
                  <td className="px-3 py-3"><CurriculumStatusBadge isActive={subject.is_active} /></td>
                  <td className="px-3 py-3">
                    <div
                      role="group"
                      aria-label={`Actions for ${subject.name}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingRecord(subject)}
                        className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStatusRecord(subject)}
                        className={
                          subject.is_active
                            ? cn("min-h-10", AMBER_CAUTION_ACTION_COLORS)
                            : cn("min-h-10", EMERALD_POSITIVE_ACTION_COLORS)
                        }
                      >
                        {subject.is_active ? "Deactivate" : "Activate"}
                      </Button>
                      {!subject.is_active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${subject.name}`}
                          onClick={() => setDeletionRecord(subject)}
                          className={cn(
                            "min-h-10",
                            ROSE_DESTRUCTIVE_ACTION_COLORS,
                          )}
                        >
                          <Trash2 aria-hidden="true" className="size-3.5" />
                          Delete
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.status === "loaded" ? (
        <nav aria-label="Subjects pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
            {firstShown}–{lastShown} of {visible.length} matching subjects; Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>
      ) : null}

      <SubjectFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => {
          reload();
          setSuccessMessage("Subject created.");
        }}
      />

      {editingRecord ? (
        <SubjectFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          subject={editingRecord}
          onSaved={() => {
            reload();
            setSuccessMessage("Subject updated.");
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
          resourceLabel="subject"
          recordName={statusRecord.name}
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
          resourceLabel="subject"
          recordName={deletionRecord.name}
          previewDeletion={(signal) =>
            previewSubjectDeletion(deletionRecord.id, signal)
          }
          deleteRecord={(signal) => deleteSubject(deletionRecord.id, signal)}
          onDeleted={() => {
            setDeletionRecord(null);
            reload();
            setSuccessMessage("Subject deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
