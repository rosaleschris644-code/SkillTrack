"use client";

import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ClipboardList, Ellipsis, RotateCcw, UserX } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { AssessmentStatus, AssignmentOverrides, TeacherAssignmentListItem } from "@/lib/assessments/types";
import { AssignmentOverridesForm } from "./assignment-overrides-form";

type Row = TeacherAssignmentListItem;

function formatTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  }).format(date);
}

function ScheduleTime({ value, unset }: { value: string | null; unset: string }) {
  return value ? <time dateTime={value}>{formatTime(value)}</time> : <>{unset}</>;
}

function studentName(row: Row) {
  return [row.student_first_name.trim(), row.student_last_name.trim()].filter(Boolean).join(" ") || row.student_username;
}

function retakeLabel(row: Row) {
  if (row.current_attempt_status === "ACTIVE") return "Retake in progress";
  if (row.current_attempt_status === "EXPIRED") return "Retake expired";
  if (row.current_attempt_status === "CANCELLED") return "Retake closed";
  return "Retake ready";
}

function accessLabel(row: Row, status: AssessmentStatus | null | undefined, now: number) {
  if (status === "CLOSED" || status === "ARCHIVED") return status === "CLOSED" ? "Assessment closed" : "Assessment archived";
  if (status !== "PUBLISHED") return "Access status unavailable";
  if (row.available_from && Date.parse(row.available_from) > now) return "Scheduled";
  if (row.due_at && Date.parse(row.due_at) <= now) return "Deadline passed";
  return row.due_at ? "Within schedule" : "No deadline";
}

interface Props {
  assignments: Row[];
  assessmentStatus?: AssessmentStatus | null;
  durationMinutes?: number | null;
  pendingUnassignId: number | null;
  pendingRetakeId: number | null;
  retakeConfirmationId: number | null;
  controlsDisabled: boolean;
  assignmentAllowed: boolean;
  onUnassign: (row: Row) => void | Promise<boolean>;
  onRequestRetake: (row: Row) => void;
  onConfirmRetake: (row: Row) => void;
  onCancelRetake: () => void;
  exceptionTarget?: number | null;
  exceptionFeedback?: ReactNode;
  exceptionPending?: boolean;
  onSaveOverrides?: (row: Row, value: Partial<AssignmentOverrides>) => Promise<boolean>;
}

export function TeacherAssignmentList(props: Props) {
  const { assignments, assignmentAllowed, assessmentStatus } = props;
  const [observedAt, setObservedAt] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setObservedAt(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <section aria-labelledby="assigned-students-heading" className="min-w-0 overflow-hidden rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <h2 id="assigned-students-heading" className="flex items-center gap-2 text-base font-semibold sm:text-lg">
          <ClipboardList aria-hidden="true" className="size-4 text-primary" />Assigned students
        </h2>
        <p className="text-sm tabular-nums text-muted-foreground">{assignments.length} {assignments.length === 1 ? "assignment" : "assignments"}</p>
      </div>
      {assignments.length === 0 ? <div className="border-t border-border px-4 py-9 text-center">
        <h3 className="font-semibold">No students assigned yet.</h3>
        <p className="mt-1 text-sm text-muted-foreground">{assignmentAllowed ? "Use Assign Students to give a class or student access."
          : "No saved assignments are available for this assessment."}</p>
      </div> : <>
        <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,0.85fr)_13.25rem] gap-4 border-y border-border bg-muted/40 px-5 py-2 text-xs font-semibold text-muted-foreground xl:grid">
          <span>Recipient</span><span>Schedule</span><span>Access window</span><span className="min-w-24 text-right">Actions</span>
        </div>
        <ul className="divide-y divide-border max-xl:border-t max-xl:border-border">
          {assignments.map((row) => <li key={row.id} className="min-w-0 px-4 py-4 sm:px-5">
            <AssignmentRow row={row} props={props} access={accessLabel(row, assessmentStatus, observedAt)} />
          </li>)}
        </ul>
      </>}
    </section>
  );
}

function AssignmentRow({ row, props, access }: { row: Row; props: Props; access: string }) {
  const { assignmentAllowed, controlsDisabled, durationMinutes, onSaveOverrides } = props;
  const name = studentName(row);
  const [details, setDetails] = useState(false);
  const [unassignOpen, setUnassignOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const removalPending = useRef(false);
  const removalOpen = useRef(false);
  const allowRemove = assignmentAllowed && !row.has_submission_history && !row.is_submitted;
  const allowRetake = assignmentAllowed && row.can_grant_retake;
  const ownException = props.exceptionTarget === row.id;
  const exceptionPending = ownException && props.exceptionPending;
  const late = row.allow_late_submissions === undefined ? "Late policy unavailable" :
    row.allow_late_submissions ? "Late submissions allowed" : "Late submissions disabled";

  function changeRemoval(next: boolean) {
    if (removalPending.current) return;
    removalOpen.current = next;
    setUnassignOpen(next);
  }

  async function confirmRemoval() {
    if (!allowRemove || controlsDisabled || !removalOpen.current || removalPending.current) return;
    removalPending.current = true;
    setConfirming(true);
    try {
      await props.onUnassign(row);
    } finally {
      removalPending.current = false;
      setConfirming(false);
      changeRemoval(false);
    }
  }

  return <>
    <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1.3fr)_minmax(0,0.85fr)_13.25rem] xl:items-start xl:gap-4">
      <div className="min-w-0">
        <h3 className="font-semibold [overflow-wrap:anywhere]">{name}</h3>
        {name !== row.student_username ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{row.student_username}</p> : null}
        <Badge variant="outline" data-assignment-status={row.is_submitted ? "SUBMITTED" :
          row.current_attempt_number === 2 ? row.current_attempt_status : "NOT_SUBMITTED"} className="mt-2 bg-muted/50">
          {row.is_submitted ? "Submitted - locked" : row.current_attempt_number === 2 ? retakeLabel(row) : "Not submitted"}
        </Badge>
      </div>
      <dl className="grid min-w-0 gap-1 text-sm">
        <div className="flex flex-wrap gap-x-2"><dt className="text-muted-foreground">Opens</dt>
          <dd><ScheduleTime value={row.available_from} unset="No opening time" /></dd></div>
        <div className="flex flex-wrap gap-x-2"><dt className="text-muted-foreground">Deadline</dt>
          <dd><ScheduleTime value={row.due_at} unset="No deadline" />{row.overrides?.due_at_override ? <span className="ml-1 text-xs text-primary">Individual override</span> : null}</dd></div>
      </dl>
      <div className="min-w-0 text-sm">
        <p className="font-medium">{access}</p>
        <p className="text-muted-foreground">{late}</p>
      </div>
      <div className="flex flex-wrap gap-2 xl:justify-end">
        <Dialog open={details} onOpenChange={(next) => { if (!exceptionPending) setDetails(next); }}>
          <DialogTrigger render={<Button variant="outline" size="sm" aria-label={"Assignment details for " + name} />}>
            <Ellipsis aria-hidden="true" />Details
          </DialogTrigger>
          <DialogContent className="flex max-w-lg flex-col" closeDisabled={!!exceptionPending}>
            <DialogHeader><DialogTitle>Assignment details</DialogTitle>
              <DialogDescription>{name} · Assignment #{row.id}</DialogDescription></DialogHeader>
            <DialogBody className="space-y-4">
              {ownException ? props.exceptionFeedback : null}
              <dl className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-2">
                <div><dt className="text-muted-foreground">Assigned</dt><dd><ScheduleTime value={row.assigned_at} unset="Unavailable" /></dd></div>
                <div><dt className="text-muted-foreground">Opens</dt><dd><ScheduleTime value={row.available_from} unset="No opening time" /></dd></div>
                <div><dt className="text-muted-foreground">Effective deadline</dt><dd><ScheduleTime value={row.due_at} unset="No deadline" />
                  <span className="block text-xs text-muted-foreground">{row.overrides?.due_at_override
                    ? "Individual override · original deadline unavailable" : row.overrides ? "Saved assignment schedule" : "Schedule provenance unavailable"}</span>
                </dd></div>
                <div><dt className="text-muted-foreground">Late access</dt><dd>{late}</dd></div>
                <div><dt className="text-muted-foreground">Effective time limit</dt>
                  <dd>{row.overrides?.duration_minutes_override != null ? row.overrides.duration_minutes_override + " min · individual override"
                    : !row.overrides || durationMinutes === undefined ? "Unavailable"
                    : durationMinutes === null ? "Untimed · assessment default" : durationMinutes + " min · assessment default"}</dd></div>
                <div><dt className="text-muted-foreground">Effective attempt policy</dt>
                  <dd>{row.overrides?.attempt_limit_override === 1 ? "1 attempt · individual override"
                    : row.overrides ? "Up to 2 · second attempt requires a Teacher grant" + (row.overrides.attempt_limit_override ? " · individual override" : "")
                    : "Unavailable"}</dd></div>
                <div><dt className="text-muted-foreground">Current attempt</dt>
                  <dd>Attempt {row.current_attempt_number} · {row.current_attempt_status.toLowerCase()}</dd></div>
              </dl>
              <p className="text-muted-foreground">Class source and original roster snapshot are unavailable in this saved record.</p>
              {row.has_submission_history ? <p className="text-muted-foreground">This assignment cannot be removed because the student has already submitted the assessment.</p> : null}
              {assignmentAllowed && onSaveOverrides && row.overrides ? <AssignmentOverridesForm
                key={JSON.stringify(row.overrides)} value={row.overrides} embedded disabled={controlsDisabled}
                onSave={async (value) => {
                  const accepted = await onSaveOverrides(row, value);
                  if (accepted) setDetails(false);
                  return accepted;
                }} /> : null}
            </DialogBody>
            <DialogFooter><Button type="button" variant="outline" disabled={!!exceptionPending} onClick={() => setDetails(false)}>Done</Button></DialogFooter>
          </DialogContent>
        </Dialog>
        {allowRetake ? <Button type="button" variant="outline" size="sm" disabled={controlsDisabled}
          aria-label={"Grant retake to " + name} onClick={() => props.onRequestRetake(row)}>
          <RotateCcw aria-hidden="true" />Grant retake
        </Button> : null}
        {allowRemove ? <Dialog open={unassignOpen} onOpenChange={changeRemoval}>
          <DialogTrigger render={<Button variant="outline" size="sm" disabled={controlsDisabled} aria-label={"Unassign " + name} />}>
            <UserX aria-hidden="true" />Unassign
          </DialogTrigger>
          <DialogContent className="flex flex-col" closeDisabled={confirming}>
            <DialogHeader><DialogTitle>Unassign student?</DialogTitle>
              <DialogDescription>{name} will lose access through assignment #{row.id}.</DialogDescription></DialogHeader>
            <DialogFooter>
              <Button type="button" variant="outline" disabled={confirming} onClick={() => changeRemoval(false)}>Cancel</Button>
              <Button type="button" variant="destructive" disabled={confirming || controlsDisabled} onClick={() => void confirmRemoval()}>
                {props.pendingUnassignId === row.id ? "Unassigning…" : "Confirm unassignment"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog> : null}
        {!assignmentAllowed ? <p className="self-center text-xs text-muted-foreground">Read-only</p> : null}
      </div>
    </div>
    {allowRetake && props.retakeConfirmationId === row.id ? <div role="group" aria-label="Confirm retake" className="mt-3 rounded-xl border border-border bg-muted/40 p-3">
      <h4 className="font-semibold">Grant one final retake?</h4>
      <p className="mt-1 text-sm text-muted-foreground">{name} will receive Attempt 2. This cannot be revoked.</p>
      <div className="op-actions mt-3">
        <Button type="button" disabled={controlsDisabled} onClick={() => props.onConfirmRetake(row)}>
          {props.pendingRetakeId === row.id ? "Granting retake…" : "Confirm retake"}
        </Button>
        <Button type="button" variant="outline" disabled={controlsDisabled} onClick={props.onCancelRetake}>Cancel</Button>
      </div>
    </div> : null}
  </>;
}
