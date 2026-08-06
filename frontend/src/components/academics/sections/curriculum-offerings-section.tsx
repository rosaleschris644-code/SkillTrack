"use client";

import { Pencil, Plus, RotateCcw, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";

import {
  formatCluster,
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
import {
  CURRICULUM_PANEL_SURFACE,
  CURRICULUM_RECORD_SURFACE,
} from "@/components/academics/curriculum-surfaces";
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
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
  return "We could not update this curriculum offering. Please try again.";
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

export function CurriculumOfferingsSection() {
  const [search, setSearch] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [filters, setFilters] = useState<StructuredFilters>(EMPTY_FILTERS);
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
    if (!term) return state.data;
    return state.data.filter((offering) => {
      const haystack = [
        offering.framework.code,
        offering.framework.name,
        offering.grade_level.name,
        offering.subject.name,
        formatCourseType(offering.course_type),
        formatTrack(offering.track),
        offering.cluster,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [search, state]);

  const hasActiveFilters =
    filters.frameworkId !== "" ||
    filters.gradeLevelId !== "" ||
    filters.subjectId !== "" ||
    filters.courseType !== "" ||
    filters.track !== "" ||
    search !== "";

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
          `Curriculum offering ${result.data.is_active ? "activated" : "deactivated"}.`,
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
    <section aria-labelledby="curriculum-offerings-heading" className="space-y-4">
      <h2 id="curriculum-offerings-heading" className="sr-only">
        Curriculum offerings
      </h2>

      {successMessage ? (
        <MutationSuccessBanner message={successMessage} />
      ) : null}

      <div className="flex justify-end">
        <CurriculumPrimaryButton type="button" onClick={() => setCreateOpen(true)}>
          <Plus aria-hidden="true" className="size-4" />
          Add curriculum offering
        </CurriculumPrimaryButton>
      </div>

      <div className={cn("flex flex-col gap-4 p-4 sm:p-5", CURRICULUM_PANEL_SURFACE)}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <Label htmlFor="curriculum-offerings-search">
              Search offerings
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
                placeholder="Search by framework, grade, subject, course type, track, or cluster…"
                onChange={(event) => setSearch(event.target.value)}
                className="pl-8"
              />
            </div>
          </div>

          <div>
            <Label htmlFor="curriculum-offerings-framework">Framework</Label>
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
              <option value="">All frameworks</option>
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
              Course type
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
              <option value="">All course types</option>
              {courseTypeChoices.map((value) => (
                <option key={value} value={value}>
                  {formatCourseType(value)}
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <label
            htmlFor="curriculum-offerings-include-inactive"
            className="flex h-8 items-center gap-2 text-sm font-medium text-foreground select-none"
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

        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {state.status === "loaded"
            ? `${visible.length} ${visible.length === 1 ? "offering" : "offerings"} shown`
            : "Loading…"}
        </p>
      </div>

      {state.status === "loading" ? (
        <CurriculumListSkeleton label="Loading curriculum offerings." />
      ) : state.status === "error" ? (
        <CurriculumListErrorState message={state.message} onRetry={reload} />
      ) : visible.length === 0 ? (
        <CurriculumListEmptyState
          title="No curriculum offerings found."
          description={
            state.data.length === 0
              ? "No curriculum offerings have been configured yet."
              : "No offerings match your search or filters."
          }
        />
      ) : (
        <ul className="space-y-2">
          {visible.map((offering) => (
            <li key={offering.id}>
              <Card className={cn("p-0", CURRICULUM_RECORD_SURFACE)}>
                <CardContent className="flex flex-wrap items-start justify-between gap-3 p-4">
                  <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-4 gap-y-2 text-sm sm:grid-cols-3">
                    <div className="col-span-2 sm:col-span-3">
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Framework
                      </dt>
                      <dd className="mt-0.5 truncate font-semibold text-foreground">
                        {offering.framework.code} — {offering.framework.name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Grade level
                      </dt>
                      <dd className="mt-0.5 text-foreground">
                        {offering.grade_level.name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Subject
                      </dt>
                      <dd className="mt-0.5 text-foreground">
                        {offering.subject.name}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Course type
                      </dt>
                      <dd className="mt-0.5 text-foreground">
                        {formatCourseType(offering.course_type)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Track
                      </dt>
                      <dd className="mt-0.5 text-foreground">
                        {formatTrack(offering.track)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                        Cluster
                      </dt>
                      <dd className="mt-0.5 text-foreground">
                        {formatCluster(offering.cluster)}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex shrink-0 items-center gap-2">
                    <CurriculumStatusBadge isActive={offering.is_active} />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setEditingRecord(offering)}
                      className={SKY_SECONDARY_ACTION_COLORS}
                    >
                      <Pencil aria-hidden="true" className="size-3.5" />
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setStatusRecord(offering)}
                      className={
                        offering.is_active
                          ? AMBER_CAUTION_ACTION_COLORS
                          : EMERALD_POSITIVE_ACTION_COLORS
                      }
                    >
                      {offering.is_active ? "Deactivate" : "Activate"}
                    </Button>
                    {!offering.is_active ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label={`Delete ${offeringLabel(offering)}`}
                        onClick={() => setDeletionRecord(offering)}
                        className={ROSE_DESTRUCTIVE_ACTION_COLORS}
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                        Delete
                      </Button>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <CurriculumOfferingFormDialog
        mode="create"
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={() => {
          reload();
          setSuccessMessage("Curriculum offering created.");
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
            setSuccessMessage("Curriculum offering updated.");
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
          resourceLabel="curriculum offering"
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
          resourceLabel="curriculum offering"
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
            setSuccessMessage("Curriculum offering deleted permanently.");
          }}
        />
      ) : null}
    </section>
  );
}
