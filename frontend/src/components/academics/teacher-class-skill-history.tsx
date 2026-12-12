"use client";

import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";
import { loadTeacherClassSkillHistory } from "@/lib/assessments/client";
import type { TeacherClassSkillHistoryItem } from "@/lib/assessments/types";

interface TeacherClassSkillHistoryProps {
  id: string;
  teachingClassId: number;
  contextId: number;
  skillId: number;
  skillName: string;
  accessLost: (code: number) => void;
  onClose: () => void;
}

const unavailable = {
  NO_ELIGIBLE_RESULTS: "No eligible scored results for this context.",
  SKILL_NOT_COVERED: "The selected skill was not covered by this assessment.",
  PERFORMANCE_UNAVAILABLE: "Skill performance cannot be reported for this context.",
};

const errorMessages: Record<number, string> = {
  400: "The skill selection or pagination is invalid. Choose a skill again.",
  401: "Your session has expired. Sign in again to continue.",
  403: "Skill history is unavailable for your account.",
  404: "Class or skill history is inaccessible. Return to My Classes to select an available class.",
  409: "Skill history changed while loading. Please try again.",
  413: "This context exceeds the reporting limit of 2,000 retained recipients. No partial results are shown.",
  502: "Skill history returned an unexpected response. Please try again.",
  503: "Skill history is temporarily unavailable. Please try again.",
};

function timestamp(value: string) {
  return new Date(value).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  });
}

function overlaps(a: DOMRect, b: DOMRect, gap = 0) {
  return a.left < b.right + gap && a.right + gap > b.left
    && a.top < b.bottom + gap && a.bottom + gap > b.top;
}

function SkillHistoryChart({ results, page, skillName }: {
  results: TeacherClassSkillHistoryItem[];
  page: number;
  skillName: string;
}) {
  const headingId = useId();
  const descriptionId = useId();
  const plot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = plot.current;
    if (!container) return;
    const labels = [...container.querySelectorAll<HTMLSpanElement>("[data-history-percentage]")];
    if (labels.length === 0) return;
    const dots = [...container.querySelectorAll("circle")];

    const fitLabels = () => {
      const bounds = container.getBoundingClientRect();
      const dotBounds = dots.map((dot) => dot.getBoundingClientRect());
      const visible: DOMRect[] = [];
      const fits = labels.map((label) => {
        const box = label.getBoundingClientRect();
        if (box.width === 0 || box.left < bounds.left || box.right > bounds.right
          || box.top < bounds.top || box.bottom > bounds.bottom
          || dotBounds.some((dot) => overlaps(box, dot))
          || visible.some((other) => overlaps(box, other, 2))) return false;
        visible.push(box);
        return true;
      });
      // Visibility keeps hidden labels measurable for the next layout or font change.
      labels.forEach((label, index) => { label.style.visibility = fits[index] ? "visible" : "hidden"; });
    };

    fitLabels();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fitLabels);
    observer.observe(container);
    labels.forEach((label) => observer.observe(label));
    return () => observer.disconnect();
  }, [results]);
  // Keep every context's position, including unavailable observations. Never
  // filter before laying out the chart or connect across an unavailable value.
  const observations = results.map((item, index) => {
    if (item.skill_state !== "AVAILABLE" || item.skill_performance === null) return null;
    return {
      item, score: item.skill_performance,
      x: results.length === 1 ? 300 : 16 + index * 568 / (results.length - 1),
      y: 176 - item.skill_performance.percentage * 1.6,
    };
  });
  const points = observations.filter((point) => point !== null);
  const segments: string[][] = [];
  let segment: string[] = [];
  for (const point of observations) {
    if (point === null) { segment = []; continue; }
    if (segment.length === 0) segments.push(segment);
    segment.push(`${point.x},${point.y}`);
  }

  return <figure aria-labelledby={headingId} className="mt-4 min-w-0 rounded-control border border-border bg-card p-3 sm:p-4">
    <h5 id={headingId} className="font-semibold">Historical Skill performance</h5>
    <p id={descriptionId} className="mt-1 break-words text-xs leading-5 text-muted-foreground [overflow-wrap:anywhere]">
      Current history page {page} only. {skillName} percentages on a fixed 0–100% scale.
      {" "}Unavailable observations leave gaps. Exact scores, dates and context details remain in the list below.
    </p>
    {points.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">No available Skill observations on this history page; unavailable values are not zero scores.</p> : <>
      <div className="mt-4 grid min-w-0 grid-cols-[2.75rem_minmax(0,1fr)] gap-1">
        <div aria-hidden="true" className="relative text-xs tabular-nums text-muted-foreground">
          {[100, 50, 0].map((value) => <span key={value} className="absolute left-0 -translate-y-1/2" style={{ top: `${(176 - value * 1.6) / 2}%` }}>{value}%</span>)}
        </div>
        <div ref={plot} className="relative min-w-0">
          <svg role="img" aria-label={`Historical Skill performance for ${skillName}`} aria-describedby={descriptionId}
            viewBox="0 0 600 200" preserveAspectRatio="none" className="block h-40 w-full text-sky-700 sm:h-52 lg:h-56 dark:text-sky-400">
            {[0, 50, 100].map((value) => <line key={value} x1="16" x2="584" y1={176 - value * 1.6} y2={176 - value * 1.6}
              className="stroke-border" vectorEffect="non-scaling-stroke" />)}
            {segments.filter((run) => run.length > 1).map((run) => <polyline key={run[0]} points={run.join(" ")}
              fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />)}
            {points.map(({ item, score, x, y }) => <circle key={item.context.id} data-context-id={item.context.id} cx={x} cy={y} r="3"
              fill="currentColor" stroke="currentColor" vectorEffect="non-scaling-stroke">
              <title>{`${item.context.assessment.title}, context ${item.context.id}, created ${item.context.created_at}: ${score.earned}/${score.possible} points, ${score.percentage}%, ${score.level}`}</title>
            </circle>)}
          </svg>
          {/* Exact values stay in the observation list when inline labels do not fit. */}
          {results.length <= 6 ? <div aria-hidden="true">
            {points.map(({ item, score, x, y }) => <span key={item.context.id} data-history-percentage className="invisible absolute whitespace-nowrap text-xs font-semibold tabular-nums text-foreground"
              style={{ left: `${x / 6}%`, top: `${y / 2}%`, transform: `translate(${x === 16 ? "0" : x === 584 ? "-100%" : "-50%"}, ${score.percentage >= 90 ? "8px" : "calc(-100% - 8px)"})` }}>{score.percentage}%</span>)}
          </div> : null}
        </div>
      </div>
      {points.length === 1 ? <p className="mt-2 text-sm text-muted-foreground">One available observation; no trend line is shown.</p> : null}
      <figcaption className="mt-2 text-xs leading-5 text-muted-foreground">Assessment contexts, oldest to newest. Horizontal spacing shows context order, not elapsed time. Lines join adjacent available observations only.</figcaption>
    </>}
  </figure>;
}

function SkillHistoryContent({ id, teachingClassId, contextId, skillId, skillName, accessLost, onClose }: TeacherClassSkillHistoryProps) {
  const [page, setPage] = useState(1);
  const heading = useRef<HTMLHeadingElement>(null);
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await loadTeacherClassSkillHistory(teachingClassId, skillId, { page }, signal);
    if (!signal.aborted && !result.ok && [401, 403, 404].includes(result.status)) accessLost(result.status);
    return result;
  }, [teachingClassId, skillId, page, accessLost]);
  const { state, reload } = useTeacherClassPage(`history:${teachingClassId}:${contextId}:${skillId}:${page}`, load);
  const refresh = () => {
    heading.current?.focus({ preventScroll: true });
    reload();
  };
  const data = state.status === "loaded" ? state.data : null;
  const canNext = data !== null && Number.isSafeInteger(data.page + 1)
    && (data.results.length === data.page_size || data.page < Math.ceil(data.total / data.page_size));

  return <section id={id} aria-label={`Skill history for ${skillName}`} aria-busy={state.status === "loading"}
    className="my-4 min-w-0 rounded-panel border border-border bg-muted/25 p-3 sm:p-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h4 ref={heading} tabIndex={-1} className="min-w-0 flex-1 break-words rounded-sm text-base font-semibold [overflow-wrap:anywhere] focus-visible:outline-2 focus-visible:outline-ring">Skill history: {skillName}</h4>
      <Button variant="ghost" className="max-sm:min-h-touch" onClick={onClose}>Hide skill history</Button>
    </div>
    <p className="mt-2 text-sm leading-6 text-muted-foreground">These are assessment-specific observations recalculated from current official results. Student cohorts and assessment content may differ. Differences between scores do not necessarily indicate learning growth.</p>
    {state.status === "loading" ? <p role="status" className="mt-4 text-sm">Loading skill history… Large retained cohorts may take several seconds.</p> : null}
    {state.status === "error" ? <div role="alert" className="mt-4 space-y-3">
      <p className="text-sm leading-6">{errorMessages[state.code] ?? errorMessages[503]}</p>
      {state.code === 401 ? <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sky-800 underline focus-visible:ring-3 dark:text-sky-300">Sign in</Link>
        : <Button variant="outline" className="min-h-11" onClick={refresh}>Retry skill history</Button>}
    </div> : null}
    {data ? <>
      <p className="mt-3 text-xs leading-5 text-muted-foreground">Recalculated as of <time dateTime={data.as_of}>{timestamp(data.as_of)}</time>.</p>
      {data.results.length > 0 ? <SkillHistoryChart results={data.results} page={data.page} skillName={skillName} /> : null}
      {data.results.length === 0 ? <div className="mt-4 space-y-3">
        <p className="text-sm">{data.page === 1 ? "No historical assessment contexts returned on this page." : "No observations on this page. Available contexts may have changed."}</p>
        {data.page > 1 ? <Button variant="outline" className="min-h-11" onClick={() => setPage(1)}>Return to first history page</Button> : null}
      </div> : <ol aria-label="Historical assessment observations" className="mt-3 divide-y divide-border">
        {data.results.map((item) => <li key={item.context.id} className="grid min-w-0 gap-3 py-3 md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
          <div className="min-w-0 space-y-1">
            <h5 className="break-words font-semibold [overflow-wrap:anywhere]">{item.context.assessment.title}</h5>
            <p className="text-xs leading-5 text-muted-foreground">Context {item.context.id} · {item.context.assessment.status} · Context created: <time dateTime={item.context.created_at}>{timestamp(item.context.created_at)}</time></p>
            <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {[["Assigned recipients", item.assigned_recipients], ["Submitted recipients", item.submitted_recipients], ["Eligible scored recipients", item.eligible_scored_recipients]].map(([label, value]) => <div key={label} className="flex min-w-0 flex-wrap gap-x-1"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
            </dl>
            <details className="min-w-0 text-sm">
              <summary className="w-fit max-w-full cursor-pointer rounded-sm text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">Assignment snapshot · Context {item.context.id}</summary>
              <div className="mt-1 space-y-1">
                <p className="break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">Historical assignment snapshot: {item.context.academic_year.name} · {item.context.section.name} · {item.context.grade_level.name} · {item.context.subject.name}</p>
                <p className="text-xs leading-5 text-muted-foreground">Roster reference date: <time dateTime={item.context.roster_reference_date}>{item.context.roster_reference_date}</time></p>
              </div>
            </details>
          </div>
          <div className="min-w-0 space-y-2">
          {item.skill_state === "AVAILABLE" && item.skill_performance !== null ? <>
            <p className="text-xs text-muted-foreground">Skill performance available.</p>
            <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="tabular-nums">{item.skill_performance.earned}/{item.skill_performance.possible} points · {item.skill_performance.percentage}%</span><span className="text-muted-foreground">{item.skill_performance.level}</span></div>
            <div role="meter" aria-label={`${skillName} in ${item.context.assessment.title}, context ${item.context.id}`}
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.skill_performance.percentage}
              aria-valuetext={`${item.skill_performance.earned} of ${item.skill_performance.possible} points, ${item.skill_performance.percentage}%, ${item.skill_performance.level}`}
              className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${item.skill_performance.percentage}%` }} />
            </div>
          </> : item.skill_state !== "AVAILABLE" ? <p className="text-sm leading-6 text-muted-foreground">{unavailable[item.skill_state]}</p> : null}
          </div>
        </li>)}
      </ol>}
      <Button variant="outline" className="mt-3 min-h-11" onClick={refresh}>Refresh skill history</Button>
    </> : null}
    <nav aria-label="Skill history pages" className="mt-4 flex flex-wrap items-center gap-3">
      <Button variant="outline" className="min-h-11" aria-label="Previous history page" disabled={data === null || data.page <= 1} onClick={() => data && setPage(data.page - 1)}>Previous</Button>
      <span className="text-sm">Page {data?.page ?? page}{data ? ` · ${data.total} contexts reported` : ""}</span>
      <Button variant="outline" className="min-h-11" aria-label="Next history page" disabled={!canNext} onClick={() => data && setPage(data.page + 1)}>Next</Button>
    </nav>
  </section>;
}

export function TeacherClassSkillHistory(props: TeacherClassSkillHistoryProps) {
  // Reset pagination and abort the old report when its selection changes.
  // The existing TeacherMyClassesGate separately remounts on Teacher identity.
  return <SkillHistoryContent key={`${props.teachingClassId}:${props.contextId}:${props.skillId}`} {...props} />;
}
