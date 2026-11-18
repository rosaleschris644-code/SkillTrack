"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AssignmentOverrides } from "@/lib/assessments/types";

export function AssignmentOverridesForm({ value, disabled, onSave }: {
  value?: AssignmentOverrides; disabled: boolean; onSave: (value: AssignmentOverrides) => Promise<boolean>;
}) {
  const [deadline, setDeadline] = useState(value?.due_at_override ?? "");
  const [duration, setDuration] = useState(String(value?.duration_minutes_override ?? ""));
  const [attempts, setAttempts] = useState(String(value?.attempt_limit_override ?? ""));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  async function save(clear = false) {
    if (pending || disabled) return;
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
    setError(null); setPending(true);
    try {
      const ok = await onSave({ due_at_override: due, duration_minutes_override: minutes, attempt_limit_override: limit as 1 | 2 | null });
      if (!ok) setError("Overrides were not confirmed. Refresh before retrying; started or expired attempts cannot be changed.");
      else if (clear) { setDeadline(""); setDuration(""); setAttempts(""); }
    } catch { setError("Overrides were not confirmed. Refresh before retrying."); }
    finally { setPending(false); }
  }
  return <details className="mt-4 rounded-xl border border-border p-3">
    <summary className="cursor-pointer text-sm font-medium focus-visible:outline-2">Student exceptions</summary>
    <p className="mt-2 text-sm text-muted-foreground">Blank fields inherit existing defaults. Two attempts maximum; a retake always requires an explicit Teacher grant. Started timers and expired attempts cannot be reset.</p>
    <fieldset disabled={disabled || pending} className="mt-3 flex flex-wrap gap-3">
      <label className="text-sm">Deadline override (with timezone)<Input value={deadline} placeholder="YYYY-MM-DDTHH:mm:ss+08:00" onChange={(event) => setDeadline(event.target.value)} /></label>
      <label className="text-sm">Time limit override (minutes)<Input type="number" min={1} max={600} value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
      <label className="text-sm">Total attempt limit<select className="block min-h-11 rounded border bg-background p-2" value={attempts} onChange={(event) => setAttempts(event.target.value)}><option value="">Inherit</option><option value="1">1 — no retake</option><option value="2">2 — Teacher-granted retake only</option></select></label>
      <Button type="button" onClick={() => void save()}>{pending ? "Saving exceptions…" : "Save exceptions"}</Button>
      <Button type="button" variant="outline" onClick={() => void save(true)}>Clear all exceptions</Button>
    </fieldset>
    {error ? <p role="alert" className="mt-2 text-sm text-destructive">{error}</p> : null}
  </details>;
}
