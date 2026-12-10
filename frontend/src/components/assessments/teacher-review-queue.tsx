"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";

import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import { Button } from "@/components/ui/button";
import { loadAssessment, loadTeacherResults, loadTeacherSubmissionResultDetail } from "@/lib/assessments/client";
import { matchesResultIdentity } from "@/lib/assessments/teacher-grading-result";
import type { TeacherResultDetail, TeacherResultListItem } from "@/lib/assessments/types";
import { pruneGradingDrafts, readGradingSubmission, rememberGradingSubmission } from "@/lib/assessments/teacher-grading-drafts";

type Selection =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "error"; message: string }
  | { kind: "ready"; result: TeacherResultDetail };

function loadError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Only teachers and administrators can review this assessment.";
  if (status === 404) return "This submission is unavailable or you do not own this assessment.";
  return "We could not refresh the review queue. Please try again.";
}

export function TeacherReviewQueue({ assessmentId, onExit }: {
  assessmentId: number;
  onExit: () => void;
}) {
  const { status, user, isLoggingOut } = useAuth();
  if (status !== "authenticated" || isLoggingOut || !user || !["TEACHER", "ADMIN"].includes(user.role)) {
    return <p role="alert">Sign in as a Teacher or Administrator to review this assessment.</p>;
  }
  return <SessionReviewQueue key={`${user.id}:${user.role}:${assessmentId}`} teacherId={user.id} assessmentId={assessmentId} onExit={onExit} allowConstructedSuggestions={user.role === "TEACHER"} />;
}

function SessionReviewQueue({ teacherId, assessmentId, onExit, allowConstructedSuggestions }: {
  teacherId: number;
  assessmentId: number;
  onExit: () => void;
  allowConstructedSuggestions: boolean;
}) {
  const [items, setItems] = useState<TeacherResultListItem[]>([]);
  const [selection, setSelection] = useState<Selection>({ kind: "loading" });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [completed, setCompleted] = useState(0);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const unresolvedRef = useRef(false);
  const [lifecycleVersion, setLifecycleVersion] = useState(0);
  const [lifecycle, setLifecycle] = useState<{ version: number; eligible: boolean } | null>(null);
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const selectedRef = useRef<TeacherResultDetail | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onUnsavedChange = useCallback((dirty: boolean) => { dirtyRef.current = dirty; }, []);
  const onBusyChange = useCallback((pending: boolean) => {
    busyRef.current = pending;
    setBusy(pending);
  }, []);
  const onRecoveryChange = useCallback((value: boolean) => {
    unresolvedRef.current = value;
    setUnconfirmed(value);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadAssessment(assessmentId, controller.signal).then((response) => {
      if (controller.signal.aborted) return;
      setLifecycle({ version: lifecycleVersion, eligible: response.ok && response.data.id === assessmentId &&
        (response.data.status === "PUBLISHED" || response.data.status === "CLOSED") });
    }).catch(() => {
      if (!controller.signal.aborted) setLifecycle({ version: lifecycleVersion, eligible: false });
    });
    return () => controller.abort();
  }, [assessmentId, lifecycleVersion]);

  useEffect(() => {
    const recheck = () => setLifecycleVersion((value) => value + 1);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  const lifecycleCurrent = lifecycle?.version === lifecycleVersion;
  const mutationsAllowed = lifecycleCurrent && lifecycle.eligible;

  const allowNavigation = useCallback(() => {
    if (busyRef.current) return false;
    if (unresolvedRef.current) {
      return window.confirm("Leave this submission before the saved grading result is checked?");
    }
    if (!dirtyRef.current) return true;
    if (!window.confirm("Discard unsaved grading edits and leave this submission?")) return false;
    const selected = selectedRef.current;
    if (selected) pruneGradingDrafts({ teacherId, assessmentId, submissionId: selected.id }, []);
    dirtyRef.current = false;
    return true;
  }, [teacherId, assessmentId]);

  // Protect refresh/close and ordinary app links while grading edits are local.
  useEffect(() => {
    function beforeUnload(event: BeforeUnloadEvent) {
      if (dirtyRef.current || busyRef.current || unresolvedRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    }
    function linkClick(event: MouseEvent) {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        !(event.target instanceof Element)) return;
      const link = event.target.closest<HTMLAnchorElement>("a[href]");
      if (!link || link.hasAttribute("download") ||
        (link.target !== "" && link.target.toLowerCase() !== "_self")) return;
      if (!allowNavigation()) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    // Chromium's Navigation API can cancel SPA history traversals before the
    // router unmounts the grading form. Full document navigation uses unload.
    const navigation = (window as Window & {
      navigation?: EventTarget;
    }).navigation;
    function historyNavigation(event: Event) {
      if (
        (event as Event & { navigationType?: string }).navigationType === "traverse" &&
        event.cancelable &&
        !allowNavigation()
      ) event.preventDefault();
    }
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", linkClick, true);
    navigation?.addEventListener("navigate", historyNavigation);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", linkClick, true);
      navigation?.removeEventListener("navigate", historyNavigation);
    };
  }, [allowNavigation]);

  const load = useCallback(async (
    afterId?: number,
    advance = true,
    initialList?: Awaited<ReturnType<typeof loadTeacherResults>>,
  ) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    dirtyRef.current = false;
    selectedRef.current = null;
    onRecoveryChange(false);
    try {
      const listed = initialList ?? await loadTeacherResults(assessmentId, controller.signal);
      if (controller.signal.aborted) return;
      if (!listed.ok) {
        setSelection({ kind: "error", message: loadError(listed.status) });
        return;
      }
      for (const item of listed.data) {
        if (!item.grading_pending) pruneGradingDrafts({ teacherId, assessmentId, submissionId: item.submission_id }, []);
      }
      const pending = listed.data.filter((item) => item.grading_pending);
      setItems(pending);
      const index = pending.findIndex((item) => item.submission_id === afterId);
      const selected = pending[index >= 0 ? (index + (advance ? 1 : 0)) % pending.length : 0];
      if (!selected) {
        setSelection({ kind: "empty" });
        return;
      }
      const detail = await loadTeacherSubmissionResultDetail(assessmentId, selected.submission_id, controller.signal);
      if (controller.signal.aborted) return;
      if (!detail.ok) {
        setSelection({ kind: "error", message: loadError(detail.status) });
      } else if (
        detail.data.id !== selected.submission_id ||
        detail.data.assignment_id !== selected.assignment_id ||
        detail.data.assessment_id !== assessmentId ||
        detail.data.attempt_number !== selected.attempt_number ||
        detail.data.student_id !== selected.student_id
      ) {
        setSelection({ kind: "error", message: "This submission does not match the selected queue item." });
      } else {
        selectedRef.current = detail.data;
        const scope = { teacherId, assessmentId, submissionId: detail.data.id };
        pruneGradingDrafts(scope, detail.data.grading_pending
          ? detail.data.pending_answers.filter((answer) => answer.question_type === "ESSAY").map((answer) => answer.id)
          : []);
        rememberGradingSubmission(scope);
        setSelection({ kind: "ready", result: detail.data });
        if (!detail.data.grading_pending) {
          setItems(pending.filter((item) => item.submission_id !== detail.data.id));
          setNotice("This submission has already been graded. Continue to the next submission.");
        }
      }
    } catch {
      if (!controller.signal.aborted) setSelection({ kind: "error", message: loadError(0) });
    }
  }, [assessmentId, teacherId, onRecoveryChange]);

  useEffect(() => {
    const controller = new AbortController();
    controllerRef.current = controller;
    void loadTeacherResults(assessmentId, controller.signal)
      .then((listed) => {
        if (!controller.signal.aborted) void load(readGradingSubmission(teacherId, assessmentId), false, listed);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSelection({ kind: "error", message: loadError(0) });
      });
    return () => controllerRef.current?.abort();
  }, [assessmentId, load, teacherId]);

  useEffect(() => {
    if (selection.kind !== "loading") headingRef.current?.focus();
  }, [selection.kind]);

  async function refreshCount() {
    const controller = new AbortController();
    controllerRef.current?.abort();
    controllerRef.current = controller;
    try {
      const response = await loadTeacherResults(assessmentId, controller.signal);
      if (controller.signal.aborted) return;
      if (response.ok) setItems(response.data.filter((item) => item.grading_pending));
      else setNotice(loadError(response.status));
    } catch {
      if (!controller.signal.aborted) setNotice(loadError(0));
    }
  }

  function reload() {
    if (allowNavigation()) {
      setSelection({ kind: "loading" });
      setNotice(null);
      void load(selection.kind === "ready" ? selection.result.id : undefined, false);
    }
  }

  return (
    <section aria-labelledby="review-queue-heading">
      <h2 ref={headingRef} tabIndex={-1} id="review-queue-heading" className="text-xl font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
        Teacher review queue
      </h2>
      <p role="status" className="mt-2 text-sm text-muted-foreground">
        {items.length} {items.length === 1 ? "submission" : "submissions"} awaiting review · {completed} completed in this session
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Button variant="outline" disabled={busy} onClick={() => { if (allowNavigation()) onExit(); }}>
          Back to results
        </Button>
        <Button variant="outline" disabled={busy || unconfirmed || selection.kind === "loading"} onClick={reload}>
          Refresh queue
        </Button>
      </div>
      {notice ? <p role="status" className="mt-4 text-sm text-muted-foreground">{notice}</p> : null}
      {selection.kind === "loading" ? <p role="status" className="mt-6">Loading review queue.</p> : null}
      {selection.kind === "empty" ? <p className="mt-6">No submissions are awaiting Teacher review.</p> : null}
      {selection.kind === "error" ? <p role="alert" className="mt-6">{selection.message}</p> : null}
      {selection.kind === "ready" ? (
        <div className="mt-6">
          <h3 className="text-lg font-semibold">{selection.result.student_first_name} {selection.result.student_last_name} <span className="text-sm text-muted-foreground">(@{selection.result.student_username}) · Attempt {selection.result.attempt_number}</span></h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {selection.result.assessment_title}
            {selection.result.grading_pending ? ` · Position ${Math.max(1, items.findIndex((item) => item.submission_id === selection.result.id) + 1)} of ${items.length}` : " · Grading completed"}
          </p>
          {selection.result.grading_pending ? (
            <>
              {!mutationsAllowed ? (
                <div className="mt-3 text-sm text-muted-foreground" role="status">
                  {lifecycleCurrent ? "Grading is unavailable for the current assessment status." : "Checking assessment status."}
                  {lifecycleCurrent ? <Button variant="outline" className="ml-2" onClick={() => setLifecycleVersion((value) => value + 1)}>Check assessment status</Button> : null}
                </div>
              ) : null}
              <TeacherPendingGradingPanel
              key={selection.result.id}
              assessmentId={assessmentId}
              result={selection.result}
              allowConstructedSuggestions={allowConstructedSuggestions}
              onUnsavedChange={onUnsavedChange}
              onBusyChange={onBusyChange}
              recoveryTeacherId={teacherId}
              mutationsAllowed={mutationsAllowed}
              onRecoveryChange={onRecoveryChange}
              onResultUnavailable={(status) => {
                if (selectedRef.current !== selection.result) return;
                selectedRef.current = null;
                dirtyRef.current = false;
                setSelection({ kind: "error", message: loadError(status) });
              }}
              onResultChange={(result, source) => {
                if (selectedRef.current !== selection.result || !matchesResultIdentity(selection.result, result)) return false;
                setSelection({ kind: "ready", result });
                selectedRef.current = result;
                pruneGradingDrafts({ teacherId, assessmentId, submissionId: result.id }, result.grading_pending
                  ? result.pending_answers.filter((answer) => answer.question_type === "ESSAY").map((answer) => answer.id)
                  : []);
                if (!result.grading_pending) {
                  dirtyRef.current = false;
                  if (source === "save") setCompleted((value) => value + 1);
                  setItems((current) => current.filter((item) => item.submission_id !== result.id));
                  setNotice(source === "save" ? "Grading saved. Continue when you are ready." : "This submission no longer requires review.");
                }
                if (!result.grading_pending || source === "save") void refreshCount();
                return true;
              }}
              />
            </>
          ) : null}
          {items.some((item) => item.submission_id !== selection.result.id) ? <Button className="mt-6" disabled={busy} onClick={() => {
            if (allowNavigation()) {
              setSelection({ kind: "loading" });
              setNotice(null);
              void load(selection.result.id);
            }
          }}>
            Next pending submission
          </Button> : <p role="status" className="mt-6 text-sm text-muted-foreground">
            {selection.result.grading_pending
              ? "This is the only submission awaiting review. Finish its pending answers or refresh the queue."
              : "No other submissions are awaiting review. Return to results or refresh the queue."}
          </p>}
        </div>
      ) : null}
    </section>
  );
}
