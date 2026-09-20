"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumCautionButton, CurriculumPositiveButton, CurriculumSecondaryButton,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog, DialogBody, DialogClose, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { setAdminParentLearnerLinkVerified } from "@/lib/admin-parent-links/client";
import type { AdminParentLearnerIdentity, AdminParentLearnerLink } from "@/lib/admin-parent-links/types";

function displayName(identity: AdminParentLearnerIdentity): string {
  return [identity.first_name, identity.last_name].filter(Boolean).join(" ") || identity.username;
}

function errorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Parent and learner links are available only to administrators.";
  if (status === 404) return "This relationship is no longer available. Reload the list.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not update this link. Please try again.";
}

interface Props {
  link: AdminParentLearnerLink;
  onOpenChange: (open: boolean) => void;
  onUpdated: (link: AdminParentLearnerLink) => void;
}

export function AdminParentLearnerLinkConfirmDialog({ link, onOpenChange, onUpdated }: Props) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const verifying = !link.is_verified;
  const action = verifying ? "Verify link" : "Mark unverified";

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function confirm() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await setAdminParentLearnerLinkVerified(link.id, verifying, controller.signal);
      if (controller.signal.aborted) return;
      if (result.ok) {
        onUpdated(result.data);
        onOpenChange(false);
      } else if (result.kind === "validation") {
        const errors = result.errors;
        setError(
          ("parent_id" in errors ? errors.parent_id?.[0] : undefined) ??
          ("student_id" in errors ? errors.student_id?.[0] : undefined) ??
          ("is_verified" in errors ? errors.is_verified?.[0] : undefined) ??
          ("non_field_errors" in errors ? errors.non_field_errors?.[0] : undefined) ??
          errorMessage(result.status),
        );
      } else {
        setError(errorMessage(result.status));
      }
    } catch (reason) {
      if (!controller.signal.aborted && !(reason instanceof DOMException && reason.name === "AbortError")) {
        setError(errorMessage(0));
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
      controllerRef.current = null;
    }
  }

  return (
    <Dialog open onOpenChange={(next, eventDetails) => {
      if (!next && pendingRef.current) { eventDetails.cancel(); return; }
      onOpenChange(next);
    }}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>{action}?</DialogTitle>
          <DialogDescription>
            {displayName(link.parent)} (@{link.parent.username}) and {displayName(link.student)} (@{link.student.username}).
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-4">
          <p className="text-sm leading-6 text-muted-foreground">
            {verifying
              ? "Verifying this relationship allows the Parent to access this learner through SkillTrack's existing approved report workflow."
              : "This immediately revokes relationship-based Parent access to this learner, including access to reports that require a currently verified link."}
          </p>
          {error ? <Alert variant="destructive" role="alert"><AlertDescription>{error}</AlertDescription></Alert> : null}
          <span role="status" aria-live="polite" className="sr-only">{pending ? "Updating link…" : ""}</span>
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<CurriculumSecondaryButton type="button" disabled={pending} />}>Cancel</DialogClose>
          {verifying ? (
            <CurriculumPositiveButton type="button" disabled={pending} onClick={() => void confirm()}>
              {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}{action}
            </CurriculumPositiveButton>
          ) : (
            <CurriculumCautionButton type="button" disabled={pending} onClick={() => void confirm()}>
              {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}{action}
            </CurriculumCautionButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
