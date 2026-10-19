"use client";

import { ClipboardList, LineChart, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { loadAssignableAssessments } from "@/lib/assessments/client";
import type { AssignableAssessmentListItem } from "@/lib/assessments/types";

function listError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Assigning students is available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load your assignable assessments. Please try again.";
}

type SortField = "title" | "subject" | "assigned_student_count";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "title:asc", label: "Assessment: A–Z" },
  { value: "title:desc", label: "Assessment: Z–A" },
  { value: "subject:asc", label: "Subject: A–Z" },
  { value: "subject:desc", label: "Subject: Z–A" },
  { value: "assigned_student_count:asc", label: "Assigned students: Low–High" },
  { value: "assigned_student_count:desc", label: "Assigned students: High–Low" },
];
const COLUMNS: { field: SortField; label: string; width: string }[] = [
  { field: "title", label: "Assessment", width: "w-[30%]" },
  { field: "subject", label: "Subject", width: "w-[16%]" },
  { field: "assigned_student_count", label: "Students Assigned", width: "w-[14%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[56rem]:table-cell @min-[56rem]:px-4 @min-[56rem]:py-4";
const MOBILE_LABEL_CLASS = "mb-1 block text-xs font-semibold text-muted-foreground @min-[56rem]:hidden";

function AssignableAssessmentListSkeleton() {
  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <span className="sr-only">Loading assignable assessments.</span>
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="rounded-2xl border border-sky-100 bg-card p-5 dark:border-sky-900/40"
        >
          <Skeleton className="h-5 w-2/3 bg-sky-100 dark:bg-sky-900/30" />
          <Skeleton className="mt-3 h-4 w-1/3" />
          <Skeleton className="mt-6 h-10 w-full" />
        </div>
      ))}
    </div>
  );
}

function AssignableAssessmentRecord({
  assessment,
}: {
  assessment: AssignableAssessmentListItem;
}) {
  return (
    <tr role="row" className="grid min-w-0 gap-3 border-b border-border p-4 last:border-b-0 @min-[56rem]:table-row @min-[56rem]:p-0">
      <td role="cell" className={CELL_CLASS}>
        <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Assessment</span>
        <h3 className="break-words text-base font-semibold text-foreground [overflow-wrap:anywhere]">
          {assessment.title}
        </h3>
      </td>
      <td role="cell" className={CELL_CLASS}>
        <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Subject</span>
        {assessment.subject || "Not specified"}
      </td>
      <td role="cell" className={CELL_CLASS}>
        <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Students Assigned</span>
        <p className="text-sm text-muted-foreground tabular-nums">
          {assessment.assigned_student_count}{" "}
          {assessment.assigned_student_count === 1
            ? "student assigned"
            : "students assigned"}
        </p>
      </td>
      <td role="cell" className={CELL_CLASS}>
      <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Actions</span>
      <div
        role="group"
        aria-label={`Actions for ${assessment.title}`}
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <Link
          id={`assignable-assessment-${assessment.id}-manage`}
          href={`/workspace/assessments/assign/${assessment.id}`}
          className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl bg-sky-900 px-4 py-2 text-sm font-semibold text-white outline-none transition hover:bg-sky-800 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:bg-sky-500 dark:text-sky-950 dark:hover:bg-sky-400"
        >
          <ClipboardList aria-hidden="true" className="size-4 shrink-0" />
          Manage assignments
          <span className="sr-only"> for {assessment.title}</span>
        </Link>
        <Link
          id={`assignable-assessment-${assessment.id}-results`}
          href={`/workspace/assessments/assign/${assessment.id}/results`}
          className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-4 py-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
        >
          <LineChart aria-hidden="true" className="size-4 shrink-0" />
          Review results
          <span className="sr-only"> for {assessment.title}</span>
        </Link>
      </div>
      </td>
    </tr>
  );
}

export function AssessmentAssignList() {
  const [items, setItems] = useState<AssignableAssessmentListItem[] | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const [search, setSearch] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<SortValue>("title:asc");
  const generationRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const generation = generationRef.current + 1;
    generationRef.current = generation;

    void loadAssignableAssessments(controller.signal)
      .then((result) => {
        if (controller.signal.aborted || generationRef.current !== generation) {
          return;
        }
        if (result.ok) {
          setItems(result.data);
          setError(null);
        } else {
          setError(listError(result.status));
        }
      })
      .catch(() => {
        if (
          controller.signal.aborted ||
          generationRef.current !== generation
        ) {
          return;
        }
        setError(listError(0));
      });

    return () => controller.abort();
  }, [requestVersion]);

  if (error) {
    return (
      <section
        id="assessment-assign-list-error"
        role="alert"
        tabIndex={-1}
        className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-900 outline-none focus-visible:ring-3 focus-visible:ring-red-300 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200"
      >
        <h2 className="text-lg font-semibold">
          Assignable assessments unavailable
        </h2>
        <p className="mt-2 text-sm leading-6">{error}</p>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            setItems(null);
            setError(null);
            setRequestVersion((value) => value + 1);
          }}
          className="mt-5 h-11 rounded-xl border-red-200 bg-white px-4 text-red-900 hover:bg-red-100 dark:border-red-900/50 dark:bg-card dark:text-red-200 dark:hover:bg-red-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  }

  if (items === null) return <AssignableAssessmentListSkeleton />;

  if (items.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
          <ClipboardList aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
          No published assessments yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          Publish an assessment draft before assigning it to students.
        </p>
      </section>
    );
  }

  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const subjects = [...new Set(items.map((item) => item.subject))].sort((a, b) => a.localeCompare(b, "en"));
  const query = search.trim().toLocaleLowerCase();
  const visibleItems = items.filter((item) =>
    (subjectFilter === null || item.subject === subjectFilter) &&
    [item.title, item.subject].some((value) => value.toLocaleLowerCase().includes(query)),
  ).sort((a, b) => {
    const comparison = sortField === "assigned_student_count"
      ? a.assigned_student_count - b.assigned_student_count
      : a[sortField].localeCompare(b[sortField], "en", { sensitivity: "base", numeric: true });
    return comparison * (sortDirection === "asc" ? 1 : -1) || a.id - b.id;
  });
  const controlsChanged = search !== "" || subjectFilter !== null || sort !== "title:asc";

  function resetControls() {
    setSearch(""); setSubjectFilter(null); setSort("title:asc");
  }

  return (
    <section aria-labelledby="assignable-assessments-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-sky-800 dark:text-sky-300">
            Your published assessments
          </p>
          <h2
            id="assignable-assessments-heading"
            className="mt-1 text-xl font-semibold text-foreground"
          >
            Assignable assessments
          </h2>
        </div>
        <p className="text-sm text-muted-foreground">
          {items.length} {items.length === 1 ? "assessment" : "assessments"}
        </p>
      </div>
      <div className="mt-4 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="min-w-0 flex-1 sm:min-w-56">
            <Label htmlFor="assignable-search">Search assessments</Label>
            <Input id="assignable-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Assessment title or subject" className="mt-2 min-h-11" />
          </div>
          <div className="min-w-0 sm:min-w-40">
            <Label htmlFor="assignable-subject">Subject filter</Label>
            <Select id="assignable-subject" value={subjectFilter === null ? "ALL" : `subject:${subjectFilter}`} onChange={(event) => setSubjectFilter(event.target.value === "ALL" ? null : event.target.value.slice(8))} className="mt-2 h-11">
              <option value="ALL">All subjects</option>
              {subjects.map((subject) => <option key={subject} value={`subject:${subject}`}>{subject || "Not specified"}</option>)}
            </Select>
          </div>
          <div className="min-w-0 sm:min-w-56">
            <Label htmlFor="assignable-sort">Sort assessments</Label>
            <Select id="assignable-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-2 h-11">
              {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </Select>
          </div>
          {controlsChanged ? <Button type="button" variant="outline" onClick={resetControls} className="min-h-11">Reset controls</Button> : null}
        </div>
        <p role="status" aria-live="polite" className="mt-3 text-sm text-muted-foreground">{visibleItems.length} of {items.length} assessments shown · {SORT_OPTIONS.find((option) => option.value === sort)?.label}</p>
      </div>
      {visibleItems.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-border bg-card p-8 text-center">
          <h3 className="font-semibold">No matching assessments</h3>
          <p className="mt-2 text-sm text-muted-foreground">Try another search or subject, or reset the controls.</p>
        </div>
      ) : (
        <div className="@container mt-4 min-w-0 rounded-xl border border-border bg-card">
          <table role="table" className="block w-full text-left text-sm @min-[56rem]:table @min-[56rem]:table-fixed">
            <caption className="sr-only">Assignable assessments</caption>
            <thead role="rowgroup" className="sr-only @min-[56rem]:not-sr-only @min-[56rem]:table-header-group">
              <tr role="row" className="border-b border-border bg-muted/50">
                {COLUMNS.map(({ field, label, width }) => (
                  <th key={field} role="columnheader" scope="col" className={`${width} px-4 py-3 align-top`} aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                    <span className="@min-[56rem]:hidden">{label}</span>
                    <button type="button" className="hidden min-h-10 max-w-full items-center gap-1 rounded-md text-left text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sky-600 @min-[56rem]:inline-flex dark:focus-visible:ring-sky-400" onClick={() => setSort(`${field}:${sortField === field && sortDirection === "asc" ? "desc" : "asc"}`)}>
                      {label}<span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                    </button>
                  </th>
                ))}
                <th role="columnheader" scope="col" className="w-[40%] px-4 py-3 align-middle text-xs font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody role="rowgroup" className="block @min-[56rem]:table-row-group">
              {visibleItems.map((assessment) => <AssignableAssessmentRecord key={assessment.id} assessment={assessment} />)}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
