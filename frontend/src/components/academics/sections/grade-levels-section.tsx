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
import { GradeLevelFormDialog } from "@/components/academics/grade-level-form-dialog";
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
import {
  deleteGradeLevel,
  loadGradeLevelList,
  previewGradeLevelDeletion,
  updateGradeLevel,
} from "@/lib/academics/client";
import type { GradeLevelRecord } from "@/lib/academics/types";
import { cn } from "@/lib/utils";

function statusChangeErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Curriculum configuration is available only to administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this grade level. Please try again.";
}

export function GradeLevelsSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<GradeLevelRecord | null>(
    null,
  );
  const [statusRecord, setStatusRecord] = useState<GradeLevelRecord | null>(
    null,
  );
  const [deletionRecord, setDeletionRecord] = useState<GradeLevelRecord | null>(
    null,
  );

  const { state, reload } = useCurriculumList<GradeLevelRecord>(
    includeInactive ? "with-inactive" : "active-only",
    (signal) => loadGradeLevelList({ includeInactive }, signal),
    describeCurriculumListError,
  );

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter((grade) =>
      grade.name.toLowerCase().includes(term),
    );
  }, [search, state]);

  async function handleStatusConfirm(record: GradeLevelRecord) {
    const controller = new AbortController();
    try {
      const result = await updateGradeLevel(
        record.id,
        { is_active: !record.is_active },
        controller.signal,
      );
      if (result.ok) {
        reload();
        setSuccessMessage(
          `Grade level ${result.data.is_active ? "activated" : "deactivated"}.`,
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
    <section aria-labelledby="grade-levels-heading" className="space-y-4">
      <h2 id="grade-levels-heading" className="sr-only">
        Grade levels
      </h2>

      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add grade level
        </CurriculumPrimaryButton>
      </div>

      <CurriculumListToolbar
        idPrefix="grade-levels"
        searchLabel="Search grade levels"
        searchPlaceholder="Search by name…"
        searchValue={search}
        onSearchChange={setSearch}
        includeInactive={includeInactive}
        onIncludeInactiveChange={setIncludeInactive}
        resultCount={state.status === "loaded" ? visible.length : null}
        resultNoun="grade level"
      />

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading grade levels." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No grade levels found."
          description={
            state.data.length === 0
              ? "No grade levels have been configured yet."
              : "No grade levels match your search."
          }
        />
      ) : (
        <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
          {visible.map((grade) => (
            <li key={grade.id}>
              <article className="py-4 sm:py-5">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-foreground">
                      {grade.name}
                    </p>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Position {grade.position}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label={`Actions for ${grade.name}`}
                    className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                  >
                    <CurriculumStatusBadge isActive={grade.is_active} />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRecord(grade)}
                      className={cn("min-h-10", SKY_SECONDARY_ACTION_COLORS)}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStatusRecord(grade)}
                      className={
                        grade.is_active
                          ? cn("min-h-10", AMBER_CAUTION_ACTION_COLORS)
                          : cn("min-h-10", EMERALD_POSITIVE_ACTION_COLORS)
                      }
                    >
                      {grade.is_active ? "Deactivate" : "Activate"}
                    </Button>
                    {!grade.is_active ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${grade.name}`}
                        onClick={() => setDeletionRecord(grade)}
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
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}

      <GradeLevelFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => {
          reload();
          setSuccessMessage("Grade level created.");
        }}
      />

      {editingRecord ? (
        <GradeLevelFormDialog
          key={editingRecord.id}
          mode="edit"
          open={Boolean(editingRecord)}
          onOpenChange={(open) => {
            if (!open) setEditingRecord(null);
          }}
          gradeLevel={editingRecord}
          onSaved={() => {
            reload();
            setSuccessMessage("Grade level updated.");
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
          resourceLabel="grade level"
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
          resourceLabel="grade level"
          recordName={deletionRecord.name}
          previewDeletion={(signal) =>
            previewGradeLevelDeletion(deletionRecord.id, signal)
          }
          deleteRecord={(signal) => deleteGradeLevel(deletionRecord.id, signal)}
          onDeleted={() => {
            setDeletionRecord(null);
            reload();
            setSuccessMessage("Grade level deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
