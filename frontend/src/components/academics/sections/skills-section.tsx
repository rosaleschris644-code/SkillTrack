"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";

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

export function SkillsSection() {
  const [search, setSearch] = useState("");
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
    <section aria-labelledby="skills-heading" className="space-y-4">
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
        resultCount={state.status === "loaded" ? state.data.length : null}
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
        <ul className="divide-y divide-sky-100 dark:divide-sky-900/40">
          {state.data.map((skill) => (
            <li key={skill.id}>
              <article className="py-4 sm:py-5">
                <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-foreground">{skill.name}</p>
                      <CurriculumStatusBadge isActive={skill.is_active} />
                    </div>
                    {skill.curriculum_subjects.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">
                        No linked curriculum offerings.
                      </p>
                    ) : (
                      <ul
                        aria-label={`Curriculum Offerings linked to ${skill.name}`}
                        className="mt-2 flex flex-wrap gap-2"
                      >
                        {skill.curriculum_subjects.map((offering) => (
                          <li key={offering.id}>
                            <Badge variant="outline" className="max-w-full whitespace-normal">
                              {offeringLabel(offering)}
                              {offering.is_active ? "" : " — Historical/inactive"}
                            </Badge>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div
                    role="group"
                    aria-label={`Actions for ${skill.name}`}
                    className="flex flex-wrap items-center gap-2 sm:shrink-0 sm:justify-end"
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
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}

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
