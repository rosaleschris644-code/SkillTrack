"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ChartNoAxesCombined, Users } from "lucide-react";
import { loadTeacherMyClasses } from "@/lib/academics/client";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CurriculumListSkeleton } from "@/components/academics/curriculum-list-states";
import { TeacherClassLoadError, TeacherClassMetadata, TeacherClassPagination } from "@/components/academics/teacher-class-presentation";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";
import { OperationalPage } from "@/components/workspace/operational-page";

const classAction = "min-w-0 px-3 font-semibold max-sm:min-h-touch";

export function TeacherMyClassesPage() {
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => loadTeacherMyClasses({ page }, signal), [page]);
  const { state, reload } = useTeacherClassPage(`classes:${page}`, load);
  return (
    <OperationalPage
      title="My Classes"
      description="View your teaching assignments and open available class rosters and assessment performance."
      headingId="my-classes-heading"
    >
      <section aria-labelledby="assigned-classes-heading" aria-busy={state.status === "loading"} className="min-w-0">
        <h2 id="assigned-classes-heading" className="sr-only">Assigned classes</h2>
        {state.status === "loading" ? <CurriculumListSkeleton label="Loading your classes" /> : null}
        {state.status === "error" ? <TeacherClassLoadError code={state.code} onRetry={reload} /> : null}
        {state.status === "loaded" ? (
          state.data.results.length === 0 ? (
            <div className="op-surface p-4">
              <h3 className="text-base font-semibold">{state.data.page > 1 ? "No classes on this page." : "No classes assigned yet."}</h3>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">
                {state.data.page > 1 ? "Use Previous or return to the first page to check your assigned classes." : "Your classes will appear here when School Administration assigns them."}
              </p>
              {state.data.page > 1 ? <Button type="button" variant="outline" className="mt-3 max-sm:min-h-touch" onClick={() => setPage(1)}>Return to first page</Button> : null}
            </div>
          ) : (
            <ul aria-label="Assigned teaching classes" className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,23rem),1fr))] items-start gap-3">
              {state.data.results.map((item) => {
                const isCurrent = item.teacher_assignment.status === "CURRENT";
                const className = `${item.section.name}, ${item.subject.name}`;
                return (
                  <li key={item.id} className="op-surface min-w-0 p-4">
                    <div className="flex min-w-0 items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base leading-5 font-semibold [overflow-wrap:anywhere]">{item.section.name} — {item.subject.name}</h3>
                        <p className="mt-1 text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">{item.grade_level.name}</p>
                      </div>
                      <Badge variant={isCurrent ? "secondary" : "outline"}>{isCurrent ? "Current" : "Upcoming"}</Badge>
                    </div>
                    <TeacherClassMetadata teachingClass={item} compact />
                    <div className="mt-3 border-t border-border pt-3">
                      {isCurrent && item.roster_available ? (
                        <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label={`Actions for ${className}`}>
                          <Link href={`/workspace/my-classes/${item.id}`} aria-label={`View roster for ${className}`} className={buttonVariants({ className: classAction })}>
                            <Users aria-hidden="true" />
                            View roster
                          </Link>
                          <Link href={`/workspace/my-classes/${item.id}/performance`} aria-label={`Assessment performance for ${className}`} className={buttonVariants({ variant: "outline", className: classAction })}>
                            <ChartNoAxesCombined aria-hidden="true" />
                            Assessment performance
                          </Link>
                        </div>
                      ) : <p className="text-sm leading-5 text-muted-foreground">Roster not available yet.</p>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : null}
        <TeacherClassPagination page={page} metadata={state.status === "loaded" ? state.data : undefined} onPage={setPage} loading={state.status === "loading"} noun="classes" />
      </section>
    </OperationalPage>
  );
}
