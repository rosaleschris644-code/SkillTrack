"use client";

import { LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CurriculumPrimaryButton,
  CurriculumSecondaryButton,
  RequiredMark,
} from "@/components/academics/mutation-form-helpers";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog, DialogBody, DialogClose, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadAdminUsers } from "@/lib/accounts/client";
import type { AdminUserRecord } from "@/lib/accounts/types";
import { createAdminParentLearnerLink } from "@/lib/admin-parent-links/client";
import type { AdminParentLearnerLink } from "@/lib/admin-parent-links/types";

type Choices =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; parents: AdminUserRecord[]; learners: AdminUserRecord[] };

function displayName(user: AdminUserRecord): string {
  return [user.first_name, user.last_name].filter(Boolean).join(" ") || user.username;
}

function accountOption(user: AdminUserRecord): string {
  return `${displayName(user)} (@${user.username})${user.email ? ` · ${user.email}` : ""}`;
}

function errorMessage(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Parent and learner links are available only to administrators.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not create this link. Please try again.";
}

interface Props {
  onOpenChange: (open: boolean) => void;
  onCreated: (link: AdminParentLearnerLink) => void;
}

export function AdminParentLearnerLinkCreateDialog({ onOpenChange, onCreated }: Props) {
  const [choices, setChoices] = useState<Choices>({ kind: "loading" });
  const [retryKey, setRetryKey] = useState(0);
  const [parentId, setParentId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ parent_id?: string; student_id?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const parents = loadAdminUsers({ role: "PARENT", status: "active" }, controller.signal);
    const learners = loadAdminUsers({ role: "STUDENT", status: "active" }, controller.signal);
    void Promise.all([parents, learners]).then(([parentResult, learnerResult]) => {
      if (controller.signal.aborted) return;
      if (parentResult.ok && learnerResult.ok) {
        setChoices({
          kind: "loaded",
          parents: parentResult.data.filter((user) => user.role === "PARENT" && user.is_active),
          learners: learnerResult.data.filter((user) => user.role === "STUDENT" && user.is_active),
        });
      } else {
        setChoices({ kind: "error", message: errorMessage(parentResult.ok ? learnerResult.status : parentResult.status) });
      }
    }).catch(() => {
      if (!controller.signal.aborted) setChoices({ kind: "error", message: errorMessage(0) });
    });
    return () => controller.abort();
  }, [retryKey]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current || choices.kind !== "loaded") return;
    const parent = choices.parents.find((user) => String(user.id) === parentId);
    const learner = choices.learners.find((user) => String(user.id) === studentId);
    if (!parent || !learner) {
      setFieldErrors({
        ...(!parent ? { parent_id: "Select an active Parent account." } : {}),
        ...(!learner ? { student_id: "Select an active Learner account." } : {}),
      });
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setFieldErrors({});
    setFormError(null);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      const result = await createAdminParentLearnerLink(
        { parent_id: parent.id, student_id: learner.id }, controller.signal,
      );
      if (controller.signal.aborted) return;
      if (result.ok) {
        onCreated(result.data);
        onOpenChange(false);
      } else if (result.kind === "duplicate") {
        setFormError(result.data.detail);
      } else if (result.kind === "validation") {
        const errors = result.errors;
        setFieldErrors({
          parent_id: "parent_id" in errors ? errors.parent_id?.[0] : undefined,
          student_id: "student_id" in errors ? errors.student_id?.[0] : undefined,
        });
        setFormError("non_field_errors" in errors ? errors.non_field_errors?.[0] ?? null : null);
      } else {
        setFormError(errorMessage(result.status));
      }
    } catch (reason) {
      if (!controller.signal.aborted && !(reason instanceof DOMException && reason.name === "AbortError")) {
        setFormError(errorMessage(0));
      }
    } finally {
      pendingRef.current = false;
      setPending(false);
      controllerRef.current = null;
    }
  }

  const available = choices.kind === "loaded" && choices.parents.length > 0 && choices.learners.length > 0;

  return (
    <Dialog open onOpenChange={(next, eventDetails) => {
      if (!next && pendingRef.current) { eventDetails.cancel(); return; }
      onOpenChange(next);
    }}>
      <DialogContent closeDisabled={pending}>
        <DialogHeader>
          <DialogTitle>Link parent and learner</DialogTitle>
          <DialogDescription>
            New relationships start unverified. The Parent does not receive learner access until an administrator verifies the link.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={(event) => void submit(event)}>
          <DialogBody className="grid gap-5">
            {choices.kind === "loading" ? <p role="status">Loading active accounts…</p> : null}
            {choices.kind === "error" ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{choices.message} <button type="button" className="underline" onClick={() => { setChoices({ kind: "loading" }); setRetryKey((key) => key + 1); }}>Try again</button></AlertDescription>
              </Alert>
            ) : null}
            {choices.kind === "loaded" && !available ? (
              <p role="status" className="text-sm text-muted-foreground">An active Parent and an active Student account are required before creating a link.</p>
            ) : null}
            {formError ? <Alert variant="destructive" role="alert"><AlertDescription>{formError}</AlertDescription></Alert> : null}
            <div>
              <Label htmlFor="parent-link-parent">Parent account<RequiredMark /></Label>
              <Select id="parent-link-parent" value={parentId} required disabled={!available || pending}
                aria-invalid={Boolean(fieldErrors.parent_id)} aria-describedby={fieldErrors.parent_id ? "parent-link-parent-error" : undefined}
                onChange={(event) => { setParentId(event.target.value); setFieldErrors((current) => ({ ...current, parent_id: undefined })); }} className="mt-1.5 h-10">
                <option value="">Select a Parent</option>
                {choices.kind === "loaded" ? choices.parents.map((user) => <option key={user.id} value={user.id}>{accountOption(user)}</option>) : null}
              </Select>
              {fieldErrors.parent_id ? <p id="parent-link-parent-error" className="mt-1 text-sm text-destructive">{fieldErrors.parent_id}</p> : null}
            </div>
            <div>
              <Label htmlFor="parent-link-learner">Learner account<RequiredMark /></Label>
              <Select id="parent-link-learner" value={studentId} required disabled={!available || pending}
                aria-invalid={Boolean(fieldErrors.student_id)} aria-describedby={fieldErrors.student_id ? "parent-link-learner-error" : undefined}
                onChange={(event) => { setStudentId(event.target.value); setFieldErrors((current) => ({ ...current, student_id: undefined })); }} className="mt-1.5 h-10">
                <option value="">Select a Learner</option>
                {choices.kind === "loaded" ? choices.learners.map((user) => <option key={user.id} value={user.id}>{accountOption(user)}</option>) : null}
              </Select>
              {fieldErrors.student_id ? <p id="parent-link-learner-error" className="mt-1 text-sm text-destructive">{fieldErrors.student_id}</p> : null}
            </div>
          </DialogBody>
          <DialogFooter>
            <DialogClose render={<CurriculumSecondaryButton type="button" disabled={pending} />}>Cancel</DialogClose>
            <CurriculumPrimaryButton type="submit" disabled={!available || pending}>
              {pending ? <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> : null}
              {pending ? "Creating…" : "Create link"}
            </CurriculumPrimaryButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
