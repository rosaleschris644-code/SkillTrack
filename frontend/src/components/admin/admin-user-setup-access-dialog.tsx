"use client";

import { Clipboard, KeyRound, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { issueAdminAccountSetupToken } from "@/lib/accounts/client";
import type { AdminUserRecord, ManagedRole } from "@/lib/accounts/types";

const ROLE_LABELS: Record<ManagedRole, string> = {
  TEACHER: "Teacher",
  STUDENT: "Student",
  PARENT: "Parent",
};

interface GeneratedSetupLink {
  url: string;
  expiresAt: string;
}

interface CopyFeedback {
  kind: "success" | "error";
  message: string;
}

interface AdminUserSetupAccessDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUserRecord;
}

function displayName(user: AdminUserRecord): string {
  const full = [user.first_name, user.last_name].filter(Boolean).join(" ");
  return full || user.username;
}

function formatExpiry(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function mutationErrorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "User administration is available only to administrators.";
  }
  if (status === 404) return "This user is no longer available.";
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not generate a setup link. Please try again.";
}

export function AdminUserSetupAccessDialog({
  open,
  onOpenChange,
  user,
}: AdminUserSetupAccessDialogProps) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generated, setGenerated] = useState<GeneratedSetupLink | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const copyGenerationRef = useRef(0);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  function focusError() {
    window.requestAnimationFrame(() => errorRef.current?.focus());
  }

  function clearSensitiveState() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    requestGenerationRef.current += 1;
    copyGenerationRef.current += 1;
    pendingRef.current = false;
    setIsPending(false);
    setError(null);
    setGenerated(null);
    setCopyFeedback(null);
  }

  async function handleGenerate() {
    if (pendingRef.current) return;

    pendingRef.current = true;
    setIsPending(true);
    setError(null);
    setCopyFeedback(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;

    try {
      const result = await issueAdminAccountSetupToken(user.id, controller.signal);
      if (
        !mountedRef.current ||
        controller.signal.aborted ||
        requestGenerationRef.current !== generation
      ) {
        return;
      }

      if (result.ok && result.status === 201) {
        setGenerated({
          url: `${window.location.origin}/setup#token=${encodeURIComponent(result.data.token)}`,
          expiresAt: result.data.expires_at,
        });
        return;
      }

      const status = result.ok ? 502 : result.status;
      const statusMessage = mutationErrorMessage(status);
      const safeMutationMessage = result.ok
        ? null
        : result.nonFieldError ?? Object.values(result.fieldErrors)[0] ?? null;
      setError(
        [401, 403, 404, 503].includes(status)
          ? statusMessage
          : safeMutationMessage ?? statusMessage,
      );
      focusError();
    } catch (reason: unknown) {
      if (
        controller.signal.aborted ||
        (reason instanceof DOMException && reason.name === "AbortError")
      ) {
        return;
      }
      if (mountedRef.current && requestGenerationRef.current === generation) {
        setError(mutationErrorMessage(0));
        focusError();
      }
    } finally {
      if (requestGenerationRef.current === generation) {
        pendingRef.current = false;
        controllerRef.current = null;
        if (mountedRef.current) setIsPending(false);
      }
    }
  }

  async function handleCopy() {
    if (!generated) return;

    setCopyFeedback(null);
    const copyGeneration = copyGenerationRef.current + 1;
    copyGenerationRef.current = copyGeneration;
    try {
      if (!navigator.clipboard) {
        throw new Error("Clipboard unavailable");
      }
      await navigator.clipboard.writeText(generated.url);
      if (
        mountedRef.current &&
        copyGenerationRef.current === copyGeneration
      ) {
        setCopyFeedback({ kind: "success", message: "Setup link copied." });
      }
    } catch {
      if (
        mountedRef.current &&
        copyGenerationRef.current === copyGeneration
      ) {
        setCopyFeedback({
          kind: "error",
          message: "We could not copy the setup link. Select and copy it manually.",
        });
      }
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
        if (!next) clearSensitiveState();
        onOpenChange(next);
      }}
    >
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>Set up account access</DialogTitle>
          <DialogDescription>
            Create a one-time setup link so this user can choose a password.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="grid gap-4">
          <div className="rounded-xl border border-border bg-muted/40 p-4">
            <p className="font-semibold text-foreground">{displayName(user)}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              @{user.username} · {ROLE_LABELS[user.role]}
            </p>
          </div>

          {!generated ? (
            <>
              <Alert>
                <TriangleAlert aria-hidden="true" />
                <AlertTitle>Before generating a new link</AlertTitle>
                <AlertDescription>
                  Any previous unused setup link for this account will stop
                  working.
                </AlertDescription>
              </Alert>
              {!user.is_active ? (
                <p className="text-sm text-muted-foreground">
                  This account is inactive and cannot sign in until it is
                  activated.
                </p>
              ) : null}
            </>
          ) : (
            <>
              <Alert variant="success" role="status" aria-live="polite">
                <AlertDescription>
                  The setup link is ready. This link is shown only once. Copy
                  it before closing.
                </AlertDescription>
              </Alert>
              <div>
                <Label htmlFor="admin-user-setup-link">Setup link</Label>
                <Input
                  id="admin-user-setup-link"
                  value={generated.url}
                  readOnly
                  className="mt-1.5 h-10 font-mono text-xs"
                />
              </div>
              <p className="text-sm text-muted-foreground">
                Expires {" "}
                <time dateTime={generated.expiresAt}>
                  {formatExpiry(generated.expiresAt)}
                </time>
              </p>
              {copyFeedback ? (
                <Alert
                  variant={copyFeedback.kind === "error" ? "destructive" : "success"}
                  role={copyFeedback.kind === "error" ? "alert" : "status"}
                  aria-live={copyFeedback.kind === "error" ? "assertive" : "polite"}
                >
                  <AlertDescription>{copyFeedback.message}</AlertDescription>
                </Alert>
              ) : null}
            </>
          )}

          {error ? (
            <Alert
              ref={errorRef}
              variant="destructive"
              role="alert"
              aria-live="assertive"
              tabIndex={-1}
              className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"
            >
              <AlertTitle>We could not generate the link.</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <span role="status" aria-live="polite" className="sr-only">
            {isPending ? "Generating…" : ""}
          </span>
        </DialogBody>

        <DialogFooter>
          <DialogClose
            render={
              <CurriculumSecondaryButton type="button" disabled={isPending} />
            }
          >
            {generated ? "Done" : "Cancel"}
          </DialogClose>
          {generated ? (
            <CurriculumPrimaryButton
              type="button"
              onClick={() => void handleCopy()}
            >
              <Clipboard aria-hidden="true" className="size-4" />
              Copy setup link
            </CurriculumPrimaryButton>
          ) : (
            <CurriculumPrimaryButton
              type="button"
              disabled={isPending}
              onClick={() => void handleGenerate()}
            >
              {isPending ? (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              ) : (
                <KeyRound aria-hidden="true" className="size-4" />
              )}
              {isPending ? "Generating…" : "Generate setup link"}
            </CurriculumPrimaryButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
