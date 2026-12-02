import Link from "next/link";
import { Button } from "@/components/ui/button";
import { CurriculumListErrorState } from "@/components/academics/curriculum-list-states";
import type { TeacherMyClass } from "@/lib/academics/types";

const dateFormatter = new Intl.DateTimeFormat("en-PH", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
function SchoolDate({ date }: { date: string }) {
  return <time dateTime={date}>{dateFormatter.format(new Date(`${date}T00:00:00Z`))}</time>;
}

export function TeacherClassMetadata({ teachingClass, compact = false }: { teachingClass: TeacherMyClass; compact?: boolean }) {
  return (
    <dl className={compact
      ? "mt-3 grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 text-sm leading-5"
      : "mt-3 grid min-w-0 gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3"}>
      {[
        ["School Year", teachingClass.academic_year.name],
        ...(compact ? [] : [
          ["Grade Level", teachingClass.grade_level.name], ["Section", teachingClass.section.name], ["Subject", teachingClass.subject.name],
        ]),
        ["Teacher role", teachingClass.teacher_assignment.role === "PRIMARY" ? "Primary Teacher" : "Co-teacher"],
      ].map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-1 break-words [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
      <div className={compact ? "col-span-full min-w-0" : "min-w-0"}>
        <dt className="text-xs font-medium text-muted-foreground">Assignment period</dt>
        <dd className="mt-1"><SchoolDate date={teachingClass.teacher_assignment.start_date} /> – <SchoolDate date={teachingClass.teacher_assignment.effective_end_date} /></dd>
      </div>
    </dl>
  );
}

export function TeacherClassLoadError({ code, onRetry }: { code: number; onRetry: () => void }) {
  const message = code === 401 ? "Your session has expired. Sign in again."
    : code === 403 ? "Access denied. These classes are available only to authorized teachers."
    : code === 404 ? "This class is not available or is no longer accessible."
    : code === 502 ? "We received an invalid response. Please try again."
    : "SkillTrack is temporarily unavailable. Please try again.";
  return <div className="space-y-3">
    <CurriculumListErrorState message={message} onRetry={onRetry} />
    {code === 401 ? <Link href="/login" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-semibold text-sky-900 underline outline-none focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:text-sky-200">Sign in</Link> : null}
  </div>;
}

export function TeacherClassPagination({ page, metadata, onPage, loading, noun }: {
  page: number; metadata?: { page: number; page_size: number; total: number };
  onPage: (page: number) => void; loading: boolean; noun: "classes" | "students";
}) {
  const current = metadata?.page ?? page;
  const hasNext = metadata !== undefined && current < Math.ceil(metadata.total / metadata.page_size);
  const countLabel = metadata?.total === 1 ? noun === "classes" ? "class" : "student" : noun;
  return (
    <nav aria-label={`${noun === "classes" ? "Class list" : "Student roster"} pagination`} className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {metadata ? `Page ${current} · ${metadata.total} ${countLabel}` : loading ? `Loading page ${page}…` : "Pagination unavailable."}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="min-h-11 px-4" disabled={!metadata || current <= 1} onClick={() => onPage(current - 1)}>Previous</Button>
        <Button type="button" variant="outline" className="min-h-11 px-4" disabled={!hasNext} onClick={() => onPage(current + 1)}>Next</Button>
      </div>
    </nav>
  );
}
