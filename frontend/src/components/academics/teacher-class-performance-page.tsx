"use client";

import { memo, useCallback, useEffect, useId, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { OperationalPage } from "@/components/workspace/operational-page";
import { loadTeacherClassRoster } from "@/lib/academics/client";
import { loadTeacherClassAnalyticsContexts, loadTeacherClassSkillPerformance } from "@/lib/assessments/client";
import type { SkillBreakdownEntry, TeacherClassAnalyticsContext } from "@/lib/assessments/types";
import { TeacherClassMetadata } from "@/components/academics/teacher-class-presentation";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";
import { TeacherClassSkillHistory } from "@/components/academics/teacher-class-skill-history";

const panel = "op-surface min-w-0 p-4";
const control = "max-sm:min-h-touch";
const focusHeading = "scroll-mt-24 rounded-sm focus-visible:outline-2 focus-visible:outline-ring";
const lifecycleLabels = { PUBLISHED: "Published", CLOSED: "Closed", ARCHIVED: "Archived" };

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
  return (
    <div role="alert" className="space-y-3">
      <p className="text-sm leading-6">{messages[code] ?? messages[503]}</p>
      {code === 401
        ? <Link href="/login" className={buttonVariants({ variant: "outline", className: control })}>Sign in</Link>
        : <Button variant="outline" className={control} onClick={retry}>Try again</Button>}
    </div>
  );
}

function ContextSnapshot({ context }: { context: TeacherClassAnalyticsContext }) {
  return (
    <div className="mt-2 space-y-1 text-sm leading-5 text-muted-foreground">
      <p className="break-words [overflow-wrap:anywhere]">Historical assignment snapshot: {context.academic_year.name} · {context.section.name} · {context.grade_level.name} · {context.subject.name}</p>
      <p>Roster reference date: <time dateTime={context.roster_reference_date}>{context.roster_reference_date}</time></p>
    </div>
  );
}

function EmptyClassContext({ teachingClassId, accessLost }: {
  teachingClassId: number;
  accessLost: (code: number) => void;
}) {
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await loadTeacherClassRoster(teachingClassId, { page: 1, page_size: 1 }, signal);
    if (!result.ok) {
      if (!signal.aborted && [401, 403, 404].includes(result.status)) accessLost(result.status);
      return result;
    }

    // The roster transport validates the response. Keep only metadata in page state.
    const teachingClass = result.data.teaching_class;
    if (teachingClass.id !== teachingClassId || teachingClass.teacher_assignment.status !== "CURRENT" || !teachingClass.roster_available) {
      return { ok: false as const, status: 502 };
    }
    return { ok: true as const, status: result.status, data: teachingClass };
  }, [teachingClassId, accessLost]);
  const { state, reload } = useTeacherClassPage(`class-metadata:${teachingClassId}`, load);
  const heading = useRef<HTMLHeadingElement>(null);

  return (
    <section aria-label="Class context" className={panel}>
      <h2 ref={heading} tabIndex={-1} className={`text-base font-semibold ${focusHeading}`}>Class context</h2>
      {state.status === "loading" ? <p role="status" className="mt-2 text-sm text-muted-foreground">Loading current class details…</p> : null}
      {state.status === "error" ? (
        <div className="mt-2 space-y-2">
          <p role="alert" className="text-sm">Current class details are unavailable.</p>
          <Button variant="outline" className={control} onClick={() => { heading.current?.focus(); reload(); }}>Retry class details</Button>
        </div>
      ) : null}
      {state.status === "loaded" ? (
        <div className="mt-2 grid min-w-0 gap-4 md:grid-cols-[minmax(0,24rem)_minmax(0,24rem)]">
          <div className="min-w-0">
            <h3 className="font-semibold [overflow-wrap:anywhere]">{state.data.section.name} — {state.data.subject.name}</h3>
            <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{state.data.grade_level.name} · Current assignment</p>
          </div>
          <div className="[&>dl]:mt-0"><TeacherClassMetadata teachingClass={state.data} compact /></div>
        </div>
      ) : null}
    </section>
  );
}

const SkillEvidence = memo(function SkillEvidence({ skills }: { skills: SkillBreakdownEntry[] }) {
  return (
    <ul aria-label="Assessment skill results" className="w-full min-w-0 divide-y divide-border">
      {skills.map((skill) => (
        <li key={skill.skill_id} className="grid min-w-0 gap-x-6 gap-y-2 py-3 md:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] md:items-center">
          <h4 className="min-w-0 break-words text-sm font-semibold [overflow-wrap:anywhere]">{skill.skill_name}</h4>
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
              <span className="min-w-0 tabular-nums [overflow-wrap:anywhere]">{skill.earned}/{skill.possible} points · {skill.percentage}%</span>
              <span className="text-muted-foreground">{skill.level}</span>
            </div>
            <div role="meter" aria-label={`Assessment performance for ${skill.skill_name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={skill.percentage}
              aria-valuetext={`${skill.earned} of ${skill.possible} points, ${skill.percentage}%, ${skill.level}`}
              className="h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-sky-700 dark:bg-sky-400" style={{ width: `${skill.percentage}%` }} />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
});

function SelectedPerformance({ context, teachingClassId, accessLost, returnToSelection, heading }: {
  context: TeacherClassAnalyticsContext;
  teachingClassId: number;
  accessLost: (code: number) => void;
  returnToSelection: () => void;
  heading: RefObject<HTMLHeadingElement | null>;
}) {
  const contextId = context.id;
  const [historySkillId, setHistorySkillId] = useState<number | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const selectorId = useId();
  const historyId = useId();
  const assessmentTitleId = useId();
  const historyTrigger = useRef<HTMLButtonElement>(null);
  const load = useCallback(async (signal: AbortSignal) => {
    const result = await loadTeacherClassSkillPerformance(contextId, signal);
    if (signal.aborted) return result;
    if (!result.ok && [401, 403, 404].includes(result.status)) accessLost(result.status);
    if (result.ok && (result.data.context.id !== contextId || result.data.context.teaching_class_id !== teachingClassId)) {
      return { ok: false as const, status: 502 };
    }
    return result;
  }, [contextId, teachingClassId, accessLost]);
  const { state, reload } = useTeacherClassPage(`performance:${contextId}`, load);
  useEffect(() => { heading.current?.focus(); }, [heading]);

  const refresh = () => {
    heading.current?.focus({ preventScroll: true });
    setHistorySkillId(null);
    setHistoryOpen(false);
    reload();
  };

  const data = state.status === "loaded" ? state.data : null;
  const selectedSkill = historySkillId === null ? undefined : data?.skill_performance.find((skill) => skill.skill_id === historySkillId);
  return (
    <section aria-label="Assessment-specific skill performance" className={panel}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 ref={heading} tabIndex={-1} aria-describedby={assessmentTitleId} className={`text-lg font-semibold ${focusHeading}`}>Assessment-specific skill performance</h2>
          <h3 id={assessmentTitleId} className="mt-1 text-base font-semibold [overflow-wrap:anywhere]">{data?.context.assessment.title ?? context.assessment.title}</h3>
        </div>
        <Button variant="outline" className={control} onClick={returnToSelection}>Back to selected assessment</Button>
      </div>
      {state.status === "loading" ? <p role="status" className="mt-3 text-sm text-muted-foreground">Loading selected performance…</p> : null}
      {state.status === "error" ? <div className="mt-3"><AnalyticsError code={state.code} retry={refresh} /></div> : null}
      {data ? (
        <>
          <ContextSnapshot context={data.context} />
          <section aria-label="Selected assessment participation" className="mt-4">
            <h3 className="text-base font-semibold">Participation</h3>
            <p className="mt-1 text-sm text-muted-foreground">Counts use retained assignment recipients. Submitted includes work awaiting grading. Official scored results include eligible finalized results only.</p>
            <dl className="mt-3 grid w-fit max-w-full grid-cols-2 gap-y-3 rounded-lg border border-border bg-muted/35 py-3 sm:grid-cols-3">
              {[
                ["Assigned recipients", data.assigned_recipients],
                ["Submitted recipients", data.submitted_recipients],
                ["Eligible scored recipients", data.eligible_scored_recipients],
              ].map(([label, value]) => (
                <div key={label} className="min-w-0 border-l border-border px-3 first:border-l-0 last:max-sm:col-span-2 last:max-sm:border-t last:max-sm:border-l-0 last:max-sm:pt-2 sm:px-5">
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>
          <section aria-label="Skill evidence" className="mt-5">
            <h3 className="text-base font-semibold">Skill evidence</h3>
            {!data.has_eligible_results ? <p className="mt-2 text-sm text-muted-foreground">No eligible scored results are available for this assessment context.</p>
              : data.skill_performance.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Eligible scored results are available, but no skill rows were provided.</p>
                : <SkillEvidence skills={data.skill_performance} />}
          </section>
          <section aria-label="Review skill history" className="mt-4 border-t border-border pt-4">
            <h3 className="text-base font-semibold">Review skill history</h3>
            {data.skill_performance.length > 0 ? (
              <>
                <div className="mt-2 flex flex-wrap items-end gap-3">
                  <div className="min-w-0 flex-[0_1_24rem]">
                    <label htmlFor={selectorId} className="mb-1 block text-sm font-medium">Skill to review across assessments</label>
                    <select id={selectorId} value={historySkillId ?? ""} className="min-h-control w-full min-w-0 rounded-control border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring max-sm:min-h-touch pointer-coarse:min-h-touch"
                      onChange={(event) => { setHistoryOpen(false); setHistorySkillId(event.target.value ? Number(event.target.value) : null); }}>
                      <option value="">Choose a skill</option>
                      {data.skill_performance.map((skill) => <option key={skill.skill_id} value={skill.skill_id}>{skill.skill_name}</option>)}
                    </select>
                  </div>
                  <Button ref={historyTrigger} variant="outline" className={control} disabled={!selectedSkill} aria-expanded={historyOpen} aria-controls={historyOpen ? historyId : undefined} onClick={() => setHistoryOpen(true)}>View skill history</Button>
                </div>
                {historyOpen && selectedSkill ? (
                  <TeacherClassSkillHistory id={historyId} teachingClassId={teachingClassId} contextId={contextId}
                    skillId={selectedSkill.skill_id} skillName={selectedSkill.skill_name} accessLost={accessLost}
                    onClose={() => { setHistoryOpen(false); historyTrigger.current?.focus(); }} />
                ) : null}
              </>
            ) : <p className="mt-2 text-sm text-muted-foreground">History selection requires a skill from a scored assessment currently available in this context.</p>}
          </section>
          <Button variant="outline" className={`mt-4 ${control}`} onClick={refresh}>Refresh performance</Button>
        </>
      ) : null}
    </section>
  );
}

function ClassPerformanceContent({ teachingClassId }: { teachingClassId: number }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<number | null>(null);
  const [denied, setDenied] = useState<number | null>(null);
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  const performanceHeading = useRef<HTMLHeadingElement>(null);
  const unavailableHeading = useRef<HTMLHeadingElement>(null);
  const returningFromDenial = useRef(false);
  const selectionId = useId();
  const accessLost = useCallback((code: number) => setDenied(code), []);
  const load = useCallback((signal: AbortSignal) => loadTeacherClassAnalyticsContexts(teachingClassId, { page }, signal), [teachingClassId, page]);
  const { state, reload } = useTeacherClassPage(`contexts:${teachingClassId}:${page}`, load);
  useEffect(() => {
    if (denied !== null) unavailableHeading.current?.focus();
    else if (returningFromDenial.current) {
      returningFromDenial.current = false;
      selectionHeading.current?.focus();
    }
  }, [denied]);

  const refresh = () => {
    if (denied !== null) returningFromDenial.current = true;
    selectionHeading.current?.focus({ preventScroll: true });
    setSelected(null);
    setDenied(null);
    reload();
  };
  const changePage = (next: number) => {
    selectionHeading.current?.focus({ preventScroll: true });
    setSelected(null);
    setPage(next);
  };

  if (denied !== null) {
    return (
      <section className={panel}>
        <h2 ref={unavailableHeading} tabIndex={-1} className={`mb-2 text-base font-semibold ${focusHeading}`}>Assessment access</h2>
        <AnalyticsError code={denied} retry={refresh} />
      </section>
    );
  }

  const data = state.status === "loaded" ? state.data : null;
  const selectedContext = data?.results.find((context) => context.id === selected);
  const snapshot = selectedContext ?? data?.results[0];
  const returnToSelection = () => document.getElementById(`${selectionId}-option-${selected}`)?.focus();
  const chooseAssessment = (id: number) => {
    if (id === selected) performanceHeading.current?.focus();
    else setSelected(id);
  };

  return (
    <div className="min-w-0 space-y-4">
      {snapshot ? (
        <section aria-label="Class context" className={panel}>
          <h2 className="text-sm font-medium text-muted-foreground">Class context</h2>
          <p className="mt-1 text-base font-semibold [overflow-wrap:anywhere]">{snapshot.section.name} — {snapshot.subject.name}</p>
          <p className="mt-1 text-sm text-muted-foreground [overflow-wrap:anywhere]">{snapshot.grade_level.name} · {snapshot.academic_year.name}</p>
          <p className="mt-1 text-xs text-muted-foreground">{selectedContext ? "Selected assessment snapshot" : "Snapshot from the first assessment on this page"}</p>
        </section>
      ) : page === 1 && data?.page === 1 && data.total === 0 && data.results.length === 0 ? (
        <EmptyClassContext teachingClassId={teachingClassId} accessLost={accessLost} />
      ) : null}
      <section className={panel} aria-label="Assessment contexts" aria-busy={state.status === "loading"}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 ref={selectionHeading} tabIndex={-1} className={`text-lg font-semibold ${focusHeading}`}>Assessment contexts</h2>
            <p className="mt-1 text-sm text-muted-foreground">Select an assessment to view participation and skill evidence.</p>
          </div>
          <Button variant="outline" className={control} onClick={refresh}>Refresh contexts</Button>
        </div>
        {state.status === "loading" ? <p role="status" className="mt-3 text-sm text-muted-foreground">Loading assessment contexts…</p> : null}
        {state.status === "error" ? <div className="mt-3"><AnalyticsError code={state.code} retry={refresh} /></div> : null}
        {data ? data.results.length === 0 ? (
          <div className="mt-3 space-y-2 text-sm">
            <p>{page === 1 ? "No assessment contexts available for this class." : "No assessment contexts on this page. The available contexts may have changed."}</p>
            {page > 1 ? <Button variant="outline" className={control} onClick={() => changePage(1)}>Return to first page</Button> : null}
          </div>
        ) : (
          <ul aria-label="Available assessment contexts" className="mt-3 divide-y divide-border border-y border-border">
            {data.results.map((context) => {
              const optionId = `${selectionId}-option-${context.id}`;
              const isSelected = selected === context.id;
              const { status, title } = context.assessment;
              return (
                <li key={context.id} className="grid min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
                  <div className="min-w-0">
                    <h3 className="font-semibold [overflow-wrap:anywhere]">{title}</h3>
                    <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1 text-xs">
                      <p id={`${optionId}-status`} className="text-muted-foreground">{lifecycleLabels[status]} · {status === "PUBLISHED" ? "Assignment snapshot" : "Historical assignment snapshot"}</p>
                      {isSelected ? <p className="font-semibold">Selected</p> : null}
                    </div>
                    <details className="mt-1 min-w-0 text-sm">
                      <summary className="w-fit max-w-full cursor-pointer rounded-sm text-sky-800 focus-visible:outline-2 focus-visible:outline-ring dark:text-sky-300">Assignment snapshot · Context {context.id}</summary>
                      <ContextSnapshot context={context} />
                    </details>
                  </div>
                  <Button id={optionId} variant={isSelected ? "secondary" : "outline"} aria-pressed={isSelected}
                    aria-label={`View skill performance for ${title}`} aria-describedby={`${optionId}-status`}
                    className={`max-w-full whitespace-normal ${control}`} onClick={() => chooseAssessment(context.id)}>View skill performance</Button>
                </li>
              );
            })}
          </ul>
        ) : null}
        <nav aria-label="Assessment context pages" className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p role="status" className="text-sm text-muted-foreground">Page {page}{data ? ` · ${data.total} contexts reported` : ""}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className={control} disabled={page === 1 || !data} onClick={() => changePage(page - 1)}>Previous</Button>
            <Button variant="outline" className={control} disabled={!data || (data.results.length < data.page_size && page * data.page_size >= data.total)} onClick={() => changePage(page + 1)}>Next</Button>
          </div>
        </nav>
      </section>
      {selectedContext ? <SelectedPerformance key={selectedContext.id} context={selectedContext} teachingClassId={teachingClassId}
        accessLost={accessLost} returnToSelection={returnToSelection} heading={performanceHeading} /> : null}
    </div>
  );
}

export function TeacherClassPerformancePage({ teachingClassId }: { teachingClassId: string }) {
  const valid = /^[1-9]\d*$/.test(teachingClassId) && Number.isSafeInteger(Number(teachingClassId));
  return (
    <OperationalPage
      title="Class assessment performance"
      headingId="class-assessment-performance-heading"
      description="Review participation, skill evidence, and skill history for assessments assigned to this class."
      actions={
        <Link href="/workspace/my-classes" className={buttonVariants({ variant: "outline", className: control })}>
          <ArrowLeft aria-hidden="true" />
          Back to My Classes
        </Link>
      }
    >
      {valid ? <ClassPerformanceContent key={teachingClassId} teachingClassId={Number(teachingClassId)} />
        : <section className={panel}><p role="alert">Class performance is unavailable. Select a class from My Classes.</p></section>}
    </OperationalPage>
  );
}
