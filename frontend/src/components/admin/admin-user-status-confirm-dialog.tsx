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
import { updateAdminUserStatus } from "@/lib/accounts/client";
import type { AdminUserRecord } from "@/lib/accounts/types";

function mutationErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "User administration is available only to administrators.";
  }
  if (status === 404) {
    return "This account is unavailable or no longer exists.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not update this account. Please try again.";
}

interface AdminUserStatusConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUserRecord;
  onUpdated: (user: AdminUserRecord) => void;
}

/** Shared Activate/Deactivate confirmation for the Admin Users list —
 * deactivation only prevents sign-in and is always reversible, so this
 * deliberately avoids any delete-style wording. Mirrors the established
 * CurriculumStatusConfirmDialog pattern. */
export function AdminUserStatusConfirmDialog({
  open,
  onOpenChange,
  user,
  onUpdated,
}: AdminUserStatusConfirmDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);

  const isCurrentlyActive = user.is_active;
  const actionLabel = isCurrentlyActive ? "Deactivate" : "Activate";
  const pendingLabel = isCurrentlyActive ? "Deactivating…" : "Activating…";

  async function handleConfirm() {
    if (pendingRef.current) {
      return;
    }
    pendingRef.current = true;
    setIsPending(true);
    setError(null);

    const controller = new AbortController();
    try {
      const result = await updateAdminUserStatus(
        user.id,
        !isCurrentlyActive,
        controller.signal,
      );
      if (result.ok) {
        onUpdated(result.data);
        onOpenChange(false);
        return;
      }
      setError(
        result.nonFieldError ??
          Object.values(result.fieldErrors)[0] ??
          mutationErrorMessage(result.status),
      );
    } catch {
      setError(mutationErrorMessage(0));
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
          <DialogTitle>{actionLabel} this account?</DialogTitle>
          <DialogDescription>
            {isCurrentlyActive ? (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{user.username}&quot;
                </strong>{" "}
                will no longer be able to sign in. You can reactivate this
                account at any time.
              </>
            ) : (
              <>
                <strong className="font-semibold text-foreground">
                  &quot;{user.username}&quot;
                </strong>{" "}
                will be able to sign in again.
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
