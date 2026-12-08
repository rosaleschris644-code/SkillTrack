"use client";

import { ArrowLeft, CircleAlert, LoaderCircle, UserPlus } from "lucide-react";
import Link from "next/link";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { AssessmentStatusBadge } from "@/components/assessments/assessment-status-badge";
import { AssignClassesForm } from "@/components/assessments/assign-classes-form";
import { AssignmentRosterPicker } from "@/components/assessments/assignment-roster-picker";
import { TeacherAssignmentList } from "@/components/assessments/teacher-assignment-list";
import { AuthContext } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import {
  assignClassesToAssessment, assignStudentToAssessment, grantAssessmentRetake,
  loadAssessment, loadAssignableAssessments, loadTeacherAssignments,
  parseAssessmentRouteId, unassignStudentFromAssessment,
} from "@/lib/assessments/client";
import type { TeacherAssignmentResult } from "@/lib/assessments/client";
import type {
  AssessmentDetail, AssignableAssessmentListItem, AssignmentOverrides, AssignStudentInput,
  ClassAssignmentInput, TeacherAssignmentListItem,
} from "@/lib/assessments/types";

type Row = TeacherAssignmentListItem;
type Records = { kind: "loading" } | { kind: "error"; status: number } | { kind: "ready"; rows: Row[] };
type Metadata = { kind: "loading" | "error" } |
  { kind: "ready"; assignable: AssignableAssessmentListItem | null; detail: AssessmentDetail | null };
type Method = "class" | "student";
type Action = Method | "exceptions" | "unassign" | "retake" | "refresh";
type Hold = "unconfirmed" | "refresh-failed" | "conflict";

function sameTime(left?: string | null, right?: string | null) {
  return left && right ? Date.parse(left) === Date.parse(right) : !left && !right;
}

function validRows(rows: Row[]) {
  return Array.isArray(rows) && new Set(rows.map(({ id }) => id)).size === rows.length &&
    new Set(rows.map(({ student_id }) => student_id)).size === rows.length;
}

function readError(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "You do not have permission to view these assignments.";
  if (status === 404) return "This assessment is unavailable or you do not own it.";
  return "We could not load this assessment's assignments. Please try again.";
}

async function readMetadata(id: number, actorId: number | null, signal: AbortSignal): Promise<Metadata> {
  const [assignable, detail] = await Promise.allSettled([
    loadAssignableAssessments(signal), actorId === null ? Promise.resolve(null) : loadAssessment(id, signal),
  ]);
  if (assignable.status !== "fulfilled" || !assignable.value.ok || assignable.value.status !== 200 || !Array.isArray(assignable.value.data)) {
    return { kind: "error" };
  }
  const item = assignable.value.data.find((row) => row.id === id) ?? null;
  if (detail.status === "fulfilled" && detail.value?.ok) {
    const assessment = detail.value.data;
    if (assessment.id !== id || assessment.created_by !== actorId) return { kind: "error" };
    return { kind: "ready", assignable: item, detail: assessment };
  }
  if (item && detail.status === "fulfilled" && detail.value && !detail.value.ok && [401, 403, 404].includes(detail.value.status)) {
    return { kind: "error" };
  }
  return { kind: "ready", assignable: item, detail: null };
}

export function AssessmentAssignmentDetailPage({ assessmentId }: { assessmentId: string }) {
  const auth = useContext(AuthContext);
  const actor = auth?.user;
  return <AssignmentWorkspace key={JSON.stringify([assessmentId, actor?.id, actor?.role])}
    assessmentId={parseAssessmentRouteId(assessmentId)} actorId={actor?.id ?? null}
    teacher={actor?.role === "TEACHER"}
    authorized={!auth || actor?.role === "TEACHER"} />;
}

function AssignmentWorkspace({ assessmentId, actorId, teacher, authorized }: {
  assessmentId: number | null; actorId: number | null; teacher: boolean; authorized: boolean;
}) {
  const [records, setRecords] = useState<Records>({ kind: "loading" });
  const [metadata, setMetadata] = useState<Metadata>({ kind: "loading" });
  const [readVersion, setReadVersion] = useState(0);
  const [open, setOpen] = useState(false);
  const [method, setMethod] = useState<Method>("class");
  const [session, setSession] = useState(0);
  const [classRefresh, setClassRefresh] = useState(0);
  const retakeTarget = useRef<number | null>(null);
  const [retakeId, setRetakeId] = useState<number | null>(null);
  const [operation, setOperation] = useState<{ kind: Action; id?: number } | null>(null);
  const [hold, setHold] = useState<Hold | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [exceptionTarget, setExceptionTarget] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const mounted = useRef(false);
  const active = useRef<AbortController | null>(null);
  const readEpoch = useRef(0);
  const selection = useRef({ open: false, method: "class" as Method, version: 0 });
  const gate = useRef({ allowed: false, rows: [] as Row[], hold: null as Hold | null });

  const detail = records.kind === "ready" && metadata.kind === "ready" ? metadata.detail : null;
  const assignable = records.kind === "ready" && metadata.kind === "ready" ? metadata.assignable : null;
  const allowed = authorized && !!assignable && (!detail || detail.status === "PUBLISHED");
  const busy = operation !== null;

  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      readEpoch.current += 1;
      active.current?.abort();
      gate.current.allowed = false;
    };
  }, []);

  useLayoutEffect(() => {
    gate.current = { allowed, rows: records.kind === "ready" ? records.rows : [], hold };
  }, [allowed, records, hold]);

  useEffect(() => {
    if (!assessmentId || !authorized) return;
    const controller = new AbortController();
    const epoch = ++readEpoch.current;
    const current = () => !controller.signal.aborted && readEpoch.current === epoch;
    void loadTeacherAssignments(assessmentId, controller.signal).then((result) => {
      if (current()) setRecords(result.ok && result.status === 200 && validRows(result.data)
        ? { kind: "ready", rows: result.data } : { kind: "error", status: result.ok ? 502 : result.status });
    }).catch(() => { if (current()) setRecords({ kind: "error", status: 0 }); });
    void readMetadata(assessmentId, actorId, controller.signal).then((result) => {
      if (current()) setMetadata(result);
    });
    return () => controller.abort();
  }, [assessmentId, actorId, authorized, readVersion]);

  function retryInitial() {
    if (active.current) return;
    readEpoch.current += 1;
    gate.current.allowed = false;
    if (records.kind !== "ready") setRecords({ kind: "loading" });
    setMetadata({ kind: "loading" });
    setReadVersion((value) => value + 1);
  }

  function setDialog(next: boolean) {
    selection.current.open = next;
    setSession(++selection.current.version);
    setOpen(next);
  }

  function changeMethod(next: Method) {
    if (active.current || !selection.current.open || gate.current.hold) return;
    selection.current.method = next;
    setSession(++selection.current.version);
    setMethod(next);
  }

  function current(controller: AbortController) {
    return mounted.current && active.current === controller && !controller.signal.aborted;
  }

  function holdActions(next: Hold | null) {
    gate.current.hold = next;
    setHold(next);
  }

  async function refresh(controller: AbortController, matches?: (rows: Row[]) => boolean) {
    if (!assessmentId) return false;
    const [records, metadata] = await Promise.allSettled([
      loadTeacherAssignments(assessmentId, controller.signal),
      readMetadata(assessmentId, actorId, controller.signal),
    ]);
    if (!current(controller)) return false;
    if (metadata.status === "fulfilled") {
      gate.current.allowed = metadata.value.kind === "ready" && !!metadata.value.assignable &&
        (!metadata.value.detail || metadata.value.detail.status === "PUBLISHED");
      setMetadata(metadata.value);
    }
    if (records.status !== "fulfilled" || !records.value.ok || records.value.status !== 200 || !validRows(records.value.data)) return false;
    const rows = records.value.data;
    gate.current.rows = rows;
    selectRetake(null);
    setRecords({ kind: "ready", rows });
    return metadata.status === "fulfilled" && metadata.value.kind === "ready" && (!matches || matches(rows));
  }

  function finish(controller: AbortController) {
    if (!current(controller)) return;
    active.current = null;
    setOperation(null);
  }

  async function checkSaved() {
    if (active.current || !gate.current.hold) return;
    const controller = new AbortController();
    const previous = gate.current.hold;
    active.current = controller;
    setOperation({ kind: "refresh" });
    try {
      if (await refresh(controller)) {
        holdActions(null);
        setClassRefresh((value) => value + 1);
        setError(null);
        if (previous === "unconfirmed") setNotice("Saved records refreshed. Review them before attempting another change.");
      } else if (current(controller)) setError("Saved assignments could not be verified. Try checking the saved records again.");
    } finally {
      finish(controller);
    }
  }

  async function mutate<T>(
    kind: Exclude<Action, "refresh">,
    request: (signal: AbortSignal) => Promise<TeacherAssignmentResult<T>>,
    validate: (data: T, status: number) => boolean,
    confirmed: (data: T) => string,
    matches: (rows: Row[], data: T) => boolean,
    assignment?: Row,
  ) {
    if (!assessmentId || !gate.current.allowed || gate.current.hold || active.current) return false;
    if (assignment && !gate.current.rows.includes(assignment)) return false;
    if ((kind === "class" || kind === "student") &&
        (!selection.current.open || selection.current.method !== kind)) return false;
    const controller = new AbortController();
    active.current = controller;
    setOperation({ kind, id: assignment?.id });
    setExceptionTarget(kind === "exceptions" ? assignment?.id ?? null : null);
    setNotice(null);
    setError(null);
    setReceipt(null);
    let confirmedReceipt = false;
    try {
      const result = await request(controller.signal);
      if (!current(controller)) return false;
      if (!result.ok && result.status >= 400 && result.status < 500 && result.status !== 408) {
        const code = result.error?.code ?? "";
        const lifecycleRejection = code === "assessment.not_published" || code === "class_assignment.assessment_not_published" ||
          (kind === "exceptions" && result.error?.detail === "Overrides are available only for published assessments.");
        if (lifecycleRejection) {
          gate.current.allowed = false;
          setMetadata({ kind: "ready", detail: null, assignable: null });
          setDialog(false);
        }
        setError((result.status === 401 ? "Your session has expired. Sign in again."
          : result.status === 403 ? "You do not have permission to manage this assessment's assignments."
          : result.error?.detail ?? (result.status === 404 ? "The assessment or selected record is no longer available."
            : "The server rejected this change. Check your selections and settings.")) +
          (kind === "class" ? " No classes were assigned." : ""));
        if (lifecycleRejection) return false;
        if ([401, 403, 404, 409].includes(result.status) || code === "assignment.has_submission" ||
            code === "assignment.already_exists" || code === "student.ineligible") {
          if (result.status !== 401 && result.status !== 403 && await refresh(controller)) {
            if (current(controller)) setClassRefresh((value) => value + 1);
          } else {
            if (current(controller)) holdActions("conflict");
          }
        }
        return false;
      }
      if (!result.ok || !validate(result.data, result.status)) {
        holdActions("unconfirmed");
        return false;
      }
      const message = confirmed(result.data);
      confirmedReceipt = true;
      setNotice(message);
      if (kind === "retake") selectRetake(null);
      const reconciled = await refresh(controller, (rows) => matches(rows, result.data));
      if (!current(controller)) return false;
      if (!reconciled) holdActions("refresh-failed");
      if (kind === "class" || kind === "student") setDialog(false);
      return true;
    } catch {
      if (!current(controller)) return false;
      holdActions(confirmedReceipt ? "refresh-failed" : "unconfirmed");
      if (confirmedReceipt && (kind === "class" || kind === "student")) setDialog(false);
      return confirmedReceipt;
    } finally {
      finish(controller);
    }
  }

  function assignStudent(input: AssignStudentInput) {
    if (selection.current.version !== session || !assessmentId || gate.current.rows.some((row) => row.student_id === input.student_id)) return;
    const known = new Set(gate.current.rows.map((row) => row.id));
    void mutate("student", (signal) => assignStudentToAssessment(assessmentId, input, signal),
      (row, status) => status === 201 && row.student_id === input.student_id && !known.has(row.id) &&
        sameTime(row.available_from, input.available_from) && sameTime(row.due_at, input.due_at) &&
        (row.allow_late_submissions ?? false) === (input.allow_late_submissions ?? false),
      () => "Student assigned.",
      (rows, row) => rows.some((saved) => saved.id === row.id && saved.student_id === row.student_id));
  }

  function assignClasses(input: ClassAssignmentInput) {
    if (selection.current.version !== session || !assessmentId) return;
    void mutate("class", (signal) => assignClassesToAssessment(assessmentId, input, signal),
      (_data, status) => status === 201,
      (data) => {
        setReceipt("Roster snapshot " + data.roster_reference_date + " · " + data.classes.map((row) =>
          "Class #" + row.teaching_class_id + ": " + row.recipient_count + " saved").join(" / "));
        return data.class_assignments_created + (data.class_assignments_created === 1 ? " class assigned to " : " classes assigned to ") +
          data.student_assignments_created + (data.student_assignments_created === 1 ? " student." : " students.");
      }, () => true);
  }

  function unassign(row: Row) {
    if (!assessmentId || row.is_submitted || row.has_submission_history) return;
    return mutate("unassign", (signal) => unassignStudentFromAssessment(assessmentId, row.id, signal),
      (_data, status) => status === 204, () => "Student unassigned.",
      (rows) => !rows.some(({ id }) => id === row.id), row);
  }

  function selectRetake(id: number | null) {
    if (id !== null && (active.current || gate.current.hold || !gate.current.allowed)) return;
    retakeTarget.current = id;
    setRetakeId(id);
  }

  function retake(row: Row) {
    if (!assessmentId || !row.can_grant_retake || retakeTarget.current !== row.id) return;
    void mutate("retake", (signal) => grantAssessmentRetake(assessmentId, row.id, signal),
      (grant, status) => status === 200 && grant.assignment_id === row.id && grant.attempt_number === 2 && grant.status === "READY",
      () => "Retake granted.",
      (rows) => rows.some((saved) => saved.id === row.id && saved.current_attempt_number === 2), row);
  }

  async function saveOverrides(row: Row, value: Partial<AssignmentOverrides>) {
    if (!assessmentId || !teacher || !row.overrides) return false;
    return mutate("exceptions", async (signal) => {
      const response = await fetch("/api/assessments/" + assessmentId + "/assignments/" + row.id, {
        method: "PATCH", credentials: "same-origin", cache: "no-store", signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(value),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok) return { ok: true, status: response.status, data: body };
      const detail = body && typeof body === "object" && "detail" in body && typeof body.detail === "string" ? body.detail : null;
      return { ok: false, status: response.status, error: detail ? { code: "", detail } : null };
    }, (body, status) => status === 200 && body !== null && typeof body === "object" &&
      "updated" in body && body.updated === true, () => "Student exceptions saved.",
    (rows) => rows.some((saved) => saved.id === row.id && saved.overrides &&
      (value.due_at_override === undefined || sameTime(saved.overrides.due_at_override, value.due_at_override)) &&
      (value.duration_minutes_override === undefined || saved.overrides.duration_minutes_override === value.duration_minutes_override) &&
      (value.attempt_limit_override === undefined || saved.overrides.attempt_limit_override === value.attempt_limit_override)), row);
  }

  const feedback = <>
    {notice ? <div role="status" className="rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-sm">
      {notice}{receipt ? <p className="mt-1 text-muted-foreground">{receipt}</p> : null}
      {busy && operation.kind !== "refresh" ? <p className="mt-1 text-muted-foreground">Checking saved records…</p> : null}
    </div> : null}
    {error || hold ? <div className="space-y-2 rounded-xl border border-destructive/30 bg-card p-4 text-sm">
      {error ? <p role="alert">{error}</p> : null}
      {hold ? <>
        <p role="alert">{hold === "unconfirmed" ? "The server outcome could not be confirmed."
          : hold === "refresh-failed" ? "The change was confirmed, but the saved view could not be verified."
          : "Check the saved assignments before making another change."}</p>
        <Button type="button" variant="outline" disabled={busy} onClick={() => void checkSaved()}>
          {busy ? "Checking saved assignments…" : "Check saved assignments"}
        </Button>
      </> : null}
    </div> : null}
  </>;

  const title = detail?.title ?? assignable?.title ?? (records.kind === "ready" ? "Assessment #" + assessmentId : "Assessment assignments");
  const status = detail?.status ?? (assignable ? "PUBLISHED" : null);
  const context = [detail?.subject || assignable?.subject, detail?.grade_level].filter(Boolean).join(" · ");
  const disabled = busy || !!hold || !allowed;
  const rows = records.kind === "ready" ? records.rows : [];
  const unavailable = !assessmentId || !authorized || records.kind === "error";

  return (
    <div className="min-w-0 space-y-4">
      <Link href="/workspace/assessments" className="inline-flex min-h-control items-center gap-2 text-sm font-medium text-primary hover:underline">
        <ArrowLeft aria-hidden="true" className="size-4" />Back to assessments
      </Link>
      <header className="flex min-w-0 flex-wrap items-end justify-between gap-3 border-b border-border pb-4">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">Manage assignments</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-2xl font-semibold tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{title}</h1>
            {status ? <AssessmentStatusBadge status={status} /> : null}
          </div>
          {context ? <p className="mt-1 text-sm text-muted-foreground">{context}</p> : null}
        </div>
        <Dialog open={open} onOpenChange={(next) => { if (!active.current) setDialog(next); }}>
          {allowed ? <DialogTrigger render={<Button disabled={disabled && !open} />}><UserPlus aria-hidden="true" />Assign Students</DialogTrigger> : null}
          <DialogContent className="flex max-w-[56rem] flex-col" closeDisabled={busy}>
            <DialogHeader>
              <DialogTitle>Assign Students</DialogTitle>
              <DialogDescription>{[title, context].filter(Boolean).join(" · ")}</DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div role="group" aria-label="Assignment method" className="flex flex-wrap gap-2">
                <Button type="button" variant={method === "class" ? "default" : "outline"} aria-pressed={method === "class"}
                  disabled={disabled} onClick={() => changeMethod("class")}>By class</Button>
                <Button type="button" variant={method === "student" ? "default" : "outline"} aria-pressed={method === "student"}
                  disabled={disabled} onClick={() => changeMethod("student")}>By student</Button>
              </div>
              {open ? feedback : null}
              {method === "class" ? <AssignClassesForm key={session} reloadVersion={classRefresh} assignmentDisabled={!allowed} disabledReason="Assignment changes are unavailable."
                controlsDisabled={disabled} isSubmitting={operation?.kind === "class"} onAssign={assignClasses}
                curriculum={actorId === null ? undefined : detail?.curriculum_subject ?? null} />
              : <AssignmentRosterPicker key={session} reloadVersion={classRefresh} assignedStudentIds={new Set(rows.map(({ student_id }) => student_id))}
                disabled={disabled} submitting={operation?.kind === "student"} onAssign={assignStudent} />}
            </DialogBody>
            <DialogFooter><Button type="button" variant="outline" disabled={busy} onClick={() => { if (!active.current) setDialog(false); }}>Done</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      </header>

      {unavailable ? <section role="alert" className="rounded-xl border border-border bg-card p-4">
        <h2 className="flex items-center gap-2 font-semibold"><CircleAlert aria-hidden="true" className="size-4" />Assessment unavailable</h2>
        <p className="mt-1 text-sm text-muted-foreground">{readError(!assessmentId ? 404 : !authorized ? 403 : records.kind === "error" ? records.status : 0)}</p>
        {assessmentId && authorized ? <Button type="button" variant="outline" className="mt-3" onClick={retryInitial}>Try again</Button> : null}
      </section> : records.kind === "loading" ? <p role="status" className="flex items-center gap-2 rounded-xl border border-border p-4 text-sm">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin text-primary" />Loading assignments.
      </p> : <>
        {!open ? feedback : null}
        {metadata.kind === "loading" ? <p role="status" className="text-sm text-muted-foreground">Checking assessment status…</p> : null}
        {metadata.kind === "error" ? <div role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
          <p>We could not confirm whether this assessment can still receive new assignments. Existing assignments remain available.</p>
          <Button type="button" variant="outline" className="mt-2" disabled={busy || !!hold} onClick={retryInitial}>Retry</Button>
        </div> : null}
        {metadata.kind === "ready" && !allowed ? <p role="status" className="rounded-xl border border-border bg-muted/40 p-4 text-sm">Assignment management is read-only for this assessment.</p> : null}
        <TeacherAssignmentList assignments={rows} assignmentAllowed={allowed} controlsDisabled={disabled}
          durationMinutes={detail?.duration_minutes} assessmentStatus={status}
          pendingUnassignId={operation?.kind === "unassign" ? operation.id ?? null : null}
          pendingRetakeId={operation?.kind === "retake" ? operation.id ?? null : null}
          retakeConfirmationId={retakeId} onUnassign={unassign}
          onRequestRetake={(row) => selectRetake(row.id)} onConfirmRetake={retake} onCancelRetake={() => selectRetake(null)}
          onSaveOverrides={teacher ? saveOverrides : undefined}
          exceptionTarget={exceptionTarget} exceptionFeedback={exceptionTarget === null ? null : feedback}
          exceptionPending={operation?.kind === "exceptions"} />
      </>}
    </div>
  );
}
