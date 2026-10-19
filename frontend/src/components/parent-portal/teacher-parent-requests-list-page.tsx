"use client";

import { CircleAlert, LoaderCircle, RotateCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { AssessmentPageShell } from "@/components/assessments/assessment-page-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { loadTeacherParentReportRequests } from "@/lib/parent-portal/client";
import type {
  ParentReportRequestStatus,
  TeacherParentReportRequest,
  UserIdentity,
} from "@/lib/parent-portal/types";

function identityDisplayName(identity: UserIdentity): string {
  const fullName = [identity.first_name.trim(), identity.last_name.trim()]
    .filter(Boolean)
    .join(" ");
  return fullName || `@${identity.username}`;
}

function describeError(status: number): string {
  if (status === 401) return "Your session has expired. Sign in again.";
  if (status === 403) {
    return "Parent requests are available only to teachers and administrators.";
  }
  if (status === 503) {
    return "SkillTrack is temporarily unavailable. Please try again.";
  }
  return "We could not load parent requests. Please try again.";
}

const STATUS_LABEL: Record<ParentReportRequestStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

const STATUS_STYLES: Record<ParentReportRequestStatus, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-200",
  REJECTED: "border-red-200 bg-red-50 text-red-900 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200",
};

type Phase =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "loaded"; requests: TeacherParentReportRequest[] };

type SortField = "assessment" | "parent" | "student" | "status" | "created_at";
type SortValue = `${SortField}:${"asc" | "desc"}`;
const SORT_OPTIONS: { value: SortValue; label: string }[] = [
  { value: "created_at:desc", label: "Request date: Newest first" },
  { value: "created_at:asc", label: "Request date: Oldest first" },
  { value: "assessment:asc", label: "Assessment: A–Z" },
  { value: "assessment:desc", label: "Assessment: Z–A" },
  { value: "parent:asc", label: "Parent: A–Z" },
  { value: "parent:desc", label: "Parent: Z–A" },
  { value: "student:asc", label: "Learner: A–Z" },
  { value: "student:desc", label: "Learner: Z–A" },
  { value: "status:asc", label: "Status: A–Z" },
  { value: "status:desc", label: "Status: Z–A" },
];
const COLUMNS: { field: SortField; label: string; width: string }[] = [
  { field: "assessment", label: "Assessment", width: "w-[24%]" },
  { field: "parent", label: "Parent", width: "w-[17%]" },
  { field: "student", label: "Learner", width: "w-[17%]" },
  { field: "status", label: "Status", width: "w-[12%]" },
  { field: "created_at", label: "Request Date", width: "w-[15%]" },
];
const CELL_CLASS = "block min-w-0 break-words align-top [overflow-wrap:anywhere] @min-[64rem]:table-cell @min-[64rem]:px-4 @min-[64rem]:py-4";
const MOBILE_LABEL_CLASS = "mb-1 block text-xs font-semibold text-muted-foreground @min-[64rem]:hidden";

function requestTimestamp(value: string): number {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

function formatRequestDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? "Date unavailable" : new Intl.DateTimeFormat("en", {
    dateStyle: "medium", timeStyle: "short",
  }).format(date);
}

function compareRequests(a: TeacherParentReportRequest, b: TeacherParentReportRequest, field: SortField): number {
  if (field === "created_at") return requestTimestamp(a.created_at) - requestTimestamp(b.created_at);
  const value = (item: TeacherParentReportRequest) => field === "assessment"
    ? item.assessment_title
    : field === "status" ? STATUS_LABEL[item.status] : identityDisplayName(item[field]);
  return value(a).localeCompare(value(b), "en", { sensitivity: "base", numeric: true });
}

export function TeacherParentRequestsListPage() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [reloadKey, setReloadKey] = useState(0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | ParentReportRequestStatus>("ALL");
  const [sort, setSort] = useState<SortValue>("created_at:desc");
  const [sortField, sortDirection] = sort.split(":") as [SortField, "asc" | "desc"];
  const query = search.trim().toLocaleLowerCase();
  const requests = phase.kind === "loaded" ? phase.requests : [];
  const visibleRequests = requests.filter((item) => {
    const searchable = [item.assessment_title, identityDisplayName(item.parent), item.parent.username,
      identityDisplayName(item.student), item.student.username].join(" ").toLocaleLowerCase();
    return (statusFilter === "ALL" || item.status === statusFilter) && searchable.includes(query);
  }).sort((a, b) => {
    const comparison = compareRequests(a, b, sortField);
    return comparison * (sortDirection === "asc" ? 1 : -1) || a.id - b.id;
  });
  const controlsChanged = search !== "" || statusFilter !== "ALL" || sort !== "created_at:desc";

  function resetControls() {
    setSearch(""); setStatusFilter("ALL"); setSort("created_at:desc");
  }

  // Render-time reset (React's documented pattern for adjusting state from a
  // changed prop/key) rather than an unconditional setState in the effect
  // body, which would trigger a cascading render on every reloadKey change.
  const [committedReloadKey, setCommittedReloadKey] = useState(reloadKey);
  if (committedReloadKey !== reloadKey) {
    setCommittedReloadKey(reloadKey);
    setPhase({ kind: "loading" });
  }

  useEffect(() => {
    const controller = new AbortController();

    void loadTeacherParentReportRequests(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setPhase(
          result.ok
            ? { kind: "loaded", requests: result.data }
            : { kind: "error", message: describeError(result.status) },
        );
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setPhase({ kind: "error", message: describeError(0) });
      });

    return () => controller.abort();
  }, [reloadKey]);

  let content: React.ReactNode;
  if (phase.kind === "loading") {
    content = (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-48 items-center justify-center rounded-2xl border border-sky-100 bg-card text-sm text-muted-foreground dark:border-sky-900/40"
      >
        <LoaderCircle
          aria-hidden="true"
          className="mr-2 size-5 animate-spin text-sky-700 dark:text-sky-300"
        />
        Loading parent requests.
      </div>
    );
  } else if (phase.kind === "error") {
    content = (
      <section
        data-parent-requests-error
        role="alert"
        className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100"
      >
        <div className="flex items-start gap-3">
          <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
          <div>
            <h2 className="font-semibold">Parent requests unavailable</h2>
            <p className="mt-1 text-sm leading-6">{phase.message}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => setReloadKey((value) => value + 1)}
          className="mt-5 h-11 rounded-xl border-amber-300 bg-white px-4 text-amber-950 hover:bg-amber-100 dark:border-amber-900/50 dark:bg-card dark:text-amber-200 dark:hover:bg-amber-950/40"
        >
          <RotateCw aria-hidden="true" className="size-4" />
          Try again
        </Button>
      </section>
    );
  } else if (phase.requests.length === 0) {
    content = (
      <div
        data-no-parent-requests
        className="rounded-2xl border border-sky-100 bg-card p-8 text-center text-sm text-muted-foreground dark:border-sky-900/40"
      >
        No parents have requested a report for your assessments yet.
      </div>
    );
  } else if (visibleRequests.length === 0) {
    content = (
      <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center">
        <h2 className="font-semibold">No requests match your search or filter.</h2>
        <p className="mt-2 text-sm text-muted-foreground">Try another search or status, or reset the controls.</p>
      </div>
    );
  } else {
    content = (
      <div className="@container min-w-0 rounded-xl border border-border bg-card">
        <table role="table" className="block w-full text-left text-sm @min-[64rem]:table @min-[64rem]:table-fixed">
          <caption className="sr-only">Parent report requests</caption>
          <thead role="rowgroup" className="sr-only @min-[64rem]:not-sr-only @min-[64rem]:table-header-group">
            <tr role="row" className="border-b border-border bg-muted/50">
              {COLUMNS.map(({ field, label, width }) => (
                <th key={field} role="columnheader" scope="col" className={`${width} px-4 py-3 align-top`}
                  aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                  <span className="@min-[64rem]:hidden">{label}</span>
                  <button type="button" className="hidden min-h-10 max-w-full items-center gap-1 rounded-md text-left text-xs font-semibold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sky-600 @min-[64rem]:inline-flex dark:focus-visible:ring-sky-400"
                    onClick={() => setSort(`${field}:${sortField === field && sortDirection === "asc" ? "desc" : "asc"}`)}>
                    {label}<span aria-hidden="true">{sortField === field ? (sortDirection === "asc" ? "↑" : "↓") : "↕"}</span>
                  </button>
                </th>
              ))}
              <th role="columnheader" scope="col" className="w-[15%] px-4 py-3 align-middle text-xs font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody role="rowgroup" className="block @min-[64rem]:table-row-group">
            {visibleRequests.map((item) => (
              <tr key={item.id} role="row" className="grid min-w-0 gap-3 border-b border-border p-4 last:border-b-0 @min-[64rem]:table-row @min-[64rem]:p-0">
                <td role="cell" className={`${CELL_CLASS} font-semibold`}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Assessment</span>{item.assessment_title}
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Parent</span>{identityDisplayName(item.parent)}
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Learner</span>{identityDisplayName(item.student)}
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Status</span>
                  <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${STATUS_STYLES[item.status]}`}>{STATUS_LABEL[item.status]}</span>
                </td>
                <td role="cell" className={`${CELL_CLASS} text-muted-foreground`}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Request Date</span>
                  <time dateTime={item.created_at}>{formatRequestDate(item.created_at)}</time>
                </td>
                <td role="cell" className={CELL_CLASS}>
                  <span aria-hidden="true" className={MOBILE_LABEL_CLASS}>Actions</span>
                  <Link href={`/workspace/parent-requests/${item.id}`}
                    aria-label={`${item.status === "PENDING" ? "Review request" : "View request"}: ${item.assessment_title}, Parent ${identityDisplayName(item.parent)}, Learner ${identityDisplayName(item.student)}`}
                    className="inline-flex min-h-11 max-w-full items-center justify-center rounded-lg border border-sky-200 bg-card px-3 py-2 text-sm font-semibold text-sky-900 outline-none hover:bg-sky-50 focus-visible:ring-3 focus-visible:ring-sky-500/30 dark:border-sky-800 dark:text-sky-200 dark:hover:bg-sky-950/40">
                    {item.status === "PENDING" ? "Review request" : "View request"}
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <AssessmentPageShell
      eyebrow="Parent requests"
      title="Parent report requests"
      description="Review parent requests for read-only access to submitted learner results."
      backHref="/workspace"
      backLabel="Back to dashboard"
      compactHeader
    >
      {phase.kind === "loaded" && phase.requests.length > 0 ? (
        <div className="mb-4 rounded-xl border border-border bg-card p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="min-w-0 flex-1 sm:min-w-56">
              <Label htmlFor="parent-requests-search">Search requests</Label>
              <Input id="parent-requests-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Assessment, Parent or Learner" className="mt-2 min-h-11" />
            </div>
            <div className="min-w-0 sm:min-w-36">
              <Label htmlFor="parent-requests-status">Status filter</Label>
              <Select id="parent-requests-status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as typeof statusFilter)} className="mt-2 h-11">
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="REJECTED">Rejected</option>
              </Select>
            </div>
            <div className="min-w-0 sm:min-w-56">
              <Label htmlFor="parent-requests-sort">Sort requests</Label>
              <Select id="parent-requests-sort" value={sort} onChange={(event) => setSort(event.target.value as SortValue)} className="mt-2 h-11">
                {SORT_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
              </Select>
            </div>
            {controlsChanged ? <Button type="button" variant="outline" onClick={resetControls} className="min-h-11">Reset controls</Button> : null}
          </div>
          <p role="status" aria-live="polite" className="mt-3 text-sm text-muted-foreground">{visibleRequests.length} of {phase.requests.length} requests shown · {SORT_OPTIONS.find((option) => option.value === sort)?.label}</p>
        </div>
      ) : null}
      {content}
    </AssessmentPageShell>
  );
}
