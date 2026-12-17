"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/use-auth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { loadLinkedStudents, loadParentPerformanceTrend } from "@/lib/parent-portal/client";
import type { ParentPerformanceResult, ParentPerformanceTrend as Trend, UserIdentity } from "@/lib/parent-portal/types";

function learnerName(learner: UserIdentity) {
  return [learner.first_name.trim(), learner.last_name.trim()].filter(Boolean).join(" ") || learner.username;
}

function failureMessage(status: number) {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) return "Performance history is available only to parents.";
  if (status === 404) return "This learner's performance is unavailable or your access has changed.";
  if (status === 503) return "SkillTrack is temporarily unavailable. Please try again.";
  return "We could not load performance history. Please try again.";
}

function Loading({ label }: { label: string }) {
  return <div role="status" className="mt-4" aria-live="polite"><span className="sr-only">{label}</span><Skeleton className="h-36 rounded-xl" /></div>;
}

type TrendState = { kind: "loading" } | { kind: "error"; status: number } | { kind: "ready"; data: Trend };

function LearnerTrend({ learner, refreshLearners }: { learner: UserIdentity; refreshLearners: () => void }) {
  const [state, setState] = useState<TrendState>({ kind: "loading" });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadParentPerformanceTrend(learner.id, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setState(result.ok ? { kind: "ready", data: result.data } : { kind: "error", status: result.status });
    }).catch(() => {
      if (!controller.signal.aborted) setState({ kind: "error", status: 0 });
    });
    return () => controller.abort();
  }, [learner.id, version]);

  if (state.kind === "loading") return <Loading label={`Loading performance for ${learnerName(learner)}.`} />;
  if (state.kind === "error") return (
    <div className="mt-4">
      <p role="alert" className="text-sm text-red-700 dark:text-red-300">{failureMessage(state.status)}</p>
      <Button variant="outline" className="mt-3 min-h-11" onClick={() => {
        if (state.status === 404) refreshLearners();
        else { setState({ kind: "loading" }); setVersion((value) => value + 1); }
      }}>{state.status === 404 ? "Refresh learners" : "Retry performance"}</Button>
    </div>
  );
  return <ParentPerformanceChart learner={learner} results={state.data.results} />;
}

export function ParentPerformanceChart({ learner, results }: { learner: UserIdentity; results: ParentPerformanceResult[] }) {
  const [expanded, setExpanded] = useState(false);
  const points = results.map((result, index) => ({
    x: 16 + (index / Math.max(1, results.length - 1)) * 568,
    y: 136 - result.percentage * 1.2,
  }));
  return (
    <>
      {results.length >= 2 ? (
        <figure className="mt-3">
          <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-2">
            <div aria-hidden="true" className="relative w-10 text-xs text-muted-foreground">
              {[100, 50, 0].map((value) => <span key={value} className="absolute left-0 -translate-y-1/2" style={{ top: `${((136 - value * 1.2) / 160) * 100}%` }}>{value}%</span>)}
            </div>
            <svg viewBox="0 0 600 160" role="img"
              aria-label={`Recent approved percentages for ${learnerName(learner)}, oldest to newest: ${results.map((r) => `${r.percentage}%`).join(", ")}.`}
              aria-describedby="parent-performance-description"
              preserveAspectRatio="none"
              className="block h-[144px] w-full text-sky-700 sm:h-[168px] dark:text-sky-400">
              {[0, 50, 100].map((value) => <line key={value} x1="16" x2="584" y1={136 - value * 1.2} y2={136 - value * 1.2} vectorEffect="non-scaling-stroke" className="stroke-border" />)}
              <polyline points={points.map(({ x, y }) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
              {points.map(({ x, y }, index) => <line key={results[index].request_id} x1={x} x2={x} y1={y} y2={y} stroke="currentColor" strokeWidth="6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
            </svg>
          </div>
          <figcaption className="mt-1 flex justify-between gap-4 text-xs text-muted-foreground"><span>Oldest result</span><span>Newest result</span></figcaption>
        </figure>
      ) : <p className="mt-4 text-sm leading-6 text-muted-foreground">{results.length === 0 ? "No approved assessment results are available for this learner. " : ""}At least two approved results are needed to show a trend.</p>}
      {results.length > 0 ? (
        <div>
        <Button type="button" variant="outline" className="mt-3 min-h-11" aria-expanded={expanded} aria-controls="parent-performance-results" onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Hide assessment scores" : "View assessment scores"} ({results.length})
        </Button>
        <ol hidden={!expanded} id="parent-performance-results" aria-label="Approved assessment results, oldest to newest" className="mt-3 divide-y divide-border">
          {results.map((result) => (
            <li key={result.request_id} className="grid min-w-0 gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-foreground">{result.assessment_title}</p>
                <time dateTime={result.submitted_at} className="mt-1 block text-xs text-muted-foreground">{new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(result.submitted_at))}</time>
              </div>
              <p className="text-sm font-semibold tabular-nums text-foreground">{result.earned_points} / {result.total_points} points · {result.percentage}%</p>
            </li>
          ))}
        </ol>
        </div>
      ) : null}
    </>
  );
}

type LearnersState = { kind: "loading" } | { kind: "error"; status: number } | { kind: "ready"; learners: UserIdentity[] };

function ParentTrendData() {
  const [state, setState] = useState<LearnersState>({ kind: "loading" });
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadLinkedStudents(controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      if (!result.ok) { setState({ kind: "error", status: result.status }); return; }
      if (result.data.some((learner) => !Number.isSafeInteger(learner.id) || learner.id <= 0)
        || new Set(result.data.map((learner) => learner.id)).size !== result.data.length) {
        setState({ kind: "error", status: 502 }); return;
      }
      setState({ kind: "ready", learners: result.data });
      setSelectedId(result.data[0]?.id ?? null);
    }).catch(() => {
      if (!controller.signal.aborted) setState({ kind: "error", status: 0 });
    });
    return () => controller.abort();
  }, [version]);
  function refreshLearners() {
    setState({ kind: "loading" });
    setSelectedId(null);
    setVersion((value) => value + 1);
  }
  const selected = state.kind === "ready" ? state.learners.find((learner) => learner.id === selectedId) : undefined;
  return (
    <section aria-labelledby="parent-performance-heading" className="min-w-0 rounded-2xl border border-[#d1deea] bg-card p-4 shadow-[0_2px_4px_rgba(15,23,42,0.03),0_12px_28px_-18px_rgba(15,23,42,0.16)] sm:p-5 lg:col-span-7 dark:border-sky-900/50 dark:shadow-none">
      <h2 id="parent-performance-heading" className="text-xl font-semibold tracking-tight text-foreground">Performance Trend</h2>
      <p id="parent-performance-description" className="mt-1 text-sm leading-6 text-muted-foreground">Recent approved assessment scores, oldest to newest; not lifetime skill mastery.</p>
      {state.kind === "loading" ? <Loading label="Loading verified learners." /> : state.kind === "error" ? (
        <div className="mt-4"><p role="alert" className="text-sm text-red-700 dark:text-red-300">{failureMessage(state.status)}</p><Button variant="outline" className="mt-3 min-h-11" onClick={refreshLearners}>Retry learners</Button></div>
      ) : state.learners.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No verified learners are linked to your account. Contact your school administrator.</p> : (
        <>
          {state.learners.length > 1 ? (
            <div className="mt-4">
              <label htmlFor="parent-performance-learner" className="block text-sm font-medium text-foreground">Learner</label>
              <select id="parent-performance-learner" value={selectedId ?? ""} onChange={(event) => setSelectedId(Number(event.target.value))}
                className="mt-2 min-h-11 w-full max-w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30 sm:max-w-sm">
                {state.learners.map((learner) => <option key={learner.id} value={learner.id}>{learnerName(learner)} (@{learner.username})</option>)}
              </select>
            </div>
          ) : selected ? <p className="mt-4 break-words text-sm font-medium text-foreground">For {learnerName(selected)}</p> : null}
          {selected ? <LearnerTrend key={selected.id} learner={selected} refreshLearners={refreshLearners} /> : null}
        </>
      )}
    </section>
  );
}

export function ParentPerformanceTrend() {
  const { user } = useAuth();
  return user?.role === "PARENT" ? <ParentTrendData key={user.id} /> : null;
}
