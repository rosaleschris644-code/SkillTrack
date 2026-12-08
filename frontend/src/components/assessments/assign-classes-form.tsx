"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseLocalDateTime } from "@/components/assessments/assign-student-form";
import { loadTeacherMyClasses } from "@/lib/academics/client";
import type { TeacherMyClass, TeacherMyClassesPage } from "@/lib/academics/types";
import { parseClassAssignmentInput, type AssessmentCurriculumSubject, type ClassAssignmentInput } from "@/lib/assessments/types";

type ClassesState = { kind: "loading" } | { kind: "error"; message: string }
  | { kind: "ready"; data: TeacherMyClassesPage };
type Schedule = { opens: string; deadline: string; allowLate: boolean };
type Selection = { item: TeacherMyClass; custom: Schedule | null };
const EMPTY_SCHEDULE = { opens: "", deadline: "", allowLate: false };
const DATE_LABEL = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function loadError(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Class assignment is available only to authorized teachers.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load your classes. Please try again.";
}

function classEligibility(item: TeacherMyClass, curriculum: AssessmentCurriculumSubject | null | undefined) {
  if (item.teacher_assignment.status === "UPCOMING") return "Upcoming — not currently assignable";
  if (!item.roster_available) return "Currently unavailable";
  if (curriculum === null) return "Curriculum match unavailable";
  if (curriculum && (item.grade_level.id !== curriculum.grade_level.id || item.subject.id !== curriculum.subject.id)) {
    return "Curriculum does not match";
  }
  return null;
}

export function AssignClassesForm({ assignmentDisabled, disabledReason, controlsDisabled, isSubmitting, onAssign, curriculum, reloadVersion = 0 }: {
  assignmentDisabled: boolean; disabledReason: string; controlsDisabled: boolean;
  isSubmitting: boolean; onAssign: (input: ClassAssignmentInput) => void;
  curriculum?: AssessmentCurriculumSubject | null;
  reloadVersion?: number;
}) {
  const [state, setState] = useState<ClassesState>({ kind: "loading" });
  const [page, setPage] = useState(1);
  const [readVersion, setReadVersion] = useState(0);
  const [editVersion, setEditVersion] = useState(0);
  const editEpoch = useRef(0);
  const [selected, setSelected] = useState<Selection[]>([]);
  const [shared, setShared] = useState<Schedule>(EMPTY_SCHEDULE);
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ClassAssignmentInput | null>(null);
  const confirmationButton = useRef<HTMLButtonElement>(null);
  const assignmentTrigger = useRef<HTMLButtonElement>(null);
  const restoreTriggerFocus = useRef(false);
  const previousConfirmation = useRef<ClassAssignmentInput | null>(null);
  const previousSubmitting = useRef(isSubmitting);
  const metadataReady = useRef(false);
  const metadataVersion = useRef(0);
  const confirmationVersion = useRef(-1);
  const id = useId();

  useEffect(() => {
    const opened = confirmation !== null && confirmation !== previousConfirmation.current;
    const recovered = previousSubmitting.current && !isSubmitting && document.activeElement === document.body;
    previousConfirmation.current = confirmation;
    previousSubmitting.current = isSubmitting;
    if (confirmation && (opened || recovered)) {
      const button = confirmationButton.current;
      if (button?.isConnected && !button.disabled && !assignmentDisabled) button.focus();
    } else if (!confirmation && restoreTriggerFocus.current) {
      restoreTriggerFocus.current = false;
      const button = assignmentTrigger.current;
      if (button?.isConnected && !button.disabled && !assignmentDisabled) button.focus();
    }
  }, [confirmation, isSubmitting, assignmentDisabled]);

  useLayoutEffect(() => {
    metadataReady.current = false;
    const epoch = ++metadataVersion.current;
    if (assignmentDisabled) return;
    const controller = new AbortController();
    const current = () => !controller.signal.aborted && metadataVersion.current === epoch;
    void loadTeacherMyClasses({ page, page_size: 50 }, controller.signal).then((result) => {
      if (!current()) return;
      setConfirmation(null);
      if (result.ok && result.data.page === page) {
        metadataReady.current = true;
        setSelected((entries) => entries.map((entry) => {
          const latest = result.data.results.find(({ id }) => id === entry.item.id);
          return latest ? { ...entry, item: latest } : entry;
        }));
        setState({ kind: "ready", data: result.data });
      } else {
        setState({ kind: "error", message: loadError(result.ok ? 502 : result.status) });
      }
    }).catch(() => {
      if (current()) setState({ kind: "error", message: loadError(0) });
    });
    return () => { controller.abort(); metadataReady.current = false; };
  }, [assignmentDisabled, page, readVersion, reloadVersion]);

  function invalidateConfirmation() {
    setEditVersion(++editEpoch.current);
    confirmationVersion.current = -1;
    setConfirmation(null);
  }

  function changePage(next: number) {
    if (controlsDisabled) return;
    metadataReady.current = false;
    metadataVersion.current += 1;
    invalidateConfirmation();
    setState({ kind: "loading" });
    setPage(next);
    setReadVersion((value) => value + 1);
  }

  function changeSelection(item: TeacherMyClass, remove = false) {
    if (controlsDisabled || assignmentDisabled || (!remove && (!metadataReady.current || classEligibility(item, curriculum)))) return;
    invalidateConfirmation();
    setSelectionError(null);
    setSelected((entries) => entries.some((entry) => entry.item.id === item.id)
      ? entries.filter((entry) => entry.item.id !== item.id)
      : !remove && entries.length < 50 ? [...entries, { item, custom: null }] : entries);
  }

  function changeSchedule(classId: number, update: Partial<Schedule> | null) {
    if (controlsDisabled || assignmentDisabled) return;
    invalidateConfirmation();
    setErrors({});
    if (classId === 0 && update) {
      setShared((previous) => ({ ...previous, ...update }));
    } else {
      setSelected((entries) => entries.map((entry) => entry.item.id === classId
        ? { ...entry, custom: update ? { ...(entry.custom ?? shared), ...update } : null } : entry));
    }
  }

  function buildInput(): ClassAssignmentInput | null {
    if (controlsDisabled || assignmentDisabled || state.kind !== "ready" || !metadataReady.current || editEpoch.current !== editVersion) return null;
    if (!selected.length) { setSelectionError("Select between 1 and 50 classes."); return null; }
    const invalid: Record<number, string> = {};
    const classes = selected.map(({ item, custom }) => {
      const { opens, deadline, allowLate } = custom ?? shared;
      const start = opens ? parseLocalDateTime(opens) : null;
      const end = deadline ? parseLocalDateTime(deadline) : null;
      const field = custom ? item.id : 0;
      if (classEligibility(item, curriculum)) invalid[item.id] = "This class is currently unavailable. Remove it from the selection.";
      else if ((opens && !start) || (deadline && !end)) invalid[field] = "Enter a valid local date and time.";
      else if (start && end && start >= end) invalid[field] = "The deadline must be after the opening time.";
      return { teaching_class_id: item.id, available_from: start?.toISOString() ?? null, due_at: end?.toISOString() ?? null,
        ...(allowLate ? { allow_late_submissions: true } : {}) };
    });
    setErrors(invalid);
    if (Object.keys(invalid).length) return null;
    const input = parseClassAssignmentInput({ classes });
    if (!input) { setSelectionError("Check your selected classes and schedules."); return null; }
    setSelectionError(null);
    return input;
  }

  function prepare() {
    const input = buildInput();
    if (!input) return;
    confirmationVersion.current = metadataVersion.current;
    setConfirmation(input);
  }

  function confirmAssignment() {
    if (!confirmation || confirmationVersion.current !== metadataVersion.current) {
      invalidateConfirmation();
      return;
    }
    const input = buildInput();
    if (!input || JSON.stringify(input) !== JSON.stringify(confirmation)) {
      invalidateConfirmation();
      return;
    }
    onAssign(confirmation);
  }

  function scheduleFields(classId: number, label: string, schedule: Schedule) {
    const fieldId = id + "-" + classId;
    const suffix = label ? " — " + label : "";
    const error = errors[classId];
    return <div className="min-w-0 space-y-2">
      <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-1">
        <div className="min-w-0"><Label htmlFor={fieldId + "-opens"}>{"Opens at" + suffix + " (optional)"}</Label>
          <Input id={fieldId + "-opens"} type="datetime-local" step="1" value={schedule.opens}
            className="mt-1 w-full min-w-0" aria-describedby={id + "-zone"} aria-invalid={!!error}
            onChange={(event) => changeSchedule(classId, { opens: event.target.value })} /></div>
        <div className="min-w-0"><Label htmlFor={fieldId + "-deadline"}>{"Deadline" + suffix + " (optional)"}</Label>
          <Input id={fieldId + "-deadline"} type="datetime-local" step="1" value={schedule.deadline}
            className="mt-1 w-full min-w-0" aria-describedby={id + "-zone"} aria-invalid={!!error}
            onChange={(event) => changeSchedule(classId, { deadline: event.target.value })} /></div>
      </div>
      <label className="flex min-h-control items-center gap-2 text-sm">
        <input type="checkbox" className="accent-primary" checked={schedule.allowLate}
          aria-label={"Allow Late Submissions" + suffix}
          onChange={(event) => changeSchedule(classId, { allowLate: event.target.checked })} />Allow Late Submissions
      </label>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </div>;
  }

  return (
    <section aria-labelledby={id + "-heading"} className="min-w-0">
      <h2 id={id + "-heading"} className="sr-only">Assign classes</h2>
      {assignmentDisabled ? <p className="text-sm text-muted-foreground">{disabledReason}</p> : (
        <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,0.86fr)] md:items-start">
          <div className="min-w-0 rounded-xl border border-border bg-card p-4">
            <h3 className="font-semibold">Teaching classes</h3>
            <p className="mt-1 text-sm text-muted-foreground">The server checks each selected class and its complete eligible roster when you assign.</p>
            {state.kind === "loading" ? <p role="status" className="mt-3 text-sm">Loading your classes…</p>
              : state.kind === "error" ? <div className="mt-3 space-y-2">
                <p role="alert">{state.message}</p><Button type="button" variant="outline" disabled={controlsDisabled} onClick={() => changePage(page)}>Retry classes</Button>
              </div> : <>
                {state.data.results.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">
                  {page === 1 && state.data.total === 0 ? "No assigned teaching classes are available." : "No teaching classes on this page."}
                </p> : null}
                <fieldset disabled={controlsDisabled} className="mt-3 min-w-0 space-y-2">
                  <legend className="sr-only">Your teaching classes</legend>
                  {state.data.results.map((item) => {
                    const checked = selected.some((entry) => entry.item.id === item.id);
                    const reason = classEligibility(item, curriculum);
                    return <label key={item.id} className={"flex min-h-11 items-start gap-3 rounded-lg border px-3 py-2 text-sm " +
                      (checked ? "border-primary/50 bg-primary/5" : "border-border")}>
                      <input type="checkbox" className="mt-1 size-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-ring"
                        checked={checked} disabled={!!reason || (!checked && selected.length >= 50)} onChange={() => changeSelection(item)} />
                      <span className="min-w-0 [overflow-wrap:anywhere]"><span className="font-semibold">{item.section.name} — {item.subject.name}</span>
                        <span className="block text-xs text-muted-foreground">{item.grade_level.name} · {item.academic_year.name} · {reason ?? "Current"}</span>
                      </span>
                    </label>;
                  })}
                </fieldset>
                {page > 1 || state.data.total > state.data.page_size ? <nav aria-label="Class selection pages" className="op-actions mt-3">
                  <Button type="button" variant="outline" disabled={controlsDisabled || page <= 1} onClick={() => changePage(page - 1)}>Previous classes</Button>
                  <span className="text-sm">Page {page}</span>
                  <Button type="button" variant="outline" disabled={controlsDisabled || page * state.data.page_size >= state.data.total} onClick={() => changePage(page + 1)}>Next classes</Button>
                </nav> : null}
              </>}
          </div>
          <form className="min-w-0 space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); prepare(); }}>
            <fieldset disabled={controlsDisabled || !!confirmation} className="min-w-0 rounded-xl border border-border bg-card p-4">
              <legend className="sr-only">Shared schedule</legend>
              <h3 className="font-semibold">Shared schedule</h3>
              <p id={id + "-zone"} className="mb-3 mt-1 text-sm text-muted-foreground">Times use your device&apos;s local timezone. Blank times are unset.</p>
              {scheduleFields(0, "", shared)}
            </fieldset>
            <div className="min-w-0 rounded-xl border border-border bg-card p-4">
              <h3 className="font-semibold">Assignment summary</h3>
              <p aria-live="polite" className="mt-1 text-sm text-muted-foreground">{selected.length} of 50 classes selected</p>
              {selected.length ? <ul className="mt-2 divide-y divide-border">
                {selected.map(({ item, custom }) => <li key={item.id} className="min-w-0 space-y-2 py-2">
                  <p className="text-sm font-medium [overflow-wrap:anywhere]">{item.section.name}</p>
                  {!confirmation ? <div className="op-actions">
                    <Button type="button" variant="outline" size="sm" disabled={controlsDisabled}
                      aria-label={"Remove " + item.section.name + " from selection"} onClick={() => changeSelection(item, true)}>Remove</Button>
                    <Button type="button" variant="outline" size="sm" disabled={controlsDisabled} aria-pressed={!!custom}
                      aria-label={(custom ? "Use shared schedule for " : "Customize schedule for ") + item.section.name}
                      onClick={() => changeSchedule(item.id, custom ? null : {})}>{custom ? "Use shared schedule" : "Customize schedule"}</Button>
                  </div> : null}
                  {custom && !confirmation ? <fieldset disabled={controlsDisabled} className="min-w-0">
                    <legend className="sr-only">Custom schedule for {item.section.name}</legend>{scheduleFields(item.id, item.section.name, custom)}
                  </fieldset> : null}
                  {!custom && errors[item.id] ? <p role="alert" className="text-sm text-destructive">{errors[item.id]}</p> : null}
                </li>)}
              </ul> : null}
              <p className="mt-2 text-sm text-muted-foreground">Recipient counts are confirmed after saving. If a selected class is ineligible or conflicts with a saved assignment, no classes are assigned.</p>
              {selectionError ? <p role="alert" className="mt-2 text-sm text-destructive">{selectionError}</p> : null}
              {confirmation ? <div role="group" aria-label="Confirm class assignment" className="mt-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                <p className="text-sm font-semibold">Assign {confirmation.classes.length} selected {confirmation.classes.length === 1 ? "class" : "classes"}?</p>
                <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {confirmation.classes.map((item) => <li key={item.teaching_class_id} className="[overflow-wrap:anywhere]">
                    {selected.find((entry) => entry.item.id === item.teaching_class_id)?.item.section.name}
                    {" · Opens: "}{item.available_from ? DATE_LABEL.format(new Date(item.available_from)) : "Unset"}
                    {" · Deadline: "}{item.due_at ? DATE_LABEL.format(new Date(item.due_at)) : "Unset"}
                    {item.allow_late_submissions ? " · Late allowed" : " · Late disabled"}
                  </li>)}
                </ul>
                <div className="op-actions mt-3">
                  <Button ref={confirmationButton} type="button" disabled={controlsDisabled || state.kind !== "ready"} onClick={confirmAssignment}>
                    {isSubmitting ? "Assigning classes..." : "Confirm class assignment"}
                  </Button>
                  <Button type="button" variant="outline" disabled={controlsDisabled} onClick={() => {
                    if (controlsDisabled) return;
                    restoreTriggerFocus.current = true;
                    invalidateConfirmation();
                  }}>Cancel</Button>
                </div>
              </div> : <Button ref={assignmentTrigger} type="submit" className="mt-3" disabled={controlsDisabled || !selected.length || state.kind !== "ready"}>
                Assign selected classes
              </Button>}
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
