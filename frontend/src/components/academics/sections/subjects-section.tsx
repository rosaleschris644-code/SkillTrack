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

export function SubjectsSection() {
  const [search, setSearch] = useState("");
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

  const visible = useMemo(() => {
    if (state.status !== "loaded") return [];
    const term = search.trim().toLowerCase();
    if (!term) return state.data;
    return state.data.filter(
      (subject) =>
        subject.name.toLowerCase().includes(term) ||
        (subject.parent_subject_name ?? "").toLowerCase().includes(term),
    );
  }, [search, state]);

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
    <section aria-labelledby="subjects-heading" className="space-y-4">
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
        resultCount={state.status === "loaded" ? visible.length : null}
        resultNoun="subject"
      />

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
        <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
          {visible.map((subject) => (
            <li key={subject.id}>
              <article className="py-4 sm:py-5">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words font-semibold text-foreground">
                        {subject.name}
                      </p>
                      <Badge variant="outline" className="shrink-0">
                        {subject.parent_subject === null ? "Root" : "Component"}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Parent:{" "}
                      {subject.parent_subject_name ?? (
                        <span className="italic">None</span>
                      )}
                    </p>
                  </div>
                  <div
                    role="group"
                    aria-label={`Actions for ${subject.name}`}
                    className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
                  >
                    <CurriculumStatusBadge isActive={subject.is_active} />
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
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}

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
