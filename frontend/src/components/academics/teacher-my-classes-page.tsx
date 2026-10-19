"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { loadTeacherMyClasses } from "@/lib/academics/client";
import { Button } from "@/components/ui/button";
import { CurriculumListEmptyState, CurriculumListSkeleton } from "@/components/academics/curriculum-list-states";
import { TeacherClassLoadError, TeacherClassMetadata, TeacherClassPagination } from "@/components/academics/teacher-class-presentation";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";

export function TeacherMyClassesPage() {
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => loadTeacherMyClasses({ page }, signal), [page]);
  const { state, reload } = useTeacherClassPage(`classes:${page}`, load);
  return (
    <div className="min-w-0 space-y-5">
      <header className="border-b border-border pb-5">
        <h1 className="text-3xl font-semibold tracking-tight">My Classes</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">View classes assigned to you by School Administration and their current student rosters.</p>
      </header>
      <section aria-label="Assigned classes" aria-busy={state.status === "loading"} className="min-w-0">
        <h2 className="sr-only">Assigned classes</h2>
        {state.status === "loading" ? <CurriculumListSkeleton label="Loading your classes" /> : null}
        {state.status === "error" ? <TeacherClassLoadError code={state.code} onRetry={reload} /> : null}
        {state.status === "loaded" ? (
          state.data.results.length === 0 ? <>
            <CurriculumListEmptyState title={state.data.page > 1 ? "No classes on this page." : "No classes assigned yet."} description={state.data.page > 1 ? "Use Previous or return to the first page to check your assigned classes." : "Your classes will appear here when School Administration assigns them."} />
            {state.data.page > 1 ? <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => setPage(1)}>Return to first page</Button> : null}
          </> : (
            <ul aria-label="Assigned teaching classes" className="space-y-3">
              {state.data.results.map((item) => (
                <li key={item.id} className="min-w-0 rounded-2xl border border-sky-100 bg-card p-4 shadow-sm sm:p-5 dark:border-border">
                  <div className="grid min-w-0 gap-4 md:grid-cols-[minmax(0,1fr)_auto]">
                    <div className="min-w-0">
                      <h2 className="break-words text-lg font-semibold [overflow-wrap:anywhere]">{item.section.name} — {item.subject.name}</h2>
                      <p className="mt-1 text-sm font-medium text-sky-800 dark:text-sky-300">{item.teacher_assignment.status === "CURRENT" ? "Current" : "Upcoming"}</p>
                      <TeacherClassMetadata teachingClass={item} />
                    </div>
                    <div className="flex min-w-0 flex-wrap items-stretch gap-2 self-start md:max-w-64" role="group" aria-label={`Actions for ${item.section.name}, ${item.subject.name}`}>
                      {item.teacher_assignment.status === "CURRENT" && item.roster_available ? (
                        <>
                          <Link href={`/workspace/my-classes/${item.id}`} aria-label={`View roster for ${item.section.name}, ${item.subject.name}`} className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl border border-sky-700 bg-sky-700 px-4 py-2 text-center text-sm font-semibold text-white outline-none hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/50 [overflow-wrap:anywhere] dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300">View roster</Link>
                          <Link href={`/workspace/my-classes/${item.id}/performance`} aria-label={`Assessment performance for ${item.section.name}, ${item.subject.name}`} className="inline-flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-xl border border-sky-200 px-4 py-2 text-center text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/50 [overflow-wrap:anywhere] dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40">Assessment performance</Link>
                        </>
                      ) : <p className="max-w-48 text-sm leading-6 text-muted-foreground">Roster not available yet.</p>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )
        ) : null}
        <TeacherClassPagination page={page} metadata={state.status === "loaded" ? state.data : undefined} onPage={setPage} loading={state.status === "loading"} noun="classes" />
      </section>
    </div>
  );
}
