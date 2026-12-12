"use client";

import { Activity, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { loadAiAvailability } from "@/lib/system-health/ai-availability-client";
import type { AiAvailabilityStatus } from "@/lib/system-health/ai-availability";

const labels = {
  ONLINE: { label: "Online", detail: "Recent successful AI activity observed.", tone: "text-emerald-700 dark:text-emerald-300" },
  LIMITED: { label: "Limited", detail: "Some AI services may be temporarily limited.", tone: "text-amber-800 dark:text-amber-300" },
  OFFLINE: { label: "Offline", detail: "External AI services are currently unavailable.", tone: "text-red-700 dark:text-red-300" },
  UNKNOWN: { label: "Unknown", detail: "Current AI availability has not been verified.", tone: "text-muted-foreground" },
} satisfies Record<AiAvailabilityStatus, { label: string; detail: string; tone: string }>;

type Clock = { monotonic: number; wall: number };
type Snapshot = { status: AiAvailabilityStatus; started: Clock; validity: number };

function clock(): Clock {
  return { monotonic: performance.now(), wall: Date.now() };
}

function remaining(snapshot: Snapshot) {
  const now = clock();
  if (now.wall < snapshot.started.wall) return 0;
  return snapshot.validity - Math.max(now.monotonic - snapshot.started.monotonic, now.wall - snapshot.started.wall);
}

export function TeacherAiAvailability() {
  const active = useRef<AbortController | null>(null);
  const [checking, setChecking] = useState(true);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  const refresh = useCallback(async () => {
    if (active.current) return;
    const controller = new AbortController();
    const started = clock();
    active.current = controller;
    setChecking(true);
    setSnapshot(null);
    try {
      const data = await loadAiAvailability(controller.signal);
      if (active.current !== controller || controller.signal.aborted || !data) return;
      const next = { status: data.status, started, validity: data.valid_for_seconds * 1000 };
      if (remaining(next) > 0) setSnapshot(next);
    } catch {
      // A status failure is independent of the academic dashboard.
    } finally {
      if (active.current === controller) {
        active.current = null;
        setChecking(false);
      }
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => { if (mounted) void refresh(); });
    return () => {
      mounted = false;
      active.current?.abort();
      active.current = null;
    };
  }, [refresh]);

  useEffect(() => {
    if (!snapshot) return;
    let timer: ReturnType<typeof setTimeout>;
    function expireIfNeeded() {
      if (!snapshot) return;
      clearTimeout(timer);
      const timeLeft = remaining(snapshot);
      if (timeLeft <= 0) setSnapshot((current) => current === snapshot ? null : current);
      else timer = setTimeout(expireIfNeeded, Math.ceil(timeLeft));
    }
    expireIfNeeded();
    document.addEventListener("visibilitychange", expireIfNeeded);
    window.addEventListener("pageshow", expireIfNeeded);
    window.addEventListener("focus", expireIfNeeded);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", expireIfNeeded);
      window.removeEventListener("pageshow", expireIfNeeded);
      window.removeEventListener("focus", expireIfNeeded);
    };
  }, [snapshot]);

  const status = snapshot ? labels[snapshot.status] : labels.UNKNOWN;
  return (
    <section className="w-full rounded-xl border border-sky-100 bg-card px-3 py-2.5 sm:max-w-72 dark:border-sky-900/40" aria-label="AI Service Status">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Activity aria-hidden="true" className="size-4 text-sky-800 dark:text-sky-300" />
          AI Service Status
        </h2>
        <Button variant="ghost" size="icon-sm" type="button" disabled={checking} onClick={() => void refresh()} aria-label="Refresh AI service status">
          <RotateCw aria-hidden="true" className="size-4" />
        </Button>
      </div>
      <div role="status" aria-atomic="true" className="text-xs leading-relaxed">
        {checking ? <p className="text-muted-foreground">Checking AI status…</p> : <>
          <p className={`font-semibold ${status.tone}`}>{status.label}</p>
          <p className="text-muted-foreground">{status.detail}</p>
        </>}
      </div>
    </section>
  );
}
