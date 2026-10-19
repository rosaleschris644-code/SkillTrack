"use client";

import { useCallback, useId, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { loadTeacherClassAnalyticsContexts, loadTeacherClassSkillPerformance } from "@/lib/assessments/client";
import type { TeacherClassAnalyticsContext } from "@/lib/assessments/types";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";
import { TeacherClassSkillHistory } from "@/components/academics/teacher-class-skill-history";

const panel = "min-w-0 rounded-2xl border border-sky-100 bg-card p-4 shadow-sm sm:p-5 dark:border-border";

function AnalyticsError({ code, retry }: { code: number; retry: () => void }) {
  const messages: Record<number, string> = {
    400: "The class selection or pagination is invalid. Refresh the assessment contexts.",
    401: "Your session has expired. Sign in again to continue.",
    403: "Class performance is unavailable for your account.",
    404: "Class performance is unavailable. Return to My Classes to select an available class.",
    409: "Class performance changed while loading. Please refresh or select the assessment again.",
    413: "This context exceeds the reporting limit of 2,000 retained recipients. No partial results are shown.",
    502: "Class performance returned an unexpected response. Please try again.",
    503: "Class performance is temporarily unavailable. Please try again.",
  };
  return <div role="alert" className="space-y-3">
    <p className="text-sm leading-6">{messages[code] ?? messages[503]}</p>
    {code === 401 ? <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sky-800 underline focus-visible:ring-3 dark:text-sky-300">Sign in</Link>
      : <Button variant="outline" className="min-h-11" onClick={retry}>Try again</Button>}
  </div>;
}

function ContextSnapshot({ context }: { context: TeacherClassAnalyticsContext }) {
  return <div className="mt-2 space-y-1 text-sm leading-6 text-muted-foreground">
    <p className="break-words [overflow-wrap:anywhere]">Historical assignment snapshot: {context.academic_year.name} · {context.section.name} · {context.grade_level.name} · {context.subject.name}</p>
    <p>Roster reference date: <time dateTime={context.roster_reference_date}>{context.roster_reference_date}</time></p>
  </div>;
}

function SelectedPerformance({ contextId, teachingClassId, accessLost }: { contextId: number; teachingClassId: number; accessLost: (code: number) => void }) {
  const [historySkillId, setHistorySkillId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const selectorId = useId();
  const historyId = useId();
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await loadTeacherClassSkillPerformance(contextId, signal);
    if (signal.aborted) return result;
    if (!result.ok && [401, 403, 404].includes(result.status)) accessLost(result.status);
    // The response context must also remain in the selected class.
    if (result.ok && result.data.context.teaching_class_id !== teachingClassId) return { ok: false as const, status: 502 };
    return result;
  }, [contextId, teachingClassId, accessLost]);
  const { state, reload } = useTeacherClassPage(`performance:${contextId}`, load);
  const refresh = () => { setHistorySkillId(null); setHistoryOpen(false); reload(); };
  const selectedSkill = state.status === "loaded" ? state.data.skill_performance.find((skill) => skill.skill_id === historySkillId) : undefined;
  return <section aria-label="Assessment-specific skill performance" aria-busy={state.status === "loading"} className={panel}>
    <h2 className="text-xl font-semibold tracking-tight">Assessment-specific skill performance</h2>
    {state.status === "loading" ? <p role="status" className="mt-4 text-sm text-muted-foreground">Loading selected performance…</p> : null}
    {state.status === "error" ? <div className="mt-4"><AnalyticsError code={state.code} retry={reload} /></div> : null}
    {state.status === "loaded" ? <>
      <h3 className="mt-3 break-words text-lg font-semibold [overflow-wrap:anywhere]">{state.data.context.assessment.title}</h3>
      <ContextSnapshot context={state.data.context} />
      <p className="mt-3 text-sm leading-6 text-muted-foreground">Retained assignment recipients, not necessarily today’s class roster. Skill values describe this assessment, not lifetime mastery.</p>
      <dl className="my-4 grid grid-cols-1 gap-3 border-y border-border py-3 sm:grid-cols-3">
        {[["Assigned recipients", state.data.assigned_recipients], ["Submitted recipients", state.data.submitted_recipients], ["Eligible scored recipients", state.data.eligible_scored_recipients]].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      {state.data.has_eligible_results && state.data.skill_performance.length > 0 ? <>
        <div className="mb-4 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor={selectorId} className="mb-1 block text-sm font-medium">Skill to review across assessments</label>
            <select id={selectorId} value={historySkillId ?? ""} className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onChange={(event) => { setHistoryOpen(false); setHistorySkillId(event.target.value ? Number(event.target.value) : null); }}>
              <option value="">Choose a skill</option>
              {state.data.skill_performance.map((skill) => <option key={skill.skill_id} value={skill.skill_id}>{skill.skill_name}</option>)}
            </select>
          </div>
          <Button ref={historyTrigger} variant="outline" className="min-h-11" disabled={!selectedSkill} aria-expanded={historyOpen} aria-controls={historyOpen ? historyId : undefined} onClick={() => setHistoryOpen(true)}>View skill history</Button>
        </div>
        {historyOpen && selectedSkill ? <TeacherClassSkillHistory id={historyId} teachingClassId={teachingClassId} contextId={contextId}
          skillId={selectedSkill.skill_id} skillName={selectedSkill.skill_name} accessLost={accessLost}
          onClose={() => { setHistoryOpen(false); historyTrigger.current?.focus(); }} /> : null}
      </> : <p className="mb-4 text-sm leading-6 text-muted-foreground">History selection requires a skill from a scored assessment currently available in this context.</p>}
      {!state.data.has_eligible_results ? <p className="text-sm text-muted-foreground">No eligible scored results are available for this assessment context.</p>
        : state.data.skill_performance.length === 0 ? <p className="text-sm text-muted-foreground">Eligible scored results are available, but no skill rows were provided.</p>
          : <ul aria-label="Assessment skill results" className="grid min-w-0 gap-x-6 sm:grid-cols-2 xl:grid-cols-3">
            {state.data.skill_performance.map((skill) => <li key={skill.skill_id} className="min-w-0 space-y-2 border-b border-border py-3">
              <h4 className="break-words font-medium [overflow-wrap:anywhere]">{skill.skill_name}</h4>
              <div className="flex flex-wrap justify-between gap-2 text-sm"><span className="tabular-nums">{skill.earned}/{skill.possible} points · {skill.percentage}%</span><span className="text-muted-foreground">{skill.level}</span></div>
              <div role="meter" aria-label={`Assessment performance for ${skill.skill_name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={skill.percentage} aria-valuetext={`${skill.earned} of ${skill.possible} points, ${skill.percentage}%, ${skill.level}`} className="h-2 overflow-hidden rounded-full bg-sky-100 dark:bg-sky-950">
                <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${skill.percentage}%` }} />
              </div>
            </li>)}
          </ul>}
      <Button variant="outline" className="mt-5 min-h-11" onClick={refresh}>Refresh performance</Button>
    </> : null}
  </section>;
}

function ClassPerformanceContent({ teachingClassId }: { teachingClassId: number }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [denied, setDenied] = useState<number | null>(null);
  const accessLost = useCallback((code: number) => setDenied(code), []);
  const load = useCallback((signal: AbortSignal) => loadTeacherClassAnalyticsContexts(teachingClassId, { page }, signal), [teachingClassId, page]);
  const { state, reload } = useTeacherClassPage(`contexts:${teachingClassId}:${page}`, load);
  const refresh = () => { setSelected(null); setDenied(null); reload(); };
  const changePage = (next: number) => { setSelected(null); setPage(next); };
  if (denied !== null) return <section className={panel}><AnalyticsError code={denied} retry={refresh} /></section>;
  return <div className="min-w-0 space-y-4">
    <section className={panel} aria-label="Assessment contexts" aria-busy={state.status === "loading"}>
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Assessment contexts</h2><Button variant="outline" className="min-h-11" onClick={refresh}>Refresh contexts</Button></div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">Select an assessment to load its performance. Names below are historical assignment snapshots.</p>
      {state.status === "loading" ? <p role="status" className="mt-4 text-sm">Loading assessment contexts…</p> : null}
      {state.status === "error" ? <div className="mt-4"><AnalyticsError code={state.code} retry={refresh} /></div> : null}
      {state.status === "loaded" ? <>
        {state.data.results.length === 0 ? <div className="mt-5 space-y-3"><p>{page === 1 ? "No assessment contexts available for this class." : "No assessment contexts on this page. The available contexts may have changed."}</p>{page > 1 ? <Button variant="outline" onClick={() => changePage(1)}>Return to first page</Button> : null}</div>
          : <ul aria-label="Available assessment contexts" className="mt-3 divide-y divide-border">{state.data.results.map((context) => <li key={context.id} className="grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
            <div className="min-w-0">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <h3 className="min-w-0 break-words font-semibold [overflow-wrap:anywhere]">{context.assessment.title}</h3>
                <p className="text-xs font-medium text-muted-foreground">{context.assessment.status}{selected === context.id ? " · Selected" : ""}</p>
              </div>
              <details className="mt-1 min-w-0 text-sm">
                <summary className="w-fit max-w-full cursor-pointer rounded-sm text-sky-800 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">Assignment snapshot · Context {context.id}</summary>
                <ContextSnapshot context={context} />
              </details>
            </div>
            <Button variant={selected === context.id ? "secondary" : "outline"} aria-pressed={selected === context.id} aria-label={`View skill performance for ${context.assessment.title}`} className="min-h-11 max-w-full whitespace-normal sm:max-w-56" onClick={() => setSelected(context.id)}>View skill performance</Button>
          </li>)}</ul>}
      </> : null}
      <nav aria-label="Assessment context pages" className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="outline" className="min-h-11" disabled={page === 1 || state.status !== "loaded"} onClick={() => changePage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page}{state.status === "loaded" ? ` · ${state.data.total} contexts reported` : ""}</span>
        <Button variant="outline" className="min-h-11" disabled={state.status !== "loaded" || (state.data.results.length < state.data.page_size && page * state.data.page_size >= state.data.total)} onClick={() => changePage(page + 1)}>Next</Button>
      </nav>
    </section>
    {state.status === "loaded" && selected !== null ? <SelectedPerformance key={selected} contextId={selected} teachingClassId={teachingClassId} accessLost={accessLost} />
      : <section className={panel}><h2 className="text-xl font-semibold">Assessment-specific skill performance</h2><p className="mt-3 text-sm leading-6 text-muted-foreground">Choose an available assessment context to view its recipient counts and skill results.</p></section>}
  </div>;
}

export function TeacherClassPerformancePage({ teachingClassId }: { teachingClassId: string }) {
  const valid = /^[1-9]\d*$/.test(teachingClassId) && Number.isSafeInteger(Number(teachingClassId));
  return <div className="min-w-0 space-y-5">
    <header className="border-b border-border pb-5"><h1 className="text-3xl font-semibold tracking-tight">Class assessment performance</h1><Link href="/workspace/my-classes" className="mt-2 inline-flex min-h-11 items-center rounded-lg text-sm font-medium text-sky-800 focus-visible:ring-3 dark:text-sky-300">Back to My Classes / Change class</Link></header>
    {valid ? <ClassPerformanceContent key={teachingClassId} teachingClassId={Number(teachingClassId)} /> : <section className={panel}><p role="alert">Class performance is unavailable. Select a class from My Classes.</p></section>}
  </div>;
}
