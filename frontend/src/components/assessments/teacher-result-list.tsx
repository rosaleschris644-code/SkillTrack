"use client";

import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { finalizedPercentage, hasFinalizedPoints } from "@/components/assessments/teacher-score-distribution";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { ResultReleaseMode, TeacherResultListItem } from "@/lib/assessments/types";
import { cn } from "@/lib/utils";

type ReviewFilter = "all" | "pending" | "scored";
type SortField = "student" | "submitted" | "percentage";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "submitted:desc", label: "Newest first" },
  { value: "submitted:asc", label: "Oldest first" },
  { value: "student:asc", label: "Student A–Z" },
  { value: "student:desc", label: "Student Z–A" },
  { value: "percentage:asc", label: "Lowest %" },
  { value: "percentage:desc", label: "Highest %" },
];
const COLUMNS: { label: string; width: string; field?: SortField }[] = [
  { label: "Student", width: "w-[24%]", field: "student" },
  { label: "Attempt", width: "w-[13%]" },
  { label: "Score / Review Status", width: "w-[22%]", field: "percentage" },
  { label: "Submitted", width: "w-[21%]", field: "submitted" },
  { label: "Actions", width: "w-[20%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[50rem]:table-cell @min-[50rem]:px-3 @min-[50rem]:py-2.5";
const MOBILE_LABEL_CLASS = "mb-0.5 block text-xs font-medium text-muted-foreground @min-[50rem]:hidden";
const RESULT_ACTION_CLASS = cn(
  buttonVariants({ variant: "outline", size: "sm" }),
  "min-h-touch w-36 justify-between px-2 whitespace-nowrap text-primary",
);

function normalizeSearch(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function epochMicroseconds(value: string): bigint | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hour, minute, second, fraction, zone] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > days[month - 1]
    || Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59
    || (zone !== "Z" && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4, 6)) > 59))) return null;
  const milliseconds = Date.parse(`${yearText}-${monthText}-${dayText}T${hour}:${minute}:${second}${zone}`);
  if (!Number.isSafeInteger(milliseconds)) return null;
  // Convert exact whole-second milliseconds before scaling; never multiply
  // epoch microseconds as a floating-point Number or discard fractional digits.
  return BigInt(milliseconds) * BigInt(1000) + BigInt((fraction ?? "").padEnd(6, "0"));
}

function formatSubmittedAt(value: string): string {
  if (epochMicroseconds(value) === null) return "Date unavailable";
  const date = new Date(value);
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function studentDisplayName(result: TeacherResultListItem): string {
  const fullName = [result.student_first_name.trim(), result.student_last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || result.student_username;
}

interface TeacherResultListProps {
  assessmentId: number;
  results: TeacherResultListItem[];
  noAssignments?: boolean;
  snapshotOnly?: boolean;
  releaseMode?: ResultReleaseMode;
  resultsReleased?: boolean;
}

export function TeacherResultList({
  assessmentId,
  results,
  noAssignments = false,
  snapshotOnly = false,
  releaseMode,
  resultsReleased,
}: TeacherResultListProps) {
  const [search, setSearch] = useState("");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<SortValue>("submitted:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const visible = useMemo(() => {
    const term = normalizeSearch(search);
    return results.filter((result) => (
      (reviewFilter === "all" || (reviewFilter === "pending" ? result.grading_pending : hasFinalizedPoints(result)))
      && [studentDisplayName(result), result.student_username].some((value) => normalizeSearch(value).includes(term))
    )).map((result) => ({ result, submitted: epochMicroseconds(result.submitted_at) }))
      .sort((a, b) => {
        let comparison: number;
        if (sortField === "student") {
          comparison = normalizeSearch(studentDisplayName(a.result)).localeCompare(
            normalizeSearch(studentDisplayName(b.result)), "en", { sensitivity: "base", numeric: true },
          );
        } else {
          const first = sortField === "submitted" ? a.submitted : finalizedPercentage(a.result);
          const second = sortField === "submitted" ? b.submitted : finalizedPercentage(b.result);
          // Unavailable dates/percentages stay last regardless of direction.
          if (first === null && second !== null) return 1;
          if (first !== null && second === null) return -1;
          comparison = first === null || second === null ? 0 : first < second ? -1 : first > second ? 1 : 0;
        }
        // Preserve the backend's submission-specific DESC tie order.
        return comparison * (sortDirection === "asc" ? 1 : -1) || b.result.submission_id - a.result.submission_id;
      }).map(({ result }) => result);
  }, [results, search, reviewFilter, sortField, sortDirection]);
  const controlsChanged = search !== "" || reviewFilter !== "all" || sort !== "submitted:desc";

  function resetControls() {
    setSearch("");
    setReviewFilter("all");
    setSort("submitted:desc");
  }

  if (results.length === 0) {
    return (
      <section aria-labelledby="teacher-results-heading" className="rounded-xl border border-border bg-card p-4">
        <h2 id="teacher-results-heading" className="text-base font-semibold">Student results</h2>
        <p className="mt-2 text-sm font-medium">
          {snapshotOnly ? "No submissions in the loaded results." : noAssignments ? "No assigned recipients." : "No submitted results yet."}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {snapshotOnly ? "Refresh results to reconcile this view."
            : noAssignments ? "This assessment has no assignment records." : "Submissions appear here when an assigned student submits the assessment."}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="teacher-results-heading">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2
          id="teacher-results-heading"
          className="text-lg font-semibold text-foreground"
        >
          Submitted results
        </h2>
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {visible.length} of {results.length} submissions shown · {SORT_OPTIONS.find((option) => option.value === sort)?.label}
        </p>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2.5 rounded-t-xl border border-border bg-card p-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="col-span-2 min-w-0 flex-1 sm:min-w-52">
          <Label htmlFor="teacher-results-search">Search results</Label>
          <div className="relative mt-1.5">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="teacher-results-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Student name or username" className="pl-8" />
          </div>
        </div>
        <div className="min-w-0 sm:min-w-44">
          <Label htmlFor="teacher-results-filter">Review status</Label>
          <Select id="teacher-results-filter" value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as ReviewFilter)} className="mt-1.5 h-9 text-sm">
            <option value="all">All results</option>
            <option value="pending">Pending</option>
            <option value="scored">Scored</option>
          </Select>
        </div>
        <div className="min-w-0 sm:min-w-52">
          <Label htmlFor="teacher-results-sort">Sort results</Label>
          <Select id="teacher-results-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-1.5 h-9 text-sm">
            {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
        {controlsChanged ? <Button type="button" variant="outline" onClick={resetControls} className="col-span-2 min-h-10">Reset controls</Button> : null}
      </div>
      {visible.length === 0 ? (
        <div className="rounded-b-xl border border-t-0 border-border bg-card p-4">
          <h3 className="font-semibold text-foreground">No results match your search or filter.</h3>
          <p className="mt-2 text-sm text-muted-foreground">Try another Student name or review status, or reset the controls.</p>
        </div>
      ) : (
        <div className="@container min-w-0 rounded-b-xl border border-t-0 border-border bg-card">
          <table role="table" className="block w-full text-left text-sm @min-[50rem]:table @min-[50rem]:table-fixed">
            <caption className="sr-only">Submitted results</caption>
            <thead role="rowgroup" className="sr-only @min-[50rem]:not-sr-only @min-[50rem]:table-header-group">
              <tr role="row" className="border-b border-border bg-muted/50">
                {COLUMNS.map(({ label, width, field }) => (
                  <th key={label} scope="col" role="columnheader" className={`${width} px-3 py-2.5 text-xs font-semibold text-foreground`}
                    aria-sort={field === sortField ? (sortDirection === "asc" ? "ascending" : "descending") : field ? "none" : undefined}>
                    {label}{field === sortField ? <span aria-hidden="true" className="ml-1 text-muted-foreground">{sortDirection === "asc" ? "↑" : "↓"}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block @min-[50rem]:table-row-group">
              {visible.map((result) => (
                <tr key={result.submission_id} role="row" className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 border-b border-border p-3 last:border-b-0 even:bg-muted/20 @min-[50rem]:table-row @min-[50rem]:p-0">
                  <td role="cell" className={CELL_CLASS + " col-span-2"}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Student</span>
                    <p className="break-words font-semibold text-foreground [overflow-wrap:anywhere]">{studentDisplayName(result)}</p>
                    <p className="mt-1 break-all text-sm text-muted-foreground">{result.student_username}</p>
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Attempt</span>
                    <p>Attempt {result.attempt_number}</p>
                    {result.is_official ? <span className="mt-1 inline-block rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">Official result</span> : null}
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Score / Review Status</span>
                    {result.grading_pending ? <p className="font-semibold text-amber-700 dark:text-amber-300">Awaiting teacher review</p> : (
                      <>
                        <p className="font-semibold tabular-nums">{hasFinalizedPoints(result) ? `Score ${result.earned_points} / ${result.total_points}` : "Score unavailable"}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{finalizedPercentage(result) === null ? "Percentage unavailable" : `Percentage ${result.percentage}%`}</p>
                        {result.is_official && hasFinalizedPoints(result) && releaseMode === "MANUAL" && (
                          <p className="mt-0.5 text-xs text-muted-foreground">{resultsReleased ? "Released" : "Awaiting release"}</p>
                        )}
                      </>
                    )}
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Submitted</span>
                    <time dateTime={epochMicroseconds(result.submitted_at) === null ? undefined : result.submitted_at}>{formatSubmittedAt(result.submitted_at)}</time>
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Actions</span>
                    <Link
                      href={`/workspace/assessments/assign/${assessmentId}/results/${result.assignment_id}?submissionId=${result.submission_id}`}
                      aria-label={result.grading_pending ? `Review Attempt ${result.attempt_number} answers for ${studentDisplayName(result)}` : `View Attempt ${result.attempt_number} result for ${studentDisplayName(result)}`}
                      className={RESULT_ACTION_CLASS}
                    >
                      {result.grading_pending ? "Review answers" : "View result"}
                      <ChevronRight aria-hidden="true" className="size-3.5 shrink-0" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
