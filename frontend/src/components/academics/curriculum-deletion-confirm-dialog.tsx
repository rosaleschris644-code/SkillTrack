"use client";

import { CircleAlert, LoaderCircle, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumDestructiveButton,
  CurriculumSecondaryButton,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type {
  CurriculumDeleteResult,
  CurriculumDeletionPreviewResult,
} from "@/lib/academics/client";
import type {
  CurriculumDeletionError,
  CurriculumDeletionPreview,
} from "@/lib/academics/types";

type PreviewState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; data: CurriculumDeletionPreview };

interface CurriculumDeletionConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceLabel: string;
  recordName: string;
  previewDeletion: (
    signal: AbortSignal,
  ) => Promise<CurriculumDeletionPreviewResult>;
  deleteRecord: (signal: AbortSignal) => Promise<CurriculumDeleteResult>;
  onDeleted: () => void;
}

function describePreviewError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "You do not have permission to view this information.";
  }
  if (status === 404) return "This record no longer exists.";
  return "We could not check whether this record can be permanently deleted. Please try again.";
}

function describeDeleteError(error: CurriculumDeletionError): string {
  if (error.code) return error.detail;
  if (error.status === 401) return "Your session has expired. Sign in again.";
  if (error.status === 403) {
    return "You do not have permission to delete this record.";
  }
  if (error.status === 404) return "This record no longer exists.";
  return error.detail;
}

/**
 * Folds a 409 conflict's returned dependency details into the current
 * preview immediately, so the user sees why deletion just failed without
 * waiting on the follow-up refresh. `can_delete` is always forced to false
 * here — only a fresh, canonical preview response (never this synthesized
 * one) is allowed to re-enable the confirm action.
 */
function synthesizePreviewFromConflict(
  error: CurriculumDeletionError,
  previous: CurriculumDeletionPreview,
): CurriculumDeletionPreview {
  return {
    ...previous,
    is_active: error.code === "active_record" ? true : previous.is_active,
    requires_deactivation:
      error.code === "active_record" ? true : previous.requires_deactivation,
    has_blockers:
      error.code === "has_dependencies" ? true : previous.has_blockers,
    blocker_count: error.blocker_count ?? previous.blocker_count,
    can_delete: false,
    dependencies:
      error.dependencies.length > 0
        ? error.dependencies
        : previous.dependencies,
  };
}

/**
 * Shared permanent-deletion confirmation for every curriculum resource
 * (Grade Level today; Framework/Subject/Offering reuse this unchanged in
 * later stages). Deliberately separate from CurriculumStatusConfirmDialog —
 * deletion is irreversible and backend-gated by a preview check, neither of
 * which applies to the reversible Activate/Deactivate flow.
 */
export function CurriculumDeletionConfirmDialog({
  open,
  onOpenChange,
  resourceLabel,
  recordName,
  previewDeletion,
  deleteRecord,
  onDeleted,
}: CurriculumDeletionConfirmDialogProps) {
  const [previewState, setPreviewState] = useState<PreviewState>({
    status: "loading",
  });
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const previewRequestIdRef = useRef(0);
  const previewControllerRef = useRef<AbortController | null>(null);
  const deleteRequestIdRef = useRef(0);
  const deleteControllerRef = useRef<AbortController | null>(null);
  const deletePendingRef = useRef(false);

  /**
   * Render-time reset (React's documented pattern for adjusting state from a
   * changed prop — see useCurriculumList) rather than an effect: reopening
   * must show "loading" and clear any stale deletion error immediately, on
   * the same render as the `open` transition, not one tick later. This is
   * the only place preview/error state is reset to its "just opened" shape;
   * the effect below is left to do nothing but kick off the async request.
   */
  const [committedOpen, setCommittedOpen] = useState(open);
  if (committedOpen !== open) {
    setCommittedOpen(open);
    if (open) {
      setPreviewState({ status: "loading" });
      setDeleteError(null);
    }
  }

  /**
   * Starts the preview fetch. Contains no synchronous state update — every
   * setPreviewState call here happens inside a .then()/.catch() callback,
   * i.e. after the request microtask resolves, so this is safe to invoke
   * directly from an effect body without tripping
   * react-hooks/set-state-in-effect. Callers that also want the immediate
   * "loading" UI (the initial render-time reset above, and the Try again
   * click handler) set that themselves before calling this.
   */
  function startPreviewFetch() {
    previewControllerRef.current?.abort();
    const controller = new AbortController();
    previewControllerRef.current = controller;
    const requestId = ++previewRequestIdRef.current;

    previewDeletion(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || requestId !== previewRequestIdRef.current) {
          return;
        }
        setPreviewState(
          result.ok
            ? { status: "loaded", data: result.data }
            : { status: "error", message: describePreviewError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted || requestId !== previewRequestIdRef.current) {
          return;
        }
        setPreviewState({ status: "error", message: describePreviewError(0) });
      });

    return controller;
  }

  function retryPreview() {
    setPreviewState({ status: "loading" });
    startPreviewFetch();
  }

  useEffect(() => {
    if (!open) return;
    const controller = startPreviewFetch();
    return () => controller.abort();
    // Only `open` should trigger the initial/re-open fetch —
    // startPreviewFetch closes over the latest previewDeletion prop already.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      previewControllerRef.current?.abort();
      deleteControllerRef.current?.abort();
    };
  }, []);

  async function handleConfirmDelete() {
    if (deletePendingRef.current) return;
    if (previewState.status !== "loaded" || !previewState.data.can_delete) {
      return;
    }

    deletePendingRef.current = true;
    setIsDeleting(true);
    setDeleteError(null);

    const requestId = ++deleteRequestIdRef.current;
    const controller = new AbortController();
    deleteControllerRef.current = controller;
    const previewBeforeDelete = previewState;

    try {
      const result = await deleteRecord(controller.signal);
      if (controller.signal.aborted || requestId !== deleteRequestIdRef.current) {
        return;
      }

      if (result.ok) {
        onOpenChange(false);
        onDeleted();
        return;
      }

      setDeleteError(describeDeleteError(result.error));
      if (result.status === 409 && previewBeforeDelete.status === "loaded") {
        setPreviewState({
          status: "loaded",
          data: synthesizePreviewFromConflict(
            result.error,
            previewBeforeDelete.data,
          ),
        });
        startPreviewFetch();
      }
    } catch {
      if (controller.signal.aborted || requestId !== deleteRequestIdRef.current) {
        return;
      }
      setDeleteError(
        `We could not delete this ${resourceLabel} due to a connection problem. Please try again.`,
      );
    } finally {
      if (requestId === deleteRequestIdRef.current) {
        deletePendingRef.current = false;
        setIsDeleting(false);
      }
      deleteControllerRef.current = null;
    }
  }

  const previewData = previewState.status === "loaded" ? previewState.data : null;
  const isBlockedActive = previewData ? previewData.requires_deactivation : false;
  const isBlockedDependencies = previewData
    ? !previewData.requires_deactivation && previewData.has_blockers
    : false;
  const isAllowed = previewData ? previewData.can_delete : false;

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isDeleting) {
          eventDetails.cancel();
          return;
        }
        if (!next) {
          setDeleteError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isDeleting}>
        <DialogHeader>
          <DialogTitle>Permanently delete {resourceLabel}?</DialogTitle>
          <DialogDescription className="break-words [overflow-wrap:anywhere]">
            {previewState.status === "loading" ? (
              <>
                Checking whether this {resourceLabel} can be permanently
                deleted…
              </>
            ) : null}
            {previewState.status === "error" ? (
              <>
                We could not check whether this {resourceLabel} can be
                permanently deleted.
              </>
            ) : null}
            {isBlockedActive ? (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{recordName}&quot;
                </strong>{" "}
                is still active. Deactivate this {resourceLabel} before it can
                be permanently deleted.
              </>
            ) : null}
            {isBlockedDependencies ? (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{recordName}&quot;
                </strong>{" "}
                still has dependent data and cannot be permanently deleted.
              </>
            ) : null}
            {isAllowed ? (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{recordName}&quot;
                </strong>{" "}
                will be permanently deleted. This action is permanent and
                cannot be undone. To preserve this record instead, deactivate
                it rather than deleting it.
              </>
            ) : null}
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {previewState.status === "loading" ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              Checking dependencies…
            </div>
          ) : null}

          {previewState.status === "error" ? (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertTitle>This could not be checked.</AlertTitle>
              <AlertDescription>
                <p>{previewState.message}</p>
                <CurriculumSecondaryButton
                  type="button"
                  size="sm"
                  className="mt-1 h-9 px-3"
                  onClick={retryPreview}
                >
                  <RotateCw aria-hidden="true" className="size-4" />
                  Try again
                </CurriculumSecondaryButton>
              </AlertDescription>
            </Alert>
          ) : null}

          {isBlockedDependencies && previewData ? (
            <div>
              <p className="text-sm font-medium text-foreground">
                {previewData.blocker_count}{" "}
                {previewData.blocker_count === 1 ? "dependency" : "dependencies"}{" "}
                must be removed first:
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {previewData.dependencies.map((dependency) => (
                  <li key={dependency.code} className="break-words">
                    {dependency.code === "curriculum_subject_offerings" ? "Subjects by Grade" : dependency.label} ({dependency.count})
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {deleteError ? (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <CircleAlert aria-hidden="true" />
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          ) : null}

          <span role="status" aria-live="polite" className="sr-only">
            {isDeleting ? "Deleting…" : ""}
          </span>
        </DialogBody>
        <DialogFooter>
          <DialogClose
            render={
              <CurriculumSecondaryButton type="button" disabled={isDeleting} />
            }
          >
            Cancel
          </DialogClose>
          <CurriculumDestructiveButton
            type="button"
            disabled={!isAllowed || isDeleting}
            onClick={() => void handleConfirmDelete()}
          >
            {isDeleting ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="size-4" />
            )}
            {isDeleting ? "Deleting…" : "Permanently delete"}
          </CurriculumDestructiveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
