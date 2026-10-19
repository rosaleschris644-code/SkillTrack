"use client";

import {
  Archive,
  CircleAlert,
  CircleCheck,
  ClipboardList,
  CopyPlus,
  FilePlus2,
  Ellipsis,
  Eye,
  LineChart,
  LoaderCircle,
  LockKeyhole,
  Pencil,
  RotateCw,
  Search,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import {
  archiveAssessment,
  closeAssessment,
  duplicateAssessment,
  releaseAssessmentResults,
  deleteAssessment,
  loadManagedAssessments,
} from "@/lib/assessments/client";
import type { AssessmentListItem } from "@/lib/assessments/types";

type PendingOperation =
  | "archive"
  | "close"
  | "delete"
  | "duplicate"
  | "release"
  | "reload";

interface AssessmentRemovalTarget {
  id: number;
  nextIds: number[];
  previousIds: number[];
}

type AuthoritativeListResult =
  | { kind: "success"; items: AssessmentListItem[] }
  | { kind: "failure"; status: number }
  | { kind: "cancelled" };

function isAuthorizationFailure(status: number): boolean {
  return status === 401 || status === 403;
}

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assessment authoring is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your assessments. Please try again.";
}

function closeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to close this assessment.";
  }
  if (status === 404) return "This assessment is no longer available.";
  if (status === 409) {
    return "This assessment cannot be closed from its current status.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not close this assessment. Please try again.";
}

function archiveError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "You do not have permission to archive this assessment.";
  if (status === 404) return "This assessment is no longer available.";
  if (status === 409) return "This assessment cannot be archived from its current status.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not archive this assessment. Please try again.";
}

function duplicateError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to duplicate this assessment.";
  }
  if (status === 404) return "This assessment is no longer available.";
  if (status === 409) {
    return "This assessment cannot be duplicated because some reusable content is no longer valid.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not duplicate this assessment. Please try again.";
}

function releaseError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "You do not have permission to release results.";
  if (status === 404) return "This assessment is no longer available.";
  if (status === 409) return "Results can be released only after closing this assessment.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not release results. Please try again.";
}

function removalError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to remove this assessment draft.";
  }
  return "We could not remove this assessment draft. Please try again.";
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function primaryActionId(assessment: AssessmentListItem): string {
  if (assessment.status === "DRAFT") return `assessment-${assessment.id}-edit`;
  if (assessment.status === "PUBLISHED") {
    return `assessment-${assessment.id}-manage`;
  }
  return `assessment-${assessment.id}-primary`;
}

function assessmentMatchesView(
  assessment: AssessmentListItem,
  filter: AssessmentFilter,
  normalizedQuery: string,
): boolean {
  const matchesFilter =
    filter === "CURRENT"
      ? assessment.status !== "ARCHIVED"
      : assessment.status === filter;
  if (!matchesFilter) return false;
  if (!normalizedQuery) return true;
  return [assessment.title, assessment.subject, assessment.grade_level]
    .filter((value): value is string => Boolean(value))
    .some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
}

const PRIMARY_ACTION_CLASS =
  "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-sky-900 px-3 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400";
const MENU_ITEM_CLASS = "min-h-10 cursor-pointer gap-2 px-3 py-2";
// Keep headers and rows aligned; laptop layouts remain stacked beside the sidebar.
const ASSESSMENT_GRID_COLUMNS =
  "2xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,.8fr)_minmax(0,.9fr)_minmax(0,1.1fr)_minmax(0,1.8fr)]";

type AssessmentFilter =
  | "CURRENT"
  | "DRAFT"
  | "PUBLISHED"
  | "CLOSED"
  | "ARCHIVED";

function AssessmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading assessments.</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-2xl border border-sky-100 bg-card p-5 dark:border-sky-900/40"
        >
          <Skeleton className="h-5 w-2/3 bg-sky-100 dark:bg-sky-900/30" />
          <Skeleton className="mt-3 h-4 w-1/3" />
          <Skeleton className="mt-6 h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

interface AssessmentCardProps {
  assessment: AssessmentListItem;
  confirmationOpen: boolean;
  closeConfirmationOpen: boolean;
  archiveConfirmationOpen: boolean;
  releaseConfirmationOpen: boolean;
  closePending: boolean;
  archivePending: boolean;
  releasePending: boolean;
  deletePending: boolean;
  duplicatePending: boolean;
  editDisabled: boolean;
  removeDisabled: boolean;
  onCancelRemoval: () => void;
  onCancelClose: () => void;
  onCancelArchive: () => void;
  onCancelRelease: () => void;
  onConfirmClose: () => void;
  onConfirmArchive: () => void;
  onConfirmRelease: () => void;
  onConfirmRemoval: () => void;
  onDuplicate: () => void;
  onStartClose: () => void;
  onStartArchive: () => void;
  onStartRelease: () => void;
  onStartRemoval: () => void;
}

function AssessmentCard({
  assessment,
  confirmationOpen,
  closeConfirmationOpen,
  archiveConfirmationOpen,
  releaseConfirmationOpen,
  closePending,
  archivePending,
  releasePending,
  deletePending,
  duplicatePending,
  editDisabled,
  removeDisabled,
  onCancelRemoval,
  onCancelClose,
  onCancelArchive,
  onCancelRelease,
  onConfirmClose,
  onConfirmArchive,
  onConfirmRelease,
  onConfirmRemoval,
  onDuplicate,
  onStartClose,
  onStartArchive,
  onStartRelease,
  onStartRemoval,
}: AssessmentCardProps) {
  return (
    <div role="rowgroup">
      <article
        role="row"
        data-assessment-row
        className={`grid min-w-0 gap-3 border-b border-slate-200 px-4 py-5 focus-within:bg-sky-50/40 sm:px-5 2xl:items-center 2xl:gap-4 dark:border-slate-800 dark:focus-within:bg-sky-950/20 ${ASSESSMENT_GRID_COLUMNS}`}
      >
        <div role="cell" className="min-w-0">
          <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:hidden">
            Assessment
          </span>
          <h3 className="break-words text-base font-semibold tracking-tight text-foreground [overflow-wrap:anywhere]">
            {assessment.title}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {assessment.question_count}{" "}
            {assessment.question_count === 1 ? "question" : "questions"}
            <span aria-hidden="true"> · </span>
            {assessment.total_points}{" "}
            {assessment.total_points === 1 ? "point" : "points"}
            {assessment.duration_minutes === null ? null : (
              <>
                <span aria-hidden="true"> · </span>
                {assessment.duration_minutes} min
              </>
            )}
          </p>
          {assessment.result_release_mode === "MANUAL" ? (
            <p className="mt-1 text-xs text-muted-foreground">
              {assessment.results_released_at
                ? "Results released"
                : assessment.status === "PUBLISHED"
                  ? "Results release after closing"
                  : "Results awaiting release"}
            </p>
          ) : null}
        </div>
        <div role="cell" className="min-w-0 text-sm text-foreground">
          <span className="mr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:hidden">
            Subject
          </span>
          <span className="break-words [overflow-wrap:anywhere]">
            {assessment.subject || "Not specified"}
          </span>
        </div>
        <div role="cell" className="min-w-0 text-sm text-foreground">
          <span className="mr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:hidden">
            Grade
          </span>
          <span className="break-words [overflow-wrap:anywhere]">
            {assessment.grade_level || "Not specified"}
          </span>
        </div>
        <div role="cell" className="min-w-0">
          <span className="mr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:hidden">
            Status
          </span>
          <AssessmentStatusBadge status={assessment.status} />
        </div>
        <div role="cell" className="min-w-0 break-words text-sm text-muted-foreground">
          <span className="mr-2 text-xs font-semibold tracking-wide uppercase 2xl:hidden">
            Updated
          </span>
          <time dateTime={assessment.updated_at}>
            {formatUpdatedAt(assessment.updated_at)}
          </time>
        </div>
        <div role="cell" className="min-w-0">
          <span className="mb-2 block text-xs font-semibold tracking-wide text-muted-foreground uppercase 2xl:hidden">
            Actions
          </span>
          <div
            role="group"
            aria-label={`Actions for ${assessment.title}`}
            className="flex flex-wrap items-center gap-2 2xl:justify-end"
          >
            {assessment.status === "DRAFT" ? (
              <Link
                id={`assessment-${assessment.id}-edit`}
                href={`/workspace/assessments/${assessment.id}/edit`}
                aria-disabled={editDisabled || undefined}
                tabIndex={editDisabled ? -1 : undefined}
                onClick={(event) => {
                  if (editDisabled) event.preventDefault();
                }}
                className={`${PRIMARY_ACTION_CLASS} ${
                  editDisabled ? "pointer-events-none opacity-50" : ""
                }`}
              >
                <Pencil aria-hidden="true" className="size-4" />
                Edit
              </Link>
            ) : assessment.status === "PUBLISHED" ? (
              <Link
                id={`assessment-${assessment.id}-manage`}
                href={`/workspace/assessments/assign/${assessment.id}`}
                className={PRIMARY_ACTION_CLASS}
              >
                <ClipboardList aria-hidden="true" className="size-4" />
                Manage assignments
              </Link>
            ) : (
              <Link
                id={`assessment-${assessment.id}-primary`}
                href={`/workspace/assessments/assign/${assessment.id}/results`}
                className={PRIMARY_ACTION_CLASS}
              >
                <LineChart aria-hidden="true" className="size-4" />
                Review results
              </Link>
            )}

            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    id={`assessment-${assessment.id}-more`}
                    type="button"
                    variant="outline"
                    size="icon"
                    disabled={removeDisabled}
                    aria-label={`More actions for ${assessment.title}`}
                    className="size-10 rounded-lg"
                  />
                }
              >
                <Ellipsis aria-hidden="true" className="size-4" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 p-2">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Assessment actions</DropdownMenuLabel>
                  {assessment.status !== "DRAFT" ? (
                    <DropdownMenuItem
                      render={
                        <Link href={`/workspace/assessments/${assessment.id}`} />
                      }
                      className={MENU_ITEM_CLASS}
                    >
                      <Eye aria-hidden="true" className="size-4" />
                      View assessment
                    </DropdownMenuItem>
                  ) : null}
                  {assessment.status === "PUBLISHED" ? (
                    <DropdownMenuItem
                      render={
                        <Link
                          href={`/workspace/assessments/assign/${assessment.id}/results`}
                        />
                      }
                      className={MENU_ITEM_CLASS}
                    >
                      <LineChart aria-hidden="true" className="size-4" />
                      Review results
                    </DropdownMenuItem>
                  ) : null}
                  {assessment.status === "CLOSED" ? (
                    <DropdownMenuItem
                      render={
                        <Link
                          id={`assessment-${assessment.id}-manage`}
                          href={`/workspace/assessments/assign/${assessment.id}`}
                        />
                      }
                      className={MENU_ITEM_CLASS}
                    >
                      <ClipboardList aria-hidden="true" className="size-4" />
                      View assignments
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    id={`assessment-${assessment.id}-duplicate`}
                    disabled={removeDisabled}
                    onClick={onDuplicate}
                    className={MENU_ITEM_CLASS}
                    aria-label={`Duplicate assessment ${assessment.title}`}
                  >
                    {duplicatePending ? (
                      <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                    ) : (
                      <CopyPlus aria-hidden="true" className="size-4" />
                    )}
                    {duplicatePending ? "Duplicating..." : "Duplicate"}
                  </DropdownMenuItem>
                  {assessment.status === "PUBLISHED" ? (
                    <DropdownMenuItem
                      id={`assessment-${assessment.id}-close`}
                      disabled={removeDisabled || closeConfirmationOpen}
                      onClick={onStartClose}
                      className={MENU_ITEM_CLASS}
                      aria-label={`Close assessment ${assessment.title}`}
                    >
                      <LockKeyhole aria-hidden="true" className="size-4" />
                      Close assessment
                    </DropdownMenuItem>
                  ) : null}
                  {assessment.status === "CLOSED" &&
                  assessment.result_release_mode === "MANUAL" &&
                  !assessment.results_released_at ? (
                    <DropdownMenuItem
                      id={`assessment-${assessment.id}-release-results`}
                      disabled={removeDisabled || releaseConfirmationOpen}
                      onClick={onStartRelease}
                      className={MENU_ITEM_CLASS}
                      aria-label={`Release results for ${assessment.title}`}
                    >
                      <CircleCheck aria-hidden="true" className="size-4" />
                      Release results
                    </DropdownMenuItem>
                  ) : null}
                  {assessment.status === "CLOSED" ? (
                    <DropdownMenuItem
                      id={`assessment-${assessment.id}-archive`}
                      disabled={removeDisabled || archiveConfirmationOpen}
                      onClick={onStartArchive}
                      className={MENU_ITEM_CLASS}
                      aria-label={`Archive assessment ${assessment.title}`}
                    >
                      <Archive aria-hidden="true" className="size-4" />
                      Archive assessment
                    </DropdownMenuItem>
                  ) : null}
                  {assessment.status === "DRAFT" ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        id={`assessment-${assessment.id}-remove`}
                        variant="destructive"
                        disabled={removeDisabled || confirmationOpen}
                        onClick={onStartRemoval}
                        className={MENU_ITEM_CLASS}
                        aria-label={`Remove assessment ${assessment.title}`}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                        Remove draft
                      </DropdownMenuItem>
                    </>
                  ) : null}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </article>
      {confirmationOpen ||
      closeConfirmationOpen ||
      archiveConfirmationOpen ||
      releaseConfirmationOpen ? (
        <div role="row">
          <div role="cell" className="px-4 pb-4">
        {confirmationOpen ? (
          <div
            role="group"
            aria-labelledby={`assessment-${assessment.id}-remove-heading`}
            aria-describedby={`assessment-${assessment.id}-remove-description`}
            aria-busy={deletePending}
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-red-950 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-100"
          >
            <div className="flex min-w-0 items-start gap-3">
              <CircleAlert
                aria-hidden="true"
                className="mt-0.5 size-5 shrink-0"
              />
              <div className="min-w-0">
                <h3
                  id={`assessment-${assessment.id}-remove-heading`}
                  className="break-words font-semibold [overflow-wrap:anywhere]"
                >
                  Remove &ldquo;{assessment.title}&rdquo;?
                </h3>
                <p
                  id={`assessment-${assessment.id}-remove-description`}
                  className="mt-1 text-sm leading-6"
                >
                  This permanently removes the assessment and all of its saved
                  questions and answer choices.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={deletePending}
                aria-label={`Cancel removal of assessment ${assessment.title}`}
                onClick={onCancelRemoval}
                className="h-11 w-full rounded-xl border-red-200 bg-white text-red-900 hover:bg-red-100 sm:w-auto dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
              >
                Cancel
              </Button>
              <Button
                id={`assessment-${assessment.id}-confirm-remove`}
                type="button"
                variant="destructive"
                disabled={deletePending}
                aria-label={`Confirm removal of assessment ${assessment.title}`}
                onClick={onConfirmRemoval}
                className="h-11 w-full rounded-xl px-4 sm:w-auto"
              >
                {deletePending ? (
                  <LoaderCircle
                    aria-hidden="true"
                    className="size-4 animate-spin"
                  />
                ) : (
                  <Trash2 aria-hidden="true" className="size-4" />
                )}
                {deletePending ? "Removing assessment..." : "Confirm removal"}
              </Button>
            </div>
          </div>
        ) : null}
        {closeConfirmationOpen ? (
          <div
            role="group"
            aria-labelledby={`assessment-${assessment.id}-close-heading`}
            aria-describedby={`assessment-${assessment.id}-close-description`}
            aria-busy={closePending}
            className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
          >
            <div className="flex min-w-0 items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <h3
                  id={`assessment-${assessment.id}-close-heading`}
                  className="break-words font-semibold [overflow-wrap:anywhere]"
                >
                  Close &ldquo;{assessment.title}&rdquo;?
                </h3>
                <p
                  id={`assessment-${assessment.id}-close-description`}
                  className="mt-1 text-sm leading-6"
                >
                  Students who have not submitted will no longer be able to
                  start or submit this assessment. Existing assignments,
                  submissions, results, and recommendations will be preserved.
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button
                type="button"
                variant="outline"
                disabled={closePending}
                onClick={onCancelClose}
                className="h-11 w-full rounded-xl border-amber-300 bg-white text-amber-950 hover:bg-amber-100 sm:w-auto dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
              >
                Cancel
              </Button>
              <Button
                id={`assessment-${assessment.id}-confirm-close`}
                type="button"
                disabled={closePending}
                onClick={onConfirmClose}
                className="h-11 w-full rounded-xl bg-amber-700 px-4 text-white hover:bg-amber-800 sm:w-auto dark:bg-amber-500 dark:text-amber-950 dark:hover:bg-amber-400"
              >
                {closePending ? (
                  <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
                ) : (
                  <LockKeyhole aria-hidden="true" className="size-4" />
                )}
                {closePending ? "Closing assessment..." : "Confirm close"}
              </Button>
            </div>
          </div>
        ) : null}
        {archiveConfirmationOpen ? (
          <div role="group" aria-labelledby={`assessment-${assessment.id}-archive-heading`} aria-describedby={`assessment-${assessment.id}-archive-description`} aria-busy={archivePending} className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-slate-900 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-100">
            <div className="flex min-w-0 items-start gap-3">
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
              <div className="min-w-0">
                <h3 id={`assessment-${assessment.id}-archive-heading`} className="break-words font-semibold [overflow-wrap:anywhere]">Archive &ldquo;{assessment.title}&rdquo;?</h3>
                <p id={`assessment-${assessment.id}-archive-description`} className="mt-1 text-sm leading-6">This finalizes the assessment as a historical record. Submitted students keep their results and approved recommendations remain available. No new assignments, submissions, or recommendation review will be possible, and this assessment cannot be reopened in this version.</p>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button type="button" variant="outline" disabled={archivePending} onClick={onCancelArchive} className="h-11 w-full rounded-xl sm:w-auto">Cancel</Button>
              <Button id={`assessment-${assessment.id}-confirm-archive`} type="button" disabled={archivePending} onClick={onConfirmArchive} className="h-11 w-full rounded-xl bg-slate-800 px-4 text-white hover:bg-slate-900 sm:w-auto dark:bg-slate-200 dark:text-slate-950">
                {archivePending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Archive aria-hidden="true" className="size-4" />}
                {archivePending ? "Archiving assessment..." : "Confirm archive"}
              </Button>
            </div>
          </div>
        ) : null}
        {releaseConfirmationOpen ? (
          <div
            role="group"
            aria-labelledby={`assessment-${assessment.id}-release-heading`}
            aria-describedby={`assessment-${assessment.id}-release-description`}
            aria-busy={releasePending}
            className="mt-5 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sky-950 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-100"
          >
            <h3 id={`assessment-${assessment.id}-release-heading`} className="font-semibold">
              Release results for &ldquo;{assessment.title}&rdquo;?
            </h3>
            <p id={`assessment-${assessment.id}-release-description`} className="mt-1 text-sm leading-6">
              Students and parents will be able to view submitted results. This cannot be undone.
            </p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button type="button" variant="outline" disabled={releasePending} onClick={onCancelRelease} className="h-11 w-full rounded-xl sm:w-auto">Cancel</Button>
              <Button id={`assessment-${assessment.id}-confirm-release-results`} type="button" disabled={releasePending} onClick={onConfirmRelease} className="h-11 w-full rounded-xl bg-sky-800 px-4 text-white hover:bg-sky-900 sm:w-auto dark:bg-sky-300 dark:text-sky-950">
                {releasePending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
                {releasePending ? "Releasing results..." : "Release results"}
              </Button>
            </div>
          </div>
        ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

interface AssessmentOperationFeedbackProps {
  error: string | null;
  message: string | null;
  pendingOperation: PendingOperation | null;
  reloadRequired: boolean;
  onReload: () => void;
}

function AssessmentOperationFeedback({
  error,
  message,
  pendingOperation,
  reloadRequired,
  onReload,
}: AssessmentOperationFeedbackProps) {
  if (error) {
    return (
      <div
        id="assessment-list-operation-error"
        role="alert"
        aria-live="assertive"
        tabIndex={-1}
        className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
      >
        <div className="flex items-start gap-3">
          <CircleAlert
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0"
          />
          <div className="min-w-0">
            <p>{error}</p>
            {reloadRequired ? (
              <Button
                id="assessment-list-reload"
                type="button"
                variant="outline"
                disabled={pendingOperation !== null}
                onClick={onReload}
                className="mt-3 h-11 rounded-xl border-red-300 bg-white text-red-950 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
              >
                <RotateCw aria-hidden="true" className="size-4" />
                Reload assessments
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    );
  }

  if (message) {
    return (
      <div
        id="assessment-list-operation-status"
        role="status"
        aria-live="polite"
        tabIndex={-1}
        className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 outline-none focus-visible:ring-3 focus-visible:ring-emerald-300 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200"
      >
        <CircleCheck aria-hidden="true" className="size-5 shrink-0" />
        {message}
      </div>
    );
  }

  if (pendingOperation === "reload") {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-medium text-sky-900 dark:border-sky-900/50 dark:bg-sky-950/30 dark:text-sky-200"
      >
        <LoaderCircle
          aria-hidden="true"
          className="size-5 shrink-0 animate-spin"
        />
        Reloading assessments...
      </div>
    );
  }

  if (pendingOperation === "delete") {
    return (
      <p className="sr-only" role="status" aria-live="polite">
        Removing the assessment and reloading the latest assessments.
      </p>
    );
  }

  if (pendingOperation === "duplicate") {
    return (
      <p className="sr-only" role="status" aria-live="polite">
        Duplicating the assessment and opening the new draft.
      </p>
    );
  }

  if (pendingOperation === "close") {
    return (
      <p className="sr-only" role="status" aria-live="polite">
        Closing the assessment and reloading the latest assessments.
      </p>
    );
  }

  if (pendingOperation === "release") {
    return (
      <p className="sr-only" role="status" aria-live="polite">
        Releasing results and reloading the latest assessments.
      </p>
    );
  }

  return null;
}

export function AssessmentList() {
  const router = useRouter();
  const [items, setItems] = useState<AssessmentListItem[] | null>(null);
  const [activeFilter, setActiveFilter] =
    useState<AssessmentFilter>("CURRENT");
  const [searchQuery, setSearchQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const [activeRemoval, setActiveRemoval] =
    useState<AssessmentRemovalTarget | null>(null);
  const [activeCloseId, setActiveCloseId] = useState<number | null>(null);
  const [activeArchiveId, setActiveArchiveId] = useState<number | null>(null);
  const [activeReleaseId, setActiveReleaseId] = useState<number | null>(null);
  const [uncertainRemoval, setUncertainRemoval] =
    useState<AssessmentRemovalTarget | null>(null);
  const [pendingOperation, setPendingOperation] =
    useState<PendingOperation | null>(null);
  const [pendingDeletionId, setPendingDeletionId] = useState<number | null>(
    null,
  );
  const [pendingDuplicateId, setPendingDuplicateId] = useState<number | null>(
    null,
  );
  const [pendingCloseId, setPendingCloseId] = useState<number | null>(null);
  const [pendingArchiveId, setPendingArchiveId] = useState<number | null>(null);
  const [pendingReleaseId, setPendingReleaseId] = useState<number | null>(null);
  const [operationMessage, setOperationMessage] = useState<string | null>(null);
  const [operationError, setOperationError] = useState<string | null>(null);
  const generationRef = useRef(0);
  const mountedRef = useRef(false);
  const pendingRef = useRef(false);
  const deleteGuardRef = useRef<number | null>(null);
  const closeGuardRef = useRef<number | null>(null);
  const archiveGuardRef = useRef<number | null>(null);
  const releaseGuardRef = useRef<number | null>(null);
  const operationControllerRef = useRef<AbortController | null>(null);
  const uncertainRemovalRef = useRef<AssessmentRemovalTarget | null>(null);
  const focusTargetRef = useRef<string | null>(null);

  const showListAuthorizationFailure = useCallback((status: number) => {
    setItems(null);
    setActiveRemoval(null);
    setActiveCloseId(null);
    setActiveArchiveId(null);
    setActiveReleaseId(null);
    setOperationMessage(null);
    setOperationError(null);
    setError(listError(status));
    focusTargetRef.current = "assessment-list-error";
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingRef.current = false;
      operationControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadManagedAssessments(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setItems(result.data);
          setError(null);
        } else if (isAuthorizationFailure(result.status)) {
          showListAuthorizationFailure(result.status);
        } else {
          setError(listError(result.status));
        }
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation
        ) {
          return;
        }
        setError(listError(0));
      });

    return () => controller.abort();
  }, [requestVersion, showListAuthorizationFailure]);

  useEffect(() => {
    const target = focusTargetRef.current;
    if (!target) return;

    const frame = window.requestAnimationFrame(() => {
      const element = document.getElementById(target);
      if (!element) return;
      if (element instanceof HTMLButtonElement && element.disabled) return;
      if (element.getAttribute("aria-disabled") === "true") return;
      focusTargetRef.current = null;
      element.focus();
    });

    return () => window.cancelAnimationFrame(frame);
  }, [
    activeRemoval,
    activeCloseId,
    activeArchiveId,
    activeReleaseId,
    items,
    error,
    operationError,
    operationMessage,
    pendingOperation,
    uncertainRemoval,
  ]);

  function operationIsCurrent(controller: AbortController): boolean {
    return (
      mountedRef.current &&
      !controller.signal.aborted &&
      operationControllerRef.current === controller
    );
  }

  function beginOperation(operation: PendingOperation) {
    if (pendingRef.current) return null;
    pendingRef.current = true;
    setPendingOperation(operation);
    setOperationMessage(null);
    setOperationError(null);
    operationControllerRef.current?.abort();
    const controller = new AbortController();
    operationControllerRef.current = controller;
    return controller;
  }

  function endOperation(controller: AbortController) {
    if (operationControllerRef.current !== controller) return;
    pendingRef.current = false;
    operationControllerRef.current = null;
    if (mountedRef.current) {
      setPendingOperation(null);
      setPendingDeletionId(null);
      setPendingDuplicateId(null);
      setPendingCloseId(null);
      setPendingArchiveId(null);
      setPendingReleaseId(null);
    }
  }

  function updateUncertainRemoval(target: AssessmentRemovalTarget | null) {
    uncertainRemovalRef.current = target;
    setUncertainRemoval(target);
  }

  function releaseDeleteGuard(target: AssessmentRemovalTarget) {
    if (deleteGuardRef.current === target.id) {
      deleteGuardRef.current = null;
    }
  }

  function showOperationMessage(message: string) {
    setOperationError(null);
    setOperationMessage(message);
  }

  function showOperationError(message: string) {
    setOperationMessage(null);
    setOperationError(message);
  }

  async function loadAuthoritativeList(
    controller: AbortController,
  ): Promise<AuthoritativeListResult> {
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    try {
      const result = await loadManagedAssessments(controller.signal);
      if (
        !operationIsCurrent(controller) ||
        generationRef.current !== generation
      ) {
        return { kind: "cancelled" };
      }
      if (!result.ok) return { kind: "failure", status: result.status };

      setItems(result.data);
      setError(null);
      return { kind: "success", items: result.data };
    } catch {
      if (
        !operationIsCurrent(controller) ||
        generationRef.current !== generation
      ) {
        return { kind: "cancelled" };
      }
      return { kind: "failure", status: 0 };
    }
  }

  function focusAfterRemoval(
    target: AssessmentRemovalTarget,
    latestItems: AssessmentListItem[],
  ) {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
    const assessmentsById = new Map(
      latestItems
        .filter((assessment) =>
          assessmentMatchesView(assessment, activeFilter, normalizedQuery),
        )
        .map((assessment) => [assessment.id, assessment]),
    );
    const nextId = target.nextIds.find((id) => assessmentsById.has(id));
    const previousId = target.previousIds.find((id) => assessmentsById.has(id));
    const focusAssessment = assessmentsById.get(nextId ?? previousId ?? -1);
    focusTargetRef.current = focusAssessment
      ? primaryActionId(focusAssessment)
      : "assessment-list-operation-status";
  }

  function focusAfterLifecycleUpdate(assessment: AssessmentListItem) {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
    focusTargetRef.current = assessmentMatchesView(
      assessment,
      activeFilter,
      normalizedQuery,
    )
      ? primaryActionId(assessment)
      : "assessment-list-operation-status";
  }

  function startRemoval(assessment: AssessmentListItem) {
    if (
      pendingRef.current ||
      deleteGuardRef.current !== null ||
      uncertainRemovalRef.current !== null ||
      activeRemoval !== null ||
      activeCloseId !== null ||
      activeArchiveId !== null ||
      activeReleaseId !== null ||
      items === null
    ) {
      return;
    }

    const originalIndex = items.findIndex((item) => item.id === assessment.id);
    if (originalIndex < 0) return;

    setOperationMessage(null);
    setOperationError(null);
    focusTargetRef.current = `assessment-${assessment.id}-confirm-remove`;
    setActiveRemoval({
      id: assessment.id,
      nextIds: items.slice(originalIndex + 1).map((item) => item.id),
      previousIds: items
        .slice(0, originalIndex)
        .reverse()
        .map((item) => item.id),
    });
  }

  function cancelRemoval() {
    if (pendingRef.current || !activeRemoval) return;
    focusTargetRef.current = `assessment-${activeRemoval.id}-more`;
    setActiveRemoval(null);
  }

  function startClose(assessment: AssessmentListItem) {
    if (
      assessment.status !== "PUBLISHED" ||
      pendingRef.current ||
      closeGuardRef.current !== null ||
      activeRemoval !== null ||
      activeCloseId !== null ||
      activeReleaseId !== null
    ) {
      return;
    }
    setOperationMessage(null);
    setOperationError(null);
    focusTargetRef.current = `assessment-${assessment.id}-confirm-close`;
    setActiveCloseId(assessment.id);
  }

  function cancelClose() {
    if (pendingRef.current || activeCloseId === null) return;
    focusTargetRef.current = `assessment-${activeCloseId}-more`;
    setActiveCloseId(null);
  }

  function startArchive(assessment: AssessmentListItem) {
    if (assessment.status !== "CLOSED" || pendingRef.current || archiveGuardRef.current !== null || activeRemoval !== null || activeCloseId !== null || activeArchiveId !== null || activeReleaseId !== null) return;
    setOperationMessage(null);
    setOperationError(null);
    focusTargetRef.current = `assessment-${assessment.id}-confirm-archive`;
    setActiveArchiveId(assessment.id);
  }

  function cancelArchive() {
    if (pendingRef.current || activeArchiveId === null) return;
    focusTargetRef.current = `assessment-${activeArchiveId}-more`;
    setActiveArchiveId(null);
  }

  function startRelease(assessment: AssessmentListItem) {
    if (
      assessment.status !== "CLOSED" ||
      assessment.result_release_mode !== "MANUAL" ||
      assessment.results_released_at !== null ||
      pendingRef.current ||
      releaseGuardRef.current !== null ||
      activeRemoval !== null ||
      activeCloseId !== null ||
      activeArchiveId !== null ||
      activeReleaseId !== null
    ) return;
    setOperationMessage(null);
    setOperationError(null);
    focusTargetRef.current = `assessment-${assessment.id}-confirm-release-results`;
    setActiveReleaseId(assessment.id);
  }

  function cancelRelease() {
    if (pendingRef.current || activeReleaseId === null) return;
    focusTargetRef.current = `assessment-${activeReleaseId}-more`;
    setActiveReleaseId(null);
  }

  async function confirmRelease(assessment: AssessmentListItem) {
    if (
      assessment.status !== "CLOSED" ||
      assessment.result_release_mode !== "MANUAL" ||
      assessment.results_released_at !== null ||
      pendingRef.current ||
      releaseGuardRef.current !== null ||
      activeReleaseId !== assessment.id
    ) return;
    const controller = beginOperation("release");
    if (!controller) return;
    releaseGuardRef.current = assessment.id;
    setPendingReleaseId(assessment.id);
    try {
      const result = await releaseAssessmentResults(assessment.id, controller.signal);
      if (!operationIsCurrent(controller)) return;
      if (!result.ok) {
        setActiveReleaseId(null);
        releaseGuardRef.current = null;
        if (isAuthorizationFailure(result.status)) showListAuthorizationFailure(result.status);
        else showOperationError(result.error?.detail ?? releaseError(result.status));
        return;
      }
      setActiveReleaseId(null);
      const authoritative = await loadAuthoritativeList(controller);
      if (!operationIsCurrent(controller)) return;
      releaseGuardRef.current = null;
      const releasedItem = authoritative.kind === "success"
        ? authoritative.items.find((item) => item.id === assessment.id)
        : null;
      if (authoritative.kind === "failure" && isAuthorizationFailure(authoritative.status)) showListAuthorizationFailure(authoritative.status);
      else if (!releasedItem || releasedItem.results_released_at === null) showOperationError("Results were released, but the latest assessment list could not confirm the release. Refresh the page before continuing.");
      else showOperationMessage("Results released.");
    } catch (reason: unknown) {
      if (operationIsCurrent(controller) && !(reason instanceof DOMException && reason.name === "AbortError")) {
        setActiveReleaseId(null);
        releaseGuardRef.current = null;
        showOperationError(releaseError(0));
      }
    } finally {
      endOperation(controller);
    }
  }

  async function duplicate(assessment: AssessmentListItem) {
    if (pendingRef.current) return;
    const controller = beginOperation("duplicate");
    if (!controller) return;
    setPendingDuplicateId(assessment.id);
    let navigationStarted = false;

    try {
      const result = await duplicateAssessment(assessment.id, controller.signal);
      if (!operationIsCurrent(controller)) return;
      if (!result.ok) {
        if (isAuthorizationFailure(result.status)) {
          showListAuthorizationFailure(result.status);
        } else {
          showOperationError(result.error?.detail ?? duplicateError(result.status));
          focusTargetRef.current = "assessment-list-operation-error";
        }
        return;
      }
      router.push(`/workspace/assessments/${result.data.id}/edit`);
      navigationStarted = true;
    } catch (reason: unknown) {
      if (
        operationIsCurrent(controller) &&
        !(reason instanceof DOMException && reason.name === "AbortError")
      ) {
        showOperationError(duplicateError(0));
        focusTargetRef.current = "assessment-list-operation-error";
      }
    } finally {
      if (!navigationStarted) endOperation(controller);
    }
  }

  async function confirmArchive(assessment: AssessmentListItem) {
    if (assessment.status !== "CLOSED" || pendingRef.current || archiveGuardRef.current !== null || activeArchiveId !== assessment.id) return;
    const controller = beginOperation("archive");
    if (!controller) return;
    archiveGuardRef.current = assessment.id;
    setPendingArchiveId(assessment.id);
    try {
      const result = await archiveAssessment(assessment.id, controller.signal);
      if (!operationIsCurrent(controller)) return;
      if (!result.ok) {
        setActiveArchiveId(null);
        archiveGuardRef.current = null;
        if (isAuthorizationFailure(result.status)) showListAuthorizationFailure(result.status);
        else showOperationError(result.error?.detail ?? archiveError(result.status));
        return;
      }
      const authoritative = await loadAuthoritativeList(controller);
      if (!operationIsCurrent(controller)) return;
      archiveGuardRef.current = null;
      if (authoritative.kind === "failure" && isAuthorizationFailure(authoritative.status)) {
        showListAuthorizationFailure(authoritative.status);
      } else {
        setActiveArchiveId(null);
        const archivedItem =
          authoritative.kind === "success"
            ? authoritative.items.find((item) => item.id === assessment.id)
            : null;
        if (archivedItem?.status !== "ARCHIVED") {
          showOperationError("Assessment archived, but the latest assessment list could not confirm the archived status. Refresh the page before making another lifecycle change.");
          focusTargetRef.current = "assessment-list-operation-error";
        } else {
          showOperationMessage("Assessment archived.");
          focusAfterLifecycleUpdate(archivedItem);
        }
      }
    } catch (reason: unknown) {
      if (operationIsCurrent(controller) && !(reason instanceof DOMException && reason.name === "AbortError")) {
        setActiveArchiveId(null);
        archiveGuardRef.current = null;
        showOperationError(archiveError(0));
      }
    } finally {
      endOperation(controller);
    }
  }

  async function confirmClose(assessment: AssessmentListItem) {
    if (
      assessment.status !== "PUBLISHED" ||
      pendingRef.current ||
      closeGuardRef.current !== null ||
      activeCloseId !== assessment.id
    ) {
      return;
    }

    const controller = beginOperation("close");
    if (!controller) return;
    closeGuardRef.current = assessment.id;
    setPendingCloseId(assessment.id);

    try {
      const result = await closeAssessment(assessment.id, controller.signal);
      if (!operationIsCurrent(controller)) return;

      if (!result.ok) {
        setActiveCloseId(null);
        closeGuardRef.current = null;
        if (isAuthorizationFailure(result.status)) {
          showListAuthorizationFailure(result.status);
        } else {
          showOperationError(result.error?.detail ?? closeError(result.status));
          focusTargetRef.current = "assessment-list-operation-error";
        }
        return;
      }

      const authoritative = await loadAuthoritativeList(controller);
      if (!operationIsCurrent(controller)) return;
      closeGuardRef.current = null;
      if (
        authoritative.kind === "failure" &&
        isAuthorizationFailure(authoritative.status)
      ) {
        showListAuthorizationFailure(authoritative.status);
        return;
      }
      if (authoritative.kind !== "success") {
        setActiveCloseId(null);
        showOperationError(
          "Assessment closed, but the latest assessment list could not be reloaded. Refresh the page before making another lifecycle change.",
        );
        focusTargetRef.current = "assessment-list-operation-error";
        return;
      }

      const closedItem = authoritative.items.find(
        (item) => item.id === assessment.id,
      );
      if (closedItem?.status !== "CLOSED") {
        setActiveCloseId(null);
        showOperationError(
          "The latest assessment list did not confirm the closed status. Refresh the page before trying again.",
        );
        focusTargetRef.current = "assessment-list-operation-error";
        return;
      }
      setActiveCloseId(null);
      showOperationMessage("Assessment closed.");
      focusAfterLifecycleUpdate(closedItem);
    } catch (reason: unknown) {
      if (
        operationIsCurrent(controller) &&
        !(reason instanceof DOMException && reason.name === "AbortError")
      ) {
        setActiveCloseId(null);
        closeGuardRef.current = null;
        showOperationError(closeError(0));
        focusTargetRef.current = "assessment-list-operation-error";
      }
    } finally {
      endOperation(controller);
    }
  }

  async function reconcileRemoval(
    target: AssessmentRemovalTarget,
    outcome: "deleted" | "not-found" | "ambiguous",
    controller: AbortController,
  ) {
    const authoritative = await loadAuthoritativeList(controller);
    if (!operationIsCurrent(controller)) return;

    setActiveRemoval(null);
    if (
      authoritative.kind === "failure" &&
      isAuthorizationFailure(authoritative.status)
    ) {
      updateUncertainRemoval(target);
      showListAuthorizationFailure(authoritative.status);
      return;
    }
    if (authoritative.kind !== "success") {
      updateUncertainRemoval(target);
      showOperationError(
        "The assessment may have been removed, but the latest assessments could not be reloaded. Reload assessments before trying another removal.",
      );
      focusTargetRef.current = "assessment-list-operation-error";
      return;
    }

    updateUncertainRemoval(null);
    const targetStillExists = authoritative.items.some(
      (assessment) => assessment.id === target.id,
    );
    releaseDeleteGuard(target);

    if (targetStillExists) {
      showOperationError(
        outcome === "not-found"
          ? "The assessment is still present in the latest list, so it could not be reconciled as removed. Please try again later."
          : "The assessment still appears in the latest list, so removal could not be confirmed. Please try again later.",
      );
      focusTargetRef.current = "assessment-list-operation-error";
      return;
    }

    showOperationMessage(
      outcome === "deleted"
        ? "Assessment removed."
        : outcome === "not-found"
          ? "Assessment was already removed. Latest assessments reloaded."
          : "Assessment removal confirmed after reloading the latest assessments.",
    );
    focusAfterRemoval(target, authoritative.items);
  }

  function handleDefiniteRemovalFailure(
    target: AssessmentRemovalTarget,
    status: number,
  ) {
    setActiveRemoval(null);
    updateUncertainRemoval(null);
    releaseDeleteGuard(target);
    if (isAuthorizationFailure(status)) {
      showListAuthorizationFailure(status);
      return;
    }
    showOperationError(removalError(status));
    focusTargetRef.current = "assessment-list-operation-error";
  }

  async function confirmRemoval(target: AssessmentRemovalTarget) {
    if (
      pendingRef.current ||
      deleteGuardRef.current !== null ||
      activeRemoval?.id !== target.id
    ) {
      return;
    }

    const controller = beginOperation("delete");
    if (!controller) return;
    deleteGuardRef.current = target.id;
    setPendingDeletionId(target.id);

    try {
      try {
        const result = await deleteAssessment(target.id, controller.signal);
        if (!operationIsCurrent(controller)) return;

        if (result.ok) {
          await reconcileRemoval(target, "deleted", controller);
        } else if (result.status === 404) {
          await reconcileRemoval(target, "not-found", controller);
        } else if (result.status >= 500) {
          await reconcileRemoval(target, "ambiguous", controller);
        } else {
          handleDefiniteRemovalFailure(target, result.status);
        }
      } catch {
        if (!operationIsCurrent(controller)) return;
        await reconcileRemoval(target, "ambiguous", controller);
      }
    } finally {
      endOperation(controller);
    }
  }

  async function reloadAfterUncertainRemoval() {
    const target = uncertainRemovalRef.current;
    if (!target || pendingRef.current) return;

    const controller = beginOperation("reload");
    if (!controller) return;

    try {
      const authoritative = await loadAuthoritativeList(controller);
      if (!operationIsCurrent(controller)) return;
      if (
        authoritative.kind === "failure" &&
        isAuthorizationFailure(authoritative.status)
      ) {
        showListAuthorizationFailure(authoritative.status);
        return;
      }
      if (authoritative.kind !== "success") {
        if (items === null) {
          setOperationMessage(null);
          setOperationError(null);
          setError(
            listError(
              authoritative.kind === "failure" ? authoritative.status : 0,
            ),
          );
          focusTargetRef.current = "assessment-list-error";
          return;
        }
        showOperationError(
          "The latest assessments still could not be reloaded. Please try reloading again.",
        );
        focusTargetRef.current = "assessment-list-operation-error";
        return;
      }

      updateUncertainRemoval(null);
      releaseDeleteGuard(target);
      const targetStillExists = authoritative.items.some(
        (assessment) => assessment.id === target.id,
      );
      if (targetStillExists) {
        showOperationError(
          "The latest assessments were reloaded and the assessment is still present. You can try removing it again.",
        );
        focusTargetRef.current = "assessment-list-operation-error";
        return;
      }

      showOperationMessage(
        "Assessment removal confirmed after reloading the latest assessments.",
      );
      focusAfterRemoval(target, authoritative.items);
    } finally {
      endOperation(controller);
    }
  }

  if (error) {
    return (
      <section
        id="assessment-list-error"
        role="alert"
        tabIndex={-1}
        aria-busy={pendingOperation === "reload"}
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
      >
        <h2 className="text-lg font-semibold">Assessments unavailable</h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={pendingOperation !== null}
          onClick={() => {
            if (uncertainRemovalRef.current) {
              void reloadAfterUncertainRemoval();
              return;
            }
            setItems(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
        >
          {pendingOperation === "reload" ? (
            <LoaderCircle
              aria-hidden="true"
              className="size-4 animate-spin"
            />
          ) : (
            <RotateCw aria-hidden="true" className="size-4" />
          )}
          {pendingOperation === "reload"
            ? "Reloading assessments..."
            : uncertainRemoval !== null
              ? "Reload assessments"
              : "Try again"}
        </Button>
      </section>
    );
  }

  if (items === null) return <AssessmentListSkeleton />;

  const hasOperationFeedback =
    operationMessage !== null ||
    operationError !== null ||
    pendingOperation !== null;
  const operationFeedback = (
    <AssessmentOperationFeedback
      error={operationError}
      message={operationMessage}
      pendingOperation={pendingOperation}
      reloadRequired={uncertainRemoval !== null}
      onReload={() => void reloadAfterUncertainRemoval()}
    />
  );

  if (items.length === 0) {
    return (
      <div className="space-y-4">
        {hasOperationFeedback ? operationFeedback : null}
        <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
          <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
            <FilePlus2 aria-hidden="true" className="size-6" />
          </span>
          <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
            Create your first assessment.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
            Start with the assessment details, then add questions and answer
            choices before publishing.
          </p>
          <Link
            href="/workspace/assessments/new"
            className="mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sky-900 px-5 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
          >
            <FilePlus2 aria-hidden="true" className="size-4" />
            Create assessment
          </Link>
        </section>
      </div>
    );
  }

  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  const confirmationOpen =
    activeRemoval !== null ||
    activeCloseId !== null ||
    activeArchiveId !== null ||
    activeReleaseId !== null;
  const viewControlsDisabled = confirmationOpen || pendingOperation !== null;
  const counts: Record<AssessmentFilter, number> = {
    CURRENT: items.filter((assessment) => assessment.status !== "ARCHIVED")
      .length,
    DRAFT: items.filter((assessment) => assessment.status === "DRAFT").length,
    PUBLISHED: items.filter((assessment) => assessment.status === "PUBLISHED")
      .length,
    CLOSED: items.filter((assessment) => assessment.status === "CLOSED").length,
    ARCHIVED: items.filter((assessment) => assessment.status === "ARCHIVED")
      .length,
  };
  const filteredAssessments = items.filter((assessment) =>
    assessmentMatchesView(assessment, activeFilter, normalizedQuery),
  );
  const filters: ReadonlyArray<{
    value: AssessmentFilter;
    label: string;
  }> = [
    { value: "CURRENT", label: "Current" },
    { value: "DRAFT", label: "Draft" },
    { value: "PUBLISHED", label: "Published" },
    { value: "CLOSED", label: "Closed" },
    { value: "ARCHIVED", label: "Archived" },
  ];

  function renderAssessmentRow(assessment: AssessmentListItem) {
    const confirmationOpen = activeRemoval?.id === assessment.id;
    const closeConfirmationOpen = activeCloseId === assessment.id;
    const closePending =
      pendingCloseId === assessment.id && pendingOperation === "close";
    const archiveConfirmationOpen = activeArchiveId === assessment.id;
    const archivePending =
      pendingArchiveId === assessment.id && pendingOperation === "archive";
    const releaseConfirmationOpen = activeReleaseId === assessment.id;
    const releasePending =
      pendingReleaseId === assessment.id && pendingOperation === "release";
    const deletePending =
      pendingDeletionId === assessment.id && pendingOperation === "delete";
    const duplicatePending =
      pendingDuplicateId === assessment.id && pendingOperation === "duplicate";
    const uncertainTarget = uncertainRemoval?.id === assessment.id;

    return (
      <AssessmentCard
        key={assessment.id}
        assessment={assessment}
        confirmationOpen={confirmationOpen}
        closeConfirmationOpen={closeConfirmationOpen}
        archiveConfirmationOpen={archiveConfirmationOpen}
        releaseConfirmationOpen={releaseConfirmationOpen}
        closePending={closePending}
        archivePending={archivePending}
        releasePending={releasePending}
        deletePending={deletePending}
        duplicatePending={duplicatePending}
        editDisabled={pendingDeletionId === assessment.id || uncertainTarget}
        removeDisabled={
          activeRemoval !== null ||
          activeCloseId !== null ||
          activeArchiveId !== null ||
          activeReleaseId !== null ||
          uncertainRemoval !== null ||
          pendingOperation !== null
        }
        onStartClose={() => startClose(assessment)}
        onCancelClose={cancelClose}
        onConfirmClose={() => void confirmClose(assessment)}
        onStartArchive={() => startArchive(assessment)}
        onCancelArchive={cancelArchive}
        onConfirmArchive={() => void confirmArchive(assessment)}
        onStartRelease={() => startRelease(assessment)}
        onCancelRelease={cancelRelease}
        onConfirmRelease={() => void confirmRelease(assessment)}
        onStartRemoval={() => startRemoval(assessment)}
        onCancelRemoval={cancelRemoval}
        onConfirmRemoval={() => {
          if (activeRemoval?.id === assessment.id) {
            void confirmRemoval(activeRemoval);
          }
        }}
        onDuplicate={() => void duplicate(assessment)}
      />
    );
  }

  return (
    <section aria-labelledby="assessments-heading">
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2
              id="assessments-heading"
              className="text-xl font-semibold text-foreground"
            >
              Your assessments
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {items.length} {items.length === 1 ? "assessment" : "assessments"}
            </p>
          </div>
          <label className="relative block w-full sm:max-w-sm">
            <span className="sr-only">Search assessments</span>
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="search"
              value={searchQuery}
              disabled={viewControlsDisabled}
              onChange={(event) => {
                if (!viewControlsDisabled) setSearchQuery(event.target.value);
              }}
              placeholder="Search title, subject, or grade"
              className="h-11 w-full rounded-xl border border-input bg-background pr-3 pl-10 text-sm outline-none transition placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/20"
            />
          </label>
        </div>
        <div
          role="group"
          aria-label="Filter assessments by status"
          className="flex gap-2 overflow-x-auto pb-1"
        >
          {filters.map((filter) => (
            <Button
              key={filter.value}
              type="button"
              variant={activeFilter === filter.value ? "default" : "outline"}
              aria-pressed={activeFilter === filter.value}
              disabled={viewControlsDisabled}
              onClick={() => {
                if (!viewControlsDisabled) setActiveFilter(filter.value);
              }}
              className="h-10 shrink-0 rounded-lg px-3"
            >
              {filter.label}
              <span
                className={
                  activeFilter === filter.value
                    ? "rounded-full bg-white/20 px-1.5 py-0.5 text-xs"
                    : "rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"
                }
              >
                {counts[filter.value]}
              </span>
            </Button>
          ))}
        </div>
      </div>
      {hasOperationFeedback ? (
        <div className="mt-4">{operationFeedback}</div>
      ) : null}
      {filteredAssessments.length > 0 ? (
        <div
          role="table"
          aria-label={`${filters.find((filter) => filter.value === activeFilter)?.label ?? "Assessment"} assessments`}
          className="mt-4 min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-card [&>div:last-child>article]:border-b-0 dark:border-slate-800"
        >
          <div role="rowgroup" className="sr-only bg-muted/50 2xl:not-sr-only">
            <div
              role="row"
              className={`grid items-center gap-4 border-b border-slate-200 px-4 py-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase sm:px-5 dark:border-slate-800 ${ASSESSMENT_GRID_COLUMNS}`}
            >
              <span role="columnheader">Assessment</span>
              <span role="columnheader">Subject</span>
              <span role="columnheader">Grade</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Updated</span>
              <span role="columnheader" className="text-right">
                Actions
              </span>
            </div>
          </div>
          {filteredAssessments.map(renderAssessmentRow)}
        </div>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-6 py-10 text-center dark:border-slate-700">
          <h3 className="font-semibold text-foreground">No matching assessments</h3>
          <p className="mt-2 text-sm text-muted-foreground">
            Try another search or status filter.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSearchQuery("");
              setActiveFilter("CURRENT");
            }}
            className="mt-4 h-10 rounded-lg"
          >
            Clear filters
          </Button>
        </div>
      )}
    </section>
  );
}
