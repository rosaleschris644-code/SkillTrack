"use client";

import { ArrowLeft, ArrowRight, PanelLeftClose, PanelLeftOpen, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type FocusEvent, type Ref, type RefObject } from "react";

import { TeacherPendingGradingPanel } from "@/components/assessments/teacher-pending-grading-panel";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { loadAssessment, loadTeacherResults, loadTeacherSubmissionResultDetail } from "@/lib/assessments/client";
import { pruneGradingDrafts, readGradingSubmission, rememberGradingSubmission } from "@/lib/assessments/teacher-grading-drafts";
import { matchesResultIdentity, type ResultIdentity } from "@/lib/assessments/teacher-grading-result";
import { listResultIdentity, resultsMatchAssessment } from "@/lib/assessments/teacher-result-list-identity";
import type { AssessmentStatus, TeacherResultDetail, TeacherResultListItem } from "@/lib/assessments/types";

type Selection =
  | { kind: "idle" }
  | { kind: "loading"; target: ResultIdentity }
  | { kind: "error"; target: ResultIdentity; status: number }
  | { kind: "ready"; result: TeacherResultDetail; checking?: boolean; readError?: number };

const submittedDate = new Intl.DateTimeFormat("en", {
  dateStyle: "medium", timeStyle: "short",
});

function SubmittedTime({ value }: { value: string }) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? <span>Submission time unavailable</span>
    : <span>Submitted <time dateTime={value}>{submittedDate.format(date)}</time></span>;
}

function studentName(result: TeacherResultListItem | TeacherResultDetail) {
  return [result.student_first_name.trim(), result.student_last_name.trim()].filter(Boolean).join(" ")
    || result.student_username;
}

interface SubmissionNavigatorProps {
  items: TeacherResultListItem[] | null;
  activeId?: number;
  disabled: boolean;
  onSelect: (item: TeacherResultListItem) => boolean;
}

function SubmissionNavigator({ items, activeId, disabled, onSelect, scrollList = false, searchRef }: SubmissionNavigatorProps & {
  scrollList?: boolean;
  searchRef?: Ref<HTMLInputElement>;
}) {
  const searchId = useId();
  const [query, setQuery] = useState("");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const matches = items?.filter((item) => {
    const text = (studentName(item) + " " + item.student_username + " attempt " + item.attempt_number).toLowerCase();
    return terms.every((term) => text.includes(term));
  }) ?? [];

  if (!items?.length) return <p className="px-3 pb-3 text-sm text-muted-foreground">
    {items === null ? "Pending submissions are unavailable until the queue is loaded." : "No loaded pending submissions."}
  </p>;
  return (
    <>
      <div className="shrink-0 px-3 pb-2">
        <label htmlFor={searchId} className="sr-only">Search pending submissions</label>
        <Input ref={searchRef} id={searchId} type="search" placeholder="Search students or attempts" value={query}
          onChange={(event) => setQuery(event.target.value)} className="min-h-touch" />
        {query.trim() && <p role="status" className="mt-1.5 text-xs text-muted-foreground">
          {matches.length} of {items.length} pending submissions shown
        </p>}
      </div>
      {matches.length === 0 ? <p className="px-3 pb-3 text-sm">No submissions match your search.</p> : (
        <ul aria-label="Pending submission list"
          className={scrollList ? "min-h-0 divide-y divide-border border-t border-border [@media(min-height:36rem)]:overflow-y-auto" : "mx-3 mb-3 divide-y divide-border rounded-lg border border-border"}>
          {matches.map((item) => {
            const active = activeId === item.submission_id;
            return (
              <li key={item.submission_id}>
                <button type="button" aria-current={active ? "true" : undefined} disabled={disabled}
                  className="flex min-h-touch w-full min-w-0 flex-col items-start gap-0.5 border-s-2 border-transparent px-3 py-2 text-left hover:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=true]:border-primary aria-[current=true]:bg-selection aria-[current=true]:text-selection-foreground disabled:cursor-not-allowed disabled:opacity-70 [overflow-wrap:anywhere]"
                  onClick={() => onSelect(item)}>
                  <span className="text-sm font-semibold">{studentName(item)}</span>
                  <span className="text-xs text-muted-foreground">@{item.student_username}</span>
                  <span className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span className="font-medium">Attempt {item.attempt_number}</span>
                    {active && <span className="font-medium text-primary">Current submission</span>}
                  </span>
                  <span className="text-xs text-muted-foreground"><SubmittedTime value={item.submitted_at} /></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function QueueSelector({ desktopFocusRef, ...props }: SubmissionNavigatorProps & {
  desktopFocusRef: RefObject<HTMLButtonElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectionOwnsFocus = useRef(false);
  return (
    <Dialog open={open} onOpenChange={(nextOpen) => {
      if (nextOpen) selectionOwnsFocus.current = false;
      setOpen(nextOpen);
    }}>
      <DialogTrigger render={<Button ref={triggerRef} type="button" variant="outline" size="lg" className="w-full px-3" disabled={props.disabled} />}
        aria-label="Open pending submissions">
        <PanelLeftOpen aria-hidden="true" /> Pending submissions
      </DialogTrigger>
      <DialogContent initialFocus={searchRef} finalFocus={() => {
        if (selectionOwnsFocus.current) return false;
        const desktopControl = desktopFocusRef.current;
        if (!triggerRef.current?.getClientRects().length && desktopControl?.getClientRects().length) {
          return desktopControl;
        }
        return true;
      }} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Pending submissions</DialogTitle>
          <DialogDescription>Choose an exact attempt from the loaded queue.</DialogDescription>
        </DialogHeader>
        <DialogBody className="pb-2">
          <SubmissionNavigator {...props} searchRef={searchRef} onSelect={(item) => {
            if (!props.onSelect(item)) return false;
            selectionOwnsFocus.current = item.submission_id !== props.activeId;
            setOpen(false);
            return true;
          }} />
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
function accessDenied(status: number) {
  return status === 401 || status === 403;
}

function accessMessage(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Only authorized teachers and administrators can review this assessment.";
  return "This assessment is unavailable or you do not own this assessment.";
}

function detailMessage(status: number) {
  if (status === 404) return "This submission is unavailable.";
  if (status === 502) return "This submission does not match the selected queue item.";
  return "The selected submission could not be loaded. Try again.";
}

export function TeacherReviewQueue({ assessmentId, onExit }: {
  assessmentId: number;
  onExit: () => void;
}) {
  const { status, user, isLoggingOut } = useAuth();
  if (status !== "authenticated" || isLoggingOut || !user || !["TEACHER", "ADMIN"].includes(user.role)) {
    return <p role="alert">Sign in as a Teacher or Administrator to review this assessment.</p>;
  }
  return <SessionReviewQueue key={JSON.stringify([user.id, user.role, assessmentId])} teacherId={user.id}
    assessmentId={assessmentId} onExit={onExit} allowConstructedSuggestions={user.role === "TEACHER"} />;
}

function SessionReviewQueue({ teacherId, assessmentId, onExit, allowConstructedSuggestions }: {
  teacherId: number;
  assessmentId: number;
  onExit: () => void;
  allowConstructedSuggestions: boolean;
}) {
  const [items, setItems] = useState<TeacherResultListItem[] | null>(null);
  const [listRead, setListRead] = useState<"initial" | "manual" | "background" | null>("initial");
  const [listError, setListError] = useState<number | null>(null);
  const [listConflict, setListConflict] = useState(false);
  const [selection, setSelection] = useState<Selection>({ kind: "idle" });
  const [accessStatus, setAccessStatus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false);
  const [completed, setCompleted] = useState<Set<number>>(() => new Set());
  const [navigatorExpanded, setNavigatorExpanded] = useState(true);
  const [lifecycleVersion, setLifecycleVersion] = useState(0);
  const [lifecycle, setLifecycle] = useState<{ version: number; status: AssessmentStatus | null } | null>(null);
  const accessRef = useRef<number | null>(null);
  const observedResults = useRef(new Map<number, ResultIdentity & { grading_pending: boolean }>());
  const listRequest = useRef<AbortController | null>(null);
  const detailRequest = useRef<AbortController | null>(null);
  const selectedRef = useRef<TeacherResultDetail | null>(null);
  const dirtyRef = useRef(false);
  const busyRef = useRef(false);
  const unresolvedRef = useRef(false);
  const selectionFocus = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const studentHeading = useRef<HTMLHeadingElement>(null);
  const studentHeader = useRef<HTMLElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const navigatorFocus = useRef(false);

  const onUnsavedChange = useCallback((value: boolean) => { dirtyRef.current = value; }, []);
  const onBusyChange = useCallback((value: boolean) => {
    busyRef.current = value;
    setBusy(value);
  }, []);
  const onRecoveryChange = useCallback((value: boolean) => {
    unresolvedRef.current = value;
    setUnconfirmed(value);
  }, []);

  const loseAccess = useCallback((status: number) => {
    accessRef.current = status;
    listRequest.current?.abort();
    detailRequest.current?.abort();
    selectedRef.current = null;
    dirtyRef.current = false;
    busyRef.current = false;
    setBusy(false);
    onRecoveryChange(false);
    setAccessStatus(status);
    setItems(null);
    setSelection({ kind: "idle" });
  }, [onRecoveryChange]);

  useEffect(() => {
    const controller = new AbortController();
    void loadAssessment(assessmentId, controller.signal).then((response) => {
      if (controller.signal.aborted || accessRef.current !== null) return;
      if (!response.ok && (accessDenied(response.status) || response.status === 404)) {
        loseAccess(response.status);
        return;
      }
      setLifecycle({ version: lifecycleVersion, status: response.ok && response.data?.id === assessmentId
        ? response.data.status : null });
    }).catch(() => {
      if (!controller.signal.aborted) setLifecycle({ version: lifecycleVersion, status: null });
    });
    return () => controller.abort();
  }, [assessmentId, lifecycleVersion, loseAccess]);

  useEffect(() => {
    const recheck = () => setLifecycleVersion((value) => value + 1);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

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
    const navigation = (window as Window & { navigation?: EventTarget }).navigation;
    function historyNavigation(event: Event) {
      if ((event as Event & { navigationType?: string }).navigationType === "traverse" &&
        event.cancelable && !allowNavigation()) event.preventDefault();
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

  const adoptResult = useCallback((result: TeacherResultDetail) => {
    const { assessment_id, assignment_id, id, student_id, attempt_number, grading_pending } = result;
    observedResults.current.set(id, { assessment_id, assignment_id, id, student_id, attempt_number, grading_pending });
    selectedRef.current = result;
    setSelection({ kind: "ready", result });
    const scope = { teacherId, assessmentId, submissionId: result.id };
    pruneGradingDrafts(scope, result.grading_pending
      ? result.pending_answers.filter((answer) => answer.question_type === "ESSAY").map((answer) => answer.id)
      : []);
    if (!result.grading_pending) {
      dirtyRef.current = false;
      setItems((current) => current?.filter((item) => item.submission_id !== result.id) ?? null);
    }
  }, [assessmentId, teacherId]);

  const forgetUnavailableSelection = useCallback((target: ResultIdentity) => {
    selectedRef.current = null;
    dirtyRef.current = false;
    setItems((current) => current?.filter((item) => item.submission_id !== target.id) ?? null);
    setListConflict(true);
    setSelection({ kind: "error", target, status: 404 });
  }, []);

  const readExact = useCallback(async (target: ResultIdentity, retained?: TeacherResultDetail, listedPending = false) => {
    detailRequest.current?.abort();
    const request = new AbortController();
    detailRequest.current = request;
    const current = () => detailRequest.current === request && !request.signal.aborted && accessRef.current === null;
    if (retained) {
      setSelection({ kind: "ready", result: retained, checking: true });
    } else {
      selectedRef.current = null;
      dirtyRef.current = false;
      onRecoveryChange(false);
      setSelection({ kind: "loading", target });
    }
    function fail(status: number) {
      if (accessDenied(status)) {
        loseAccess(status);
      } else if (status === 404) {
        forgetUnavailableSelection(target);
      } else if (retained) {
        setSelection({ kind: "ready", result: retained, readError: status });
      } else {
        selectedRef.current = null;
        dirtyRef.current = false;
        setSelection({ kind: "error", target, status });
      }
    }
    try {
      const response = await loadTeacherSubmissionResultDetail(assessmentId, target.id, request.signal);
      if (!current()) return;
      if (!response.ok) {
        fail(response.status);
        return;
      }
      const result = response.data;
      const observed = observedResults.current.get(target.id);
      if (!result || !Array.isArray(result.pending_answers) || !matchesResultIdentity(target, result)
        || (observed && (!matchesResultIdentity(observed, result) || (!observed.grading_pending && result.grading_pending)))) {
        fail(502);
        return;
      }
      adoptResult(result);
      rememberGradingSubmission({ teacherId, assessmentId, submissionId: result.id });
      if (listedPending && !result.grading_pending) setListConflict(true);
    } catch {
      if (current()) fail(0);
    }
  }, [adoptResult, assessmentId, forgetUnavailableSelection, loseAccess, onRecoveryChange, teacherId]);

  const readList = useCallback((mode: "initial" | "manual" | "background") => {
    listRequest.current?.abort();
    const request = new AbortController();
    listRequest.current = request;
    const current = () => listRequest.current === request && !request.signal.aborted && accessRef.current === null;
    void loadTeacherResults(assessmentId, request.signal).then(async (response) => {
      if (!current()) return;
      if (!response.ok) {
        if (accessDenied(response.status) || response.status === 404) loseAccess(response.status);
        else setListError(response.status);
        return;
      }
      if (!Array.isArray(response.data) || !resultsMatchAssessment(assessmentId, response.data)) {
        setListError(502);
        return;
      }
      setListError(null);
      const pending = response.data.filter((row) => row.grading_pending);
      const usable = pending.filter((row) => {
        const observed = observedResults.current.get(row.submission_id);
        return !observed || (observed.grading_pending && matchesResultIdentity(listResultIdentity(row), observed));
      });
      setListConflict(usable.length !== pending.length);
      setItems(usable);
      const selected = selectedRef.current;
      if (mode === "initial") {
        const remembered = readGradingSubmission(teacherId, assessmentId);
        const next = usable.find((row) => row.submission_id === remembered) ?? usable[0];
        if (next) void readExact(listResultIdentity(next), undefined, true);
      } else if (mode === "manual" && selected) {
        const row = response.data.find((item) => item.submission_id === selected.id);
        if (selected.grading_pending && (!row?.grading_pending || !matchesResultIdentity(listResultIdentity(row), selected))) {
          await readExact(selected, selected, row?.grading_pending === true);
        }
      }
    }).catch(() => {
      if (current()) setListError(0);
    }).finally(() => {
      if (current()) setListRead(null);
    });
  }, [assessmentId, loseAccess, readExact, teacherId]);

  useEffect(() => {
    void readList("initial");
    return () => {
      listRequest.current?.abort();
      detailRequest.current?.abort();
    };
  }, [readList]);

  useEffect(() => { headingRef.current?.focus(); }, []);
  useEffect(() => {
    if (!selectionFocus.current || selection.kind === "loading") return;
    selectionFocus.current = false;
    (studentHeading.current ?? headingRef.current)?.focus({ preventScroll: true });
  }, [selection]);

  useEffect(() => {
    if (!navigatorFocus.current) return;
    navigatorFocus.current = false;
    (navigatorExpanded ? collapseButton.current : expandButton.current)?.focus({ preventScroll: true });
  }, [navigatorExpanded]);

  function toggleNavigator() {
    navigatorFocus.current = true;
    setNavigatorExpanded((expanded) => !expanded);
  }

  function revealFocusedControl(event: FocusEvent<HTMLDivElement>) {
    const header = studentHeader.current;
    if (!header || getComputedStyle(header).position !== "sticky") return;
    const visibleTop = header.getBoundingClientRect().bottom + 8;
    const controlTop = event.target.getBoundingClientRect().top;
    if (controlTop < visibleTop) window.scrollBy({ top: controlTop - visibleTop, behavior: "instant" });
  }

  function selectItem(item: TeacherResultListItem): boolean {
    const identity = listResultIdentity(item);
    if (selectedRef.current && matchesResultIdentity(identity, selectedRef.current)) return true;
    if (!allowNavigation()) return false;
    listRequest.current?.abort();
    setListRead(null);
    selectionFocus.current = true;
    void readExact(identity, undefined, true);
    return true;
  }

  function refreshQueue() {
    if (busyRef.current || unresolvedRef.current || accessRef.current !== null) return;
    // Refresh keeps the current form mounted. Only accepted exact evidence can retire its draft.
    setListRead("manual");
    setListError(null);
    void readList(items === null ? "initial" : "manual");
  }

  const result = selection.kind === "ready" ? selection.result : null;
  const pending = items ?? [];
  const position = result?.grading_pending
    ? pending.findIndex((item) => matchesResultIdentity(listResultIdentity(item), result)) : -1;
  const conflict = listConflict || (result?.grading_pending && position < 0 && items !== null);
  const qualified = listRead !== null || listError !== null || conflict;
  const canStep = pending.length > 1 && position >= 0;
  const previous = canStep ? pending[(position - 1 + pending.length) % pending.length] : undefined;
  const next = canStep ? pending[(position + 1) % pending.length] : position < 0 ? pending[0] : undefined;
  const lifecycleCurrent = lifecycle?.version === lifecycleVersion;
  const lifecycleStatus = lifecycleCurrent ? lifecycle.status : null;
  const checkingDetail = selection.kind === "ready" && selection.checking;
  const readError = selection.kind === "ready" ? selection.readError : undefined;
  const mutationsAllowed = (lifecycleStatus === "PUBLISHED" || lifecycleStatus === "CLOSED")
    && listRead !== "manual" && !checkingDetail && readError === undefined;
  const switchingDisabled = busy || listRead === "manual" || !!checkingDetail;
  const requested = selection.kind === "loading"
    ? pending.find((item) => item.submission_id === selection.target.id) : undefined;
  const navigatorProps = { items, activeId: result?.id, disabled: switchingDisabled, onSelect: selectItem };
  const mobileNavigator = pending.length > 0
    ? <div className="col-span-2 @min-[60rem]/queue:hidden">
      <QueueSelector {...navigatorProps} desktopFocusRef={navigatorExpanded ? collapseButton : expandButton} />
    </div>
    : null;
  const desktopReopen = !navigatorExpanded && (
    <Button ref={expandButton} type="button" variant="outline" size="lg"
      className="hidden @min-[60rem]/queue:inline-flex" onClick={toggleNavigator}
      aria-expanded={false} aria-controls="review-queue-navigator" aria-label="Open submission navigator">
      <PanelLeftOpen aria-hidden="true" /> Open pending submissions
    </Button>
  );

  return (
    <section aria-labelledby="review-queue-heading" className="@container/queue min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h2 ref={headingRef} tabIndex={-1} id="review-queue-heading"
            className="text-xl font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">Teacher review queue</h2>
          {accessStatus === null && (
            <div className="mt-1 flex flex-wrap gap-1.5 text-xs text-muted-foreground" role="status">
              <span className="rounded-md border border-border bg-card px-2 py-1">{items === null ? (listError === null ? "Loading review queue." : "Pending count unavailable")
                : qualified ? "Loaded pending submissions: " + pending.length
                : pending.length + (pending.length === 1 ? " submission" : " submissions") + " awaiting review"}</span>
              <span className="rounded-md border border-border bg-card px-2 py-1">{completed.size} completed this session</span>
              {!qualified && position >= 0 && <span className="rounded-md border border-border bg-card px-2 py-1">Position {position + 1} of {pending.length}</span>}
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="lg" disabled={busy}
            onClick={() => { if (allowNavigation()) onExit(); }}>Back to results</Button>
          {accessStatus === null && <Button type="button" variant="outline" size="lg"
            disabled={busy || unconfirmed || listRead === "manual" || listRead === "initial" || selection.kind === "loading" || !!checkingDetail}
            onClick={refreshQueue}><RefreshCw aria-hidden="true" /> Refresh queue</Button>}
        </div>
      </div>
      {accessStatus !== null ? <p role="alert" className="mt-3">{accessMessage(accessStatus)}</p> : (
        <div className={navigatorExpanded
          ? "mt-3 grid min-w-0 gap-4 @min-[60rem]/queue:grid-cols-[15rem_minmax(0,1fr)]"
          : "mt-3 min-w-0"}>
          <aside hidden={!navigatorExpanded} id="review-queue-navigator" aria-labelledby="review-queue-navigator-title"
            className="hidden min-w-0 self-start overflow-clip rounded-lg border border-border bg-card @min-[60rem]/queue:flex @min-[60rem]/queue:flex-col [@media(min-height:36rem)]:sticky [@media(min-height:36rem)]:top-2 [@media(min-height:36rem)]:max-h-[calc(100dvh-1rem)]">
            <div className="shrink-0 px-3 pt-3 pb-2">
              <h3 id="review-queue-navigator-title" className="font-semibold">Pending submissions</h3>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-x-1">
                <p className="text-xs text-muted-foreground">{items === null ? "Count unavailable"
                  : pending.length + (qualified ? " in loaded list" : " pending")}</p>
                <Button ref={collapseButton} type="button" variant="ghost" size="sm" onClick={toggleNavigator}
                  aria-expanded={true} aria-controls="review-queue-navigator" aria-label="Collapse submission navigator"
                  className="h-auto min-h-8 gap-1 px-1.5">
                  <PanelLeftClose aria-hidden="true" /> Collapse
                </Button>
              </div>
            </div>
            <SubmissionNavigator {...navigatorProps} scrollList />
          </aside>
          <div className="min-w-0">
            {result && (
              <header ref={studentHeader} data-queue-student-header className="relative z-10 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-3 py-2.5 [@media(min-height:36rem)]:@min-[60rem]/queue:sticky [@media(min-height:36rem)]:@min-[60rem]/queue:top-2">
                <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
                  <h3 ref={studentHeading} tabIndex={-1} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-lg font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span>{studentName(result)}</span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-sm font-semibold">Attempt {result.attempt_number}</span>
                  </h3>
                  <p className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>@{result.student_username}</span>
                    <SubmittedTime value={result.submitted_at} />
                    <span className="font-medium">{result.grading_pending ? "Awaiting review" : "Grading completed"}</span>
                  </p>
                </div>
                <div className="grid w-full min-w-0 grid-cols-2 gap-2 @min-[38rem]/queue:flex @min-[38rem]/queue:w-auto @min-[38rem]/queue:flex-wrap">
                  {mobileNavigator}
                  {desktopReopen}
                  <Button type="button" variant="outline" size="lg" className="px-3" aria-label="Previous pending submission"
                    disabled={switchingDisabled || !previous} onClick={() => { if (previous) selectItem(previous); }}>
                    <ArrowLeft aria-hidden="true" /> Previous
                  </Button>
                  <Button type="button" size="lg" className="px-3" aria-label="Next pending submission"
                    disabled={switchingDisabled || !next} onClick={() => { if (next) selectItem(next); }}>
                    Next <ArrowRight aria-hidden="true" />
                  </Button>
                </div>
              </header>
            )}
            {!result && <div>{mobileNavigator}{desktopReopen}</div>}
            <div onFocusCapture={revealFocusedControl}>
              {listRead === "manual" && <p role="status" className="mt-2 text-sm text-muted-foreground">Refreshing queue.</p>}
              {listError !== null && <p role="alert" className="mt-2 text-sm">
                {listError === 502 ? "The review queue response could not be verified." : "We could not refresh the review queue."}
                {items !== null && " Previously loaded counts may be outdated."}
              </p>}
              {conflict && <p role="status" className="mt-2 text-sm text-muted-foreground">
                Queue needs refreshing. Loaded submissions disagree with the saved result.
              </p>}
              {busy && <p role="status" className="mt-2 text-sm text-muted-foreground">Finish the grading operation before changing submissions.</p>}
              {selection.kind === "loading" && <p role="status" className="mt-3">
                Loading selected submission.{requested && <span className="block text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {studentName(requested)} · Attempt {requested.attempt_number}
                </span>}
              </p>}
              {selection.kind === "idle" && items !== null && pending.length === 0 && !qualified && (
                <p role="status" className="mt-3">No submissions are awaiting Teacher review.</p>
              )}
              {selection.kind === "error" && (
                <div className="mt-3">
                  <p role="alert">{detailMessage(selection.status)}</p>
                  {selection.status !== 404 && <Button type="button" variant="outline" className="mt-2 min-h-11"
                    onClick={() => { selectionFocus.current = true; void readExact(selection.target, undefined,
                      pending.some((item) => item.submission_id === selection.target.id)); }}>Retry selected submission</Button>}
                </div>
              )}
              {result && (
                <>
                  {checkingDetail && <p role="status" className="mt-2 text-sm">Checking the selected submission.</p>}
                  {readError !== undefined && <div className="mt-2">
                    <p role="alert" className="text-sm">{detailMessage(readError)}</p>
                    <Button type="button" variant="outline" className="mt-2 min-h-11"
                      onClick={() => void readExact(result, result, position >= 0)}>Retry selected submission</Button>
                  </div>}
                  {result.grading_pending ? (
                    <>
                      {(!lifecycleCurrent || lifecycleStatus === null || lifecycleStatus === "DRAFT" || lifecycleStatus === "ARCHIVED") && (
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                          <p role="status">{!lifecycleCurrent ? "Checking assessment status."
                            : lifecycleStatus === null ? "Assessment status could not be confirmed. Grading is read-only."
                            : lifecycleStatus === "ARCHIVED" ? "Archived assessments are read-only."
                            : "Grading is unavailable for Draft assessments."}</p>
                          {lifecycleCurrent && lifecycleStatus === null && <Button type="button" variant="outline" className="min-h-11"
                            onClick={() => setLifecycleVersion((value) => value + 1)}>Check assessment status</Button>}
                        </div>
                      )}
                      <TeacherPendingGradingPanel key={result.id} assessmentId={assessmentId} result={result}
                        allowConstructedSuggestions={allowConstructedSuggestions} recoveryTeacherId={teacherId}
                        onUnsavedChange={onUnsavedChange} onBusyChange={onBusyChange}
                        onRecoveryChange={onRecoveryChange} mutationsAllowed={mutationsAllowed}
                        onResultUnavailable={(status) => {
                          if (selectedRef.current !== result) return;
                          if (accessDenied(status)) {
                            loseAccess(status);
                            return;
                          }
                          forgetUnavailableSelection(result);
                        }}
                        onResultChange={(updated, source) => {
                          if (selectedRef.current !== result || !matchesResultIdentity(result, updated)) return false;
                          adoptResult(updated);
                          if (!updated.grading_pending && source === "save") {
                            setCompleted((current) => current.has(updated.id) ? current : new Set([...current, updated.id]));
                          }
                          if (!updated.grading_pending || source === "save") {
                            setListRead("background");
                            void readList("background");
                          }
                          return true;
                        }}
                      />
                    </>
                  ) : (
                    <p role="status" className="mt-3 rounded-lg border border-border bg-card px-3 py-2 text-sm">
                      This submission no longer requires review.
                      {!next && !qualified && " No other submissions are awaiting review. Return to results or refresh the queue."}
                    </p>
                  )}
                  {next && result.grading_pending && (
                    <Button type="button" variant="outline" size="lg" className="mt-3" disabled={switchingDisabled}
                      onClick={() => selectItem(next)}>Continue to next submission</Button>
                  )}
                  {result.grading_pending && pending.length === 1 && position >= 0 && !qualified && (
                    <p className="mt-3 text-sm text-muted-foreground">This is the only submission awaiting review.</p>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
