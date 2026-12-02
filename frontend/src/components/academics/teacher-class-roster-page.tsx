"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { loadTeacherClassRoster } from "@/lib/academics/client";
import { AdaptiveRecords, RecordField } from "@/components/ui/adaptive-records";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { CurriculumListSkeleton } from "@/components/academics/curriculum-list-states";
import { TeacherClassLoadError, TeacherClassMetadata, TeacherClassPagination } from "@/components/academics/teacher-class-presentation";
import { useTeacherClassPage } from "@/components/academics/use-teacher-class-page";
import { OperationalPage } from "@/components/workspace/operational-page";

function TeacherClassRosterContent({ id }: { id: number }) {
  const [page, setPage] = useState(1);
  const load = useCallback((signal: AbortSignal) => loadTeacherClassRoster(id, { page }, signal), [id, page]);
  const { state, reload } = useTeacherClassPage(`roster:${id}:${page}`, load);
  const data = state.status === "loaded" ? state.data : undefined;
  const teachingClass = data?.teaching_class;
  return (
    <>
      <section aria-label="Roster details" aria-busy={state.status === "loading"} className="min-w-0 space-y-4">
        {state.status === "loading" ? <CurriculumListSkeleton label="Loading class roster" /> : null}
        {state.status === "error" ? <TeacherClassLoadError code={state.code} onRetry={reload} /> : null}
        {teachingClass ? (
          <div className="op-surface grid min-w-0 gap-x-6 p-4 md:grid-cols-[minmax(0,24rem)_minmax(0,24rem)]">
            <div className="min-w-0">
              <h2 className="break-words text-base leading-5 font-semibold [overflow-wrap:anywhere]">{teachingClass.section.name} — {teachingClass.subject.name}</h2>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <p className="min-w-0 text-sm leading-5 text-muted-foreground [overflow-wrap:anywhere]">{teachingClass.grade_level.name}</p>
                <Badge variant={teachingClass.teacher_assignment.status === "CURRENT" ? "secondary" : "outline"}>
                  {teachingClass.teacher_assignment.status === "CURRENT" ? "Current" : "Upcoming"}
                </Badge>
              </div>
            </div>
            <div className="min-w-0 md:[&>dl]:mt-0">
              <TeacherClassMetadata teachingClass={teachingClass} compact />
            </div>
          </div>
        ) : null}
        {data ? (
          data.results.length === 0 ? (
            <div className="op-surface p-4">
              <h2 className="text-base font-semibold">{data.page > 1 ? "No students on this page." : "No students enrolled in this class yet."}</h2>
              <p className="mt-1 text-sm leading-5 text-muted-foreground">Only current, active students are shown in this read-only roster.</p>
              {data.page > 1 ? <Button type="button" variant="outline" className="mt-3 max-sm:min-h-touch" onClick={() => setPage(1)}>Return to first page</Button> : null}
            </div>
          ) : (
            <AdaptiveRecords label="Student records">
              <caption className="sr-only">Current students</caption>
              <thead role="rowgroup" className="op-table-head border-b border-border">
                <tr role="row">
                  <th role="columnheader" scope="col" className="w-3/5 px-3 py-2">Student name</th>
                  <th role="columnheader" scope="col" className="px-3 py-2">Username</th>
                </tr>
              </thead>
              <tbody role="rowgroup" className="divide-y divide-border">
                {data.results.map((student) => {
                  const name = [student.first_name.trim(), student.last_name.trim()].filter(Boolean).join(" ") || student.username;
                  return (
                    <tr key={student.id} role="row" className="min-w-0">
                      <RecordField label="Student name"><span className="font-medium">{name}</span></RecordField>
                      <RecordField label="Username"><span className="text-muted-foreground">@{student.username}</span></RecordField>
                    </tr>
                  );
                })}
              </tbody>
            </AdaptiveRecords>
          )
        ) : null}
      </section>
      <TeacherClassPagination page={page} metadata={data} onPage={setPage} loading={state.status === "loading"} noun="students" />
    </>
  );
}

export function TeacherClassRosterPage({ teachingClassId }: { teachingClassId: string }) {
  const id = /^[1-9]\d*$/.test(teachingClassId) ? Number(teachingClassId) : NaN;
  const isValid = Number.isSafeInteger(id) && id > 0;
  return (
    <OperationalPage
      title={isValid ? "Class roster" : "This class is not available."}
      headingId="class-roster-heading"
      description={isValid
        ? "View current students in this read-only roster, shared across the Section's subjects. School Administration manages enrollment."
        : "Return to My Classes to view your assigned classes."}
      actions={
        <Link href="/workspace/my-classes" className={buttonVariants({ variant: "outline", className: "max-sm:min-h-touch" })}>
          <ArrowLeft aria-hidden="true" />
          Back to My Classes
        </Link>
      }
    >
      {isValid ? <TeacherClassRosterContent key={id} id={id} /> : null}
    </OperationalPage>
  );
}
