"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseLocalDateTime } from "@/components/assessments/assign-student-form";
import { loadTeacherMyClasses } from "@/lib/academics/client";
import type { TeacherMyClass, TeacherMyClassesPage } from "@/lib/academics/types";
import { parseClassAssignmentInput, type ClassAssignmentInput } from "@/lib/assessments/types";

type ClassesState = { kind: "loading" } | { kind: "error"; message: string }
  | { kind: "ready"; data: TeacherMyClassesPage };
type Selection = { item: TeacherMyClass; opens: string; deadline: string; allowLate: boolean };

function loadError(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Class assignment is available only to authorized teachers.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load your classes. Please try again.";
}

export function AssignClassesForm({ assignmentDisabled, disabledReason, controlsDisabled, isSubmitting, onAssign }: {
  assignmentDisabled: boolean; disabledReason: string; controlsDisabled: boolean;
  isSubmitting: boolean; onAssign: (input: ClassAssignmentInput) => void;
}) {
  const [state, setState] = useState<ClassesState>({ kind: "loading" });
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Selection[]>([]);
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
      if (button?.isConnected && !button.disabled && !assignmentDisabled) button.focus({ preventScroll: true });
    } else if (!confirmation && restoreTriggerFocus.current) {
      restoreTriggerFocus.current = false;
      const button = assignmentTrigger.current;
      if (button?.isConnected && !button.disabled && !assignmentDisabled) button.focus({ preventScroll: true });
    }
  }, [confirmation, isSubmitting, assignmentDisabled]);

  useEffect(() => {
    metadataReady.current = false;
    metadataVersion.current += 1;
    if (assignmentDisabled) return;
    const controller = new AbortController();
    void loadTeacherMyClasses({ page, page_size: 50 }, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      metadataReady.current = result.ok;
      metadataVersion.current += 1;
      setConfirmation(null);
      if (result.ok) setSelected((entries) => entries.map((entry) => {
        const latest = result.data.results.find((item) => item.id === entry.item.id);
        return latest ? { ...entry, item: latest } : entry;
      }));
      setState(result.ok ? { kind: "ready", data: result.data } : { kind: "error", message: loadError(result.status) });
    }).catch(() => {
      if (!controller.signal.aborted) {
        metadataReady.current = false;
        metadataVersion.current += 1;
        setConfirmation(null);
        setState({ kind: "error", message: loadError(0) });
      }
    });
    return () => controller.abort();
  }, [assignmentDisabled, page, retry]);

  function changePage(next: number) {
    if (controlsDisabled) return;
    metadataReady.current = false;
    metadataVersion.current += 1;
    setState({ kind: "loading" }); setPage(next); setConfirmation(null);
  }
  function updateSchedule(classId: number, field: "opens" | "deadline", value: string) {
    setSelected((entries) => entries.map((entry) => entry.item.id === classId ? { ...entry, [field]: value } : entry));
    setConfirmation(null); setErrors((current) => ({ ...current, [classId]: "" }));
  }
  function select(item: TeacherMyClass) {
    setConfirmation(null); setSelectionError(null);
    setSelected((entries) => entries.some((entry) => entry.item.id === item.id)
      ? entries.filter((entry) => entry.item.id !== item.id)
      : entries.length < 50 ? [...entries, { item, opens: "", deadline: "", allowLate: false }] : entries);
  }
  function buildInput(): ClassAssignmentInput | null {
    if (controlsDisabled || assignmentDisabled || state.kind !== "ready" || !metadataReady.current) return null;
    if (selected.length < 1 || selected.length > 50) { setSelectionError("Select between 1 and 50 classes."); return null; }
    const invalid: Record<number, string> = {};
    const classes = selected.map(({ item, opens, deadline, allowLate }) => {
      const start = opens ? parseLocalDateTime(opens) : null;
      const end = deadline ? parseLocalDateTime(deadline) : null;
      if (item.teacher_assignment.status !== "CURRENT" || !item.roster_available) invalid[item.id] = "This class is currently unavailable. Remove it from the selection.";
      else if ((opens && !start) || (deadline && !end)) invalid[item.id] = "Enter a valid local date and time.";
      else if (start && end && start >= end) invalid[item.id] = "The deadline must be after the opening time.";
      return { teaching_class_id: item.id, available_from: start?.toISOString() ?? null, due_at: end?.toISOString() ?? null, ...(allowLate ? { allow_late_submissions: true } : {}) };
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
    if (controlsDisabled || assignmentDisabled) return;
    const input = buildInput();
    if (!confirmation || !input || confirmationVersion.current !== metadataVersion.current
      || JSON.stringify(input) !== JSON.stringify(confirmation)) {
      setConfirmation(null);
      return;
    }
    onAssign(input);
  }
  function retryClasses() {
    if (controlsDisabled) return;
    metadataReady.current = false;
    metadataVersion.current += 1;
    setConfirmation(null); setState({ kind: "loading" }); setRetry((value) => value + 1);
  }
  function cancelConfirmation() {
    if (controlsDisabled) return;
    restoreTriggerFocus.current = true;
    setConfirmation(null);
  }

  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 rounded-2xl border border-sky-100 bg-card p-5 shadow-[0_18px_42px_-34px_rgba(15,23,42,0.35)] sm:p-6 dark:border-sky-900/40 dark:shadow-none">
      <h2 id={`${id}-heading`} className="text-xl font-semibold">Assign classes</h2>
      {assignmentDisabled ? <p className="mt-3 text-sm text-muted-foreground">{disabledReason}</p> : <>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Select your current classes. SkillTrack checks curriculum compatibility and the complete eligible roster when you assign. Existing student assignments and deadlines are not modified.</p>
        {state.kind === "loading" ? <p role="status" className="mt-4 text-sm">Loading your classes...</p>
          : state.kind === "error" ? <div className="mt-4"><p role="alert">{state.message}</p><Button type="button" variant="outline" disabled={controlsDisabled} className="mt-3" onClick={retryClasses}>Retry classes</Button></div>
          : <>
            {state.data.total === 0 ? <p className="mt-4 text-sm text-muted-foreground">No assigned teaching classes are available.</p> : <fieldset disabled={controlsDisabled} className="mt-4 min-w-0 space-y-2">
              <legend className="mb-2 text-sm font-semibold">Your teaching classes</legend>
              {state.data.results.map((item) => {
                const checked = selected.some((entry) => entry.item.id === item.id);
                const current = item.teacher_assignment.status === "CURRENT" && item.roster_available;
                return <label key={item.id} className="flex min-h-11 items-start gap-3 rounded-xl border border-border p-3 text-sm">
                  <input type="checkbox" className="mt-1 size-4 shrink-0 accent-sky-700 focus-visible:outline-2 focus-visible:outline-sky-600" checked={checked} disabled={!current || (!checked && selected.length >= 50)} onChange={() => select(item)} />
                  <span className="min-w-0 break-words"><span className="font-semibold">{item.section.name} — {item.subject.name}</span><span className="block text-muted-foreground">{item.grade_level.name} · {item.academic_year.name} · {item.teacher_assignment.status === "UPCOMING" ? "Upcoming — not currently assignable" : current ? "Current" : "Currently unavailable"}</span></span>
                </label>;
              })}
            </fieldset>}
            {state.data.total > 0 ? <nav aria-label="Class selection pages" className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <Button type="button" variant="outline" disabled={controlsDisabled || page <= 1} onClick={() => changePage(page - 1)}>Previous classes</Button>
              <span>Page {state.data.page} of {Math.max(1, Math.ceil(state.data.total / state.data.page_size))}</span>
              <Button type="button" variant="outline" disabled={controlsDisabled || page * state.data.page_size >= state.data.total} onClick={() => changePage(page + 1)}>Next classes</Button>
            </nav> : null}
          </>}
        <form className="mt-5 space-y-4" noValidate onSubmit={(event) => { event.preventDefault(); prepare(); }}>
          <p className="text-sm font-semibold" aria-live="polite">{selected.length} of 50 classes selected</p>
          <p id={`${id}-timezone`} className="text-sm text-muted-foreground">Times use your device&apos;s local timezone. Empty fields add no explicit scheduling restriction.</p>
          <fieldset disabled={controlsDisabled} className="min-w-0 space-y-4">
            <legend className="sr-only">Selected class schedules</legend>
            {selected.map(({ item, opens, deadline, allowLate }) => <div key={item.id} className="min-w-0 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="min-w-0 break-words font-semibold">{item.section.name} — {item.subject.name}</h3><Button type="button" variant="outline" onClick={() => select(item)} aria-label={`Remove ${item.section.name} from selection`}>Remove</Button></div>
              <div className="mt-3 grid min-w-0 gap-4 sm:grid-cols-2">
                <div className="min-w-0"><Label htmlFor={`${id}-${item.id}-opens`}>Opens at — {item.section.name} (optional)</Label><Input id={`${id}-${item.id}-opens`} type="datetime-local" step="1" value={opens} className="mt-2 w-full min-w-0" aria-describedby={`${id}-timezone${errors[item.id] ? ` ${id}-${item.id}-error` : ""}`} aria-invalid={!!errors[item.id]} onChange={(event) => updateSchedule(item.id, "opens", event.target.value)} /></div>
                <div className="min-w-0"><Label htmlFor={`${id}-${item.id}-deadline`}>Deadline — {item.section.name} (optional)</Label><Input id={`${id}-${item.id}-deadline`} type="datetime-local" step="1" value={deadline} className="mt-2 w-full min-w-0" aria-describedby={`${id}-timezone${errors[item.id] ? ` ${id}-${item.id}-error` : ""}`} aria-invalid={!!errors[item.id]} onChange={(event) => updateSchedule(item.id, "deadline", event.target.value)} /></div>
              </div>
              <label className="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={allowLate} aria-label={`Allow Late Submissions — ${item.section.name}`} onChange={(event) => { setSelected((entries) => entries.map((entry) => entry.item.id === item.id ? { ...entry, allowLate: event.target.checked } : entry)); setConfirmation(null); }} />Allow Late Submissions</label>
              {errors[item.id] ? <p id={`${id}-${item.id}-error`} role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{errors[item.id]}</p> : null}
            </div>)}
          </fieldset>
          {selectionError ? <p role="alert" className="text-sm text-red-700 dark:text-red-300">{selectionError}</p> : null}
          <p className="text-sm text-muted-foreground">This is atomic: if any selected class conflicts or is ineligible, none are assigned. Roster availability does not guarantee a nonempty eligible roster.</p>
          {confirmation ? <div role="group" aria-label="Confirm class assignment" className="rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-900 dark:bg-sky-950/30">
            <p className="text-sm font-semibold">Assign {confirmation.classes.length} selected {confirmation.classes.length === 1 ? "class" : "classes"}?</p>
            <div className="mt-3 flex flex-wrap gap-3"><Button ref={confirmationButton} type="button" disabled={controlsDisabled || state.kind !== "ready"} onClick={confirmAssignment}>{isSubmitting ? "Assigning classes..." : "Confirm class assignment"}</Button><Button type="button" variant="outline" disabled={controlsDisabled} onClick={cancelConfirmation}>Cancel</Button></div>
          </div> : <Button ref={assignmentTrigger} type="submit" disabled={controlsDisabled || selected.length === 0 || state.kind !== "ready"}>Assign selected classes</Button>}
        </form>
      </>}
    </section>
  );
}
