"use client";

import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";

import {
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
import { activateAcademicYear } from "@/lib/academics/client";
import type { AcademicYearRecord } from "@/lib/academics/types";

function activationErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This School Year is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not activate the School Year. Please try again.";
}

interface SchoolYearActivateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  academicYear: AcademicYearRecord;
  onActivated: (record: AcademicYearRecord) => void;
}

export function SchoolYearActivateDialog({
  open,
  onOpenChange,
  academicYear,
  onActivated,
}: SchoolYearActivateDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);

  async function handleConfirm() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsPending(true);
    setError(null);

    const controller = new AbortController();
    try {
      const result = await activateAcademicYear(
        academicYear.id,
        controller.signal,
      );
      if (result.ok && result.status === 200) {
        onActivated(result.data);
        onOpenChange(false);
        return;
      }
      const status = result.ok ? 502 : result.status;
      setError(
        (!result.ok && result.nonFieldError) ||
          activationErrorMessage(status),
      );
    } catch {
      setError(activationErrorMessage(0));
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
        if (!next) setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>Activate this School Year?</DialogTitle>
          <DialogDescription>
            <strong className="font-semibold text-foreground">
              &quot;{academicYear.name}&quot;
            </strong>{" "}
            will become the current School Year. Any previously active School
            Year will be made inactive automatically.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error ? (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <span role="status" aria-live="polite" className="sr-only">
            {isPending ? "Activating…" : ""}
          </span>
        </DialogBody>
        <DialogFooter>
          <DialogClose
            render={
              <CurriculumSecondaryButton type="button" disabled={isPending} />
            }
          >
            Cancel
          </DialogClose>
          <CurriculumPositiveButton
            type="button"
            disabled={isPending}
            onClick={() => void handleConfirm()}
          >
            {isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : null}
            {isPending ? "Activating…" : "Activate School Year"}
          </CurriculumPositiveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
