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
import { FrameworkFormDialog } from "@/components/academics/framework-form-dialog";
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
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  deleteFramework,
  loadCurriculumFrameworkList,
  previewFrameworkDeletion,
  updateCurriculumFramework,
} from "@/lib/academics/client";
import type { CurriculumFrameworkRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function statusChangeErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this curriculum program. Please try again.";
}

const PAGE_SIZE = 10;
type SortField = "name" | "code" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string }[] = [
  { field: "name", label: "Curriculum name" },
  { field: "code", label: "Code" },
  { field: "status", label: "Status" },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: CurriculumFrameworkRecord, b: CurriculumFrameworkRecord, field: SortField): number {
  switch (field) {
    case "name":
      return TEXT_ORDER.compare(a.name, b.name);
    case "code":
      return TEXT_ORDER.compare(a.code, b.code);
    case "status":
      return Number(b.is_active) - Number(a.is_active);
  }
}

export function FrameworksSection() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>("name:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] =
    useState<CurriculumFrameworkRecord | null>(null);
  const [statusRecord, setStatusRecord] =
    useState<CurriculumFrameworkRecord | null>(null);
  const [deletionRecord, setDeletionRecord] =
    useState<CurriculumFrameworkRecord | null>(null);

  const { state, reload } = useCurriculumList<CurriculumFrameworkRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadCurriculumFrameworkList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const filtered = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter(
      (framework) =>
        framework.code.toLowerCase().includes(term) ||
        framework.name.toLowerCase().includes(term),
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

  async function handleStatusConfirm(record: CurriculumFrameworkRecord) {
    const controller = new AbortController();
    try {
      const result = await updateCurriculumFramework(
        record.id,
        { is_active: !record.is_active },
        controller.signal,
      );
      if (result.ok) {
        reload();
        setSuccessMessage(
          `Curriculum program ${result.data.is_active ? "activated" : "deactivated"}.`,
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
    <section aria-labelledby="frameworks-heading" className="min-w-0 max-w-full space-y-4">
      <h2 id="frameworks-heading" className="sr-only">
        Curriculum Programs
      </h2>

      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add curriculum program
        </CurriculumPrimaryButton>
      </div>

      <CurriculumListToolbar
        idPrefix="frameworks"
        searchLabel="Search curriculum programs"
        searchPlaceholder="Search by code or name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? pageRows.length : null}
        resultNoun="curriculum program"
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor="frameworks-sort">Sort curriculum programs</Label>
          <Select id="frameworks-sort" className="mt-1.5" value={sort}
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
        <CurriculumListSkeleton label="Loading curriculum programs." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No curriculum programs found."
          description={
            state.data.length === 0
              ? "No curriculum programs have been configured yet."
              : "No curriculum programs match your search."
          }
        />
      ) : (
        <div role="region" aria-label="Curriculum Programs table" tabIndex={0}
          className="max-w-full overflow-x-auto rounded-2xl border border-sky-100 bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-sky-900/40">
          <table className="w-full min-w-[48rem] table-fixed text-left text-sm">
            <caption className="sr-only">Curriculum Programs. Ten records per page for the current filters. Use the column buttons or sort control to change ordering.</caption>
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
              {pageRows.map((framework) => (
                <tr key={framework.id} className="align-top">
                  <th scope="row" className="px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">{framework.name}
                    {framework.version ? <p className="mt-1 text-xs font-normal">Version {framework.version}</p> : null}
                    {framework.effective_from ? <p className="mt-1 text-xs font-normal text-muted-foreground">Effective from <time dateTime={framework.effective_from}>{framework.effective_from}</time></p> : null}
                  </th>
                  <td className="px-3 py-3 text-muted-foreground [overflow-wrap:anywhere]"><span className="font-mono">{framework.code}</span></td>
                  <td className="px-3 py-3"><CurriculumStatusBadge isActive={framework.is_active} /></td>
                  <td className="px-3 py-3">
                    <div
                      role="group"
                      aria-label={`Actions for ${framework.code} ${framework.name}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingRecord(framework)}
                        className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStatusRecord(framework)}
                        className={
                          framework.is_active
                            ? cn("min-h-10", AMBER_CAUTION_ACTION_COLORS)
                            : cn("min-h-10", EMERALD_POSITIVE_ACTION_COLORS)
                        }
                      >
                        {framework.is_active ? "Deactivate" : "Activate"}
                      </Button>
                      {!framework.is_active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${framework.code} — ${framework.name}`}
                          onClick={() => setDeletionRecord(framework)}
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
        <nav aria-label="Curriculum Programs pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
            {firstShown}–{lastShown} of {visible.length} matching curriculum programs; Page {currentPage} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}>Previous</Button>
            <Button type="button" variant="outline" size="sm" disabled={currentPage >= totalPages}
              onClick={() => setPage(currentPage + 1)}>Next</Button>
          </div>
        </nav>
      ) : null}

      <FrameworkFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => {
          reload();
          setSuccessMessage("Curriculum program created.");
        }}
      />

      {editingRecord ? (
        <FrameworkFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          framework={editingRecord}
          onSaved={() => {
            reload();
            setSuccessMessage("Curriculum program updated.");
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
          resourceLabel="curriculum program"
          recordName={`${statusRecord.code} — ${statusRecord.name}`}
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
          resourceLabel="curriculum program"
          recordName={`${deletionRecord.code} — ${deletionRecord.name}`}
          previewDeletion={(signal) =>
            previewFrameworkDeletion(deletionRecord.id, signal)
          }
          deleteRecord={(signal) => deleteFramework(deletionRecord.id, signal)}
          onDeleted={() => {
            setDeletionRecord(null);
            reload();
            setSuccessMessage("Curriculum program deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
