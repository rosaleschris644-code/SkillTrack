"use client";

import { LoaderCircle, Trash2 } from "lucide-react";
import { useRef, useState } from "react";

import {
  CurriculumDestructiveButton,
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
import { deleteTeacherClassAssignment } from "@/lib/academics/client";
import type { TeacherClassAssignmentRecord } from "@/lib/academics/types";

interface TeacherClassAssignmentRemoveDialogProps {
  open: boolean;
  assignment: TeacherClassAssignmentRecord;
  onOpenChange: (open: boolean) => void;
  onRemoved: () => void;
}

function deleteErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "School setup is available only to administrators.";
  }
  if (status === 404) return "This teacher assignment is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not remove the teacher assignment. Please try again.";
}

export function TeacherClassAssignmentRemoveDialog({
  open,
  assignment,
  onOpenChange,
  onRemoved,
}: TeacherClassAssignmentRemoveDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);

  async function handleRemove() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsPending(true);
    setError(null);
    const controller = new AbortController();
    let removed = false;

    try {
      const result = await deleteTeacherClassAssignment(
        assignment.id,
        controller.signal,
      );
      if (result.ok && result.status === 204) {
        removed = true;
      } else {
        const message = result.ok
          ? null
          : result.nonFieldError || Object.values(result.fieldErrors)[0];
        setError(
          message || deleteErrorMessage(result.ok ? 502 : result.status),
        );
      }
    } catch {
      setError(deleteErrorMessage(0));
    } finally {
      pendingRef.current = false;
      setIsPending(false);
    }

    if (removed) {
      onOpenChange(false);
      onRemoved();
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
          <DialogTitle>Remove Teacher Assignment</DialogTitle>
          <DialogDescription>
            This permanently removes the assignment for{" "}
            <strong className="font-semibold text-foreground">
              @{assignment.teacher.username}
            </strong>
            . To preserve teaching history, edit the End date instead.
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          {error ? (
            <Alert variant="destructive" role="alert" aria-live="assertive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <span role="status" aria-live="polite" className="sr-only">
            {isPending ? "Removing…" : ""}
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
          <CurriculumDestructiveButton
            type="button"
            disabled={isPending}
            onClick={() => void handleRemove()}
          >
            {isPending ? (
              <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            ) : (
              <Trash2 aria-hidden="true" className="size-4" />
            )}
            {isPending ? "Removing…" : "Remove Assignment"}
          </CurriculumDestructiveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
