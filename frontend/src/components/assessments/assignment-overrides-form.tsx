"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AssignmentOverrides } from "@/lib/assessments/types";

export function AssignmentOverridesForm({ value, disabled, embedded = false, onSave }: {
  value?: AssignmentOverrides; disabled: boolean; embedded?: boolean; onSave: (value: Partial<AssignmentOverrides>) => Promise<boolean>;
}) {
  const [deadline, setDeadline] = useState(value?.due_at_override ?? "");
  const [duration, setDuration] = useState(String(value?.duration_minutes_override ?? ""));
  const [attempts, setAttempts] = useState(String(value?.attempt_limit_override ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);
  const draft = useRef({ deadline, duration, attempts });
  async function save(clear = false) {
    if (saving.current || disabled) return;
    const { deadline, duration, attempts } = draft.current;
    let due: string | null = null;
    if (!clear && deadline.trim()) {
      // Explicit offset required: do not reinterpret a local browser time.
      if (!/(Z|[+-]\d{2}:\d{2})$/i.test(deadline.trim()) || Number.isNaN(Date.parse(deadline))) {
        setError("Enter a deadline with timezone, such as 2026-12-01T09:00:00+08:00."); return;
      }
      due = new Date(deadline).toISOString();
    }
    const minutes = clear || !duration ? null : Number(duration);
    const limit = clear || !attempts ? null : Number(attempts);
    if ((minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 600)) ||
        (limit !== null && limit !== 1 && limit !== 2)) { setError("Use 1–600 minutes and 1 or 2 total attempts."); return; }
    const savedDue = value?.due_at_override ? Date.parse(value.due_at_override) : null;
    const changes: Partial<AssignmentOverrides> = {};
    if (clear || (due ? Date.parse(due) : null) !== savedDue) changes.due_at_override = due;
    if (clear || minutes !== (value?.duration_minutes_override ?? null)) changes.duration_minutes_override = minutes;
    if (clear || limit !== (value?.attempt_limit_override ?? null)) changes.attempt_limit_override = limit as 1 | 2 | null;
    if (!Object.keys(changes).length) {
      setError("There are no changes to save.");
      return;
    }
    saving.current = true;
    setError(null); setPending(true);
    try {
      const ok = await onSave(changes);
      if (!ok) setError("Overrides were not confirmed. Refresh before retrying; started or expired attempts cannot be changed.");
      else if (clear) {
        draft.current = { deadline: "", duration: "", attempts: "" };
        setDeadline(""); setDuration(""); setAttempts("");
      }
    } catch { setError("Overrides were not confirmed. Refresh before retrying."); }
    finally { saving.current = false; setPending(false); }
  }
  const fields = <>
    <p className="mt-2 text-sm text-muted-foreground">Blank fields inherit existing defaults. Two attempts maximum; a retake always requires an explicit Teacher grant. Started timers and expired attempts cannot be reset.</p>
    <fieldset disabled={disabled || pending} className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="text-sm">Deadline override (with timezone)<Input value={deadline} placeholder="YYYY-MM-DDTHH:mm:ss+08:00" onChange={(event) => {
        draft.current.deadline = event.target.value;
        setDeadline(event.target.value);
      }} /></label>
      <label className="text-sm">Time limit override (minutes)<Input type="number" min={1} max={600} value={duration} onChange={(event) => {
        draft.current.duration = event.target.value;
        setDuration(event.target.value);
      }} /></label>
      <label className="text-sm">Total attempt limit<select className="block min-h-11 w-full min-w-0 rounded-control border border-input bg-control p-2" value={attempts} onChange={(event) => {
        draft.current.attempts = event.target.value;
        setAttempts(event.target.value);
      }}><option value="">Inherit</option><option value="1">1 — no retake</option><option value="2">2 — Teacher-granted retake only</option></select></label>
      <div className="op-actions sm:col-span-2">
      <Button type="button" onClick={() => void save()}>{pending ? "Saving exceptions…" : "Save exceptions"}</Button>
      <Button type="button" variant="outline" onClick={() => void save(true)}>Clear all exceptions</Button>
      </div>
    </fieldset>
    {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
  </>;
  return embedded ? <section className="rounded-xl border border-border p-3">
    <h3 className="font-semibold">Student exceptions</h3>{fields}
  </section> : <details className="mt-4 rounded-xl border border-border p-3">
    <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2">Student exceptions</summary>{fields}
  </details>;
}
