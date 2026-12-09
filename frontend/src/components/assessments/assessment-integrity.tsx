"use client";

import { useContext, useEffect, useRef, useState } from "react";
import { AuthContext } from "@/components/auth/auth-provider";
import { Button } from "@/components/ui/button";
import {
  loadStudentIntegrityPolicy, loadTeacherIntegrityPolicy, loadTeacherIntegritySummary,
  recordStudentIntegritySignal, updateTeacherIntegrityPolicy,
} from "@/lib/assessments/integrity-client";
import type { IntegrityStudentPolicy, IntegrityTeacherSummary } from "@/lib/assessments/integrity";
import type { AssessmentStatus } from "@/lib/assessments/types";

const SURFACE = "min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm leading-6 text-slate-700 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-200";
const CONTEXT = "Page-visibility signals are not proof of cheating. Missing signals do not prove uninterrupted attention.";

function loadError(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "You do not have permission to view this integrity information.";
  if (status === 404) return "Integrity information is unavailable for this record.";
  return "Integrity information could not be loaded. Please try again.";
}

type SettingProps = {
  assessmentId?: number;
  ownerId?: number;
  status?: AssessmentStatus;
  disabled?: boolean;
  onSavedTrackingChange?: (enabled: boolean | null) => void;
};

export function TeacherIntegritySetting(props: SettingProps) {
  const auth = useContext(AuthContext);
  if (auth?.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "TEACHER"
    || (props.ownerId !== undefined && props.ownerId !== auth.user.id)) return null;
  if (!props.assessmentId) return <div className={SURFACE}>
    <label className="flex items-start gap-3"><input type="checkbox" checked={false} disabled className="mt-1 size-4" />
      <span>Track when students leave the assessment page</span></label>
    <p className="mt-1 text-muted-foreground">Off by default. Create the draft to change this optional setting.</p>
  </div>;
  return <IntegritySetting key={`${auth.user.id}:${props.assessmentId}:${props.status}`} {...props} assessmentId={props.assessmentId} />;
}

function IntegritySetting({ assessmentId, status, disabled, onSavedTrackingChange }: SettingProps & { assessmentId: number }) {
  const [phase, setPhase] = useState<
    { kind: "loading" } | { kind: "ready" | "saving"; enabled: boolean } | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const controllerRef = useRef<AbortController | null>(null);
  const pendingRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    void loadTeacherIntegrityPolicy(assessmentId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      onSavedTrackingChange?.(result.ok ? result.data.tracking_enabled : null);
      setPhase(result.ok ? { kind: "ready", enabled: result.data.tracking_enabled }
        : { kind: "error", message: loadError(result.status) });
    }).catch(() => {
      if (!controller.signal.aborted) {
        onSavedTrackingChange?.(null);
        setPhase({ kind: "error", message: loadError(0) });
      }
    });
    return () => controllerRef.current?.abort();
  }, [assessmentId, version, onSavedTrackingChange]);

  async function change(enabled: boolean) {
    if (phase.kind !== "ready" || status !== "DRAFT" || disabled || pendingRef.current) return;
    pendingRef.current = true;
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    setPhase({ kind: "saving", enabled: phase.enabled });
    try {
      const result = await updateTeacherIntegrityPolicy(assessmentId, { tracking_enabled: enabled }, controller.signal);
      if (!controller.signal.aborted) {
        onSavedTrackingChange?.(result.ok ? result.data.tracking_enabled : null);
        setPhase(result.ok ? { kind: "ready", enabled: result.data.tracking_enabled }
          : { kind: "error", message: result.status === 409 ? "This setting is no longer editable. Reload to check its current value." : loadError(result.status) });
      }
    } catch {
      if (!controller.signal.aborted) {
        onSavedTrackingChange?.(null);
        setPhase({ kind: "error", message: "The save could not be confirmed. Reload the setting before changing it again." });
      }
    } finally {
      pendingRef.current = false;
    }
  }

  return <section aria-label="Assessment integrity setting" className={SURFACE}>
    <label className="flex min-h-11 items-start gap-3 font-medium text-foreground">
      <input type="checkbox" checked={(phase.kind === "ready" || phase.kind === "saving") && phase.enabled}
        disabled={phase.kind !== "ready" || status !== "DRAFT" || disabled}
        onChange={(event) => void change(event.target.checked)} className="mt-1 size-4 accent-sky-700 focus-visible:outline-2 focus-visible:outline-sky-600 dark:accent-sky-400" />
      <span>Track when students leave the assessment page</span>
    </label>
    <p className="text-muted-foreground">Saved separately from assessment details. {status === "DRAFT" ? "Optional; editable only while this assessment is a draft." : "Read-only outside Draft."}</p>
    {phase.kind === "loading" || phase.kind === "saving" ? <p role="status">{phase.kind === "saving" ? "Saving tracking setting…" : "Loading tracking setting…"}</p> : null}
    {phase.kind === "error" ? <><p role="status">{phase.message}</p><Button type="button" variant="outline" className="mt-2 min-h-11"
      onClick={() => { setPhase({ kind: "loading" }); setVersion((value) => value + 1); }}>Reload tracking setting</Button></> : null}
  </section>;
}

type StudentProps = { assignmentId: number; active: boolean; canRecord: () => boolean };

export function StudentIntegrityDisclosure(props: StudentProps) {
  const auth = useContext(AuthContext);
  if (auth?.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "STUDENT") return null;
  return <StudentIntegrity key={`${auth.user.id}:${props.assignmentId}`} {...props} />;
}

function StudentIntegrity({ assignmentId, active, canRecord }: StudentProps) {
  const [phase, setPhase] = useState<
    { kind: "loading" } | { kind: "ready"; policy: IntegrityStudentPolicy } | { kind: "error" }
  >({ kind: "loading" });
  const [version, setVersion] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void loadStudentIntegrityPolicy(assignmentId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPhase(result.ok ? { kind: "ready", policy: result.data } : { kind: "error" });
    }).catch(() => { if (!controller.signal.aborted) setPhase({ kind: "error" }); });
    return () => controller.abort();
  }, [assignmentId, version]);

  const policy = phase.kind === "ready" ? phase.policy : null;
  useEffect(() => {
    // This effect starts only after the enabled-policy disclosure is committed
    // to the DOM. Mounting an already-hidden page is not a transition.
    if (!active || paused || !policy?.tracking_enabled || !policy.recording_allowed || policy.attempt_id === null) return;
    const attemptId = policy.attempt_id;
    let previous = document.visibilityState;
    let stopped = false;
    let proposed = policy.recorded_count;
    const pending = new Map<AbortController, ReturnType<typeof setTimeout>>();
    function stop() {
      stopped = true;
      document.removeEventListener("visibilitychange", visibilityChanged);
      for (const [controller, timer] of pending) { clearTimeout(timer); controller.abort(); }
      pending.clear();
    }
    function pause() { stop(); setPaused(true); }
    function visibilityChanged() {
      const current = document.visibilityState;
      const departed = previous === "visible" && current === "hidden";
      previous = current;
      if (!departed || stopped || !canRecord()) return;
      // Best effort only: no backlog, unload delivery promise, or retry loop.
      if (pending.size >= 4 || proposed >= 200) return;
      let eventId: string;
      try { eventId = crypto.randomUUID(); } catch { pause(); return; }
      proposed += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => { if (!stopped) pause(); }, 10_000);
      pending.set(controller, timer);
      void recordStudentIntegritySignal(assignmentId, { attempt_id: attemptId, event_id: eventId, event_type: "PAGE_HIDDEN" }, controller.signal)
        .then((result) => {
          if (stopped || controller.signal.aborted) return;
          if (!result.ok || result.data.limit_reached) pause();
        }).catch(() => { if (!stopped && !controller.signal.aborted) pause(); })
        .finally(() => { clearTimeout(timer); pending.delete(controller); });
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    return stop;
  }, [active, assignmentId, canRecord, paused, policy]);

  if (phase.kind === "loading") return <p role="status" className="mb-4 text-sm text-muted-foreground">Checking page-visibility setting. You can continue answering.</p>;
  if (phase.kind === "error") return <div className={`mb-4 ${SURFACE}`}>
    <p role="status">Page-visibility recording is unavailable. You can continue answering and submitting.</p>
    <Button type="button" variant="outline" className="mt-2 min-h-11" onClick={() => {
      setPaused(false); setPhase({ kind: "loading" }); setVersion((value) => value + 1);
    }}>Check recording setting again</Button>
  </div>;
  if (!phase.policy.tracking_enabled) return null;
  return <aside aria-label="Page-visibility recording notice" className={`mb-4 ${SURFACE}`}>
    <h2 className="font-semibold text-foreground">Page-visibility recording enabled</h2>
    <p>Your Teacher enabled recording when this assessment page becomes hidden. Signals are contextual, not proof of cheating; normal browser or mobile behavior may generate them.</p>
    <p className="mt-1">Signals do not affect scores or automatically submit work. Delivery during unload or offline transitions is not guaranteed.</p>
    {paused ? <p role="status" className="mt-2">Recording is paused. Your answers and submission are unaffected.</p> : null}
    {phase.policy.limit_reached ? <p className="mt-2">The stored signal limit has been reached; further page-hidden signals are not recorded.</p> : null}
  </aside>;
}

export function TeacherIntegrityPanel({ assessmentId, submissionId }: { assessmentId: number; submissionId: number }) {
  const auth = useContext(AuthContext);
  if (auth?.status !== "authenticated" || auth.isLoggingOut || auth.user?.role !== "TEACHER") return null;
  return <IntegritySummary key={`${auth.user.id}:${assessmentId}:${submissionId}`} assessmentId={assessmentId} submissionId={submissionId} />;
}

function IntegritySummary({ assessmentId, submissionId }: { assessmentId: number; submissionId: number }) {
  const [phase, setPhase] = useState<
    { kind: "loading" } | { kind: "ready"; data: IntegrityTeacherSummary } | { kind: "error"; message: string }
  >({ kind: "loading" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadTeacherIntegritySummary(assessmentId, submissionId, controller.signal).then((result) => {
      if (!controller.signal.aborted) setPhase(result.ok ? { kind: "ready", data: result.data } : { kind: "error", message: loadError(result.status) });
    }).catch(() => { if (!controller.signal.aborted) setPhase({ kind: "error", message: loadError(0) }); });
    return () => controller.abort();
  }, [assessmentId, submissionId, version]);
  return <section aria-label="Assessment Integrity" className="min-w-0 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground md:px-5">
    <h2 className="text-base font-semibold text-foreground">Assessment Integrity</h2>
    <p className="mt-1">{CONTEXT}</p>
    <p>Recorded at means server receipt time, not a verified departure time.</p>
    {phase.kind === "loading" ? <p role="status" className="mt-3">Loading integrity summary…</p> : null}
    {phase.kind === "error" ? <><p role="status" className="mt-3">{phase.message}</p><Button type="button" variant="outline" className="mt-2 min-h-11"
      onClick={() => { setPhase({ kind: "loading" }); setVersion((value) => value + 1); }}>Retry integrity summary</Button></> : null}
    {phase.kind === "ready" ? <div className="mt-2 border-t border-border pt-2">
      <p className="font-medium text-foreground">Tracking {phase.data.tracking_enabled ? "enabled" : "disabled"}</p>
      {phase.data.tracking_enabled ? <>
        <p>Recorded page-hidden signals: <span className="font-semibold tabular-nums">{phase.data.recorded_count}</span></p>
        {phase.data.limit_reached ? <p className="mt-1">Storage limit reached (200). This is not a count of every page departure.</p> : null}
        {phase.data.events.length ? <details className="mt-2">
          <summary className="w-fit min-h-10 cursor-pointer rounded-md py-2 font-medium text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Recorded at — view timestamps</summary>
          <ol tabIndex={0} aria-label="Recorded at timestamps" className="max-h-64 space-y-1 overflow-y-auto break-words pl-5 tabular-nums focus-visible:outline-2 focus-visible:outline-ring">
            {phase.data.events.map((event, index) => <li key={`${event.recorded_at}:${index}`}><time dateTime={event.recorded_at}>
              {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" }).format(new Date(event.recorded_at))}
            </time></li>)}
          </ol>
        </details> : <p>No page-hidden signals recorded.</p>}
      </> : null}
    </div> : null}
  </section>;
}
