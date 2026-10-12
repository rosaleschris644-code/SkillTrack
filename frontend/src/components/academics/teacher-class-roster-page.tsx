"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { loadTeacherClassRoster } from "@/lib/academics/client";
import { Button } from "@/components/ui/button";
import { CurriculumListEmptyState, CurriculumListSkeleton } from "@/components/academics/curriculum-list-states";
import { TeacherClassLoadError, TeacherClassMetadata, TeacherClassPagination } from "@/components/academics/teacher-class-presentation";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";

function TeacherClassRosterContent({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => loadTeacherClassRoster(id, { page }, signal), [id, page]);
  const { state, reload } = useTeacherClassPage(`roster:${id}:${page}`, load);
  return (
    <section aria-label="Class roster" aria-busy={state.status === "loading"}>
      <h1 className="text-3xl font-semibold tracking-tight">Class roster</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Read-only current students in this Section. The roster is shared across the Section&apos;s subjects; enrollment is managed by School Administration.</p>
      <div className="mt-5">
        {state.status === "loading" ? <CurriculumListSkeleton label="Loading class roster" /> : null}
        {state.status === "error" ? <TeacherClassLoadError code={state.code} onRetry={reload} /> : null}
        {state.status === "loaded" ? <>
          <div className="min-w-0 rounded-2xl border border-sky-100 bg-card p-5 shadow-sm sm:p-6 dark:border-border">
            <h2 className="break-words text-lg font-semibold [overflow-wrap:anywhere]">{state.data.teaching_class.section.name} — {state.data.teaching_class.subject.name}</h2>
            <TeacherClassMetadata teachingClass={state.data.teaching_class} />
          </div>
          <div className="mt-4">
            {state.data.results.length === 0 ? <>
              <CurriculumListEmptyState title={state.data.page > 1 ? "No students on this page." : "No students enrolled in this class yet."} description="Only current, active students are shown in this read-only roster." />
              {state.data.page > 1 ? <Button type="button" variant="outline" className="mt-3 min-h-11" onClick={() => setPage(1)}>Return to first page</Button> : null}
            </> : (
              <ul aria-label="Current students" className="divide-y divide-border rounded-2xl border border-border bg-card">
                {state.data.results.map((student) => {
                  const name = [student.first_name.trim(), student.last_name.trim()].filter(Boolean).join(" ") || student.username;
                  return <li key={student.id} className="min-w-0 px-5 py-4 sm:px-6">
                    <p className="break-words font-medium [overflow-wrap:anywhere]">{name}</p>
                    <p className="mt-1 break-all text-sm text-muted-foreground">@{student.username}</p>
                  </li>;
                })}
              </ul>
            )}
          </div>
        </> : null}
      </div>
      <TeacherClassPagination page={page} metadata={state.status === "loaded" ? state.data : undefined} onPage={setPage} loading={state.status === "loading"} noun="students" />
    </section>
  );
}

export function TeacherClassRosterPage({ teachingClassId }: { teachingClassId: string }) {
  const id = /^[1-9]\d*$/.test(teachingClassId) ? Number(teachingClassId) : NaN;
  return (
    <div className="min-w-0 space-y-4">
      <Link href="/workspace/my-classes" className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200 dark:hover:bg-sky-950/40">Back to My Classes</Link>
      {Number.isSafeInteger(id) && id > 0 ? <TeacherClassRosterContent key={id} id={id} /> : (
        <section><h1 className="text-2xl font-semibold">This class is not available.</h1><p className="mt-2 text-sm text-muted-foreground">Return to My Classes to view your assigned classes.</p></section>
      )}
    </div>
  );
}
