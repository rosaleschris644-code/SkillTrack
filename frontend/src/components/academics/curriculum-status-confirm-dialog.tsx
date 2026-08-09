"use client";

import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";

import {
  CurriculumCautionButton,
  CurriculumPositiveButton,
  CurriculumSecondaryButton,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

export interface CurriculumStatusChangeResult {
  ok: boolean;
  errorMessage: string | null;
}

interface CurriculumStatusConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  resourceLabel: string;
  recordName: string;
  isCurrentlyActive: boolean;
  onConfirm: () => Promise<CurriculumStatusChangeResult>;
}

/**
 * Shared Activate/Deactivate confirmation for both Grade Levels and
 * Frameworks — deactivation only hides a record from the active-only view
 * and is always reversible, so this deliberately avoids any delete-style
 * wording.
 */
export function CurriculumStatusConfirmDialog({
  open,
  onOpenChange,
  resourceLabel,
  recordName,
  isCurrentlyActive,
  onConfirm,
}: CurriculumStatusConfirmDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);

  const actionLabel = isCurrentlyActive ? "Deactivate" : "Activate";
  const pendingLabel = isCurrentlyActive ? "Deactivating…" : "Activating…";

  async function handleConfirm() {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setIsPending(true);
    setError(null);

    try {
      const result = await onConfirm();
      if (result.ok) {
        onOpenChange(false);
      } else {
        setError(
          result.errorMessage ??
            "We could not update this record. Please try again.",
        );
      }
    } finally {
      pendingRef.current = false;
      setIsPending(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next, eventDetails) => {
        if (!next && isPending) {
          eventDetails.cancel();
          return;
        }
        if (!next) {
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>
            {actionLabel} {resourceLabel}?
          </DialogTitle>
          <DialogDescription>
            {isCurrentlyActive ? (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{recordName}&quot;
                </strong>{" "}
                will no longer appear in the active-only view. You can
                reactivate it at any time.
              </>
            ) : (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{recordName}&quot;
                </strong>{" "}
                will become active again and appear in the active-only view.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error ? (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <span role="status" aria-live="polite" className="sr-only">
            {isPending ? pendingLabel : ""}
          </span>
        </DialogBody>
        <DialogFooter>
          <DialogClose
            render={<CurriculumSecondaryButton type="button" disabled={isPending} />}
          >
            Cancel
          </DialogClose>
          {isCurrentlyActive ? (
            <CurriculumCautionButton
              type="button"
              disabled={isPending}
              onClick={() => void handleConfirm()}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {isPending ? pendingLabel : actionLabel}
            </CurriculumCautionButton>
          ) : (
            <CurriculumPositiveButton
              type="button"
              disabled={isPending}
              onClick={() => void handleConfirm()}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : null}
              {isPending ? pendingLabel : actionLabel}
            </CurriculumPositiveButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
