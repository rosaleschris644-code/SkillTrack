"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import { CurriculumDeletionConfirmDialog } from "@/components/academics/curriculum-deletion-confirm-dialog";
import {
  CurriculumListEmptyState,
  CurriculumListErrorState,
  CurriculumListSkeleton,
} from "@/components/academics/curriculum-list-states";
import { CurriculumListToolbar } from "@/components/academics/curriculum-list-toolbar";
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
import { SkillFormDialog } from "@/components/academics/skill-form-dialog";
import {
  describeCurriculumListError,
  useCurriculumList,
} from "@/components/academics/use-curriculum-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import {
  deleteSkill,
  loadCurriculumSubjectList,
  loadSkillConfigs,
  previewSkillDeletion,
  updateSkillConfig,
} from "@/lib/academics/client";
import type {
  CurriculumSubjectRecord,
  SkillConfigRecord,
} from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function offeringLabel(offering: CurriculumSubjectRecord): string {
  return `${offering.framework.code || offering.framework.name} — ${offering.grade_level.name} — ${offering.subject.name}`;
}

function statusChangeErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this skill. Please try again.";
}

const PAGE_SIZE = 10;
type SortField = "name" | "offerings" | "status";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_COLUMNS: { field: SortField; label: string }[] = [
  { field: "name", label: "Skill" },
  { field: "offerings", label: "Linked offerings" },
  { field: "status", label: "Status" },
];
const TEXT_ORDER = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

function compareRecords(a: SkillConfigRecord, b: SkillConfigRecord, field: SortField): number {
  switch (field) {
    case "name":
      return TEXT_ORDER.compare(a.name, b.name);
    case "offerings":
      return a.curriculum_subjects.length - b.curriculum_subjects.length;
    case "status":
      return Number(b.is_active) - Number(a.is_active);
  }
}

export function SkillsSection() {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortValue>("name:asc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const [page, setPage] = useState(1);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [offeringId, setOfferingId] = useState("");
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<SkillConfigRecord | null>(null);
  const [statusRecord, setStatusRecord] = useState<SkillConfigRecord | null>(null);
  const [deletionRecord, setDeletionRecord] = useState<SkillConfigRecord | null>(null);

  const filters = {
    includeInactive,
    ...(search ? { search } : {}),
    ...(offeringId ? { curriculumSubjectId: Number(offeringId) } : {}),
  };
  const { state, reload } = useCurriculumList<SkillConfigRecord>(
    JSON.stringify(filters),
    (signal) => loadSkillConfigs(filters, signal),
    describeCurriculumListError,
  );
  const offeringOptions = useCurriculumList<CurriculumSubjectRecord>(
    "all-offerings",
    (signal) => loadCurriculumSubjectList({ includeInactive: true }, signal),
    describeCurriculumListError,
  );

  // The API returns the full matching set for the current server filters.
  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    return [...state.data].sort((a, b) =>
      compareRecords(a, b, sortField) * (sortDirection === "asc" ? 1 : -1) || a.id - b.id,
    );
  }, [state, sortField, sortDirection]);

  const paginationKey = JSON.stringify([search, includeInactive, offeringId, sort]);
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

  async function handleStatusConfirm(record: SkillConfigRecord) {
    const controller = new AbortController();
    try {
      const result = await updateSkillConfig(
        record.id,
        { is_active: !record.is_active },
        controller.signal,
      );
      if (result.ok) {
        reload();
        setSuccessMessage(
          `Skill ${result.data.is_active ? "activated" : "deactivated"}.`,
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

  const hasFilters = Boolean(search || offeringId || includeInactive);

  return (
    <section aria-labelledby="skills-heading" className="min-w-0 max-w-full space-y-4">
      <h2 id="skills-heading" className="sr-only">
        Skills
      </h2>

      {successMessage ? <MutationSuccessBanner message={successMessage} /> : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add skill
        </CurriculumPrimaryButton>
      </div>

      <CurriculumListToolbar
        idPrefix="skills"
        searchLabel="Search skills"
        searchPlaceholder="Search by skill name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? pageRows.length : null}
        resultNoun="skill"
      >
        <div className="min-w-0 flex-1 sm:min-w-64">
          <Label htmlFor="skills-offering-filter">Curriculum Offering</Label>
          <Select
            id="skills-offering-filter"
            className="mt-1.5"
            value={offeringId}
            disabled={offeringOptions.state.status !== "loaded"}
            onChange={(event) => setOfferingId(event.target.value)}
          >
            <option value="">All curriculum offerings</option>
            {offeringOptions.state.status === "loaded"
              ? offeringOptions.state.data.map((offering) => (
                  <option key={offering.id} value={offering.id}>
                    {offeringLabel(offering)}
                    {offering.is_active ? "" : " — Inactive"}
                  </option>
                ))
              : null}
          </Select>
        </div>
      </CurriculumListToolbar>

      {offeringOptions.state.status === "error" ? (
        <Alert variant="destructive" aria-live="assertive">
          <AlertTitle>Curriculum Offering filters could not be loaded.</AlertTitle>
          <AlertDescription>
            <p>{offeringOptions.state.message}</p>
            <Button
              type="button"
              variant="outline"
              className="mt-1"
              onClick={offeringOptions.reload}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {hasFilters && state.status === "loaded" ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSearch("");
              setOfferingId("");
              setIncludeInactive(false);
            }}
          >
            Reset filters
          </Button>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Label htmlFor="skills-sort">Sort skills</Label>
          <Select id="skills-sort" className="mt-1.5" value={sort}
            onChange={(event) => setSort(event.target.value as SortValue)}>
            {SORT_COLUMNS.flatMap(({ field, label }) => (["asc", "desc"] as const).map((direction) => (
              <option key={`${field}:${direction}`} value={`${field}:${direction}`}>
                {label}: {field === "status" ? (direction === "asc" ? "Active first" : "Inactive first")
                  : field === "offerings" ? (direction === "asc" ? "low to high" : "high to low")
                  : direction === "asc" ? "A–Z" : "Z–A"}
              </option>
            )))}
          </Select>
        </div>
      </div>

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading skills." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : state.data.length === 0 ? (
        <CurriculumListEmptyState
          title="No skills found."
          description={
            hasFilters
              ? "No skills match your search or filters."
              : "No skills have been configured yet."
          }
        />
      ) : (
        <div role="region" aria-label="Skills table" tabIndex={0}
          className="max-w-full overflow-x-auto rounded-2xl border border-sky-100 bg-card focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-sky-900/40">
          <table className="w-full min-w-[48rem] table-fixed text-left text-sm">
            <caption className="sr-only">Skills. Ten records per page for the current filters. Use the column buttons or sort control to change ordering.</caption>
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
              {pageRows.map((skill) => (
                <tr key={skill.id} className="align-top">
                  <th scope="row" className="px-3 py-3 font-semibold text-foreground [overflow-wrap:anywhere]">{skill.name}</th>
                  <td className="px-3 py-3 text-muted-foreground [overflow-wrap:anywhere]">{skill.curriculum_subjects.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        No linked curriculum offerings.
                      </p>
                    ) : (
                      <ul
                        aria-label={`Curriculum Offerings linked to ${skill.name}`}
                        className="flex flex-wrap gap-2"
                      >
                        {skill.curriculum_subjects.map((offering) => (
                          <li key={offering.id}>
                            <Badge variant="outline" className="max-w-full whitespace-normal [overflow-wrap:anywhere]">
                              {offeringLabel(offering)}
                              {offering.is_active ? "" : " — Historical/inactive"}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}</td>
                  <td className="px-3 py-3"><CurriculumStatusBadge isActive={skill.is_active} /></td>
                  <td className="px-3 py-3">
                    <div
                      role="group"
                      aria-label={`Actions for ${skill.name}`}
                      className="flex flex-wrap items-center gap-2"
                    >
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setEditingRecord(skill)}
                        className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                      >
                        <Pencil aria-hidden="true" className="size-3.5" />
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setStatusRecord(skill)}
                        className={
                          skill.is_active
                            ? cn("min-h-10", AMBER_CAUTION_ACTION_COLORS)
                            : cn("min-h-10", EMERALD_POSITIVE_ACTION_COLORS)
                        }
                      >
                        {skill.is_active ? "Deactivate" : "Activate"}
                      </Button>
                      {!skill.is_active ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Delete ${skill.name}`}
                          onClick={() => setDeletionRecord(skill)}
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
        <nav aria-label="Skills pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p aria-live="polite" aria-atomic="true" className="text-muted-foreground">
            {firstShown}–{lastShown} of {visible.length} matching skills returned by the server; Page {currentPage} of {totalPages}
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
        <SkillFormDialog
          mode="create"
          open
          onOpenChange={setCreateOpen}
          onSaved={() => {
            reload();
            setSuccessMessage("Skill created.");
          }}
        />
      ) : null}

      {editingRecord ? (
        <SkillFormDialog
          key={editingRecord.id}
          mode="edit"
          open
          skill={editingRecord}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          onSaved={() => {
            reload();
            setSuccessMessage("Skill updated.");
          }}
        />
      ) : null}

      {statusRecord ? (
        <CurriculumStatusConfirmDialog
          key={statusRecord.id}
          open
          onOpenChange={(open) => {
            if (!open) setStatusRecord(null);
          }}
          resourceLabel="skill"
          recordName={statusRecord.name}
          isCurrentlyActive={statusRecord.is_active}
          onConfirm={() => handleStatusConfirm(statusRecord)}
        />
      ) : null}

      {deletionRecord ? (
        <CurriculumDeletionConfirmDialog
          key={deletionRecord.id}
          open
          onOpenChange={(open) => {
            if (!open) setDeletionRecord(null);
          }}
          resourceLabel="skill"
          recordName={deletionRecord.name}
          previewDeletion={(signal) => previewSkillDeletion(deletionRecord.id, signal)}
          deleteRecord={(signal) => deleteSkill(deletionRecord.id, signal)}
          onDeleted={() => {
            setDeletionRecord(null);
            reload();
            setSuccessMessage("Skill deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
