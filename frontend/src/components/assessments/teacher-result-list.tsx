"use client";

import { ClipboardCheck, Eye, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import type { TeacherResultListItem } from "@/lib/assessments/types";

type ReviewFilter = "all" | "pending" | "scored";
type SortField = "student" | "submitted" | "percentage";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "submitted:desc", label: "Submitted: Newest first" },
  { value: "submitted:asc", label: "Submitted: Oldest first" },
  { value: "student:asc", label: "Student name: A–Z" },
  { value: "student:desc", label: "Student name: Z–A" },
  { value: "percentage:asc", label: "Percentage: Low to high" },
  { value: "percentage:desc", label: "Percentage: High to low" },
];
const COLUMNS: { label: string; width: string; field?: SortField }[] = [
  { label: "Student", width: "w-[24%]", field: "student" },
  { label: "Attempt", width: "w-[13%]" },
  { label: "Score / Review Status", width: "w-[22%]", field: "percentage" },
  { label: "Submitted", width: "w-[21%]", field: "submitted" },
  { label: "Actions", width: "w-[20%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[64rem]:table-cell @min-[64rem]:px-4 @min-[64rem]:py-4";
const MOBILE_LABEL_CLASS = "mb-1 block text-xs font-semibold text-muted-foreground @min-[64rem]:hidden";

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

function availablePercentage(result: TeacherResultListItem): number | null {
  return !result.grading_pending && typeof result.percentage === "number"
    && Number.isFinite(result.percentage) ? result.percentage : null;
}

interface TeacherResultListProps {
  assessmentId: number;
  results: TeacherResultListItem[];
}

export function TeacherResultList({
  assessmentId,
  results,
}: TeacherResultListProps) {
  const [search, setSearch] = useState("");
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");
  const [sort, setSort] = useState<SortValue>("submitted:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const visible = useMemo(() => {
    const term = normalizeSearch(search);
    return results.filter((result) => (
      (reviewFilter === "all" || result.grading_pending === (reviewFilter === "pending"))
      && [studentDisplayName(result), result.student_username].some((value) => normalizeSearch(value).includes(term))
    )).map((result) => ({ result, submitted: epochMicroseconds(result.submitted_at) }))
      .sort((a, b) => {
        let comparison: number;
        if (sortField === "student") {
          comparison = normalizeSearch(studentDisplayName(a.result)).localeCompare(
            normalizeSearch(studentDisplayName(b.result)), "en", { sensitivity: "base", numeric: true },
          );
        } else {
          const first = sortField === "submitted" ? a.submitted : availablePercentage(a.result);
          const second = sortField === "submitted" ? b.submitted : availablePercentage(b.result);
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
      <section className="rounded-2xl border border-dashed border-sky-300 bg-card px-6 py-12 text-center dark:border-sky-800/60">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-200">
          <ClipboardCheck aria-hidden="true" className="size-6" />
        </span>
        <h2 className="mt-5 text-xl font-semibold text-foreground sm:text-2xl">
          No submitted results yet.
        </h2>
        <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-muted-foreground">
          Results appear here once an assigned student submits this
          assessment.
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="teacher-results-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2
          id="teacher-results-heading"
          className="text-xl font-semibold text-foreground"
        >
          Submitted results
        </h2>
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          {visible.length} of {results.length} submissions shown · {SORT_OPTIONS.find((option) => option.value === sort)?.label}
        </p>
      </div>
      <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="min-w-0 flex-1 sm:min-w-52">
          <Label htmlFor="teacher-results-search">Search results</Label>
          <div className="relative mt-1.5">
            <Search aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="teacher-results-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search Student name or username…" className="pl-8" />
          </div>
        </div>
        <div className="min-w-0 sm:min-w-44">
          <Label htmlFor="teacher-results-filter">Review status</Label>
          <Select id="teacher-results-filter" value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as ReviewFilter)} className="mt-1.5 h-9">
            <option value="all">All results</option>
            <option value="pending">Awaiting review</option>
            <option value="scored">Scored</option>
          </Select>
        </div>
        <div className="min-w-0 sm:min-w-52">
          <Label htmlFor="teacher-results-sort">Sort results</Label>
          <Select id="teacher-results-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-1.5 h-9">
            {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
        {controlsChanged ? <Button type="button" variant="outline" onClick={resetControls} className="min-h-10">Reset controls</Button> : null}
      </div>
      {visible.length === 0 ? (
        <div className="mt-4 rounded-xl border border-dashed border-border bg-card p-6 text-center">
          <h3 className="font-semibold text-foreground">No results match your search or filter.</h3>
          <p className="mt-2 text-sm text-muted-foreground">Try another Student name or review status, or reset the controls.</p>
        </div>
      ) : (
        <div className="@container mt-4 min-w-0 rounded-xl border border-border bg-card">
          <table role="table" className="block w-full text-left text-sm @min-[64rem]:table @min-[64rem]:table-fixed">
            <caption className="sr-only">Submitted results</caption>
            <thead role="rowgroup" className="sr-only @min-[64rem]:not-sr-only @min-[64rem]:table-header-group">
              <tr role="row" className="border-b border-border bg-muted/50">
                {COLUMNS.map(({ label, width, field }) => (
                  <th key={label} scope="col" role="columnheader" className={`${width} px-4 py-3 text-xs font-semibold text-foreground`}
                    aria-sort={field === sortField ? (sortDirection === "asc" ? "ascending" : "descending") : field ? "none" : undefined}>
                    {label}{field === sortField ? <span aria-hidden="true" className="ml-1 text-muted-foreground">{sortDirection === "asc" ? "↑" : "↓"}</span> : null}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody role="rowgroup" className="block @min-[64rem]:table-row-group">
              {visible.map((result) => (
                <tr key={result.submission_id} role="row" className="grid min-w-0 gap-3 border-b border-border p-4 last:border-b-0 @min-[64rem]:table-row @min-[64rem]:p-0">
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Student</span>
                    <p className="break-words font-semibold text-foreground [overflow-wrap:anywhere]">{studentDisplayName(result)}</p>
                    <p className="mt-1 break-all text-sm text-muted-foreground">{result.student_username}</p>
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Attempt</span>
                    <p>Attempt {result.attempt_number}</p>
                    {result.is_official ? <span className="mt-2 inline-block rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">Official result</span> : null}
                  </td>
                  <td role="cell" className={CELL_CLASS}>
                    <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Score / Review Status</span>
                    {result.grading_pending ? <p className="font-semibold text-amber-700 dark:text-amber-300">Awaiting teacher review</p> : (
                      <>
                        <p className="font-semibold text-sky-900 dark:text-sky-200">Score {result.earned_points} / {result.total_points}</p>
                        <p className="mt-1 text-muted-foreground">{availablePercentage(result) === null ? "Percentage unavailable" : `Percentage ${result.percentage}%`}</p>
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
                    className="inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl border border-sky-200 bg-white px-3 py-2 text-sm font-semibold text-sky-900 outline-none transition hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800/60 dark:bg-card dark:text-sky-200 dark:hover:bg-sky-950/40"
                  >
                    <Eye aria-hidden="true" className="size-4 shrink-0" />
                    {result.grading_pending ? "Review answers" : "View result"}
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
