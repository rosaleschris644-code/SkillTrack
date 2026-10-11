"use client";

import { Clipboard, KeyRound, LoaderCircle, Mail, Save, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { CurriculumPrimaryButton, CurriculumSecondaryButton } from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogBody, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { issueAdminAccountSetupToken, sendAdminAccountSetupInvitation, sendAdminPasswordReset, updateAdminUserEmail } from "@/lib/accounts/client";
import type { AdminUserRecord, ManagedRole } from "@/lib/accounts/types";

const ROLE_LABELS: Record<ManagedRole, string> = { TEACHER: "Teacher", STUDENT: "Student", PARENT: "Parent" };
interface GeneratedSetupLink { url: string; expiresAt: string }
interface InvitationConfirmation { recipient: string; expiresAt: string; kind: "setup" | "reset" }
interface CopyFeedback { kind: "success" | "error"; message: string }
type MutationKind = "save-email" | "send-email" | "send-reset" | "generate-link";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: AdminUserRecord;
  onUserUpdated?: (user: AdminUserRecord) => void;
}

function displayName(user: AdminUserRecord) {
  return [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
}

function formatExpiry(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function statusErrorMessage(status: number, action: MutationKind) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "User administration is available only to administrators.";
  if (status === 404) return "This user is no longer available.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  if (action === "save-email") return "We could not save this email address. Please try again.";
  if (action === "send-email") return "We could not send the setup invitation. Please try again.";
  if (action === "send-reset") return "We could not send the password reset. Please try again.";
  return "We could not generate a setup link. Please try again.";
}

export function AdminUserSetupAccessDialog({ open, onOpenChange, user, onUserUpdated }: Props) {
  const [persistedUser, setPersistedUser] = useState(user);
  const [emailDraft, setEmailDraft] = useState(user.email);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailSavedMessage, setEmailSavedMessage] = useState<string | null>(null);
  const [pendingKind, setPendingKind] = useState<MutationKind | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [invitation, setInvitation] = useState<InvitationConfirmation | null>(null);
  const [generated, setGenerated] = useState<GeneratedSetupLink | null>(null);
  const [copyFeedback, setCopyFeedback] = useState<CopyFeedback | null>(null);
  const pendingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef<AbortController | null>(null);
  const requestGenerationRef = useRef(0);
  const copyGenerationRef = useRef(0);
  const errorRef = useRef<HTMLDivElement>(null);

  const isPending = pendingKind !== null;
  const emailChanged = emailDraft !== persistedUser.email;
  const canSendInvitation = persistedUser.email.trim().length > 0 && !emailChanged && !isPending;
  const setupAvailable = persistedUser.setup_available === true;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      requestGenerationRef.current += 1;
    };
  }, []);

  function focusError() { window.requestAnimationFrame(() => errorRef.current?.focus()); }

  function beginMutation(kind: MutationKind) {
    if (pendingRef.current) return null;
    pendingRef.current = true;
    setPendingKind(kind);
    setError(null);
    setEmailSavedMessage(null);
    setCopyFeedback(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    const generation = requestGenerationRef.current + 1;
    requestGenerationRef.current = generation;
    return { controller, generation };
  }

  function isCurrent(controller: AbortController, generation: number) {
    return mountedRef.current && !controller.signal.aborted && requestGenerationRef.current === generation;
  }

  function finishMutation(generation: number) {
    if (requestGenerationRef.current !== generation) return;
    pendingRef.current = false;
    controllerRef.current = null;
    if (mountedRef.current) setPendingKind(null);
  }

  function clearTransientState() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    requestGenerationRef.current += 1;
    copyGenerationRef.current += 1;
    pendingRef.current = false;
    setPendingKind(null);
    setEmailDraft(persistedUser.email);
    setEmailError(null);
    setEmailSavedMessage(null);
    setError(null);
    setInvitation(null);
    setGenerated(null);
    setCopyFeedback(null);
  }

  async function handleSaveEmail() {
    if (!emailChanged) return;
    const request = beginMutation("save-email");
    if (!request) return;
    setEmailError(null);
    try {
      const result = await updateAdminUserEmail(persistedUser.id, emailDraft, request.controller.signal);
      if (!isCurrent(request.controller, request.generation)) return;
      if (result.ok) {
        setPersistedUser(result.data);
        setEmailDraft(result.data.email);
        setEmailSavedMessage(result.data.email ? "Email address saved." : "Email address cleared.");
        onUserUpdated?.(result.data);
        return;
      }
      setEmailError(result.fieldErrors.email ?? null);
      if (!result.fieldErrors.email) {
        setError(statusErrorMessage(result.status, "save-email"));
        focusError();
      }
    } catch (reason: unknown) {
      if (request.controller.signal.aborted || (reason instanceof DOMException && reason.name === "AbortError")) return;
      if (isCurrent(request.controller, request.generation)) {
        setError(statusErrorMessage(0, "save-email"));
        focusError();
      }
    } finally { finishMutation(request.generation); }
  }

  async function handleSendInvitation() {
    if (!canSendInvitation || !setupAvailable) return;
    const recipient = persistedUser.email;
    const request = beginMutation("send-email");
    if (!request) return;
    setEmailError(null);
    try {
      const result = await sendAdminAccountSetupInvitation(persistedUser.id, request.controller.signal);
      if (!isCurrent(request.controller, request.generation)) return;
      if (result.ok) {
        setInvitation({ recipient, expiresAt: result.data.expires_at, kind: "setup" });
        return;
      }
      setEmailError(result.fieldErrors.email ?? null);
      if (!result.fieldErrors.email) {
        setError(statusErrorMessage(result.status, "send-email"));
        focusError();
      }
    } catch (reason: unknown) {
      if (request.controller.signal.aborted || (reason instanceof DOMException && reason.name === "AbortError")) return;
      if (isCurrent(request.controller, request.generation)) {
        setError(statusErrorMessage(0, "send-email"));
        focusError();
      }
    } finally { finishMutation(request.generation); }
  }

  async function handleSendReset() {
    if (!canSendInvitation || setupAvailable || !persistedUser.is_active) return;
    const recipient = persistedUser.email;
    const request = beginMutation("send-reset");
    if (!request) return;
    try {
      const result = await sendAdminPasswordReset(persistedUser.id, request.controller.signal);
      if (!isCurrent(request.controller, request.generation)) return;
      if (result.ok) {
        setInvitation({ recipient, expiresAt: result.data.expires_at, kind: "reset" });
        return;
      }
      setEmailError(result.fieldErrors.email ?? null);
      if (!result.fieldErrors.email) {
        setError(statusErrorMessage(result.status, "send-reset"));
        focusError();
      }
    } catch (reason: unknown) {
      if (request.controller.signal.aborted || (reason instanceof DOMException && reason.name === "AbortError")) return;
      if (isCurrent(request.controller, request.generation)) {
        setError(statusErrorMessage(0, "send-reset"));
        focusError();
      }
    } finally { finishMutation(request.generation); }
  }

  async function handleGenerate() {
    if (!setupAvailable) return;
    const request = beginMutation("generate-link");
    if (!request) return;
    try {
      const result = await issueAdminAccountSetupToken(persistedUser.id, request.controller.signal);
      if (!isCurrent(request.controller, request.generation)) return;
      if (result.ok && result.status === 201) {
        setGenerated({ url: `${window.location.origin}/setup#token=${encodeURIComponent(result.data.token)}`, expiresAt: result.data.expires_at });
        return;
      }
      const status = result.ok ? 502 : result.status;
      const safeMessage = result.ok ? null : result.nonFieldError ?? Object.values(result.fieldErrors)[0] ?? null;
      setError([401, 403, 404, 503].includes(status) ? statusErrorMessage(status, "generate-link") : safeMessage ?? statusErrorMessage(status, "generate-link"));
      focusError();
    } catch (reason: unknown) {
      if (request.controller.signal.aborted || (reason instanceof DOMException && reason.name === "AbortError")) return;
      if (isCurrent(request.controller, request.generation)) {
        setError(statusErrorMessage(0, "generate-link"));
        focusError();
      }
    } finally { finishMutation(request.generation); }
  }

  async function handleCopy() {
    if (!generated) return;
    setCopyFeedback(null);
    const copyGeneration = copyGenerationRef.current + 1;
    copyGenerationRef.current = copyGeneration;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(generated.url);
      if (mountedRef.current && copyGenerationRef.current === copyGeneration) setCopyFeedback({ kind: "success", message: "Setup link copied." });
    } catch {
      if (mountedRef.current && copyGenerationRef.current === copyGeneration) setCopyFeedback({ kind: "error", message: "We could not copy the setup link. Select and copy it manually." });
    }
  }

  const showingOutcome = Boolean(invitation || generated);
  return (
    <Dialog open={open} onOpenChange={(next, details) => {
      if (!next && isPending) { details.cancel(); return; }
      if (!next) clearTransientState();
      onOpenChange(next);
    }}>
      <DialogContent closeDisabled={isPending}>
        <DialogHeader>
          <DialogTitle>Set up account access</DialogTitle>
          <DialogDescription>{setupAvailable ? "Send an invitation or create a one-time setup link so this user can choose a password." : "Send a password reset to an existing account holder."}</DialogDescription>
        </DialogHeader>
        <DialogBody className="grid gap-4">
          <div className="rounded-xl border border-border bg-muted/40 p-4">
            <p className="font-semibold text-foreground">{displayName(persistedUser)}</p>
            <p className="mt-1 text-sm text-muted-foreground">@{persistedUser.username} · {ROLE_LABELS[persistedUser.role]}</p>
          </div>
          {!persistedUser.is_active ? <p className="text-sm text-muted-foreground">{setupAvailable ? "This account is inactive. After password setup, an administrator must activate it before sign-in." : "This account is inactive and cannot sign in until an administrator reactivates it."}</p> : setupAvailable ? <p className="text-sm text-muted-foreground">This roster account is active but cannot sign in until password setup is complete.</p> : null}

          {!showingOutcome ? <>
            {setupAvailable ? <Alert>
              <TriangleAlert aria-hidden="true" />
              <AlertTitle>Before sending a new invitation</AlertTitle>
              <AlertDescription>Sending a new setup email or generating a new setup link makes any previous unused setup link for this account stop working.</AlertDescription>
            </Alert> : null}
            <section aria-labelledby="setup-email-heading" className="grid gap-3">
              <div>
                <h3 id="setup-email-heading" className="font-semibold">{setupAvailable ? "Email invitation" : "Password reset email"}</h3>
                <p className="text-sm text-muted-foreground">Save an address, then send the one-time {setupAvailable ? "invitation" : "password reset"} explicitly.</p>
              </div>
              <div>
                <Label htmlFor="admin-user-setup-email">Email</Label>
                <Input id="admin-user-setup-email" type="email" autoComplete="email" value={emailDraft} disabled={isPending} aria-invalid={Boolean(emailError)} aria-describedby={emailError ? "admin-user-setup-email-error" : undefined} onChange={(event) => {
                  setEmailDraft(event.target.value);
                  setEmailError(null);
                  setEmailSavedMessage(null);
                  setError(null);
                }} className="mt-1.5 h-10" />
                {emailError ? <p id="admin-user-setup-email-error" className="mt-1.5 text-sm text-destructive">{emailError}</p> : null}
              </div>
              {emailSavedMessage ? <p role="status" aria-live="polite" className="text-sm text-emerald-700 dark:text-emerald-300">{emailSavedMessage}</p> : null}
              <div className="flex flex-wrap gap-2">
                <CurriculumSecondaryButton type="button" disabled={!emailChanged || isPending} onClick={() => void handleSaveEmail()}>
                  {pendingKind === "save-email" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Save aria-hidden="true" className="size-4" />}
                  {pendingKind === "save-email" ? "Saving…" : "Save email"}
                </CurriculumSecondaryButton>
                {setupAvailable ? <CurriculumPrimaryButton type="button" disabled={!canSendInvitation} onClick={() => void handleSendInvitation()}>
                  {pendingKind === "send-email" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <Mail aria-hidden="true" className="size-4" />}
                  {pendingKind === "send-email" ? "Sending…" : "Send setup email"}
                </CurriculumPrimaryButton> : <CurriculumSecondaryButton type="button" disabled={!canSendInvitation || !persistedUser.is_active} onClick={() => void handleSendReset()}>
                  {pendingKind === "send-reset" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <KeyRound aria-hidden="true" className="size-4" />}
                  {pendingKind === "send-reset" ? "Sending…" : "Send password reset"}
                </CurriculumSecondaryButton>}
              </div>
              {emailChanged ? <p className="text-sm text-muted-foreground">Save the email change before sending {setupAvailable ? "an invitation" : "a password reset"}.</p> : null}
              {!emailChanged && !persistedUser.email.trim() ? <p className="text-sm text-muted-foreground">Save an email address to enable {setupAvailable ? "email invitations" : "password resets"}.</p> : null}
            </section>
            {setupAvailable ? <section aria-labelledby="manual-setup-heading" className="grid gap-2 border-t border-border pt-4">
              <div>
                <h3 id="manual-setup-heading" className="font-semibold">Manual setup-link fallback</h3>
                <p className="text-sm text-muted-foreground">For a Student without email, verify the learner through the school&apos;s approved process before sharing a one-time link through a trusted channel.</p>
              </div>
              <div><CurriculumSecondaryButton type="button" disabled={isPending} onClick={() => void handleGenerate()}>
                {pendingKind === "generate-link" ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : <KeyRound aria-hidden="true" className="size-4" />}
                {pendingKind === "generate-link" ? "Generating…" : "Generate setup link"}
              </CurriculumSecondaryButton></div>
            </section> : null}
          </> : invitation ? (
            <Alert variant="success" role="status" aria-live="polite">
              <AlertTitle>{invitation.kind === "reset" ? "Password reset sent" : "Setup invitation sent"}</AlertTitle>
              <AlertDescription><span className="block">{invitation.kind === "reset" ? "Password reset email" : "Setup email"} sent to {invitation.recipient}.</span><span className="mt-1 block">Expires <time dateTime={invitation.expiresAt}>{formatExpiry(invitation.expiresAt)}</time></span></AlertDescription>
            </Alert>
          ) : generated ? <>
            <Alert variant="success" role="status" aria-live="polite"><AlertDescription>The setup link is ready. This link is shown only once. Copy it before closing.</AlertDescription></Alert>
            <div><Label htmlFor="admin-user-setup-link">Setup link</Label><Input id="admin-user-setup-link" value={generated.url} readOnly className="mt-1.5 h-10 font-mono text-xs" /></div>
            <p className="text-sm text-muted-foreground">Expires <time dateTime={generated.expiresAt}>{formatExpiry(generated.expiresAt)}</time></p>
            {copyFeedback ? <Alert variant={copyFeedback.kind === "error" ? "destructive" : "success"} role={copyFeedback.kind === "error" ? "alert" : "status"} aria-live={copyFeedback.kind === "error" ? "assertive" : "polite"}><AlertDescription>{copyFeedback.message}</AlertDescription></Alert> : null}
          </> : null}

          {error ? <Alert ref={errorRef} variant="destructive" role="alert" aria-live="assertive" tabIndex={-1} className="outline-none focus-visible:ring-3 focus-visible:ring-destructive/30"><AlertTitle>We could not complete this request.</AlertTitle><AlertDescription>{error}</AlertDescription></Alert> : null}
          <span role="status" aria-live="polite" className="sr-only">{pendingKind === "save-email" ? "Saving email…" : pendingKind === "send-email" ? "Sending setup email…" : pendingKind === "send-reset" ? "Sending password reset…" : pendingKind === "generate-link" ? "Generating setup link…" : ""}</span>
        </DialogBody>
        <DialogFooter>
          <DialogClose render={<CurriculumSecondaryButton type="button" disabled={isPending} />}>{showingOutcome ? "Done" : "Cancel"}</DialogClose>
          {generated ? <CurriculumPrimaryButton type="button" onClick={() => void handleCopy()}><Clipboard aria-hidden="true" className="size-4" />Copy setup link</CurriculumPrimaryButton> : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
