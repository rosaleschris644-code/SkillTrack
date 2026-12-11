"use client";

import { ArrowLeft, Check, LoaderCircle, RotateCw, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  approveParentReportRequest,
  loadTeacherParentReportRequestDetail,
  rejectParentReportRequest,
  type ParentPortalResult,
} from "@/lib/parent-portal/client";
import { parseTeacherParentReportRequest, teacherRequestInstant, type TeacherParentReportRequest, type UserIdentity } from "@/lib/parent-portal/types";
import { parsePositiveResourceId } from "@/lib/resource-id";
import styles from "./teacher-parent-requests.module.css";

type Request = TeacherParentReportRequest;
type Action = "approve" | "reject";
type Hold = { kind: "uncertain" | "already-reviewed" | "result-changed"; action: Action };
type Message = { text: string; alert?: boolean };

const unavailable = "This request is unavailable or does not belong to one of your assessments.";
const readFailed = "The current request status could not be verified.";
const resultChanged = "Approval was withheld because this result no longer meets the official-result or visibility requirement.";
const decisionCopy = {
  approve: "Approval authorizes this Parent to access the read-only report while the verified relationship and result-visibility requirements are met.",
  reject: "Rejection denies report access through this request. The submitted result and any other report access remain in place.",
};

function name(identity: UserIdentity) {
  const fullName = [identity.first_name.trim(), identity.last_name.trim()].filter(Boolean).join(" ");
  return fullName ? `${fullName} (@${identity.username})` : `@${identity.username}`;
}

function RequestTime({ value }: { value: string }) {
  return <time dateTime={value}>{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value))}</time>;
}

function accessMessage(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Parent requests are available only to teachers reviewing their own assessments.";
  return status === 404 ? unavailable : null;
}

function compatible(previous: Request, next: Request) {
  if (previous.id !== next.id || previous.parent.id !== next.parent.id || previous.student.id !== next.student.id ||
      previous.assessment_id !== next.assessment_id || previous.submission_id !== next.submission_id ||
      teacherRequestInstant(previous.created_at) !== teacherRequestInstant(next.created_at) ||
      teacherRequestInstant(previous.submitted_at) !== teacherRequestInstant(next.submitted_at)) return false;
  return previous.status === "PENDING" || (previous.status === next.status &&
    previous.reviewed_at !== null && next.reviewed_at !== null &&
    teacherRequestInstant(previous.reviewed_at) === teacherRequestInstant(next.reviewed_at));
}

function observation(result: ParentPortalResult<Request>, id: number, previous: Request | null) {
  if (!result.ok || result.status !== 200) return null;
  const next = parseTeacherParentReportRequest(result.data);
  return next && next.id === id && (!previous || compatible(previous, next)) ? next : null;
}

interface Props { requestId: string }

export function TeacherParentRequestDetailPage({ requestId }: Props) {
  const { user } = useAuth();
  return <RequestWorkspace key={`${user?.id}:${user?.role}:${requestId}`} id={parsePositiveResourceId(requestId)} />;
}

function RequestWorkspace({ id }: { id: number | null }) {
  const active = useRef<AbortController | null>(null);
  const accepted = useRef<Request | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const decisionHeading = useRef<HTMLHeadingElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState<"checking" | "saving" | null>(id ? "checking" : null);
  const [problem, setProblem] = useState<string | null>(id ? null : unavailable);
  const [needsRead, setNeedsRead] = useState(false);
  const [hold, setHold] = useState<Hold | null>(null);
  const [approvalBlocked, setApprovalBlocked] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmation, setConfirmation] = useState<{ action: Action; context: Request } | null>(null);

  const deny = useCallback((text: string) => {
    setRequest(null);
    setConfirmation(null);
    // A denied read hides the request without contradicting an earlier terminal conflict.
    setHold((current) => current?.kind === "already-reviewed" ? current : null);
    setMessage(null);
    setNeedsRead(false);
    setProblem(text);
  }, []);

  const accept = useCallback((next: Request) => {
    accepted.current = next;
    setRequest(next);
    setNeedsRead(false);
    setProblem(null);
  }, []);

  const check = useCallback(async (recovery: Hold | null = null) => {
    if (!id || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy("checking");
    setProblem(null);
    setMessage(null);
    const current = () => active.current === controller && !controller.signal.aborted;
    try {
      const result = await loadTeacherParentReportRequestDetail(id, controller.signal);
      if (!current()) return;
      const denied = accessMessage(result.status);
      if (denied) { deny(denied); return; }
      const next = observation(result, id, accepted.current);
      if (!next) throw new Error(readFailed);
      accept(next);
      if (recovery?.kind === "already-reviewed" && next.status === "PENDING") {
        setMessage({ text: "The server reported a reviewed request, but the latest read still says Pending. Check the request status again.", alert: true });
        return;
      }
      setHold(null);
      if (recovery) {
        const text = next.status !== "PENDING"
          ? "The current saved decision is shown below."
          : recovery.kind === "result-changed"
            ? "The request remains pending. Approval remains unavailable. You can review a rejection separately."
            : "No terminal decision was observed. A previous write may still finish. Review the request again before making a new decision.";
        setMessage({ text });
      }
    } catch {
      if (current()) {
        setNeedsRead(true);
        setProblem(readFailed);
      }
    } finally {
      if (current()) { active.current = null; setBusy(null); }
    }
  }, [id, accept, deny]);

  useLayoutEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void check(); });
    return () => {
      mounted = false;
      active.current?.abort();
      active.current = null;
    };
  }, [check]);

  useLayoutEffect(() => {
    if (!busy && document.activeElement === document.body) {
      (request ? decisionHeading.current : heading.current)?.focus();
    }
  }, [busy, request]);

  const protectDeparture = Boolean(busy || (request && hold));
  useEffect(() => {
    if (!protectDeparture) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [protectDeparture]);

  async function confirm() {
    if (!id || !confirmation || active.current || hold || needsRead || request?.status !== "PENDING") return;
    const { action, context } = confirmation;
    if (action === "approve" && approvalBlocked) return;
    const controller = new AbortController();
    active.current = controller;
    const current = () => active.current === controller && !controller.signal.aborted;
    setBusy("checking");
    setMessage(null);
    setProblem(null);
    let sent = false;
    function uncertain(nextHold: Hold) {
      setHold(nextHold);
      setConfirmation(null);
    }
    try {
      const result = await loadTeacherParentReportRequestDetail(id, controller.signal);
      if (!current()) return;
      const denied = accessMessage(result.status);
      if (denied) { deny(denied); return; }
      const next = observation(result, id, context);
      if (!next) throw new Error(readFailed);
      accept(next);
      if (next.status !== "PENDING") {
        setConfirmation(null);
        setMessage({ text: "The request already has a saved decision." });
        return;
      }
      if (next.assessment_title !== context.assessment_title || name(next.parent) !== name(context.parent) ||
          name(next.student) !== name(context.student)) {
        setConfirmation(null);
        setMessage({ text: "The request details changed. Review the current information before confirming a decision.", alert: true });
        return;
      }
      setBusy("saving");
      sent = true;
      const receipt = await (action === "approve" ? approveParentReportRequest : rejectParentReportRequest)(id, controller.signal);
      if (!current()) return;
      const lostAccess = accessMessage(receipt.status);
      if (lostAccess) { deny(lostAccess); return; }
      const saved = observation(receipt, id, next);
      if (saved?.status === (action === "approve" ? "APPROVED" : "REJECTED")) {
        accept(saved);
        setConfirmation(null);
        setMessage({ text: action === "approve" ? "Request approved." : "Request rejected." });
      } else if (!receipt.ok && receipt.status === 409 && receipt.error?.code === "parent_report_request.invalid_transition") {
        uncertain({ kind: "already-reviewed", action });
      } else if (!receipt.ok && receipt.status === 409 && receipt.error?.code === "parent_report_request.result_changed" && action === "approve") {
        setApprovalBlocked(true);
        uncertain({ kind: "result-changed", action });
      } else if (!receipt.ok && receipt.status === 400 && receipt.error?.code === "parent_report_request.invalid") {
        setConfirmation(null);
        setMessage({ text: "This decision was declined. Review the request before trying again.", alert: true });
      } else {
        uncertain({ kind: "uncertain", action });
      }
    } catch {
      if (!current()) return;
      if (sent) uncertain({ kind: "uncertain", action });
      else {
        setConfirmation(null);
        setNeedsRead(true);
        setProblem(readFailed);
      }
    } finally {
      if (current()) { active.current = null; setBusy(null); }
    }
  }

  function open(action: Action, trigger: HTMLElement) {
    if (active.current || confirmation || hold || needsRead || request?.status !== "PENDING" ||
        (action === "approve" && approvalBlocked)) return;
    returnFocus.current = trigger;
    setConfirmation({ action, context: request });
  }

  function closeConfirmation() {
    if (!active.current) setConfirmation(null);
  }

  const status = request?.status;
  const isPending = status === "PENDING";
  const dialogTitle = confirmation?.action === "approve" ? "Confirm approval" : "Confirm rejection";
  const holdText = hold?.kind === "result-changed" ? resultChanged
    : hold?.kind === "already-reviewed" ? "This request has already been reviewed. Check the saved request status."
      : "SkillTrack could not establish the saved outcome of the " + (hold?.action === "approve" ? "approval." : "rejection.");
  return (
    <section className={[styles.workspace, "@container grid min-w-0 gap-5"].join(" ")}>
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div>
          <Link href="/workspace/parent-requests" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
            <ArrowLeft aria-hidden="true" className="size-4" /> Back to parent requests
          </Link>
          <h1 ref={heading} tabIndex={-1} className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Parent report request</h1>
          {request && <p className="mt-1 text-sm text-muted-foreground">Request #{request.id}</p>}
        </div>
        {status && <span className={`rounded-full border px-3 py-1 text-sm font-medium ${status === "APPROVED" ? "border-emerald-600/40 text-emerald-800 dark:text-emerald-300" : status === "REJECTED" ? "border-red-600/40 text-red-800 dark:text-red-300" : "border-amber-600/40 text-amber-900 dark:text-amber-300"}`}>
          {status === "APPROVED" ? "Approved" : status === "REJECTED" ? "Rejected" : "Pending"}
        </span>}
      </header>

      {!request && (
        <div data-parent-request-unavailable={problem ? "" : undefined} role={problem ? "alert" : "status"} className="rounded-xl border border-border bg-card p-5">
          {problem ? <>
            <h2 className="font-semibold">Request unavailable</h2>
            <p className="mt-1 text-sm text-muted-foreground">{problem}</p>
            {id && <Button type="button" variant="outline" className="mt-4" onClick={() => void check(hold)}>Try again</Button>}
          </> : <p className="text-sm text-muted-foreground">Loading request.</p>}
        </div>
      )}

      {request && (
        <div className="grid min-w-0 items-start gap-5 @min-[50rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
          <article data-request-context className="grid min-w-0 gap-5 rounded-xl border border-border bg-card p-4 [overflow-wrap:anywhere] sm:p-5">
            <div>
              <h2 className="text-sm font-medium text-muted-foreground">Requested assessment</h2>
              <p className="mt-1 text-xl font-semibold tracking-tight">{request.assessment_title}</p>
              <p className="mt-1 text-sm text-muted-foreground">Submission #{request.submission_id}</p>
            </div>
            <dl className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
              <div><dt className="text-muted-foreground">Parent</dt><dd className="mt-1 font-medium">{name(request.parent)}</dd></div>
              <div><dt className="text-muted-foreground">Learner</dt><dd className="mt-1 font-medium">{name(request.student)}</dd></div>
            </dl>
            <dl className="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2 @min-[68rem]:grid-cols-3">
              <div><dt className="text-muted-foreground">Submitted</dt><dd className="mt-1"><RequestTime value={request.submitted_at} /></dd></div>
              <div><dt className="text-muted-foreground">Requested</dt><dd className="mt-1"><RequestTime value={request.created_at} /></dd></div>
              {request.reviewed_at && <div><dt className="text-muted-foreground">Reviewed</dt><dd className="mt-1"><RequestTime value={request.reviewed_at} /></dd></div>}
            </dl>
          </article>

          <section data-request-decision className="grid min-w-0 gap-3 rounded-xl border border-border bg-card p-4 sm:p-5">
            <h2 ref={decisionHeading} tabIndex={-1} className="text-lg font-semibold">Report access decision</h2>
            {problem && <p role="alert" className="text-sm">{problem} The request context was previously loaded.</p>}
            {message && <p role={message.alert ? "alert" : "status"} className="text-sm">{message.text}</p>}
            {busy && <p role="status" className="flex items-center gap-2 text-sm"><LoaderCircle aria-hidden="true" className="size-4 animate-spin" />{busy === "checking" ? "Checking request status." : "Saving decision."}</p>}

            {hold && <div className="rounded-lg border border-amber-600/40 bg-amber-500/5 p-3 text-sm">
              <p className="font-semibold">{hold.kind === "result-changed" ? "Result eligibility changed" : "Decision status not confirmed."}</p>
              <p className="mt-1 text-muted-foreground">{holdText}</p>
            </div>}

            {hold || needsRead ? (
              <Button type="button" variant="outline" disabled={Boolean(busy)} className="justify-self-start" onClick={() => void check(hold)}>
                <RotateCw aria-hidden="true" /> Check request status
              </Button>
            ) : isPending ? <>
              <p className="text-sm leading-relaxed text-muted-foreground">Allow read-only access to this requested report, or deny access through this request. The decision is final. Approval leaves scores, result release, and recommendation approval unchanged.</p>
              {approvalBlocked && <p className="text-sm">{resultChanged}</p>}
              <div className="flex flex-wrap gap-2">
                <Button type="button" disabled={Boolean(busy) || approvalBlocked} onClick={(event) => open("approve", event.currentTarget)}><Check aria-hidden="true" /> Approve request</Button>
                <Button type="button" variant="outline" disabled={Boolean(busy)} onClick={(event) => open("reject", event.currentTarget)}><X aria-hidden="true" /> Reject request</Button>
              </div>
            </> : <>
              <p className="text-sm leading-relaxed text-muted-foreground">{decisionCopy[status === "APPROVED" ? "approve" : "reject"]} This decision is final.</p>
              <Button type="button" variant="outline" disabled={Boolean(busy)} className="justify-self-start" onClick={() => void check()}>Check request status</Button>
            </>}
          </section>
        </div>
      )}

      <Dialog open={Boolean(confirmation)} onOpenChange={(open) => { if (!open) closeConfirmation(); }}>
        <DialogContent showCloseButton={false} className="max-w-lg" initialFocus={cancel}
          finalFocus={() => returnFocus.current?.isConnected && !returnFocus.current.matches(":disabled") ? returnFocus.current : decisionHeading.current ?? heading.current}>
          {confirmation && <>
            <DialogHeader>
              <DialogTitle>{dialogTitle}</DialogTitle>
              <DialogDescription>{decisionCopy[confirmation.action]} This decision is final for this request.</DialogDescription>
            </DialogHeader>
            <DialogBody>
              <dl className="grid gap-3 [overflow-wrap:anywhere] sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Request</dt><dd>#{confirmation.context.id}</dd></div>
                <div><dt className="text-muted-foreground">Submission</dt><dd>#{confirmation.context.submission_id}</dd></div>
                <div><dt className="text-muted-foreground">Parent</dt><dd>{name(confirmation.context.parent)}</dd></div>
                <div><dt className="text-muted-foreground">Learner</dt><dd>{name(confirmation.context.student)}</dd></div>
                <div className="sm:col-span-2"><dt className="text-muted-foreground">Assessment</dt><dd>{confirmation.context.assessment_title}</dd></div>
              </dl>
              {busy && <p role="status" className="mt-3">{busy === "checking" ? "Checking request status." : "Saving decision."}</p>}
            </DialogBody>
            <DialogFooter>
              <Button type="button" variant="outline" ref={cancel} disabled={Boolean(busy)} onClick={closeConfirmation}>Cancel</Button>
              <Button type="button" variant={confirmation.action === "reject" ? "destructive" : "default"} disabled={Boolean(busy)} onClick={() => void confirm()}>{dialogTitle}</Button>
            </DialogFooter>
          </>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
